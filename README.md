# Scan2Print AI

University semester project that turns 2D engineering sketches, parametric shapes, or uploaded 3D models into print-ready G-code with printability checks, mesh repair, auto-orientation, material recommendation, and PKR cost estimation.

## Architecture

```
Browser (Next.js + Three.js Dark 3D UI)
   │
   ├── /api/auth/* & /api/history  ──► Neon PostgreSQL (users, history, drawing_usage)
   ├── /api/drawing/analyze        ──► Google Gemini Vision API (Zod-validated JSON)
   └── /api/generate, /api/repair,
       /api/check-model, /api/files ──► Python FastAPI Service (trimesh + PrusaSlicer CLI)
```

- **Frontend + API (`D:\scan2print\web`)**: Next.js (JavaScript), Three.js (Z-up STL preview + 3D moving background), Zod, `pg`, `bcryptjs`, `jose`.
- **Geometry & Slicing Service (`D:\scan2print\service`)**: Python 3.11 (`scan2print` conda env), FastAPI, `trimesh`, `numpy`, `manifold3d`, `networkx`, and PrusaSlicer CLI (`D:\Apps\PrusaSlicer\prusa-slicer-console.exe`).

## Key Features
1. **Authentication & History**: Sign Up, Sign In, Logout (JWT HTTP-only cookie), and per-user Print History with Preview, Download, and Delete.
2. **Generate & Slice**: Box, Cylinder, and Cone generation with bed validation (`220×220×250` mm), 6-way Auto-orientation (overhang, height, bed contact + heuristic strength note), rule-based Material Recommendation (`PLA`, `PETG`, `TPU`, `ABS`) + Manual Mode, and PKR filament + electricity cost calculation.
3. **Check My Model**: Upload `.stl`, `.obj`, or `.3mf` to check for holes, bad normals, multiple parts, oversize, undersize (`< 2` mm), overhangs, and small bed contact; **Auto-fix** fixable issues; auto-enable supports for overhangs; block G-code if unsafe.
4. **Mesh Repair**: Dedicated STL repair tool showing watertight status before and after.
5. **Drawing to G-code (`/drawing`)**: Upload JPG/PNG (max 4 MB, 20/day limit) → Gemini Vision extracts dimensions without guessing missing sizes → user edits & confirms → generates STL/G-code with 3D preview and saves to History.

## How to Run on Windows (PowerShell)

**Terminal 1 — Python FastAPI Service:**
```powershell
cd D:\scan2print\service
D:\anaconda\envs\scan2print\python.exe -m uvicorn main:app --port 8000
```

**Terminal 2 — Next.js Website:**
```powershell
cd D:\scan2print\web
npm.cmd run dev
```

Open `http://localhost:3000` in your browser.
