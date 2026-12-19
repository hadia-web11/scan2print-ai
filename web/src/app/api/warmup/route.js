import { NextResponse } from "next/server";
import { PYTHON_SERVICE_URL, isWakePageResponse, triggerSnapDeployWake } from "@/lib/service";

export const maxDuration = 30;

// Lightweight ping to wake up the SnapDeploy container in the background
export async function GET() {
  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/docs`, {
      cache: "no-store",
    });
    if (isWakePageResponse(res)) {
      await triggerSnapDeployWake();
      return NextResponse.json({ awake: false, waking: true, status: 503 });
    }
    return NextResponse.json({ awake: res.ok, waking: false, status: res.status });
  } catch {
    await triggerSnapDeployWake();
    return NextResponse.json({ awake: false, waking: true, status: 503 });
  }
}
