# Scan2Print AI

**AI-Powered 2D Sketch and 3D Model to 3D Printing G-code Generator**

Scan2Print AI is a university semester project that transforms 2D engineering sketches, parametric shapes, and uploaded 3D models into print-ready G-code. It combines AI-assisted drawing interpretation with 3D geometry processing, mesh repair, printability analysis, automatic orientation, material recommendations, and cost estimation.

## 1. Project Overview

The goal of Scan2Print AI is to simplify the 3D printing preparation process by combining drawing interpretation, model validation, geometry processing, and slicing into one web-based platform.

## 2. Key Features

### Authentication and Print History
- User registration and login.
- JWT-based authentication using HTTP-only cookies.
- Individual print history.
- Preview, download, and delete previous jobs.

### 3D Model Generation
- Generate Box, Cylinder, Cone, and Sphere models (Sphere automatically enables supports and a brim).
- Validate dimensions against a 220 × 220 × 250 mm print bed.
- Automatic six-way model orientation.
- Material recommendations: PLA, PETG, TPU, and ABS.
- Manual material selection.
- Filament and electricity cost estimation in PKR.

### Model Printability Checker
- Upload STL, OBJ, and 3MF files.
- Detect holes, bad normals, multiple components, and dimensional problems.
- Detect overhangs and insufficient bed contact.
- Automatically repair supported mesh issues.
- Enable supports where required.
- Prevent G-code generation for unsafe models.

### Mesh Repair
- Dedicated STL repair functionality.
- Watertight mesh validation before and after repair.

### Drawing to G-code
- Upload JPG and PNG engineering drawings (simple primitives or multi-part CSG objects with holes).
- Gemini Vision extracts dimensions from drawings.
- Missing dimensions are not guessed.
- Users can review and confirm extracted measurements.
- Generate STL and G-code.
- Preview the resulting 3D model.
- Save generated projects to print history.
- Upload limit: 4 MB.
- Usage limit: 20 drawings per day.

### Scan Mode (CSV)
- Upload turntable scan CSVs in Format A (`layer, angle_deg, z_mm, distance_mm`) or Format B (`x, y, z`).
- Clean sensor noise with circular median filtering, first-harmonic centering, and neighbor-layer smoothing.
- Reconstruct watertight STL meshes, slice to G-code, and report optional error percentages against real dimensions.

## 3. System Architecture

```text
Browser (Next.js + Three.js)
          |
          |
    Next.js API Routes
          |
    +-----+----------------+
    |                      |
Authentication         Drawing Analysis
History                Gemini Vision API
    |                      |
    v                      v
Neon PostgreSQL       Structured JSON
                           |
                           v
                   Geometry Processing
                           |
                           v
                    Python FastAPI
                           |
                    +------+------+
                    |             |
                 Trimesh      PrusaSlicer
                    |             |
                    +------+------+
                           |
                           v
                      G-code Output
```

## 4. Technology Stack

| Component | Technology |
|---|---|
| Frontend | Next.js, JavaScript |
| 3D Visualization | Three.js |
| Backend | Python, FastAPI |
| AI Vision | Google Gemini Vision API |
| Database | Neon PostgreSQL |
| Authentication | JWT, jose, bcryptjs |
| Validation | Zod |
| Geometry Processing | Trimesh |
| Numerical Processing | NumPy |
| Mesh Processing | manifold3d, networkx |
| Slicing | PrusaSlicer CLI |

## 5. Project Structure

```text
scan2print/
│
├── web/
│   └── Next.js application
│       ├── src/
│       │   └── app/
│       └── package.json
│
└── service/
    ├── main.py
    └── Python FastAPI service
```

## 6. Installation and Setup

### Requirements

- Windows 10 or later
- Node.js and npm
- Python 3.11
- Anaconda or compatible Python environment
- PrusaSlicer
- Google Gemini API key
- Neon PostgreSQL database

### Step 1: Start the Python Service

Open PowerShell:

```powershell
cd D:\scan2print\service

D:\anaconda\envs\scan2print\python.exe -m uvicorn main:app --port 8000
```

### Step 2: Start the Next.js Application

Open a second PowerShell terminal:

```powershell
cd D:\scan2print\web

npm.cmd run dev
```

### Step 3: Open the Application

Visit:

```text
http://localhost:3000
```

### Step 4: Configure Environment Variables

Create the required environment configuration files using the project's `.env.example` files.

Configure the actual database, authentication, AI API, and backend service settings required by the application.

**Important:** Never commit actual API keys, database passwords, JWT secrets, or other credentials to GitHub.

## 7. Deployment

- **Frontend (Vercel):** https://scan2print-ai.vercel.app
- **Backend (SnapDeploy):** https://scan2print-ai-d00c8.containers.snapdeploy.app/docs

The application uses a separately hosted Python processing service and a Next.js frontend/API deployment.

## 8. Testing

The following functionality should be tested before final submission:

- User registration, login, and logout.
- Parametric 3D model generation (Box, Cylinder, Cone, Sphere).
- Turntable CSV Scan Mode reconstruction.
- STL, OBJ, and 3MF upload.
- Model validation and repair.
- Drawing analysis through Gemini Vision.
- G-code generation and download.
- Print history and file management.
- Backend availability and error handling.

## 9. Known Limitations

- Drawing interpretation depends on the availability of the external Gemini Vision API.
- Backend processing requires the Python service to be available.
- Model generation is subject to printer-bed and printability constraints.
- Drawing uploads are subject to file-size and daily usage limits.

## 10. Future Improvements

- Support for additional engineering drawing formats.
- Improved AI-assisted dimension recognition.
- Additional printer profiles.
- More advanced printability analysis.
- Improved material and cost recommendations.

## 11. Academic Project

**Name:** Hadia Imran
**SAP:** 70177704 
**Course:** Intro to AI  
**Project:** Scan2Print AI  
**Type:** University Semester Project  
**Category:** Artificial Intelligence, Engineering, and Additive Manufacturing






