import csv
import io
import math
from typing import Optional

import numpy as np
import trimesh


def _circular_median_filter(arr: np.ndarray, window: int = 5) -> np.ndarray:
    """Apply a circular median filter (wrap-around) to a 1D ring of radii."""
    n = len(arr)
    half = window // 2
    out = np.empty(n, dtype=float)
    for i in range(n):
        vals = [arr[(i + k) % n] for k in range(-half, half + 1)]
        out[i] = float(np.median(vals))
    return out


def _fill_circular_nans(arr: np.ndarray) -> np.ndarray:
    """Linearly interpolate missing (NaN) readings around a circular ring."""
    n = len(arr)
    valid = np.where(~np.isnan(arr))[0]
    if len(valid) == 0:
        return np.zeros(n, dtype=float)
    if len(valid) == n:
        return arr.copy()
    # Wrap indices around 0..n-1 for circular interpolation
    xp = np.concatenate([valid - n, valid, valid + n])
    fp = np.concatenate([arr[valid], arr[valid], arr[valid]])
    return np.interp(np.arange(n), xp, fp)


def _remove_first_harmonic(radii: np.ndarray, angles_rad: np.ndarray) -> np.ndarray:
    """Remove off-centre turntable shift (1st Fourier harmonic) from one layer."""
    n = len(radii)
    a1 = (2.0 / n) * float(np.sum(radii * np.cos(angles_rad)))
    b1 = (2.0 / n) * float(np.sum(radii * np.sin(angles_rad)))
    centered = radii - (a1 * np.cos(angles_rad) + b1 * np.sin(angles_rad))
    return np.clip(centered, 1.0, None)


def _parse_format_a(rows: list[dict], centre_distance: float):
    """Parse Format A: layer, angle_deg, z_mm, distance_mm (-1 = no reading)."""
    layer_map: dict[int, dict] = {}
    angle_set = set()

    for r in rows:
        layer_id = int(float(r["layer"]))
        angle = round(float(r["angle_deg"]) % 360.0, 4)
        z_val = float(r["z_mm"])
        dist = float(r["distance_mm"])
        angle_set.add(angle)
        if layer_id not in layer_map:
            layer_map[layer_id] = {"z": z_val, "pts": {}}
        if dist != -1:
            rad = centre_distance - dist
            if rad > 0:
                layer_map[layer_id]["pts"][angle] = rad

    angles_deg = sorted(angle_set)
    layer_ids = sorted(layer_map.keys())
    grid = np.full((len(layer_ids), len(angles_deg)), np.nan, dtype=float)
    z_vals = np.array([layer_map[lid]["z"] for lid in layer_ids], dtype=float)

    for li, lid in enumerate(layer_ids):
        pts = layer_map[lid]["pts"]
        for ai, ang in enumerate(angles_deg):
            if ang in pts:
                grid[li, ai] = pts[ang]

    return grid, z_vals, np.deg2rad(angles_deg)


def _parse_format_b(rows: list[dict], num_angles: int = 90):
    """Parse Format B: x, y, z points (mm) into a layer x angle median-radius grid."""
    xs = np.array([float(r["x"]) for r in rows], dtype=float)
    ys = np.array([float(r["y"]) for r in rows], dtype=float)
    zs = np.array([float(r["z"]) for r in rows], dtype=float)

    # Center around vertical axis using median x and y
    cx, cy = float(np.median(xs)), float(np.median(ys))
    dx, dy = xs - cx, ys - cy
    radii = np.sqrt(dx * dx + dy * dy)
    angs = np.mod(np.degrees(np.arctan2(dy, dx)), 360.0)

    # Group z values into layers
    rounded_z = np.round(zs, 2)
    unique_z = np.unique(rounded_z)
    if len(unique_z) <= 80:
        z_vals = unique_z
        layer_idx = np.searchsorted(z_vals, rounded_z)
    else:
        num_layers = 30
        edges = np.linspace(float(zs.min()), float(zs.max()), num_layers + 1)
        z_vals = 0.5 * (edges[:-1] + edges[1:])
        layer_idx = np.clip(np.digitize(zs, edges) - 1, 0, num_layers - 1)

    bin_size = 360.0 / num_angles
    ang_idx = np.clip((angs / bin_size).astype(int), 0, num_angles - 1)
    angles_deg = np.arange(num_angles) * bin_size

    grid = np.full((len(z_vals), num_angles), np.nan, dtype=float)
    for li in range(len(z_vals)):
        mask_l = layer_idx == li
        if not np.any(mask_l):
            continue
        for ai in range(num_angles):
            vals = radii[mask_l & (ang_idx == ai)]
            if len(vals) > 0:
                grid[li, ai] = float(np.median(vals))

    return grid, z_vals, np.deg2rad(angles_deg)


