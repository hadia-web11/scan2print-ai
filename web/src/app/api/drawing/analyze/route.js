import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { drawingSchema, addMissingProblems, initUsage, usedToday, DAILY_LIMIT, MAX_BYTES } from "@/lib/drawing";

const PROMPT = `You read an engineering drawing of an object (either ONE simple shape or a COMPLEX 3D object built from multiple parts/holes). Return ONLY JSON:
{"shape":"box"|"cylinder"|"cone"|"sphere"|null,"length":mm|null,"width":mm|null,"height":mm|null,"material":"PLA"|"PETG"|"TPU"|"ABS"|null,"parts":[{"shape":"box"|"cylinder"|"cone"|"sphere"|null,"op":"add"|"subtract","length":mm|null,"width":mm|null,"height":mm|null,"x":mm,"y":mm,"z":mm}],"problems":[string]}
Rules:
1) Use ONLY sizes written on the drawing, converted to mm. NEVER guess a missing size: use null and add a sentence to problems.
2) If it is ONE simple shape, leave "parts": [] and fill top-level shape/length/width/height.
3) If it is a COMPLEX 3D drawing (multiple blocks, steps, bosses, L-bracket, or holes/cutouts), break it into "parts" (op="add" for solids, op="subtract" for holes/cutouts, x/y/z in mm relative to base center).
4) For cylinder/cone/sphere, length = diameter and width = null (for sphere, height = null). Material only if written.`;

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ detail: "Please log in" }, { status: 401 });
  try {
    const key = process.env.GEMINI_API_KEY;
    const model = process.env.GEMINI_MODEL;
    if (!key || !model) return NextResponse.json({ detail: "Server is missing Gemini configuration" }, { status: 500 });

    const form = await request.formData();
    const file = form.get("image");
    if (!file || typeof file === "string") return NextResponse.json({ detail: "No image uploaded" }, { status: 400 });
    if (!["image/jpeg", "image/png"].includes(file.type)) return NextResponse.json({ detail: "Only JPG or PNG allowed" }, { status: 400 });
    if (file.size > MAX_BYTES) return NextResponse.json({ detail: "Image is larger than 4 MB" }, { status: 400 });

    await initUsage();
    if ((await usedToday(user.id)) >= DAILY_LIMIT)
      return NextResponse.json({ detail: `Daily limit of ${DAILY_LIMIT} drawings reached. Try tomorrow.` }, { status: 429 });
    await pool.query("INSERT INTO drawing_usage (user_id) VALUES ($1)", [user.id]);

    const b64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: file.type, data: b64 } }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0 },
      }),
    });
    if (!res.ok) return NextResponse.json({ detail: `Gemini request failed (${res.status})` }, { status: 502 });
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    let parsed;
    try { parsed = drawingSchema.safeParse(JSON.parse(text)); } catch { parsed = null; }
    if (!parsed?.success) return NextResponse.json({ detail: "Could not understand the drawing. Try a clearer image." }, { status: 422 });

    const used = await usedToday(user.id);
    return NextResponse.json({ result: addMissingProblems(parsed.data), remaining: Math.max(0, DAILY_LIMIT - used) });
  } catch (err) {
    console.error("DRAWING ERROR:", err);
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      return NextResponse.json(
        { detail: "Gemini took too long to respond. Please try again." },
        { status: 504 }
      );
    }
    if (err?.code === "ENOTFOUND" || err?.code === "ECONNREFUSED" || err?.code === "ETIMEDOUT") {
      return NextResponse.json(
        { detail: "Could not reach database (check internet connection and retry)." },
        { status: 503 }
      );
    }
    return NextResponse.json({ detail: "Analysis failed" }, { status: 500 });
  }
}
