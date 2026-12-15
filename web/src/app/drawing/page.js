"use client";
import { useEffect, useState } from "react";
import Logo from "../../components/Logo";
import StlViewer from "../../components/StlViewer";

export default function DrawingPage() {
  const [user, setUser] = useState(undefined);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null);
  const [problems, setProblems] = useState([]);
  const [remaining, setRemaining] = useState(null);
  const [out, setOut] = useState(null);
  const [gcode, setGcode] = useState("");

  useEffect(() => {
    fetch("/api/auth/me").then((r) => r.json()).then((d) => setUser(d.user || null)).catch(() => setUser(null));
  }, []);

  async function analyze(e) {
    e.preventDefault();
    setError(""); setOut(null); setGcode(""); setForm(null);
    if (!file) return setError("Choose a JPG or PNG first");
    if (file.size > 4 * 1024 * 1024) return setError("Image is larger than 4 MB");
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("image", file);
      const res = await fetch("/api/drawing/analyze", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Analysis failed");
      const r = data.result;
      setForm({ shape: r.shape || "box", length: r.length ?? "", width: r.width ?? "", height: r.height ?? "", material: r.material || "PLA" });
      setProblems(r.problems); setRemaining(data.remaining);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function confirmGenerate() {
    setError(""); setBusy(true);
    try {
      const res = await fetch("/api/drawing/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shape: form.shape, material: form.material,
          length: Number(form.length),
          height: form.shape === "sphere" ? Number(form.length) : Number(form.height),
          width: form.shape === "box" ? Number(form.width) : form.shape === "sphere" ? Number(form.length) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Generation failed");
      setOut(data.info); setGcode(data.gcode);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([gcode], { type: "text/plain" }));
    a.download = out?.gcode_file || "model.gcode"; a.click();
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  if (user === undefined) return <main className="container"><p>Loading...</p></main>;
  if (!user) return <main className="container"><p>Please <a href="/">log in</a> first, then return here.</p></main>;

  return (
    <main className="container">
      <header className="topbar">
        <Logo size={34} />
        <a className="btn btn-secondary" href="/">
          Back to Dashboard
        </a>
      </header>
      <section className="card" style={{ marginBottom: "16px" }}>
        <h2>Drawing to G-code</h2>
        <form onSubmit={analyze}>
          <input type="file" accept="image/jpeg,image/png" onChange={(e) => setFile(e.target.files[0] || null)} />
          <button className="btn" type="submit" disabled={busy}>{busy && !form ? "Reading..." : "Read drawing"}</button>
        </form>
        {remaining !== null && <p>Readings left today: {remaining}</p>}
        {error && <p className="error">{error}</p>}
      </section>

      {form && (
        <section className="card">
          <h2>Check and edit values</h2>
          {problems.length > 0 && (
            <div className="error"><b>Problems:</b><ul>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul></div>
          )}
          <div className="field"><label>Shape</label>
            <select value={form.shape} onChange={set("shape")}><option value="box">Box</option><option value="cylinder">Cylinder</option><option value="cone">Cone</option><option value="sphere">Sphere</option></select></div>
          <div className="field"><label>{form.shape === "box" ? "Length (mm)" : "Diameter (mm)"}</label>
            <input type="number" step="any" min="0.1" max="220" value={form.length} onChange={set("length")} /></div>
          {form.shape === "box" && <div className="field"><label>Width (mm)</label>
            <input type="number" step="any" min="0.1" max="220" value={form.width} onChange={set("width")} /></div>}
          {form.shape !== "sphere" && <div className="field"><label>Height (mm)</label>
            <input type="number" step="any" min="0.1" max="250" value={form.height} onChange={set("height")} /></div>}
          <div className="field"><label>Material</label>
            <select value={form.material} onChange={set("material")}>{["PLA", "PETG", "TPU", "ABS"].map((m) => <option key={m}>{m}</option>)}</select></div>
          <button className="btn" onClick={confirmGenerate} disabled={busy}>{busy ? "Working..." : "Confirm and generate G-code"}</button>
        </section>
      )}

      {out && (
        <section className="card" style={{ marginTop: "16px" }}>
          <h2 style={{ marginBottom: "10px" }}>3D Preview & G-code (saved to History)</h2>
          {out.warning && (
            <p style={{ marginBottom: "10px", color: "#fbbf24", fontWeight: 600 }}>
              Warning: {out.warning}
            </p>
          )}
          <StlViewer stlUrl={`/api/files/${out.stl_file}`} />
          <div className="stats" style={{ marginBottom: "12px" }}>
            <div className="stat-box">
              <div className="stat-label">Material & Filament</div>
              <div className="stat-value">
                {out.material} — {out.filament_grams ?? "N/A"} g
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Print Time</div>
              <div className="stat-value">{out.print_time ?? "N/A"}</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Filament Cost</div>
              <div className="stat-value">PKR {out.cost_pkr?.filament ?? 0}</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Total Cost</div>
              <div className="stat-value">PKR {out.cost_pkr?.total ?? 0}</div>
            </div>
          </div>
          <textarea
            value={gcode}
            onChange={(e) => setGcode(e.target.value)}
            rows={14}
            spellCheck={false}
            style={{ width: "100%", fontFamily: "monospace", fontSize: "12px" }}
          />
          <div className="actions">
            <a className="btn" href={`/api/files/${out.stl_file}`} download={out.stl_file}>
              Download STL
            </a>
            <button className="btn btn-secondary" onClick={download}>
              Download .gcode
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