def _build_ring_mesh(radii_grid: np.ndarray, z_vals: np.ndarray, angles_rad: np.ndarray) -> trimesh.Trimesh:
    """Build a closed, watertight 3D mesh from (layers x angles) radii rings."""
    n_layers, n_angles = radii_grid.shape
    vertices = []
    for li in range(n_layers):
        z = float(z_vals[li])
        for ai in range(n_angles):
            r = float(radii_grid[li, ai])
            vertices.append([r * math.cos(angles_rad[ai]), r * math.sin(angles_rad[ai]), z])

    # Add bottom-center and top-center vertices for caps
    bottom_center_idx = len(vertices)
    vertices.append([0.0, 0.0, float(z_vals[0])])
    top_center_idx = len(vertices)
    vertices.append([0.0, 0.0, float(z_vals[-1])])

    faces = []
    # Side walls connecting adjacent rings
    for li in range(n_layers - 1):
        row0 = li * n_angles
        row1 = (li + 1) * n_angles
        for ai in range(n_angles):
            aj = (ai + 1) % n_angles
            v00, v01 = row0 + ai, row0 + aj
            v10, v11 = row1 + ai, row1 + aj
            faces.append([v00, v01, v11])
            faces.append([v00, v11, v10])

    # Bottom cap (normal pointing -Z)
    for ai in range(n_angles):
        aj = (ai + 1) % n_angles
        faces.append([bottom_center_idx, aj, ai])

    # Top cap (normal pointing +Z)
    top_row = (n_layers - 1) * n_angles
    for ai in range(n_angles):
        aj = (ai + 1) % n_angles
        faces.append([top_center_idx, top_row + ai, top_row + aj])

    mesh = trimesh.Trimesh(vertices=np.array(vertices), faces=np.array(faces), process=True)
    trimesh.repair.fill_holes(mesh)
    trimesh.repair.fix_normals(mesh)

    # Shift base to z = 0
    mesh.apply_translation([0.0, 0.0, -mesh.bounds[0][2]])
    return mesh


def process_scan_csv(
    csv_bytes: bytes,
    centre_distance: Optional[float] = None,
    turntable_top: float = 26.0,
) -> tuple[trimesh.Trimesh, dict]:
    """Process a Format A or Format B scan CSV into a watertight mesh + metadata."""
    text = csv_bytes.decode("utf-8-sig", errors="ignore")
    reader = csv.DictReader(io.StringIO(text))
    headers = {h.strip().lower() for h in (reader.fieldnames or [])}
    rows = [{k.strip().lower(): v for k, v in row.items()} for row in reader]

    if not rows:
        raise ValueError("CSV file has no data rows")

    problems = []

    # Detect format A vs B
    if {"layer", "angle_deg", "z_mm", "distance_mm"}.issubset(headers):
        fmt = "A (layer, angle_deg, z_mm, distance_mm)"
        if centre_distance is None or centre_distance <= 0:
            raise ValueError("Sensor to turntable centre distance (mm) is required for Format A")
        grid, z_vals, angles_rad = _parse_format_a(rows, centre_distance)
    elif {"x", "y", "z"}.issubset(headers):
        fmt = "B (x, y, z)"
        grid, z_vals, angles_rad = _parse_format_b(rows)
    else:
        raise ValueError(
            "Unsupported CSV format. Expected (layer, angle_deg, z_mm, distance_mm) or (x, y, z)."
        )

    # Step 1: Keep layers at or above turntable top (if any exist above it)
    above_bed = z_vals >= turntable_top
    if np.any(above_bed):
        grid = grid[above_bed]
        z_vals = z_vals[above_bed]

    # Step 2: Cut layers above the object (missing >= 50% or sudden jumping median radius)
    valid_layers = []
    prev_med = None
    cut_top_count = 0
    for li in range(len(z_vals)):
        row = grid[li]
        valid_frac = float(np.sum(~np.isnan(row))) / len(row)
        if valid_frac < 0.5:
            if valid_layers:
                cut_top_count = len(z_vals) - li
                break
            continue
        med_r = float(np.nanmedian(row))
        if prev_med is not None and abs(med_r - prev_med) > max(15.0, prev_med * 0.45):
            cut_top_count = len(z_vals) - li
            break
        valid_layers.append(li)
        prev_med = med_r

    if len(valid_layers) < 2:
        raise ValueError("Not enough valid layers found in scan CSV to build a 3D mesh")

    grid = grid[valid_layers]
    z_vals = z_vals[valid_layers]

    # Track missing readings ratio in valid object layers
    missing_ratio = float(np.isnan(grid).sum()) / grid.size
    if missing_ratio > 0.05:
        problems.append(
            f"{missing_ratio * 100:.1f}% of readings were missing; hollow parts, handles, or undercuts cannot be fully scanned."
        )
    if cut_top_count > 0:
        problems.append(
            f"Trimmed {cut_top_count} noisy/empty layer(s) above the object."
        )

    # Step 3: Per-layer interpolation, circular median filter (window 5), remove 1st harmonic
    cleaned = np.zeros_like(grid)
    large_jump_detected = False
    for li in range(len(z_vals)):
        filled = _fill_circular_nans(grid[li])
        med_filtered = _circular_median_filter(filled, window=5)
        centered = _remove_first_harmonic(med_filtered, angles_rad)
        if float(np.max(np.abs(np.diff(centered)))) > 12.0:
            large_jump_detected = True
        cleaned[li] = centered

    if large_jump_detected:
        problems.append(
            "Sharp radius jumps detected (possible handle, hollow area, or undercut that cannot be fully scanned)."
        )

    # Step 4: Light smoothing across neighbouring layers (turntable vibration)
    smoothed = cleaned.copy()
    for li in range(1, len(z_vals) - 1):
        smoothed[li] = 0.25 * cleaned[li - 1] + 0.5 * cleaned[li] + 0.25 * cleaned[li + 1]

    # Step 5: Compute height = top valid z minus turntable top height
    top_z = float(z_vals[-1])
    measured_height = max(1.0, top_z - turntable_top) if top_z > turntable_top else max(1.0, float(z_vals[-1] - z_vals[0]))
    z_shifted = z_vals - float(z_vals[0])
    if float(z_shifted[-1]) > 0:
        z_shifted = z_shifted * (measured_height / float(z_shifted[-1]))

    # Step 6: Build watertight mesh
    mesh = _build_ring_mesh(smoothed, z_shifted, angles_rad)

    meta = {
        "format_detected": fmt,
        "layers_used": len(z_vals),
        "problems": problems,
    }
    return mesh, meta
