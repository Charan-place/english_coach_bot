import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { getCollection } from "@/lib/db";

function truncateTitle(text, max = 60) {
  const oneLine = String(text || "").replace(/\s+/g, " ").trim();
  if (!oneLine) return "New chat";
  return oneLine.length > max ? oneLine.slice(0, max - 1).trimEnd() + "…" : oneLine;
}

/**
 * One-time, idempotent migration: older versions of this app grouped
 * messages by a plain `day` string instead of a real session id. The first
 * time a user with old data calls this route (and has no session docs yet),
 * we fold each day's messages into its own session so nothing is lost.
 */
async function migrateLegacyDays({ sessionsCol, messagesCol, userId }) {
  const legacyDays = await messagesCol.distinct("day", {
    userId,
    sessionId: { $exists: false },
  });
  if (legacyDays.length === 0) return;

  for (const day of legacyDays.sort()) {
    const docs = await messagesCol
      .find({ userId, day, sessionId: { $exists: false } })
      .sort({ createdAt: 1 })
      .toArray();
    if (docs.length === 0) continue;

    const firstUser = docs.find((d) => d.role === "user");
    const title = truncateTitle(firstUser?.content || `Chat — ${day}`);
    const createdAt = docs[0].createdAt || new Date();
    const updatedAt = docs[docs.length - 1].createdAt || createdAt;

    const result = await sessionsCol.insertOne({ userId, title, createdAt, updatedAt });
    const sessionId = result.insertedId.toString();
    await messagesCol.updateMany(
      { userId, day, sessionId: { $exists: false } },
      { $set: { sessionId } }
    );
  }
}

export async function GET(req) {
  const user = getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const sessionsCol = await getCollection("sessions");
  const messagesCol = await getCollection("messages");
  if (!sessionsCol) return NextResponse.json({ sessions: [] });

  let sessions = await sessionsCol.find({ userId: user.userId }).sort({ updatedAt: -1 }).limit(300).toArray();

  if (sessions.length === 0 && messagesCol) {
    await migrateLegacyDays({ sessionsCol, messagesCol, userId: user.userId }).catch((e) => {
      console.error("[chat/sessions] legacy migration failed:", e.message);
    });
    sessions = await sessionsCol.find({ userId: user.userId }).sort({ updatedAt: -1 }).limit(300).toArray();
  }

  return NextResponse.json({
    sessions: sessions.map((s) => ({
      id: s._id.toString(),
      title: s.title || "New chat",
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    })),
  });
}

export { truncateTitle };
