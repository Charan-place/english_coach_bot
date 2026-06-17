import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { getCollection } from "@/lib/db";
import { SYSTEM_PROMPT } from "@/lib/systemPrompt";
import { streamChatCompletion, getModelById, estimateCostUsd } from "@/lib/openrouter";

function todayLocal() {
  return new Date().toISOString().slice(0, 10);
}

export async function POST(req) {
  const user = getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const message = String(body?.message || "").trim();
  const model = String(body?.model || process.env.OPENROUTER_DEFAULT_MODEL || "").trim();
  const day = String(body?.day || "").trim() || todayLocal();

  if (!message) return NextResponse.json({ error: "Message is required." }, { status: 400 });
  if (!model) return NextResponse.json({ error: "No model selected." }, { status: 400 });

  const messagesCol = await getCollection("messages");
  if (!messagesCol) {
    return NextResponse.json(
      { error: "Database isn't configured yet. Set MONGODB_URI in .env and restart the server." },
      { status: 503 }
    );
  }

  // Bounded context window: recent turns from *today* only, so prompts (and
  // cost) don't grow without limit across a long-running session.
  const history = await messagesCol
    .find({ userId: user.userId, day })
    .sort({ createdAt: 1 })
    .limit(60)
    .toArray();

  const chatMessages = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: message },
  ];

  await messagesCol.insertOne({
    userId: user.userId,
    role: "user",
    content: message,
    model,
    day,
    tokensIn: null,
    tokensOut: null,
    costUsd: 0,
    createdAt: new Date(),
  });

  let upstream;
  try {
    upstream = await streamChatCompletion({ model, messages: chatMessages });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }

  const pricingModel = await getModelById(model).catch(() => null);

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let buffer = "";
  let assistantText = "";
  let finalUsage = null;

  const stream = new ReadableStream({
    async start(controller) {
      const reader = upstream.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const parts = buffer.split("\n\n");
          buffer = parts.pop() || "";

          for (const part of parts) {
            const line = part.trim();
            if (!line.startsWith("data:")) continue;
            const dataStr = line.slice(5).trim();
            if (!dataStr || dataStr === "[DONE]") continue;

            let json;
            try {
              json = JSON.parse(dataStr);
            } catch {
              continue;
            }

            const delta = json.choices?.[0]?.delta?.content;
            if (delta) {
              assistantText += delta;
              controller.enqueue(encoder.encode(delta));
            }
            if (json.usage) finalUsage = json.usage;
          }
        }
      } catch (e) {
        controller.error(e);
        return;
      }

      try {
        const tokensIn = finalUsage?.prompt_tokens ?? null;
        const tokensOut = finalUsage?.completion_tokens ?? null;
        const costUsd = pricingModel
          ? estimateCostUsd({
              tokensIn: tokensIn || 0,
              tokensOut: tokensOut || 0,
              pricing: pricingModel.pricing,
            })
          : 0;

        await messagesCol.insertOne({
          userId: user.userId,
          role: "assistant",
          content: assistantText || "(no response)",
          model,
          day,
          tokensIn,
          tokensOut,
          costUsd,
          createdAt: new Date(),
        });
      } catch (e) {
        console.error("[chat] failed to save assistant message:", e.message);
      }

      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}
