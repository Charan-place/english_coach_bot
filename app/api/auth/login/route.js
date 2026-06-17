import { NextResponse } from "next/server";
import { getCollection } from "@/lib/db";
import { comparePassword, signToken, COOKIE_NAME, authCookieOptions } from "@/lib/auth";

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");

  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  const users = await getCollection("users");
  if (!users) {
    return NextResponse.json(
      { error: "Database isn't configured yet. Set MONGODB_URI in .env and restart the server." },
      { status: 503 }
    );
  }

  const user = await users.findOne({ email });
  if (!user) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const ok = await comparePassword(password, user.passwordHash);
  if (!ok) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const token = signToken({ userId: user._id.toString(), email: user.email, name: user.name });

  const res = NextResponse.json({ user: { id: user._id.toString(), email: user.email, name: user.name } });
  res.cookies.set(COOKIE_NAME, token, authCookieOptions);
  return res;
}
