import { NextResponse } from "next/server";
import { z } from "zod";
import pool, { initDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

const PY = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";

const partConfirm = z.object({
  shape: z.enum(["box", "cylinder", "cone", "sphere"]),
  op: z.enum(["add", "subtract"]).default("add"),
  length: z.number().positive().max(250),
  width: z.number().positive().max(250).nullable().optional(),
  height: z.number().positive().max(250).nullable().optional(),
  x: z.number().default(0),
  y: z.number().default(0),
  z: z.number().default(0),
});

const confirmed = z.object({
  shape: z.enum(["box", "cylinder", "cone", "sphere"]).optional(),
  length: z.number().positive().max(250).optional(),
  width: z.number().positive().max(250).nullable().optional(),
  height: z.number().positive().max(250).nullable().optional(),
  material: z.enum(["PLA", "PETG", "TPU", "ABS"]),
  parts: z.array(partConfirm).optional(),
});

// Runs only after the user confirmed the (edited) values. Supports single shape or composite parts.
export async function POST(request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ detail: "Please log in" }, { status: 401 });
  try {
    const p = confirmed.safeParse(await request.json());
    if (!p.success) return NextResponse.json({ detail: p.error.issues.map((i) => i.message).join("; ") }, { status: 400 });
    const d = p.data;

    const isComposite = Array.isArray(d.parts) && d.parts.length > 0;
    const endpoint = isComposite ? `${PY}/generate-composite` : `${PY}/generate`;
    const payload = isComposite
      ? {
          parts: d.parts.map((pt) => ({
            shape: pt.shape,
            op: pt.op,
            length: pt.length,
            width: pt.shape === "box" ? pt.width : pt.shape === "sphere" ? pt.length : null,
            height: pt.shape === "sphere" ? pt.length : pt.height,
            x: pt.x ?? 0,
            y: pt.y ?? 0,
            z: pt.z ?? 0,
          })),
          material: d.material,
        }
      : {
          shape: d.shape,
          length: d.length,
          width: d.shape === "box" ? d.width : d.shape === "sphere" ? d.length : null,
          height: d.shape === "sphere" ? d.length : d.height,
          material: d.material,
        };

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const g = await res.json();
    if (!res.ok) return NextResponse.json({ detail: g.detail || "Generation failed" }, { status: res.status });

    const f = await fetch(`${PY}/files/${encodeURIComponent(g.gcode_file)}`);
    const gcode = f.ok ? await f.text() : "";

    await initDb();
    await pool.query(
      `INSERT INTO history (user_id, shape, length, width, height, material, filament_grams, print_time, total_cost_pkr, stl_file, gcode_file)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [user.id, isComposite ? "composite" : d.shape, g.length ?? d.length, g.width ?? d.width ?? d.length, g.height ?? d.height, g.material ?? d.material,
       g.filament_grams ?? null, g.print_time ?? null, g.cost_pkr?.total ?? null, g.stl_file, g.gcode_file]
    );
    return NextResponse.json({ info: g, gcode });
  } catch (err) {
    return NextResponse.json({ detail: "Failed to reach geometry service" }, { status: 502 });
  }
}
