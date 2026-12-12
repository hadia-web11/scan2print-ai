"use client";

import { useState } from "react";
import StlViewer from "../components/StlViewer";

export default function Home() {
  // Generator form state
  const [shape, setShape] = useState("box");
  const [length, setLength] = useState("20");
  const [width, setWidth] = useState("20");
  const [height, setHeight] = useState("20");
  const [autoOrient, setAutoOrient] = useState(false);

  // Material selection (goal-based or manual)
  const [materialGoal, setMaterialGoal] = useState("cheap");
  const [manualMaterial, setManualMaterial] = useState("PLA");

  // Cost settings (PKR)
  const [pricePerKg, setPricePerKg] = useState("3500");
  const [printerWatts, setPrinterWatts] = useState("150");
  const [unitRate, setUnitRate] = useState("50");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  // Mesh repair state
  const [repairFile, setRepairFile] = useState(null);
  const [repairLoading, setRepairLoading] = useState(false);
  const [repairError, setRepairError] = useState("");
  const [repairResult, setRepairResult] = useState(null);

  // Check My Model state
  const [checkFile, setCheckFile] = useState(null);
  const [checkLoading, setCheckLoading] = useState(false);
  const [checkError, setCheckError] = useState("");
  const [checkReport, setCheckReport] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setCheckReport(null);
    setRepairResult(null);

    try {
      const payload = {
        shape,
        length: Number(length),
        width: shape === "box" ? Number(width) : null,
        height: Number(height),
        auto_orient: autoOrient,
        material_goal: materialGoal === "manual" ? null : materialGoal,
        material: materialGoal === "manual" ? manualMaterial : null,
        price_per_kg: Number(pricePerKg),
        printer_watts: Number(printerWatts),
        unit_rate: Number(unitRate),
      };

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

  async function handleRepair(e) {
    e.preventDefault();
    if (!repairFile) return;
    setRepairLoading(true);
    setRepairError("");
    setCheckReport(null);

    try {
      const formData = new FormData();
      formData.append("file", repairFile);

      const res = await fetch("/api/repair", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Mesh repair failed");
      }
      setRepairResult(data);
    } catch (err) {
      setRepairError(err.message);
    } finally {
      setRepairLoading(false);
    }
  }

  async function handleCheckModel(e) {
    e.preventDefault();
    if (!checkFile) return;
    setCheckLoading(true);
    setCheckError("");
    setResult(null);
    setRepairResult(null);

    try {
      const formData = new FormData();
      formData.append("file", checkFile);

      const res = await fetch("/api/check-model", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Model check failed");
      }
      setCheckReport(data);
    } catch (err) {
      setCheckError(err.message);
    } finally {
      setCheckLoading(false);
    }
  }

  async function handleAutoFix() {
    if (!checkReport) return;
    setCheckLoading(true);
    setCheckError("");

    try {
      const res = await fetch("/api/auto-fix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model_file: checkReport.model_file }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Auto-fix failed");
      }
      setCheckReport(data);
    } catch (err) {
      setCheckError(err.message);
    } finally {
      setCheckLoading(false);
    }
  }

  async function handleSliceChecked() {
    if (!checkReport || !checkReport.can_generate_gcode) return;
    setCheckLoading(true);
    setCheckError("");

    try {
      const payload = {
        model_file: checkReport.model_file,
        auto_orient: autoOrient,
        material_goal: materialGoal === "manual" ? null : materialGoal,
        material: materialGoal === "manual" ? manualMaterial : null,
        price_per_kg: Number(pricePerKg),
        printer_watts: Number(printerWatts),
        unit_rate: Number(unitRate),
      };

      const res = await fetch("/api/slice-model", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Slicing failed");
      }
      setResult(data);
    } catch (err) {
      setCheckError(err.message);
    } finally {
      setCheckLoading(false);
    }
  }

  const previewUrl = repairResult
    ? `/api/files/${repairResult.repaired_file}`
    : checkReport
      ? `/api/files/${checkReport.model_file}`
      : result
        ? `/api/files/${result.stl_file}`
        : null;

  return (
    <main className="container">
      <h1>Scan2Print AI</h1>

      <div className="grid">
        {/* Left column: Input Forms */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <section className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "12px" }}>
              Generate & Slice
            </h2>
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

              <div className="field">
                <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <input
                    type="checkbox"
                    style={{ width: "auto" }}
                    checked={autoOrient}
                    onChange={(e) => setAutoOrient(e.target.checked)}
                  />
                  Auto-orient (test 6 orientations)
                </label>
              </div>

              <div className="field">
                <label htmlFor="materialGoal">Material Goal</label>
                <select
                  id="materialGoal"
                  value={materialGoal}
                  onChange={(e) => setMaterialGoal(e.target.value)}
                >
                  <option value="cheap">Cheap (PLA)</option>
                  <option value="strong">Strong (PETG)</option>
                  <option value="flexible">Flexible (TPU)</option>
                  <option value="heat_resistant">Heat Resistant (ABS)</option>
                  <option value="manual">Manual Mode</option>
                </select>
              </div>

              {materialGoal === "manual" && (
                <div className="field">
                  <label htmlFor="manualMaterial">Material</label>
                  <select
                    id="manualMaterial"
                    value={manualMaterial}
                    onChange={(e) => setManualMaterial(e.target.value)}
                  >
                    <option value="PLA">PLA</option>
                    <option value="PETG">PETG</option>
                    <option value="TPU">TPU</option>
                    <option value="ABS">ABS</option>
                  </select>
                </div>
              )}

              <div className="field">
                <label htmlFor="pricePerKg">Filament Price (PKR / kg)</label>
                <input
                  id="pricePerKg"
                  type="number"
                  step="any"
                  min="0"
                  value={pricePerKg}
                  onChange={(e) => setPricePerKg(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="printerWatts">Printer Power (Watts)</label>
                <input
                  id="printerWatts"
                  type="number"
                  step="any"
                  min="0"
                  value={printerWatts}
                  onChange={(e) => setPrinterWatts(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="unitRate">Electricity Rate (PKR / kWh)</label>
                <input
                  id="unitRate"
                  type="number"
                  step="any"
                  min="0"
                  value={unitRate}
                  onChange={(e) => setUnitRate(e.target.value)}
                  required
                />
              </div>

              <button className="btn" type="submit" disabled={loading}>
                {loading ? "Generating & Slicing..." : "Generate & Slice"}
              </button>

              {error && <p className="error">{error}</p>}
            </form>
          </section>

          <section className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "12px" }}>
              Check My Model (STL / OBJ / 3MF)
            </h2>
            <form onSubmit={handleCheckModel}>
              <div className="field">
                <label htmlFor="checkUpload">Upload Model (mm)</label>
                <input
                  id="checkUpload"
                  type="file"
                  accept=".stl,.obj,.3mf"
                  onChange={(e) => setCheckFile(e.target.files?.[0] || null)}
                  required
                />
              </div>
              <button
                className="btn"
                type="submit"
                disabled={checkLoading || !checkFile}
              >
                {checkLoading ? "Checking..." : "Check My Model"}
              </button>
              {checkError && <p className="error">{checkError}</p>}
            </form>
          </section>

          <section className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "12px" }}>
              Mesh Repair (STL)
            </h2>
            <form onSubmit={handleRepair}>
              <div className="field">
                <label htmlFor="stlUpload">Upload Broken STL</label>
                <input
                  id="stlUpload"
                  type="file"
                  accept=".stl"
                  onChange={(e) => setRepairFile(e.target.files?.[0] || null)}
                  required
                />
              </div>
              <button
                className="btn btn-secondary"
                type="submit"
                disabled={repairLoading || !repairFile}
              >
                {repairLoading ? "Repairing..." : "Repair Mesh"}
              </button>
              {repairError && <p className="error">{repairError}</p>}
            </form>

            {repairResult && (
              <div style={{ marginTop: "12px", fontSize: "0.9rem" }}>
                <p>
                  <strong>Watertight Before:</strong>{" "}
                  {repairResult.watertight_before ? "Yes" : "No"}
                </p>
                <p>
                  <strong>Watertight After:</strong>{" "}
                  {repairResult.watertight_after ? "Yes" : "No"}
                </p>
                <div className="actions">
                  <a
                    className="btn"
                    href={`/api/files/${repairResult.repaired_file}`}
                    download={repairResult.repaired_file}
                  >
                    Download Repaired STL
                  </a>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right column: 3D Preview, Check Report, Stats & Downloads */}
        <section className="card">
          <StlViewer stlUrl={previewUrl} />

          {checkReport && (
            <div style={{ marginTop: "14px" }}>
              <h2 style={{ fontSize: "1.05rem", marginBottom: "8px" }}>
                Model Inspection Report
              </h2>
              <div className="stats">
                <div className="stat-box">
                  <div className="stat-label">Dimensions (mm)</div>
                  <div className="stat-value">
                    {checkReport.length} × {checkReport.width} ×{" "}
                    {checkReport.height}
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Volume</div>
                  <div className="stat-value">
                    {checkReport.volume_reliable
                      ? `${checkReport.volume_mm3} mm³`
                      : "Unreliable (open mesh)"}
                  </div>
                </div>
              </div>

              {checkReport.problems.length === 0 ? (
                <p style={{ marginTop: "10px", color: "#15803d", fontWeight: 600 }}>
                  No problems found. Ready to generate G-code!
                </p>
              ) : (
                <div style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
                  {checkReport.problems.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        padding: "10px",
                        borderRadius: "6px",
                        border: "1px solid",
                        borderColor: p.severity === "error" ? "#fca5a5" : "#fcd34d",
                        background: p.severity === "error" ? "#fef2f2" : "#fffbeb",
                        fontSize: "0.875rem",
                      }}
                    >
                      <strong>{p.title}</strong>
                      <p style={{ marginTop: "2px" }}>{p.explanation}</p>
                      <p style={{ marginTop: "2px", color: "#475569" }}>
                        <em>Fix:</em> {p.suggested_fix}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <div className="actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={handleAutoFix}
                  disabled={checkLoading}
                >
                  Auto-fix
                </button>
                <button
                  className="btn"
                  type="button"
                  onClick={handleSliceChecked}
                  disabled={checkLoading || !checkReport.can_generate_gcode}
                >
                  Generate G-code
                </button>
              </div>
              {!checkReport.can_generate_gcode && (
                <p className="error">
                  G-code blocked: mesh must be watertight and fit within 220×220×250 mm.
                </p>
              )}
            </div>
          )}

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
                  <div className="stat-label">Filament ({result.material})</div>
                  <div className="stat-value">
                    {result.filament_grams ?? "N/A"} g
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Print Time</div>
                  <div className="stat-value">{result.print_time ?? "N/A"}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Filament Cost</div>
                  <div className="stat-value">
                    PKR {result.cost_pkr?.filament ?? 0}
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Electricity + Total</div>
                  <div className="stat-value">
                    PKR {result.cost_pkr?.electricity ?? 0} / PKR{" "}
                    {result.cost_pkr?.total ?? 0}
                  </div>
                </div>
              </div>

              <div style={{ marginTop: "12px", fontSize: "0.9rem" }}>
                <p>
                  <strong>Material:</strong> {result.material_reason}
                </p>
                {result.supports_enabled && (
                  <p style={{ marginTop: "4px", color: "#b45309" }}>
                    <strong>Supports:</strong> Enabled due to overhangs.
                  </p>
                )}
                {result.orientation && (
                  <>
                    <p style={{ marginTop: "6px" }}>
                      <strong>Orientation:</strong> {result.orientation.reason}
                    </p>
                    <p style={{ marginTop: "4px", color: "#475569" }}>
                      {result.orientation.strength_estimate}
                    </p>
                  </>
                )}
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
