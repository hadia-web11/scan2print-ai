import os
import re
import subprocess
import uuid
from pathlib import Path
from typing import Literal, Optional

import numpy as np
import trimesh
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

from scan_csv import process_scan_csv

# Create the FastAPI app
app = FastAPI(title="Scan2Print AI - Geometry Service")

# Folder where generated STL and G-code files are saved
OUTPUT_DIR = Path(__file__).parent / "output"
OUTPUT_DIR.mkdir(exist_ok=True)

# PrusaSlicer executable path (can be overridden by PRUSA_PATH env var)
DEFAULT_PRUSA_PATH = r"D:\Apps\PrusaSlicer\prusa-slicer-console.exe"
PRUSA_PATH = os.environ.get("PRUSA_PATH", DEFAULT_PRUSA_PATH)

# Printer build volume limits in millimeters
MAX_X = 220.0
MAX_Y = 220.0
MAX_Z = 250.0

# Rule-based material presets: density (g/cm3), nozzle temp (C), bed temp (C)
MATERIAL_PRESETS = {
    "PLA": {"density": 1.24, "nozzle_temp": 200, "bed_temp": 60},
    "PETG": {"density": 1.27, "nozzle_temp": 240, "bed_temp": 80},
    "TPU": {"density": 1.21, "nozzle_temp": 225, "bed_temp": 50},
    "ABS": {"density": 1.04, "nozzle_temp": 250, "bed_temp": 100},
}

GOAL_TO_MATERIAL = {
    "strong": ("PETG", "Recommended PETG for high strength and layer adhesion."),
    "flexible": ("TPU", "Recommended TPU for flexibility and impact resistance."),
    "cheap": ("PLA", "Recommended PLA as the lowest-cost, easiest-to-print material."),
    "heat_resistant": ("ABS", "Recommended ABS for high heat resistance."),
}


class GenerateRequest(BaseModel):
    """Input JSON schema for /generate."""
    shape: Literal["box", "cylinder", "cone", "sphere"]
    length: float
    width: Optional[float] = None  # Ignored for cylinder, cone, and sphere
    height: Optional[float] = None  # Set equal to length (diameter) for sphere
    auto_orient: bool = False
    material_goal: Optional[Literal["strong", "flexible", "cheap", "heat_resistant"]] = None
    material: Optional[Literal["PLA", "PETG", "TPU", "ABS"]] = None
    price_per_kg: float = 3500.0
    printer_watts: float = 150.0
    unit_rate: float = 50.0


def validate_dimensions(req: GenerateRequest) -> None:
    """Ensure all used dimensions are > 0 and fit inside the 220x220x250 mm bed."""
    if req.length <= 0 or req.length > MAX_X:
        raise HTTPException(
            status_code=400,
            detail=f"length must be > 0 and <= {MAX_X} mm",
        )
    if req.shape == "sphere":
        # Sphere diameter sets length, width, and height; must fit 220x220x250
        if req.length > min(MAX_X, MAX_Y, MAX_Z):
            raise HTTPException(
                status_code=400,
                detail=f"sphere diameter must be > 0 and <= {min(MAX_X, MAX_Y, MAX_Z)} mm",
            )
        return
    if req.height is None or req.height <= 0 or req.height > MAX_Z:
        raise HTTPException(
            status_code=400,
            detail=f"height must be > 0 and <= {MAX_Z} mm",
        )
    if req.shape == "box":
        if req.width is None or req.width <= 0 or req.width > MAX_Y:
            raise HTTPException(
                status_code=400,
                detail=f"width must be > 0 and <= {MAX_Y} mm for a box",
            )


def build_mesh(req: GenerateRequest) -> trimesh.Trimesh:
    """Create a 3D mesh with trimesh, place its base at z=0, and verify watertightness."""
    if req.shape == "box":
        mesh = trimesh.creation.box(extents=[req.length, req.width, req.height])
    elif req.shape == "cylinder":
        mesh = trimesh.creation.cylinder(radius=req.length / 2.0, height=req.height)
    elif req.shape == "sphere":
        mesh = trimesh.creation.uv_sphere(radius=req.length / 2.0)
    else:  # cone
        mesh = trimesh.creation.cone(radius=req.length / 2.0, height=req.height)

    # Shift the mesh up so its lowest point sits on the print bed (z = 0)
    z_min = mesh.bounds[0][2]
    mesh.apply_translation([0.0, 0.0, -z_min])

    if not mesh.is_watertight:
        raise HTTPException(status_code=500, detail="Generated mesh is not watertight")

    return mesh


