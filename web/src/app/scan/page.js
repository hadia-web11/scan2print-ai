"use client";

import { useEffect, useState } from "react";
import Logo from "../../components/Logo";
import StlViewer from "../../components/StlViewer";

export default function ScanPage() {
  const [user, setUser] = useState(undefined);
  const [file, setFile] = useState(null);
  const [centreDistance, setCentreDistance] = useState("120");
  const [turntableTop, setTurntableTop] = useState("26");
  const [realHeight, setRealHeight] = useState("");
  const [realDiameter, setRealDiameter] = useState("");
  const [material, setMaterial] = useState("PLA");
  const [pricePerKg, setPricePerKg] = useState("3500");
  const [printerWatts, setPrinterWatts] = useState("150");
  const [unitRate, setUnitRate] = useState("50");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setUser(d.user || null))
      .catch(() => setUser(null));
  }, []);

  async function handleScan(e) {
    e.preventDefault();
    setError("");
    setResult(null);
    if (!file) return setError("Choose a CSV scan file first");

    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (centreDistance) fd.append("centre_distance", centreDistance);
      fd.append("turntable_top", turntableTop || "26");
      if (realHeight) fd.append("real_height", realHeight);
      if (realDiameter) fd.append("real_diameter", realDiameter);
      fd.append("material", material);
      fd.append("price_per_kg", pricePerKg);
      fd.append("printer_watts", printerWatts);
      fd.append("unit_rate", unitRate);

      const res = await fetch("/api/scan", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Scan processing failed");
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (user === undefined) {
    return (
      <main className="container">
        <p>Loading...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="container">
        <p>
          Please <a href="/">log in</a> first, then return here.
        </p>
      </main>
    );
  }

  return (
    <main className="container">
      <header className="topbar">
        <Logo size={34} />
        <a className="btn btn-secondary" href="/">
          Back to Dashboard
        </a>
      </header>

      <div className="grid">
        <section className="card">
          <h2 style={{ fontSize: "1.15rem", marginBottom: "12px" }}>
            Scan Mode (CSV)
          </h2>
          <p style={{ fontSize: "0.85rem", color: "#94a3b8", marginBottom: "14px" }}>
            Upload Format A (<code>layer, angle_deg, z_mm, distance_mm</code>) or
            Format B (<code>x, y, z</code> in mm).
          </p>

          <form onSubmit={handleScan}>
            <div className="field">
              <label htmlFor="scanCsv">Scan CSV File</label>
              <input
                id="scanCsv"
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="centreDistance">
                Sensor to Turntable Centre Distance (mm, Format A)
              </label>
              <input
                id="centreDistance"
                type="number"
                step="any"
                min="1"
                value={centreDistance}
                onChange={(e) => setCentreDistance(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="turntableTop">Turntable Top Height (mm)</label>
              <input
                id="turntableTop"
                type="number"
                step="any"
                min="0"
                value={turntableTop}
                onChange={(e) => setTurntableTop(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="realHeight">Real Height (mm, optional)</label>
              <input
                id="realHeight"
                type="number"
                step="any"
                min="0.1"
                placeholder="e.g. 60"
                value={realHeight}
                onChange={(e) => setRealHeight(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="realDiameter">Real Diameter (mm, optional)</label>
              <input
                id="realDiameter"
                type="number"
                step="any"
                min="0.1"
                placeholder="e.g. 50"
                value={realDiameter}
                onChange={(e) => setRealDiameter(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="scanMaterial">Material</label>
              <select
                id="scanMaterial"
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
              >
                <option value="PLA">PLA</option>
                <option value="PETG">PETG</option>
                <option value="TPU">TPU</option>
                <option value="ABS">ABS</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="scanPrice">Filament Price (PKR / kg)</label>
              <input
                id="scanPrice"
                type="number"
                step="any"
                min="0"
                value={pricePerKg}
                onChange={(e) => setPricePerKg(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="scanWatts">Printer Power (Watts)</label>
              <input
                id="scanWatts"
                type="number"
                step="any"
                min="0"
                value={printerWatts}
                onChange={(e) => setPrinterWatts(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="scanRate">Electricity Rate (PKR / kWh)</label>
              <input
                id="scanRate"
                type="number"
                step="any"
                min="0"
                value={unitRate}
                onChange={(e) => setUnitRate(e.target.value)}
              />
            </div>

            <button className="btn" type="submit" disabled={busy}>
              {busy ? "Reconstructing & Slicing..." : "Reconstruct & Slice"}
            </button>

            {error && <p className="error">{error}</p>}
          </form>
        </section>

        <section className="card">
          <StlViewer stlUrl={result ? `/api/files/${result.stl_file}` : null} />

          {result && (
            <>
              <p
                style={{
                  marginTop: "12px",
                  color: "#fbbf24",
                  fontSize: "0.9rem",
                  fontWeight: 600,
                }}
              >
                Note: {result.accuracy_note} — Format: {result.format_detected} (
                {result.layers_used} layers)
              </p>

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

              {result.error_pct && (
                <div
                  style={{
                    marginTop: "12px",
                    padding: "10px",
                    borderRadius: "8px",
                    background: "rgba(56, 189, 248, 0.12)",
                    border: "1px solid rgba(56, 189, 248, 0.35)",
                    fontSize: "0.9rem",
                  }}
                >
                  <strong>Measurement Error vs Real Size:</strong>
                  {result.error_pct.height_pct != null && (
                    <span style={{ marginLeft: "10px" }}>
                      Height error: {result.error_pct.height_pct}%
                    </span>
                  )}
                  {result.error_pct.diameter_pct != null && (
                    <span style={{ marginLeft: "10px" }}>
                      Diameter error: {result.error_pct.diameter_pct}%
                    </span>
                  )}
                </div>
              )}

              {result.problems?.length > 0 && (
                <div
                  style={{
                    marginTop: "12px",
                    padding: "10px",
                    borderRadius: "8px",
                    background: "rgba(120, 53, 15, 0.35)",
                    border: "1px solid rgba(251, 191, 36, 0.45)",
                    fontSize: "0.875rem",
                  }}
                >
                  <strong>Scan Notes / Problems:</strong>
                  <ul style={{ marginLeft: "18px", marginTop: "4px" }}>
                    {result.problems.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}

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
              <p style={{ marginTop: "8px", fontSize: "0.82rem", color: "#94a3b8" }}>
                Saved to your Print History.
              </p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
