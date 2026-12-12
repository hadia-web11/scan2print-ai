import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import pool, { initDb } from "@/lib/db";
import { signToken, setAuthCookie } from "@/lib/auth";

export async function POST(request) {
  try {
    await initDb();
    const { email, password } = await request.json();
    if (!email || !password) {
      return NextResponse.json(
        { detail: "Email and password required" },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const result = await pool.query(
      "SELECT id, email, password_hash FROM users WHERE email = $1",
      [cleanEmail]
    );
    const userRow = result.rows[0];
    if (!userRow) {
      return NextResponse.json(
        { detail: "Invalid email or password" },
        { status: 401 }
      );
    }

    const ok = await bcrypt.compare(password, userRow.password_hash);
    if (!ok) {
      return NextResponse.json(
        { detail: "Invalid email or password" },
        { status: 401 }
      );
    }

    const user = { id: userRow.id, email: userRow.email };
    const token = await signToken(user);

    const res = NextResponse.json({ user });
    setAuthCookie(res, token);
    return res;
  } catch (err) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
