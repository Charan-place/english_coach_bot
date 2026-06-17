import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { getCollection } from "@/lib/db";

export async function GET(req) {
  const user = getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const day = searchParams.get("day");
  if (!day) return NextResponse.json({ error: "day is required, e.g. ?day=2026-06-17" }, { status: 400 });

  const messagesCol = await getCollection("messages");
  if (!messagesCol) return NextResponse.json({ messages: [] });

  const docs = await messagesCol
    .find({ userId: user.userId, day })
    .sort({ createdAt: 1 })
    .toArray();

  const messages = docs.map((m) => ({
    id: m._id.toString(),
    role: m.role,
    content: m.content,
    model: m.model,
    tokensIn: m.tokensIn,
    tokensOut: m.tokensOut,
    costUsd: m.costUsd,
    createdAt: m.createdAt,
  }));

  return NextResponse.json({ messages });
}
