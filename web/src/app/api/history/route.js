import { NextResponse } from "next/server";
import pool, { initDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ detail: "Unauthorized" }, { status: 401 });
    }
    await initDb();
    const result = await pool.query(
      `SELECT id, shape, length, width, height, material, filament_grams, print_time, total_cost_pkr, stl_file, gcode_file, created_at
       FROM history
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [user.id]
    );
    return NextResponse.json({ items: result.rows });
  } catch (err) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ detail: "Unauthorized" }, { status: 401 });
    }
    await initDb();
    const body = await request.json();
    const result = await pool.query(
      `INSERT INTO history (user_id, shape, length, width, height, material, filament_grams, print_time, total_cost_pkr, stl_file, gcode_file)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id, shape, length, width, height, material, filament_grams, print_time, total_cost_pkr, stl_file, gcode_file, created_at`,
      [
        user.id,
        body.shape || "model",
        body.length,
        body.width,
        body.height,
        body.material || "PLA",
        body.filament_grams ?? null,
        body.print_time ?? null,
        body.total_cost_pkr ?? null,
        body.stl_file,
        body.gcode_file,
      ]
    );
    return NextResponse.json({ item: result.rows[0] }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ detail: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ detail: "Missing history id" }, { status: 400 });
    }
    await initDb();
    await pool.query("DELETE FROM history WHERE id = $1 AND user_id = $2", [
      id,
      user.id,
    ]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
