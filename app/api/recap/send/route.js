import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getUserFromRequest } from "@/lib/auth";
import { getCollection } from "@/lib/db";
import { RECAP_PROMPT } from "@/lib/systemPrompt";
import { chatCompletion } from "@/lib/openrouter";
import { sendRecapEmail } from "@/lib/mailer";

function emailTemplate({ name, title, bodyHtml }) {
  return `
  <div style="font-family: -apple-system, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #1f1f1f;">
    <h2 style="margin-bottom: 4px;">Your English practice recap</h2>
    <p style="color: #666; margin-top: 0;">${title} · ${name ? `Hi ${name},` : ""}</p>
    <div>${bodyHtml}</div>
    <p style="color: #999; font-size: 12px; margin-top: 32px;">Sent on request from your English Speaking Coach.</p>
  </div>`;
}

export async function POST(req) {
  const user = getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const sessionId = String(body?.sessionId || "").trim();
  if (!sessionId) return NextResponse.json({ error: "sessionId is required." }, { status: 400 });

  let sessionObjectId;
  try {
    sessionObjectId = new ObjectId(sessionId);
  } catch {
    return NextResponse.json({ error: "Invalid session id." }, { status: 400 });
  }

  const messagesCol = await getCollection("messages");
  const recapsCol = await getCollection("recaps");
  const sessionsCol = await getCollection("sessions");
  if (!messagesCol || !recapsCol || !sessionsCol) {
    return NextResponse.json(
      { error: "Database isn't configured yet. Set MONGODB_URI in .env and restart the server." },
      { status: 503 }
    );
  }

  const session = await sessionsCol.findOne({ _id: sessionObjectId, userId: user.userId });
  if (!session) return NextResponse.json({ error: "Session not found." }, { status: 404 });

  const docs = await messagesCol
    .find({ userId: user.userId, sessionId })
    .sort({ createdAt: 1 })
    .toArray();

  if (docs.length === 0) {
    return NextResponse.json({ error: "No conversation yet in this chat — chat a bit first!" }, { status: 400 });
  }

  const transcript = docs
    .map((m) => `${m.role === "user" ? "User" : "Coach"}: ${m.content}`)
    .join("\n");

  const recapModel = process.env.OPENROUTER_DEFAULT_MODEL || "anthropic/claude-sonnet-latest";

  let html;
  try {
    const result = await chatCompletion({
      model: recapModel,
      messages: [
        { role: "system", content: RECAP_PROMPT },
        { role: "user", content: transcript },
      ],
    });
    html = result.content;
  } catch (e) {
    return NextResponse.json({ error: "Couldn't generate the recap: " + e.message }, { status: 502 });
  }

  const title = session.title || "Chat";
  const fullHtml = emailTemplate({ name: user.name, title, bodyHtml: html });

  try {
    await sendRecapEmail({
      to: user.email,
      subject: `Your English practice recap — ${title}`,
      html: fullHtml,
    });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }

  await recapsCol.insertOne({
    userId: user.userId,
    sessionId,
    html: fullHtml,
    emailedAt: new Date(),
  });

  return NextResponse.json({ ok: true });
}