def score_orientation(mesh: trimesh.Trimesh) -> tuple[float, float, float, float]:
    """Score an orientation using overhang area, height, and bed contact area."""
    z_min = mesh.bounds[0][2]
    z_max = mesh.bounds[1][2]
    height = float(z_max - z_min)

    normals = mesh.face_normals
    areas = mesh.area_faces
    centers_z = mesh.triangles_center[:, 2]

    # Faces touching the print bed (within 0.1 mm of z_min and pointing down)
    on_bed = (centers_z <= z_min + 0.1) & (normals[:, 2] < -0.9)
    bed_contact_area = float(areas[on_bed].sum())

    # Overhang faces: pointing downward (>45 deg) and not resting on the bed
    overhang = (normals[:, 2] < -0.7) & (~on_bed)
    overhang_area = float(areas[overhang].sum())

    # Lower score is better: penalize overhang and height, reward bed contact
    score = overhang_area * 2.0 + height * 1.0 - bed_contact_area * 0.5
    return score, overhang_area, height, bed_contact_area


def auto_orient_mesh(mesh: trimesh.Trimesh) -> tuple[trimesh.Trimesh, dict]:
    """Test 6 orientations and return the best-scoring mesh with explanation."""
    rotations = [
        ("Default (0°)", None),
        ("+90° X", trimesh.transformations.rotation_matrix(np.pi / 2, [1, 0, 0])),
        ("-90° X", trimesh.transformations.rotation_matrix(-np.pi / 2, [1, 0, 0])),
        ("+90° Y", trimesh.transformations.rotation_matrix(np.pi / 2, [0, 1, 0])),
        ("-90° Y", trimesh.transformations.rotation_matrix(-np.pi / 2, [0, 1, 0])),
        ("180° X", trimesh.transformations.rotation_matrix(np.pi, [1, 0, 0])),
    ]

    best_mesh = mesh.copy()
    best_name = "Default (0°)"
    best_metrics = score_orientation(best_mesh)

    for name, matrix in rotations[1:]:
        candidate = mesh.copy()
        candidate.apply_transform(matrix)
        candidate.apply_translation([0.0, 0.0, -candidate.bounds[0][2]])
        metrics = score_orientation(candidate)
        if metrics[0] < best_metrics[0]:
            best_mesh = candidate
            best_name = name
            best_metrics = metrics

    _, overhang_area, height, bed_contact = best_metrics
    reason = (
        f"Selected {best_name}: overhang={overhang_area:.1f} mm², "
        f"height={height:.1f} mm, bed contact={bed_contact:.1f} mm²."
    )
    strength_note = (
        "Strength (heuristic estimate): Higher bed contact and lower height "
        "improve layer-to-layer stability."
    )
    return best_mesh, {"orientation": best_name, "reason": reason, "strength_estimate": strength_note}


def resolve_material(req: GenerateRequest) -> tuple[str, str]:
    """Pick material from goal (rule-based) or manual selection."""
    if req.material_goal and req.material_goal in GOAL_TO_MATERIAL:
        return GOAL_TO_MATERIAL[req.material_goal]
    mat = req.material or "PLA"
    return mat, f"Manual selection: {mat}."


def slice_stl(stl_path: Path, gcode_path: Path, material: str, supports: bool = False, brim: bool = False) -> None:
    """Run PrusaSlicer CLI to slice the STL into G-code using material settings."""
    if not Path(PRUSA_PATH).exists():
        raise HTTPException(
            status_code=500,
            detail=f"PrusaSlicer not found at {PRUSA_PATH}",
        )

    preset = MATERIAL_PRESETS[material]
    cmd = [
        PRUSA_PATH,
        "--export-gcode",
        "--nozzle-diameter", "0.4",
        "--layer-height", "0.2",
        "--fill-density", "20%",
        "--filament-density", str(preset["density"]),
        "--temperature", str(preset["nozzle_temp"]),
        "--bed-temperature", str(preset["bed_temp"]),
        "--bed-shape", "0x0,220x0,220x220,0x220",
        "--center", "110,110",
    ]
    if supports:
        cmd.append("--support-material")
    if brim:
        cmd.extend(["--brim-width", "5"])
    cmd.extend(["--output", str(gcode_path), str(stl_path)])

    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise HTTPException(
            status_code=500,
            detail=f"PrusaSlicer failed: {result.stderr or result.stdout}",
        )


