import { NextResponse } from "next/server";

const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";

export async function POST(request) {
  try {
    const formData = await request.formData();
    const res = await fetch(`${PYTHON_SERVICE_URL}/check-model`, {
      method: "POST",
      body: formData,
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      { detail: "Failed to reach check-model service: " + err.message },
      { status: 502 }
    );
  }
}
