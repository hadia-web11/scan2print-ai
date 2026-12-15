import { z } from "zod";
import pool, { initDb } from "@/lib/db";

export const DAILY_LIMIT = 20;
export const MAX_BYTES = 4 * 1024 * 1024;

const num = z.number().positive().max(250).nullable();

export const drawingSchema = z.object({
  shape: z.enum(["box", "cylinder", "cone", "sphere"]).nullable(),
  length: num,
  width: num,
  height: num,
  material: z.enum(["PLA", "PETG", "TPU", "ABS"]).nullable(),
  problems: z.array(z.string()).default([]),
});

// Adds a problem for every size the shape needs but that is missing (never guessed).
export function addMissingProblems(d) {
  const problems = [...d.problems];
  const need = (k, label) => {
    if (d[k] == null && !problems.some((p) => p.toLowerCase().includes(k)))
      problems.push(`Missing ${label} (not written on the drawing)`);
  };
  if (!d.shape) problems.push("Shape could not be identified");
  need("length", d.shape && d.shape !== "box" ? "diameter/length" : "length");
  if (d.shape === "box") need("width", "width");
  if (d.shape !== "sphere") need("height", "height");
  if (!d.material) problems.push("Material not stated (choose one)");
  return { ...d, problems };
}

export async function initUsage() {
  await initDb();
  await pool.query(`CREATE TABLE IF NOT EXISTS drawing_usage (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    used_at TIMESTAMPTZ DEFAULT NOW())`);
}

export async function usedToday(userId) {
  const r = await pool.query(
    `SELECT COUNT(*)::int AS n FROM drawing_usage
     WHERE user_id=$1 AND used_at >= date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    [userId]
  );
  return r.rows[0].n;
}
