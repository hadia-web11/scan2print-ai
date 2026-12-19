import { NextResponse } from "next/server";
import {
  PYTHON_SERVICE_URL,
  isWakePageResponse,
  waitUntilServiceAwake,
} from "@/lib/service";

export const maxDuration = 60;

export async function POST(request) {
  try {
    const body = await request.json();

    const callGenerate = () =>
      fetch(`${PYTHON_SERVICE_URL}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    let res = await callGenerate();

    // If SnapDeploy is sleeping, wake it and wait automatically before retrying once
    if (isWakePageResponse(res)) {
      const awake = await waitUntilServiceAwake(45000);
      if (awake) {
        res = await callGenerate();
      } else {
        return NextResponse.json(
          {
            detail:
              "Geometry service is still waking up on SnapDeploy. Please click Generate & Slice once more.",
          },
          { status: 503 }
        );
      }
    }

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return NextResponse.json(
        { detail: `Geometry service returned an unexpected response (${res.status}).` },
        { status: res.status || 502 }
      );
    }

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      { detail: "Failed to reach geometry service: " + err.message },
      { status: 502 }
    );
  }
}
