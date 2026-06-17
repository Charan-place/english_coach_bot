// Password hashing + JWT helpers. Token is stored in an httpOnly cookie
// (never localStorage) so it can't be read by client-side JS.

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { COOKIE_NAME } from "@/lib/constants";

export { COOKIE_NAME };
const JWT_SECRET = process.env.JWT_SECRET || "";
const TOKEN_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days

export async function hashPassword(plain) {
  return bcrypt.hash(plain, 10);
}

export async function comparePassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

export function signToken(payload) {
  if (!JWT_SECRET) throw new Error("JWT_SECRET is not configured in .env");
  return jwt.sign(payload, JWT_SECRET, { expiresIn: TOKEN_MAX_AGE_SEC });
}

export function verifyToken(token) {
  if (!JWT_SECRET || !token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

/** Read + verify the auth cookie off a NextRequest. Returns { userId, email, name } or null. */
export function getUserFromRequest(req) {
  const token = req.cookies.get(COOKIE_NAME)?.value;
  return verifyToken(token);
}

export const authCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: TOKEN_MAX_AGE_SEC,
};
