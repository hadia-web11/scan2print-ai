"use client";

import { useState } from "react";
import StlViewer from "../components/StlViewer";

export default function Home() {
  const [shape, setShape] = useState("box");
  const [length, setLength] = useState("20");
  const [width, setWidth] = useState("20");
  const [height, setHeight] = useState("20");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const payload = {
        shape,
        length: Number(length),
        width: shape === "box" ? Number(width) : null,
        height: Number(height),
      };

      // Call our Next.js API route (never the Python service directly)
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Generation failed");
      }
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="container">
      <h1>Scan2Print AI</h1>

      <div className="grid">
        {/* Left column: Input Form */}
        <section className="card">
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="shape">Shape</label>
              <select
                id="shape"
                value={shape}
                onChange={(e) => setShape(e.target.value)}
              >
                <option value="box">Box</option>
                <option value="cylinder">Cylinder</option>
                <option value="cone">Cone</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="length">
                {shape === "box" ? "Length (mm)" : "Diameter (mm)"}
              </label>
              <input
                id="length"
                type="number"
                step="any"
                min="0.1"
                max="220"
                value={length}
                onChange={(e) => setLength(e.target.value)}
                required
              />
            </div>

            {shape === "box" && (
              <div className="field">
                <label htmlFor="width">Width (mm)</label>
                <input
                  id="width"
                  type="number"
                  step="any"
                  min="0.1"
                  max="220"
                  value={width}
                  onChange={(e) => setWidth(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="height">Height (mm)</label>
              <input
                id="height"
                type="number"
                step="any"
                min="0.1"
                max="250"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                required
              />
            </div>

            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Generating & Slicing..." : "Generate & Slice"}
            </button>

            {error && <p className="error">{error}</p>}
          </form>
        </section>

        {/* Right column: 3D Preview, Stats & Downloads */}
        <section className="card">
          <StlViewer
            stlUrl={result ? `/api/files/${result.stl_file}` : null}
          />

          {result && (
            <>
              <div className="stats">
                <div className="stat-box">
                  <div className="stat-label">Dimensions (mm)</div>
                  <div className="stat-value">
                    {result.length} × {result.width} × {result.height}
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Volume</div>
                  <div className="stat-value">{result.volume_mm3} mm³</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Filament</div>
                  <div className="stat-value">
                    {result.filament_grams ?? "N/A"} g
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Print Time</div>
                  <div className="stat-value">{result.print_time ?? "N/A"}</div>
                </div>
              </div>

              <div className="actions">
                <a
                  className="btn"
                  href={`/api/files/${result.stl_file}`}
                  download={result.stl_file}
                >
                  Download STL
                </a>
                <a
                  className="btn btn-secondary"
                  href={`/api/files/${result.gcode_file}`}
                  download={result.gcode_file}
                >
                  Download G-code
                </a>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