def parse_gcode_stats(gcode_path: Path) -> tuple[Optional[float], Optional[str]]:
    """Read filament weight (grams) and estimated print time from G-code comments."""
    filament_grams = None
    print_time = None

    with gcode_path.open("r", encoding="utf-8", errors="ignore") as f:
        for line in f:
            if line.startswith("; filament used [g]"):
                match = re.search(r"=\s*([\d.]+)", line)
                if match:
                    filament_grams = float(match.group(1))
            elif line.startswith("; estimated printing time"):
                match = re.search(r"=\s*(.+)", line)
                if match:
                    print_time = match.group(1).strip()

    return filament_grams, print_time


def parse_time_to_hours(print_time: Optional[str]) -> float:
    """Convert PrusaSlicer time string (e.g. '1h 19m 23s') to hours."""
    if not print_time:
        return 0.0
    hours = 0.0
    for val, unit in re.findall(r"(\d+)\s*([dhms])", print_time):
        v = int(val)
        if unit == "d":
            hours += v * 24.0
        elif unit == "h":
            hours += v
        elif unit == "m":
            hours += v / 60.0
        elif unit == "s":
            hours += v / 3600.0
    return hours


@app.post("/generate")
def generate_model(req: GenerateRequest):
    """Validate input, build/orient STL, slice with material, and return stats + cost."""
    validate_dimensions(req)
    mesh = build_mesh(req)

    orientation_info = None
    if req.auto_orient:
        mesh, orientation_info = auto_orient_mesh(mesh)

    material, material_reason = resolve_material(req)

    file_id = uuid.uuid4().hex[:8]
    stl_name = f"{req.shape}_{file_id}.stl"
    gcode_name = f"{req.shape}_{file_id}.gcode"

    stl_path = OUTPUT_DIR / stl_name
    gcode_path = OUTPUT_DIR / gcode_name

    # Sphere touches the bed at a single point: always enable supports and a brim
    is_sphere = req.shape == "sphere"
    warning = "Sphere needs supports and a brim; small bed contact" if is_sphere else None

    mesh.export(str(stl_path))
    slice_stl(stl_path, gcode_path, material, supports=is_sphere, brim=is_sphere)

    filament_grams, print_time = parse_gcode_stats(gcode_path)

    # Calculate cost in PKR
    grams = filament_grams or 0.0
    hours = parse_time_to_hours(print_time)
    filament_cost = round((grams / 1000.0) * req.price_per_kg, 2)
    electricity_cost = round((req.printer_watts / 1000.0) * hours * req.unit_rate, 2)
    total_cost = round(filament_cost + electricity_cost, 2)

    bounds = mesh.bounds
    return {
        "stl_file": stl_name,
        "gcode_file": gcode_name,
        "length": round(float(bounds[1][0] - bounds[0][0]), 2),
        "width": round(float(bounds[1][1] - bounds[0][1]), 2),
        "height": round(float(bounds[1][2] - bounds[0][2]), 2),
        "volume_mm3": round(float(mesh.volume), 2),
        "filament_grams": filament_grams,
        "print_time": print_time,
        "material": material,
        "material_reason": material_reason,
        "orientation": orientation_info,
        "supports_enabled": is_sphere,
        "brim_enabled": is_sphere,
        "warning": warning,
        "cost_pkr": {
            "filament": filament_cost,
            "electricity": electricity_cost,
            "total": total_cost,
        },
    }


@app.post("/repair")
async def repair_stl(file: UploadFile = File(...)):
    """Upload a broken STL, fix holes and normals, and return watertight status."""
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty STL file")

    file_id = uuid.uuid4().hex[:8]
    in_path = OUTPUT_DIR / f"upload_{file_id}.stl"
    out_name = f"repaired_{file_id}.stl"
    out_path = OUTPUT_DIR / out_name

    in_path.write_bytes(raw)
    try:
        mesh = trimesh.load(str(in_path), force="mesh")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid STL file: {exc}")

    watertight_before = bool(mesh.is_watertight)

    # Fix holes and face normals
    trimesh.repair.fill_holes(mesh)
    trimesh.repair.fix_normals(mesh)

    watertight_after = bool(mesh.is_watertight)
    mesh.export(str(out_path))

    return {
        "repaired_file": out_name,
        "watertight_before": watertight_before,
        "watertight_after": watertight_after,
    }


