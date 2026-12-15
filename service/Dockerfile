FROM python:3.11-slim

# Install PrusaSlicer CLI and minimal system libraries for trimesh/manifold3d
RUN apt-get update && apt-get install -y --no-install-recommends \
    prusa-slicer \
    libgl1 \
    libglib2.0-0 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy service source code
COPY main.py scan_csv.py ./

# Point the service to the Linux PrusaSlicer binary
ENV PRUSA_PATH=/usr/bin/prusa-slicer

EXPOSE 8000

# Render/Railway injects $PORT; default to 8000 locally
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
