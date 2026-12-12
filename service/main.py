import os
import re
import subprocess
import uuid
from pathlib import Path
from typing import Literal, Optional

import trimesh
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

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


class GenerateRequest(BaseModel):
    """Input JSON schema for /generate."""
    shape: Literal["box", "cylinder", "cone"]
    length: float
    width: Optional[float] = None  # Ignored for cylinder and cone
    height: float


def validate_dimensions(req: GenerateRequest) -> None:
    """Ensure all used dimensions are > 0 and fit inside the 220x220x250 mm bed."""
    if req.length <= 0 or req.length > MAX_X:
        raise HTTPException(
            status_code=400,
            detail=f"length must be > 0 and <= {MAX_X} mm",
        )
    if req.height <= 0 or req.height > MAX_Z:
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
    else:  # cone
        mesh = trimesh.creation.cone(radius=req.length / 2.0, height=req.height)

    # Shift the mesh up so its lowest point sits on the print bed (z = 0)
    z_min = mesh.bounds[0][2]
    mesh.apply_translation([0.0, 0.0, -z_min])

    # A 3D printable mesh must be closed (watertight)
    if not mesh.is_watertight:
        raise HTTPException(status_code=500, detail="Generated mesh is not watertight")

    return mesh


def slice_stl(stl_path: Path, gcode_path: Path) -> None:
    """Run PrusaSlicer CLI to slice the STL into G-code."""
    if not Path(PRUSA_PATH).exists():
        raise HTTPException(
            status_code=500,
            detail=f"PrusaSlicer not found at {PRUSA_PATH}",
        )

    cmd = [
        PRUSA_PATH,
        "--export-gcode",
        "--nozzle-diameter", "0.4",
        "--layer-height", "0.2",
        "--fill-density", "20%",
        "--filament-density", "1.24",
        "--bed-shape", "0x0,220x0,220x220,0x220",
        "--center", "110,110",
        "--output", str(gcode_path),
        str(stl_path),
    ]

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


@app.post("/generate")
def generate_model(req: GenerateRequest):
    """Validate input, build STL, slice to G-code, and return model stats."""
    validate_dimensions(req)
    mesh = build_mesh(req)

    # Use a short unique ID so files don't overwrite each other
    file_id = uuid.uuid4().hex[:8]
    stl_name = f"{req.shape}_{file_id}.stl"
    gcode_name = f"{req.shape}_{file_id}.gcode"

    stl_path = OUTPUT_DIR / stl_name
    gcode_path = OUTPUT_DIR / gcode_name

    mesh.export(str(stl_path))
    slice_stl(stl_path, gcode_path)

    filament_grams, print_time = parse_gcode_stats(gcode_path)

    return {
        "stl_file": stl_name,
        "gcode_file": gcode_name,
        "length": req.length,
        "width": req.width if req.shape == "box" else req.length,
        "height": req.height,
        "volume_mm3": round(float(mesh.volume), 2),
        "filament_grams": filament_grams,
        "print_time": print_time,
    }


@app.get("/files/{name}")
def download_file(name: str):
    """Download a generated STL or G-code file safely."""
    # Block path traversal (e.g. "../../secret.txt" or "sub/file")
    if Path(name).name != name or ".." in name:
        raise HTTPException(status_code=400, detail="Invalid file name")

    file_path = (OUTPUT_DIR / name).resolve()
    if not file_path.is_file() or file_path.parent != OUTPUT_DIR.resolve():
        raise HTTPException(status_code=404, detail="File not found")

    return FileResponse(path=file_path, filename=name)
