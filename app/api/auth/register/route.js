import { NextResponse } from "next/server";
import { getCollection } from "@/lib/db";
import { hashPassword, signToken, COOKIE_NAME, authCookieOptions } from "@/lib/auth";

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  const name = String(body?.name || "").trim();

  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
  }
  if (!password || password.length < 6) {
    return NextResponse.json({ error: "Password must be at least 6 characters." }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ error: "Name is required." }, { status: 400 });
  }

  const users = await getCollection("users");
  if (!users) {
    return NextResponse.json(
      { error: "Database isn't configured yet. Set MONGODB_URI in .env and restart the server." },
      { status: 503 }
    );
  }

  const existing = await users.findOne({ email });
  if (existing) {
    return NextResponse.json({ error: "An account with that email already exists." }, { status: 409 });
  }

  const passwordHash = await hashPassword(password);
  const doc = { email, passwordHash, name, createdAt: new Date() };
  const result = await users.insertOne(doc);

  const token = signToken({ userId: result.insertedId.toString(), email, name });

  const res = NextResponse.json({ user: { id: result.insertedId.toString(), email, name } });
  res.cookies.set(COOKIE_NAME, token, authCookieOptions);
  return res;
}