def analyze_mesh(mesh: trimesh.Trimesh, model_file: str) -> dict:
    """Inspect a mesh for common 3D printing problems and return a report."""
    # Place base at z = 0
    mesh.apply_translation([0.0, 0.0, -mesh.bounds[0][2]])

    bounds = mesh.bounds
    length = round(float(bounds[1][0] - bounds[0][0]), 2)
    width = round(float(bounds[1][1] - bounds[0][1]), 2)
    height = round(float(bounds[1][2] - bounds[0][2]), 2)

    watertight = bool(mesh.is_watertight)
    volume_mm3 = round(float(mesh.volume), 2) if watertight else None

    _, overhang_area, _, bed_contact = score_orientation(mesh)
    parts_count = len(mesh.split(only_watertight=False))

    problems = []
    if not watertight:
        problems.append({
            "id": "not_watertight",
            "title": "Holes / Not Watertight",
            "severity": "error",
            "explanation": "The mesh has open edges or holes, so slicers cannot tell inside from outside.",
            "suggested_fix": "Click Auto-fix to fill holes, or repair the model in CAD.",
            "auto_fixable": True,
        })
    if not mesh.is_winding_consistent:
        problems.append({
            "id": "bad_normals",
            "title": "Wrong or Inconsistent Normals",
            "severity": "error",
            "explanation": "Some triangle faces point inward instead of outward.",
            "suggested_fix": "Click Auto-fix to recalculate consistent face normals.",
            "auto_fixable": True,
        })
    if parts_count > 1:
        problems.append({
            "id": "multiple_parts",
            "title": f"Multiple Separate Parts ({parts_count})",
            "severity": "warning",
            "explanation": "The file contains disconnected shells that may shift or print separately.",
            "suggested_fix": "Merge parts in your 3D editor or print them one at a time.",
            "auto_fixable": False,
        })
    too_big = length > MAX_X or width > MAX_Y or height > MAX_Z
    if too_big:
        problems.append({
            "id": "too_big",
            "title": "Bigger Than 220×220×250 mm Bed",
            "severity": "error",
            "explanation": f"Model size ({length}×{width}×{height} mm) exceeds the printer build volume.",
            "suggested_fix": "Scale the model down in CAD before slicing.",
            "auto_fixable": False,
        })
    if min(length, width, height) < 2.0:
        problems.append({
            "id": "too_small",
            "title": "Very Small (Under 2 mm)",
            "severity": "warning",
            "explanation": "At least one dimension is under 2 mm; the file may be in meters or cm instead of mm.",
            "suggested_fix": "Check export units and scale up if needed.",
            "auto_fixable": False,
        })
    needs_supports = overhang_area > 50.0
    if needs_supports:
        problems.append({
            "id": "overhangs",
            "title": "Large Overhangs Need Support",
            "severity": "warning",
            "explanation": f"Detected {overhang_area:.1f} mm² of steep downward-facing overhangs.",
            "suggested_fix": "Use Auto-orient or enable supports when generating G-code.",
            "auto_fixable": False,
        })
    if bed_contact < 25.0:
        problems.append({
            "id": "small_contact",
            "title": "Very Small Bed Contact Area",
            "severity": "warning",
            "explanation": f"Only {bed_contact:.1f} mm² touches the print bed, which may cause poor adhesion.",
            "suggested_fix": "Use Auto-orient or add a brim in your slicer.",
            "auto_fixable": False,
        })

    return {
        "model_file": model_file,
        "length": length,
        "width": width,
        "height": height,
        "volume_mm3": volume_mm3,
        "volume_reliable": watertight,
        "watertight": watertight,
        "needs_supports": needs_supports,
        "can_generate_gcode": watertight and not too_big,
        "problems": problems,
    }


@app.post("/check-model")
async def check_model(file: UploadFile = File(...)):
    """Upload STL, OBJ, or 3MF (in mm), convert to STL for preview, and return problem report."""
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty model file")

    ext = Path(file.filename or "model.stl").suffix.lower()
    if ext not in {".stl", ".obj", ".3mf"}:
        raise HTTPException(status_code=400, detail="Only STL, OBJ, and 3MF files are supported")

    file_id = uuid.uuid4().hex[:8]
    in_path = OUTPUT_DIR / f"check_in_{file_id}{ext}"
    stl_name = f"checked_{file_id}.stl"
    stl_path = OUTPUT_DIR / stl_name

    in_path.write_bytes(raw)
    try:
        mesh = trimesh.load(str(in_path), force="mesh")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to load model: {exc}")

    report = analyze_mesh(mesh, stl_name)
    mesh.export(str(stl_path))
    return report


