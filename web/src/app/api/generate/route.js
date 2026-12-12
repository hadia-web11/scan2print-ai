import { NextResponse } from "next/server";

// Python FastAPI service URL (only called from the Next.js server, never the browser)
const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";

export async function POST(request) {
  try {
    const body = await request.json();

    // Forward the JSON request to the Python FastAPI /generate endpoint
    const res = await fetch(`${PYTHON_SERVICE_URL}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      { detail: "Failed to reach geometry service: " + err.message },
      { status: 502 }
    );
  }
}
