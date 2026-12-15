import { NextResponse } from "next/server";
import { z } from "zod";
import pool, { initDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

const PY = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";

const confirmed = z.object({
  shape: z.enum(["box", "cylinder", "cone", "sphere"]),
  length: z.number().positive().max(250),
  width: z.number().positive().max(250).nullable().optional(),
  height: z.number().positive().max(250).nullable().optional(),
  material: z.enum(["PLA", "PETG", "TPU", "ABS"]),
})
  .refine((d) => d.shape !== "box" || d.width, { message: "Width is required for a box" })
  .refine((d) => d.shape === "sphere" || d.height, { message: "Height is required" });

// Runs only after the user confirmed the (edited) values. Uses the existing Python /generate and history table.
export async function POST(request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ detail: "Please log in" }, { status: 401 });
  try {
    const p = confirmed.safeParse(await request.json());
    if (!p.success) return NextResponse.json({ detail: p.error.issues.map((i) => i.message).join("; ") }, { status: 400 });
    const d = p.data;
    const res = await fetch(`${PY}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shape: d.shape,
        length: d.length,
        width: d.shape === "box" ? d.width : d.shape === "sphere" ? d.length : null,
        height: d.shape === "sphere" ? d.length : d.height,
        material: d.material,
      }),
    });
    const g = await res.json();
    if (!res.ok) return NextResponse.json({ detail: g.detail || "Generation failed" }, { status: res.status });

    const f = await fetch(`${PY}/files/${encodeURIComponent(g.gcode_file)}`);
    const gcode = f.ok ? await f.text() : "";

    await initDb();
    await pool.query(
      `INSERT INTO history (user_id, shape, length, width, height, material, filament_grams, print_time, total_cost_pkr, stl_file, gcode_file)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [user.id, d.shape, g.length ?? d.length, g.width ?? d.width ?? d.length, g.height ?? d.height, g.material ?? d.material,
       g.filament_grams ?? null, g.print_time ?? null, g.cost_pkr?.total ?? null, g.stl_file, g.gcode_file]
    );
    return NextResponse.json({ info: g, gcode });
  } catch (err) {
    return NextResponse.json({ detail: "Failed to reach geometry service" }, { status: 502 });
  }
}
