# English Speaking Coach — Build Plan

## 1. What we're building
A single Next.js app, ChatGPT-style, that:
- Requires login/register (so progress is per-user).
- Lets the user chat freely; the bot is a general conversational partner whose system prompt always steers the conversation back to improving spoken English (corrections, vocab, phrasing tips, fluency nudges) no matter what the user brings up ("how was your day" etc.).
- Lets the user pick *any* OpenRouter model from a dropdown next to the message box, shows that model's live price (per 1M input/output tokens), and tracks a running estimated cost ("credits used") for the user.
- Saves every message to MongoDB per user/day.
- Has a single button — "Email me today's recap" — that builds a cheat-sheet (mistakes corrected, new vocab, tips from that day's chat) and emails it via Gmail SMTP to the user. On-demand only, no cron/always-on scheduler needed (per your call).

## 2. Stack decisions
- **Framework:** Next.js 14 (App Router), plain JavaScript (.js/.jsx) — no TypeScript, to match the simplicity goal and your reference project's style.
- **DB driver:** native `mongodb` driver (not Mongoose) — mirrors `memebot-pro/src/db.js`: a small `DB` class, `ServerApiVersion.v1` strict mode, graceful fallback/clear warning if `MONGODB_URI` isn't set, indexes created on connect. Adapted for Next.js with a cached client on `global` so dev hot-reload doesn't open a new connection per request.
- **Auth:** email+password, bcrypt hash, JWT in an httpOnly cookie. No third-party auth provider — keeps it simple and self-contained.
- **LLM calls:** OpenRouter's OpenAI-compatible API (`/api/v1/chat/completions`), streamed back to the browser for the ChatGPT feel.
- **Email:** Nodemailer over Gmail SMTP using `nsatyasaicharan@gmail.com`. Gmail requires a **16-character App Password** (not your real Gmail password) — 2-Step Verification must be on; generated at myaccount.google.com → Security → App Passwords. This goes in `.env`, never in code.

## 3. Data models (MongoDB, db name `english_coach`)
- **users**: `{ _id, email, passwordHash, name, createdAt }`
- **messages**: `{ _id, userId, role: 'user'|'assistant', content, model, tokensIn, tokensOut, costUsd, day: 'YYYY-MM-DD', createdAt }`
- **recaps**: `{ _id, userId, day, html, emailedAt }` (log of sent recaps, avoids re-sending duplicates same day)

Indexes: `users.email` (unique), `messages.{userId, day}`, `messages.{userId, createdAt}`.

## 4. OpenRouter integration
- `GET https://openrouter.ai/api/v1/models` — fetched server-side, cached in-memory ~1 hour, exposed via our own `/api/models` route. Each model already includes `pricing.prompt` / `pricing.completion` (USD per token). Dropdown shows model name + something like "$0.15 / $0.60 per 1M tokens".
- Chat call: `POST /api/v1/chat/completions` with `model`, full message history, `stream: true`, and `usage: { include: true }` so OpenRouter returns token counts even while streaming.
- **Cost/credit logic:** after each reply, compute `costUsd = tokensIn * pricing.prompt + tokensOut * pricing.completion`, store it on the message, and keep a running per-user total (sum over `messages`) shown in the header, e.g. "Est. spend today: $0.0032". This is informational only — it does not block sending (no hard paywall), matching "basic credit logic."

## 5. System prompt design
General-purpose conversational tone — the user can talk about anything (their day, opinions, random topics). The prompt instructs the model to: respond naturally to the actual topic, then weave in light corrections (grammar/word choice/more natural phrasing) and 1–2 vocabulary or fluency tips per turn, and gently redirect rambling/off-topic threads back toward speaking practice (e.g. asking the user to rephrase a sentence more naturally, or to expand on something using a new word just taught). Stored as one editable constant so it's easy to tune later.

## 6. Daily recap email (on-demand)
Button in the UI: "Email me today's recap."
- Server route pulls all of today's `messages` for that user.
- Sends them to the LLM with a "build a clean cheat-sheet" prompt: corrected mistakes (before → after), new vocabulary with short definitions, 2-3 phrasing tips, a short encouragement line.
- Renders that into a simple HTML email template, sends via Nodemailer/Gmail SMTP to the user's registered email, logs it in `recaps`.

## 7. Pages / routes
- `/register`, `/login` — simple forms.
- `/` — main chat screen (protected): message list, input box, model dropdown + price tag beside it, "Email today's recap" button, running cost indicator. Minimal sidebar with date picker to revisit past days.
- API (Next.js route handlers): `auth/register`, `auth/login`, `auth/logout`, `auth/me`, `models`, `chat` (streaming), `chat/history`, `recap/send`.
- `middleware.js` protects `/` and all `/api/*` except auth routes by checking the JWT cookie.

## 8. Folder structure
```
english_speaking_skills/
  app/
    login/page.jsx
    register/page.jsx
    page.jsx                 (main chat UI)
    api/
      auth/register/route.js
      auth/login/route.js
      auth/logout/route.js
      auth/me/route.js
      models/route.js
      chat/route.js
      chat/history/route.js
      recap/send/route.js
  lib/
    db.js                    (Mongo singleton, mirrors memebot-pro pattern)
    auth.js                  (jwt + bcrypt helpers)
    openrouter.js             (models cache + chat call)
    mailer.js                 (nodemailer setup)
    systemPrompt.js
  middleware.js
  .env.example
  .env
  package.json
```

## 9. .env variables (to be written into `.env.example` and a starter `.env`)
```
MONGODB_URI=mongodb+srv://user:<db_password>@cluster0.xxxxx.mongodb.net/?appName=Cluster0
MONGODB_DB=english_coach
MONGODB_COLLECTION_USERS=users
MONGODB_COLLECTION_MESSAGES=messages
MONGODB_COLLECTION_RECAPS=recaps

OPENROUTER_API_KEY=your_openrouter_api_key_here
OPENROUTER_DEFAULT_MODEL=openai/gpt-4o-mini

JWT_SECRET=replace_with_a_long_random_string

GMAIL_USER=nsatyasaicharan@gmail.com
GMAIL_APP_PASSWORD=your_16_char_app_password_here

PORT=3000
```

## 10. Security / best practices
- Passwords hashed with bcrypt, never logged.
- JWT in httpOnly, sameSite cookie — not localStorage.
- `.env` git-ignored; `.env.example` has placeholders only.
- Mongo connection fails gracefully with a clear console warning if `MONGODB_URI` is missing (same philosophy as `memebot-pro`), so the app still boots for local testing.
- OpenRouter and Gmail credentials only ever touched server-side, never sent to the browser.

## 11. Build order
1. Scaffold Next.js app, `.env.example`/`.env`, Mongo singleton (`lib/db.js`).
2. Auth: register/login/logout/me + JWT middleware + login/register pages.
3. OpenRouter: `/api/models` (cached) + model dropdown with pricing display.
4. Chat: streaming `/api/chat` route + system prompt + save messages + running cost display.
5. Chat UI: ChatGPT-style page, message history by day, sidebar date picker.
6. Recap: build cheat-sheet + Nodemailer send + button wiring.
7. Polish pass: empty states, loading states, error handling, mobile-friendly layout.
8. Verification: manual test of register→login→chat→model switch→recap email; confirm Mongo writes; confirm cost numbers look sane.

## 12. Decisions you already made
- Stack: Next.js full-stack, plain JS.
- Reminder/email: on-demand recap button, not a timed scheduler (no always-on infra needed).
- Mongo style: mirrored from `memebot-pro/src/db.js`.
- OpenRouter key: you'll add your own to `.env` later.
