// Thin wrapper around OpenRouter's OpenAI-compatible API.
// Docs: https://openrouter.ai/docs

const OPENROUTER_BASE = "https://openrouter.ai/api/v1";
const MODELS_CACHE_MS = 60 * 60 * 1000; // 1 hour

let modelsCache = { data: null, fetchedAt: 0 };

// Curated shortlist for the English-speaking-coach use case: a strong
// conversational default, a couple of cheap/fast options for everyday
// chatting, and one free model so practice never has to stop. Using the
// provider's "-latest" / ":free" aliases (where OpenRouter offers them)
// means this list keeps pointing at a current model without needing
// hand-edits every time a provider ships a new version. Order here is the
// order shown in the dropdown; the first entry is the default.
const CURATED_MODELS = [
  {
    id: "anthropic/claude-sonnet-latest",
    blurb: "Best all-round coach — natural conversation, sharp corrections.",
  },
  {
    id: "openai/gpt-mini-latest",
    blurb: "Fast and cheap, great for everyday chat practice.",
  },
  {
    id: "google/gemini-flash-latest",
    blurb: "Very fast and inexpensive — good for quick back-and-forth.",
  },
  {
    id: "anthropic/claude-haiku-latest",
    blurb: "Anthropic's snappiest, cheapest model — high-volume practice.",
  },
  {
    id: "google/gemma-4-31b-it:free",
    blurb: "Free — unlimited practice, slightly less polished feedback.",
  },
  // --- Extra fast + cheap picks (low tokens/latency, low cost per 1M) ---
  {
    id: "openai/gpt-5.4-nano",
    blurb: "OpenAI's smallest, fastest tier — near-instant, very cheap.",
  },
  {
    id: "google/gemini-3.1-flash-lite",
    blurb: "Google's lightest Flash model — extremely fast and low-cost.",
  },
  {
    id: "qwen/qwen3.6-flash",
    blurb: "Alibaba's speedy Qwen Flash — quick replies, low cost.",
  },
  {
    id: "mistralai/mistral-small-2603",
    blurb: "Mistral's small model — fast and budget-friendly for daily chat.",
  },
  {
    id: "deepseek/deepseek-v4-flash:free",
    blurb: "Free and fast — a good backup if another free model is busy.",
  },
];
const CURATED_IDS = CURATED_MODELS.map((m) => m.id);

function headers() {
  const h = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.OPENROUTER_API_KEY || ""}`,
  };
  if (process.env.OPENROUTER_APP_URL) h["HTTP-Referer"] = process.env.OPENROUTER_APP_URL;
  if (process.env.OPENROUTER_APP_NAME) h["X-Title"] = process.env.OPENROUTER_APP_NAME;
  return h;
}

/**
 * Curated model list (see CURATED_MODELS above) with *live* pricing pulled
 * from OpenRouter's /models endpoint, cached in-process for an hour. We
 * still hit the full catalog (that's the only way to get current pricing),
 * but only return the handful of models picked for this app instead of
 * dumping OpenRouter's entire catalog into the dropdown.
 */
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
  const byId = new Map((json.data || []).map((m) => [m.id, m]));

  const models = CURATED_MODELS
    .map(({ id, blurb }) => {
      const m = byId.get(id);
      if (!m) return null; // skip silently if a curated id isn't live right now
      return {
        id: m.id,
        name: m.name || m.id,
        blurb,
        contextLength: m.context_length || null,
        pricing: {
          // OpenRouter returns USD-per-token strings; keep both raw and per-1M for display.
          promptPerToken: Number(m.pricing?.prompt || 0),
          completionPerToken: Number(m.pricing?.completion || 0),
        },
      };
    })
    .filter(Boolean);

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
