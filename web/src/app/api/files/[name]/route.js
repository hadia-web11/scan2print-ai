import { NextResponse } from "next/server";

const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";

export async function GET(request, { params }) {
  try {
    const { name } = await params;

    // Fetch the file from the Python service
    const res = await fetch(`${PYTHON_SERVICE_URL}/files/${encodeURIComponent(name)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "File not found" }));
      return NextResponse.json(err, { status: res.status });
    }

    const buffer = await res.arrayBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${name}"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: "Failed to download file: " + err.message },
      { status: 502 }
    );
  }
}
