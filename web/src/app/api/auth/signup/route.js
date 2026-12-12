import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import pool, { initDb } from "@/lib/db";
import { signToken, setAuthCookie } from "@/lib/auth";

export async function POST(request) {
  try {
    await initDb();
    const { email, password } = await request.json();
    if (!email || !password || password.length < 4) {
      return NextResponse.json(
        { detail: "Valid email and password (min 4 chars) required" },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 10);

    const existing = await pool.query("SELECT id FROM users WHERE email = $1", [
      cleanEmail,
    ]);
    if (existing.rows.length > 0) {
      return NextResponse.json(
        { detail: "Email already registered" },
        { status: 409 }
      );
    }

    const result = await pool.query(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email",
      [cleanEmail, passwordHash]
    );
    const user = result.rows[0];
    const token = await signToken({ id: user.id, email: user.email });

    const res = NextResponse.json({ user }, { status: 201 });
    setAuthCookie(res, token);
    return res;
  } catch (err) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
