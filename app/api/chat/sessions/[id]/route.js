import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getUserFromRequest } from "@/lib/auth";
import { getCollection } from "@/lib/db";

function toObjectId(id) {
  try {
    return new ObjectId(id);
  } catch {
    return null;
  }
}

export async function PATCH(req, { params }) {
  const user = getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const _id = toObjectId(params.id);
  if (!_id) return NextResponse.json({ error: "Invalid session id." }, { status: 400 });

  const body = await req.json().catch(() => null);
  const title = String(body?.title || "").trim();
  if (!title) return NextResponse.json({ error: "title is required." }, { status: 400 });

  const sessionsCol = await getCollection("sessions");
  if (!sessionsCol) return NextResponse.json({ error: "Database isn't configured yet." }, { status: 503 });

  const result = await sessionsCol.findOneAndUpdate(
    { _id, userId: user.userId },
    { $set: { title: title.slice(0, 120) } },
    { returnDocument: "after" }
  );

  if (!result) return NextResponse.json({ error: "Session not found." }, { status: 404 });

  return NextResponse.json({ ok: true, session: { id: result._id.toString(), title: result.title } });
}

export async function DELETE(req, { params }) {
  const user = getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const _id = toObjectId(params.id);
  if (!_id) return NextResponse.json({ error: "Invalid session id." }, { status: 400 });

  const sessionsCol = await getCollection("sessions");
  const messagesCol = await getCollection("messages");
  const recapsCol = await getCollection("recaps");
  if (!sessionsCol) return NextResponse.json({ error: "Database isn't configured yet." }, { status: 503 });

  const existing = await sessionsCol.findOne({ _id, userId: user.userId });
  if (!existing) return NextResponse.json({ error: "Session not found." }, { status: 404 });

  const sessionId = _id.toString();
  await sessionsCol.deleteOne({ _id, userId: user.userId });
  if (messagesCol) await messagesCol.deleteMany({ userId: user.userId, sessionId });
  if (recapsCol) await recapsCol.deleteMany({ userId: user.userId, sessionId });

  return NextResponse.json({ ok: true });
}