class AutoFixRequest(BaseModel):
    model_file: str


@app.post("/auto-fix")
def auto_fix_model(req: AutoFixRequest):
    """Fix holes and normals on a checked model and return the updated report."""
    if Path(req.model_file).name != req.model_file or ".." in req.model_file:
        raise HTTPException(status_code=400, detail="Invalid file name")

    in_path = (OUTPUT_DIR / req.model_file).resolve()
    if not in_path.is_file() or in_path.parent != OUTPUT_DIR.resolve():
        raise HTTPException(status_code=404, detail="Model file not found")

    mesh = trimesh.load(str(in_path), force="mesh")
    trimesh.repair.fill_holes(mesh)
    trimesh.repair.fix_normals(mesh)

    out_name = f"fixed_{uuid.uuid4().hex[:8]}.stl"
    out_path = OUTPUT_DIR / out_name
    report = analyze_mesh(mesh, out_name)
    mesh.export(str(out_path))
    return report


class SliceModelRequest(BaseModel):
    model_file: str
    auto_orient: bool = False
    material_goal: Optional[Literal["strong", "flexible", "cheap", "heat_resistant"]] = None
    material: Optional[Literal["PLA", "PETG", "TPU", "ABS"]] = None
    price_per_kg: float = 3500.0
    printer_watts: float = 150.0
    unit_rate: float = 50.0


@app.post("/slice-model")
def slice_checked_model(req: SliceModelRequest):
    """Slice an uploaded/fixed model using orientation, material, supports, and PKR cost."""
    if Path(req.model_file).name != req.model_file or ".." in req.model_file:
        raise HTTPException(status_code=400, detail="Invalid file name")

    in_path = (OUTPUT_DIR / req.model_file).resolve()
    if not in_path.is_file() or in_path.parent != OUTPUT_DIR.resolve():
        raise HTTPException(status_code=404, detail="Model file not found")

    mesh = trimesh.load(str(in_path), force="mesh")
    mesh.apply_translation([0.0, 0.0, -mesh.bounds[0][2]])

    if not mesh.is_watertight:
        raise HTTPException(status_code=400, detail="Cannot slice: mesh is not watertight")

    orientation_info = None
    if req.auto_orient:
        mesh, orientation_info = auto_orient_mesh(mesh)

    bounds = mesh.bounds
    length = round(float(bounds[1][0] - bounds[0][0]), 2)
    width = round(float(bounds[1][1] - bounds[0][1]), 2)
    height = round(float(bounds[1][2] - bounds[0][2]), 2)
    if length > MAX_X or width > MAX_Y or height > MAX_Z:
        raise HTTPException(status_code=400, detail="Cannot slice: model exceeds 220x220x250 mm bed")

    _, overhang_area, _, bed_contact = score_orientation(mesh)
    supports_enabled = overhang_area > 50.0
    brim_enabled = bed_contact < 25.0

    material, material_reason = resolve_material(
        GenerateRequest(shape="box", length=10, width=10, height=10, material_goal=req.material_goal, material=req.material)
    )

    file_id = uuid.uuid4().hex[:8]
    stl_name = f"sliced_{file_id}.stl"
    gcode_name = f"sliced_{file_id}.gcode"
    stl_path = OUTPUT_DIR / stl_name
    gcode_path = OUTPUT_DIR / gcode_name

    mesh.export(str(stl_path))
    slice_stl(stl_path, gcode_path, material, supports=supports_enabled, brim=brim_enabled)

    filament_grams, print_time = parse_gcode_stats(gcode_path)
    grams = filament_grams or 0.0
    hours = parse_time_to_hours(print_time)
    filament_cost = round((grams / 1000.0) * req.price_per_kg, 2)
    electricity_cost = round((req.printer_watts / 1000.0) * hours * req.unit_rate, 2)
    total_cost = round(filament_cost + electricity_cost, 2)

    return {
        "stl_file": stl_name,
        "gcode_file": gcode_name,
        "length": length,
        "width": width,
        "height": height,
        "volume_mm3": round(float(mesh.volume), 2),
        "filament_grams": filament_grams,
        "print_time": print_time,
        "material": material,
        "material_reason": material_reason,
        "orientation": orientation_info,
        "supports_enabled": supports_enabled,
        "cost_pkr": {
            "filament": filament_cost,
            "electricity": electricity_cost,
            "total": total_cost,
        },
    }


