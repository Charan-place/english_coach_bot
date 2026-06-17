// Tiny, dependency-free constants shared by both the Node runtime (API
// routes, lib/auth.js) and the Edge runtime (middleware.js). Keeping this
// separate from lib/auth.js stops bcryptjs/jsonwebtoken (Node-only APIs)
// from being pulled into the Edge middleware bundle.

export const COOKIE_NAME = "esc_token";
