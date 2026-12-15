import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { drawingSchema, addMissingProblems, initUsage, usedToday, DAILY_LIMIT, MAX_BYTES } from "@/lib/drawing";

const PROMPT = `You read a simple engineering drawing of ONE object. Return ONLY JSON:
{"shape":"box"|"cylinder"|"cone"|"sphere"|null,"length":mm|null,"width":mm|null,"height":mm|null,"material":"PLA"|"PETG"|"TPU"|"ABS"|null,"problems":[string]}
Rules: use only sizes written on the drawing, converted to millimetres. For cylinder/cone, length = diameter and width = null. For sphere, length = diameter and width = null, height = null. NEVER guess or estimate a missing value: use null and add a sentence to problems. Also list unclear text, conflicting sizes or unsupported shapes in problems. Material only if written.`;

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
    return NextResponse.json({ detail: "Analysis failed" }, { status: 500 });
  }
}