@app.post("/scan")
async def scan_csv_endpoint(
    file: UploadFile = File(...),
    centre_distance: Optional[float] = Form(None),
    turntable_top: float = Form(26.0),
    real_height: Optional[float] = Form(None),
    real_diameter: Optional[float] = Form(None),
    material_goal: Optional[str] = Form(None),
    material: Optional[str] = Form("PLA"),
    price_per_kg: float = Form(3500.0),
    printer_watts: float = Form(150.0),
    unit_rate: float = Form(50.0),
):
    """Build a watertight 3D mesh from a scan CSV (Format A or B) and slice it."""
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty CSV file")

    try:
        mesh, meta = process_scan_csv(
            raw,
            centre_distance=centre_distance,
            turntable_top=turntable_top,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    problems = list(meta["problems"])
    bounds = mesh.bounds
    length = round(float(bounds[1][0] - bounds[0][0]), 2)
    width = round(float(bounds[1][1] - bounds[0][1]), 2)
    height = round(float(bounds[1][2] - bounds[0][2]), 2)

    if not mesh.is_watertight:
        raise HTTPException(status_code=500, detail="Scanned mesh is not watertight")
    if length > MAX_X or width > MAX_Y or height > MAX_Z:
        raise HTTPException(
            status_code=400,
            detail=f"Scanned object ({length}x{width}x{height} mm) exceeds 220x220x250 mm bed",
        )

    mat_key = material if material in MATERIAL_PRESETS else "PLA"
    goal_key = material_goal if material_goal in GOAL_TO_MATERIAL else None
    chosen_mat, mat_reason = resolve_material(
        GenerateRequest(shape="box", length=10, width=10, height=10, material_goal=goal_key, material=mat_key)
    )

    _, overhang_area, _, bed_contact = score_orientation(mesh)
    supports_enabled = overhang_area > 50.0
    brim_enabled = bed_contact < 25.0

    file_id = uuid.uuid4().hex[:8]
    stl_name = f"scan_{file_id}.stl"
    gcode_name = f"scan_{file_id}.gcode"
    stl_path = OUTPUT_DIR / stl_name
    gcode_path = OUTPUT_DIR / gcode_name

    mesh.export(str(stl_path))
    slice_stl(stl_path, gcode_path, chosen_mat, supports=supports_enabled, brim=brim_enabled)

    filament_grams, print_time = parse_gcode_stats(gcode_path)
    grams = filament_grams or 0.0
    hours = parse_time_to_hours(print_time)
    filament_cost = round((grams / 1000.0) * price_per_kg, 2)
    electricity_cost = round((printer_watts / 1000.0) * hours * unit_rate, 2)
    total_cost = round(filament_cost + electricity_cost, 2)

    # Optional accuracy comparison against user's real measurements
    measured_diameter = round((length + width) / 2.0, 2)
    error_pct = {}
    if real_height and real_height > 0:
        error_pct["height_pct"] = round(abs(height - real_height) / real_height * 100.0, 2)
    if real_diameter and real_diameter > 0:
        error_pct["diameter_pct"] = round(abs(measured_diameter - real_diameter) / real_diameter * 100.0, 2)

    return {
        "stl_file": stl_name,
        "gcode_file": gcode_name,
        "length": length,
        "width": width,
        "height": height,
        "measured_diameter": measured_diameter,
        "volume_mm3": round(float(mesh.volume), 2),
        "filament_grams": filament_grams,
        "print_time": print_time,
        "material": chosen_mat,
        "material_reason": mat_reason,
        "supports_enabled": supports_enabled,
        "brim_enabled": brim_enabled,
        "cost_pkr": {
            "filament": filament_cost,
            "electricity": electricity_cost,
            "total": total_cost,
        },
        "problems": problems,
        "accuracy_note": "approximate (sensor error a few mm)",
        "format_detected": meta["format_detected"],
        "layers_used": meta["layers_used"],
        "error_pct": error_pct if error_pct else None,
    }


class PartItem(BaseModel):
    """Single primitive part in a composite 3D model."""
    shape: Literal["box", "cylinder", "cone", "sphere"]
    op: Literal["add", "subtract"] = "add"
    length: float
    width: Optional[float] = None
    height: Optional[float] = None
    x: float = 0.0
    y: float = 0.0
    z: float = 0.0


class CompositeRequest(BaseModel):
    """Input JSON schema for /generate-composite (multi-part CSG)."""
    parts: list[PartItem]
    material_goal: Optional[Literal["strong", "flexible", "cheap", "heat_resistant"]] = None
    material: Optional[Literal["PLA", "PETG", "TPU", "ABS"]] = None
    price_per_kg: float = 3500.0
    printer_watts: float = 150.0
    unit_rate: float = 50.0


@app.post("/generate-composite")
def generate_composite(req: CompositeRequest):
    """Combine multiple primitives (union/difference) into one watertight STL and slice."""
    if not req.parts:
        raise HTTPException(status_code=400, detail="At least one part is required")

    combined = None
    for idx, p in enumerate(req.parts):
        part_req = GenerateRequest(
            shape=p.shape,
            length=p.length,
            width=p.width,
            height=p.height,
        )
        validate_dimensions(part_req)
        part_mesh = build_mesh(part_req)
        part_mesh.apply_translation([p.x, p.y, p.z])

        if idx == 0:
            if p.op == "subtract":
                raise HTTPException(status_code=400, detail="First part must be 'add'")
            combined = part_mesh
        elif p.op == "add":
            combined = combined.union(part_mesh)
        else:
            combined = combined.difference(part_mesh)

    if combined is None or len(combined.faces) == 0:
        raise HTTPException(status_code=400, detail="Resulting mesh is empty")

    combined.apply_translation([0.0, 0.0, -combined.bounds[0][2]])
    if not combined.is_watertight:
        trimesh.repair.fill_holes(combined)
        trimesh.repair.fix_normals(combined)
    if not combined.is_watertight:
        raise HTTPException(status_code=500, detail="Composite mesh is not watertight")

    bounds = combined.bounds
    length = round(float(bounds[1][0] - bounds[0][0]), 2)
    width = round(float(bounds[1][1] - bounds[0][1]), 2)
    height = round(float(bounds[1][2] - bounds[0][2]), 2)
    if length > MAX_X or width > MAX_Y or height > MAX_Z:
        raise HTTPException(status_code=400, detail=f"Model ({length}x{width}x{height} mm) exceeds 220x220x250 mm bed")

    material, material_reason = resolve_material(
        GenerateRequest(shape="box", length=10, width=10, height=10, material_goal=req.material_goal, material=req.material)
    )
    _, overhang_area, _, bed_contact = score_orientation(combined)
    supports_enabled = overhang_area > 50.0
    brim_enabled = bed_contact < 25.0

    file_id = uuid.uuid4().hex[:8]
    stl_name = f"composite_{file_id}.stl"
    gcode_name = f"composite_{file_id}.gcode"
    stl_path = OUTPUT_DIR / stl_name
    gcode_path = OUTPUT_DIR / gcode_name

    combined.export(str(stl_path))
    slice_stl(stl_path, gcode_path, material, supports=supports_enabled, brim=brim_enabled)

    filament_grams, print_time = parse_gcode_stats(gcode_path)
    grams = filament_grams or 0.0
    hours = parse_time_to_hours(print_time)
    filament_cost = round((grams / 1000.0) * req.price_per_kg, 2)
    electricity_cost = round((req.printer_watts / 1000.0) * hours * req.unit_rate, 2)
    total_cost = round(filament_cost + electricity_cost, 2)

    return {
        "stl_file": stl_name,
        "gcode_file": gcode_name,
        "length": length,
        "width": width,
        "height": height,
        "volume_mm3": round(float(combined.volume), 2),
        "filament_grams": filament_grams,
        "print_time": print_time,
        "material": material,
        "material_reason": material_reason,
        "supports_enabled": supports_enabled,
        "brim_enabled": brim_enabled,
        "cost_pkr": {
            "filament": filament_cost,
            "electricity": electricity_cost,
            "total": total_cost,
        },
    }


@app.get("/files/{name}")
def download_file(name: str):
    """Download a generated STL or G-code file safely."""
    if Path(name).name != name or ".." in name:
        raise HTTPException(status_code=400, detail="Invalid file name")

    file_path = (OUTPUT_DIR / name).resolve()
    if not file_path.is_file() or file_path.parent != OUTPUT_DIR.resolve():
        raise HTTPException(status_code=404, detail="File not found")

    return FileResponse(path=file_path, filename=name)
