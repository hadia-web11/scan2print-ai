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
      const parts = (r.parts || []).map((pt) => ({
        shape: pt.shape || "box",
        op: pt.op || "add",
        length: pt.length ?? "",
        width: pt.width ?? "",
        height: pt.height ?? "",
        x: pt.x ?? 0,
        y: pt.y ?? 0,
        z: pt.z ?? 0,
      }));
      setForm({ shape: r.shape || "box", length: r.length ?? "", width: r.width ?? "", height: r.height ?? "", material: r.material || "PLA", parts });
      setProblems(r.problems); setRemaining(data.remaining);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function confirmGenerate() {
    setError(""); setBusy(true);
    try {
      const hasParts = form.parts && form.parts.length > 0;
      const payload = hasParts
        ? {
            material: form.material,
            parts: form.parts.map((pt) => ({
              shape: pt.shape,
              op: pt.op,
              length: Number(pt.length),
              width: pt.shape === "box" ? Number(pt.width) : pt.shape === "sphere" ? Number(pt.length) : null,
              height: pt.shape === "sphere" ? Number(pt.length) : Number(pt.height),
              x: Number(pt.x) || 0,
              y: Number(pt.y) || 0,
              z: Number(pt.z) || 0,
            })),
          }
        : {
            shape: form.shape,
            material: form.material,
            length: Number(form.length),
            height: form.shape === "sphere" ? Number(form.length) : Number(form.height),
            width: form.shape === "box" ? Number(form.width) : form.shape === "sphere" ? Number(form.length) : null,
          };
      const res = await fetch("/api/drawing/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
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
          {form.parts && form.parts.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "12px" }}>
              <p style={{ fontSize: "0.85rem", color: "#94a3b8" }}>
                Complex 3D Drawing ({form.parts.length} parts — CSG union/subtract):
              </p>
              {form.parts.map((pt, idx) => (
                <div key={idx} className="stat-box" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(90px, 1fr))", gap: "8px", alignItems: "end" }}>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>Op</label>
                    <select value={pt.op} onChange={(e) => {
                      const next = [...form.parts]; next[idx] = { ...pt, op: e.target.value }; setForm({ ...form, parts: next });
                    }}><option value="add">Add</option><option value="subtract">Cut</option></select>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>Shape</label>
                    <select value={pt.shape} onChange={(e) => {
                      const next = [...form.parts]; next[idx] = { ...pt, shape: e.target.value }; setForm({ ...form, parts: next });
                    }}><option value="box">Box</option><option value="cylinder">Cyl</option><option value="cone">Cone</option><option value="sphere">Sphere</option></select>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}><label>L / D</label>
                    <input type="number" step="any" value={pt.length} onChange={(e) => {
                      const next = [...form.parts]; next[idx] = { ...pt, length: e.target.value }; setForm({ ...form, parts: next });
                    }} /></div>
                  {pt.shape === "box" && <div className="field" style={{ marginBottom: 0 }}><label>W</label>
                    <input type="number" step="any" value={pt.width} onChange={(e) => {
                      const next = [...form.parts]; next[idx] = { ...pt, width: e.target.value }; setForm({ ...form, parts: next });
                    }} /></div>}
                  {pt.shape !== "sphere" && <div className="field" style={{ marginBottom: 0 }}><label>H</label>
                    <input type="number" step="any" value={pt.height} onChange={(e) => {
                      const next = [...form.parts]; next[idx] = { ...pt, height: e.target.value }; setForm({ ...form, parts: next });
                    }} /></div>}
                  <div className="field" style={{ marginBottom: 0 }}><label>X, Y, Z</label>
                    <div style={{ display: "flex", gap: "4px" }}>
                      {["x", "y", "z"].map((ax) => (
                        <input key={ax} type="number" step="any" value={pt[ax]} onChange={(e) => {
                          const next = [...form.parts]; next[idx] = { ...pt, [ax]: e.target.value }; setForm({ ...form, parts: next });
                        }} />
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="field"><label>Shape</label>
                <select value={form.shape} onChange={set("shape")}><option value="box">Box</option><option value="cylinder">Cylinder</option><option value="cone">Cone</option><option value="sphere">Sphere</option></select></div>
              <div className="field"><label>{form.shape === "box" ? "Length (mm)" : "Diameter (mm)"}</label>
                <input type="number" step="any" min="0.1" max="220" value={form.length} onChange={set("length")} /></div>
              {form.shape === "box" && <div className="field"><label>Width (mm)</label>
                <input type="number" step="any" min="0.1" max="220" value={form.width} onChange={set("width")} /></div>}
              {form.shape !== "sphere" && <div className="field"><label>Height (mm)</label>
                <input type="number" step="any" min="0.1" max="250" value={form.height} onChange={set("height")} /></div>}
            </>
          )}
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
