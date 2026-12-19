import { NextResponse } from "next/server";

const PYTHON_SERVICE_URL = (process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

// Lightweight ping to wake up the SnapDeploy container in the background
export async function GET() {
  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/docs`, {
      cache: "no-store",
    });
    const isWakePage = res.headers.get("x-wake-page") === "true";
    return NextResponse.json({
      awake: res.ok && !isWakePage,
      status: res.status,
    });
  } catch {
    return NextResponse.json({ awake: false, status: 503 });
  }
}
