import { NextResponse } from "next/server";
import pool, { initDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ detail: "Please log in" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const res = await fetch(`${PYTHON_SERVICE_URL}/scan`, {
      method: "POST",
      body: formData,
    });

    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    // Save scanned print to History
    await initDb();
    await pool.query(
      `INSERT INTO history (user_id, shape, length, width, height, material, filament_grams, print_time, total_cost_pkr, stl_file, gcode_file)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        user.id,
        "scan",
        data.length,
        data.width,
        data.height,
        data.material || "PLA",
        data.filament_grams ?? null,
        data.print_time ?? null,
        data.cost_pkr?.total ?? null,
        data.stl_file,
        data.gcode_file,
      ]
    );

    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { detail: "Failed to reach scan service: " + err.message },
      { status: 502 }
    );
  }
}
