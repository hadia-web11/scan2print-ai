# Scan2Print AI - Geometry Service

FastAPI service that generates 3D meshes (`box`, `cylinder`, `cone`) with `trimesh`, slices them with PrusaSlicer CLI, and serves the resulting `.stl` and `.gcode` files.

## Prerequisites (Windows)
- Conda environment `scan2print` (Python 3.11)
- PrusaSlicer installed at `D:\Apps\PrusaSlicer\prusa-slicer-console.exe` (or set `PRUSA_PATH`)

## Setup & Run (PowerShell)

```powershell
conda activate scan2print
cd service
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

If PrusaSlicer is in a different location, set `PRUSA_PATH` before starting:

```powershell
$env:PRUSA_PATH = "C:\Path\To\prusa-slicer-console.exe"
uvicorn main:app --reload --port 8000
```

## Test `/generate` (20x20x20 box)

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8000/generate" -Method Post -ContentType "application/json" -Body '{"shape":"box","length":20,"width":20,"height":20}'
```

## Download a file

```powershell
Invoke-WebRequest -Uri "http://127.0.0.1:8000/files/<stl_or_gcode_filename>" -OutFile "model.stl"
```
