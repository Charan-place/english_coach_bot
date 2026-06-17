// MongoDB persistence. Mirrors the connection philosophy used in the
// memebot-pro project's src/db.js: native `mongodb` driver (no Mongoose),
// ServerApiVersion strict mode, and a connection that fails *gracefully*
// with a clear console warning if MONGODB_URI isn't configured yet, so the
// app still boots for local UI testing before the DB is wired up.
//
// Adapted for Next.js: the client is cached on `global` so dev hot-reload
// (which re-evaluates modules constantly) doesn't open a new connection
// pool on every request.

import { MongoClient, ServerApiVersion } from "mongodb";

const uri = process.env.MONGODB_URI || "";
const dbName = process.env.MONGODB_DB || "english_coach";

const COLLECTIONS = {
  users: process.env.MONGODB_COLLECTION_USERS || "users",
  messages: process.env.MONGODB_COLLECTION_MESSAGES || "messages",
  recaps: process.env.MONGODB_COLLECTION_RECAPS || "recaps",
  sessions: process.env.MONGODB_COLLECTION_SESSIONS || "sessions",
};

let cached = global.__mongo;
if (!cached) {
  cached = global.__mongo = { client: null, db: null, promise: null, enabled: false, warned: false };
}

function isConfigured() {
  return Boolean(uri) && !uri.includes("<db_password>") && !uri.includes("your_");
}

async function connect() {
  if (cached.db) return cached;

  if (!isConfigured()) {
    if (!cached.warned) {
      console.warn(
        "[db] MONGODB_URI not configured (set it in .env). " +
          "Auth, chat history, and recaps will fail until you connect a database."
      );
      cached.warned = true;
    }
    return cached;
  }

  if (!cached.promise) {
    const client = new MongoClient(uri, {
      serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true },
    });
    cached.promise = client
      .connect()
      .then(async () => {
        await client.db("admin").command({ ping: 1 });
        const db = client.db(dbName);
        cached.client = client;
        cached.db = db;
        cached.enabled = true;

        // Indexes — safe to call repeatedly, no-op if they already exist.
        await db.collection(COLLECTIONS.users).createIndex({ email: 1 }, { unique: true }).catch(() => {});
        await db.collection(COLLECTIONS.messages).createIndex({ userId: 1, sessionId: 1 }).catch(() => {});
        await db.collection(COLLECTIONS.messages).createIndex({ userId: 1, day: 1 }).catch(() => {});
        await db.collection(COLLECTIONS.messages).createIndex({ userId: 1, createdAt: 1 }).catch(() => {});
        await db.collection(COLLECTIONS.recaps).createIndex({ userId: 1, sessionId: 1 }).catch(() => {});
        await db.collection(COLLECTIONS.sessions).createIndex({ userId: 1, updatedAt: -1 }).catch(() => {});

        console.log(`[db] MongoDB connected -> db "${dbName}".`);
        return cached;
      })
      .catch((e) => {
        console.error("[db] MongoDB connection failed: " + e.message + ". Falling back to unavailable mode.");
        cached.promise = null; // allow a retry on the next call
        return cached;
      });
  }

  await cached.promise;
  return cached;
}

/** Returns { db, enabled } — callers must check `enabled` before using `db`. */
export async function getDb() {
  const c = await connect();
  return { db: c.db, enabled: Boolean(c.enabled) };
}

export async function getCollection(name) {
  const key = COLLECTIONS[name];
  if (!key) throw new Error(`Unknown collection alias "${name}"`);
  const { db, enabled } = await getDb();
  if (!enabled) return null;
  return db.collection(key);
}

export { COLLECTIONS };
