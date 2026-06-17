import { NextResponse } from "next/server";
import { OAuth2Client } from "google-auth-library";
import { getCollection } from "@/lib/db";
import { signToken, COOKIE_NAME, authCookieOptions } from "@/lib/auth";

// Same pattern as the focus-flow-app server: the browser does the actual
// Google sign-in (Google Identity Services) and only ever hands us an
// id_token. We verify that token against Google ourselves — never trust
// a client-asserted email/name — then upsert a user and issue our own
// session JWT exactly like the email/password routes do.
const googleClient = new OAuth2Client();

export async function POST(req) {
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  if (!clientId) {
    return NextResponse.json(
      { error: "Google sign-in isn't configured yet. Set GOOGLE_CLIENT_ID in .env." },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const idToken = String(body?.idToken || "");
  if (!idToken) {
    return NextResponse.json({ error: "Missing Google idToken." }, { status: 400 });
  }

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken, audience: clientId });
    payload = ticket.getPayload();
  } catch (e) {
    return NextResponse.json({ error: "Google verification failed." }, { status: 401 });
  }
  if (!payload?.sub) {
    return NextResponse.json({ error: "Google verification failed." }, { status: 401 });
  }

  const providerId = payload.sub;
  const email = (payload.email || "").toLowerCase();
  const name = payload.name || email.split("@")[0] || "Friend";

  const users = await getCollection("users");
  if (!users) {
    return NextResponse.json(
      { error: "Database isn't configured yet. Set MONGODB_URI in .env and restart the server." },
      { status: 503 }
    );
  }

  let user =
    (await users.findOne({ provider: "google", providerId })) ||
    (email && (await users.findOne({ email })));

  if (!user) {
    const doc = { email, name, provider: "google", providerId, passwordHash: null, createdAt: new Date() };
    const result = await users.insertOne(doc);
    user = { _id: result.insertedId, ...doc };
  } else if (!user.providerId) {
    // Existing email/password account signing in with Google for the first time — link it.
    await users.updateOne({ _id: user._id }, { $set: { provider: "google", providerId, name: user.name || name } });
    user.provider = "google";
    user.providerId = providerId;
  }

  const token = signToken({ userId: user._id.toString(), email: user.email, name: user.name });

  const res = NextResponse.json({ user: { id: user._id.toString(), email: user.email, name: user.name } });
  res.cookies.set(COOKIE_NAME, token, authCookieOptions);
  return res;
}
