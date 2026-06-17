// Thin wrapper around OpenRouter's OpenAI-compatible API.
// Docs: https://openrouter.ai/docs

const OPENROUTER_BASE = "https://openrouter.ai/api/v1";
const MODELS_CACHE_MS = 60 * 60 * 1000; // 1 hour

let modelsCache = { data: null, fetchedAt: 0 };

function headers() {
  const h = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.OPENROUTER_API_KEY || ""}`,
  };
  if (process.env.OPENROUTER_APP_URL) h["HTTP-Referer"] = process.env.OPENROUTER_APP_URL;
  if (process.env.OPENROUTER_APP_NAME) h["X-Title"] = process.env.OPENROUTER_APP_NAME;
  return h;
}

/** Live model list with pricing, cached in-process for an hour. */
export async function getModels() {
  const now = Date.now();
  if (modelsCache.data && now - modelsCache.fetchedAt < MODELS_CACHE_MS) {
    return modelsCache.data;
  }

  const res = await fetch(`${OPENROUTER_BASE}/models`, { headers: headers() });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`OpenRouter /models failed (${res.status}): ${text}`);
  }
  const json = await res.json();
  const models = (json.data || [])
    .map((m) => ({
      id: m.id,
      name: m.name || m.id,
      contextLength: m.context_length || null,
      pricing: {
        // OpenRouter returns USD-per-token strings; keep both raw and per-1M for display.
        promptPerToken: Number(m.pricing?.prompt || 0),
        completionPerToken: Number(m.pricing?.completion || 0),
      },
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  modelsCache = { data: models, fetchedAt: now };
  return models;
}

export async function getModelById(modelId) {
  const models = await getModels();
  return models.find((m) => m.id === modelId) || null;
}

export function estimateCostUsd({ tokensIn = 0, tokensOut = 0, pricing }) {
  if (!pricing) return 0;
  return tokensIn * (pricing.promptPerToken || 0) + tokensOut * (pricing.completionPerToken || 0);
}

/**
 * Calls OpenRouter's streaming chat completions endpoint and returns the raw
 * fetch Response — caller reads `response.body` as a stream of OpenAI-style
 * SSE lines ("data: {...}\n\n", ending in "data: [DONE]").
 */
export async function streamChatCompletion({ model, messages }) {
  const res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      usage: { include: true }, // ask OpenRouter to report token usage even while streaming
    }),
  });

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    throw new Error(`OpenRouter chat completion failed (${res.status}): ${text}`);
  }
  return res;
}

/** Non-streaming call, used for the recap cheat-sheet generation. */
export async function chatCompletion({ model, messages }) {
  const res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ model, messages, stream: false }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`OpenRouter chat completion failed (${res.status}): ${text}`);
  }
  const json = await res.json();
  return {
    content: json.choices?.[0]?.message?.content || "",
    usage: json.usage || null,
  };
}
