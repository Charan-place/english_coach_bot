# English Speaking Coach

A ChatGPT-style chatbot that helps you practice spoken English. Chat about anything — your day, opinions, whatever — and the bot weaves in corrections, new vocabulary, and fluency tips while keeping the conversation natural. Pick any model available on OpenRouter, see its live price, and email yourself a "cheat sheet" recap of each day's session.

## Features
- Login / register (JWT in an httpOnly cookie, passwords hashed with bcrypt).
- ChatGPT-style chat UI with streaming responses.
- Model dropdown populated live from OpenRouter, showing price per 1M tokens.
- Running estimated cost ("credits") shown per day and all-time.
- Per-user, per-day chat history saved to MongoDB.
- "Email me today's recap" button — sends a cheat-sheet (corrections, new vocab, tips) to your inbox via Gmail SMTP. On-demand only, no scheduler required.

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **MongoDB** — create a free cluster at [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas), get its connection string, and put it in `.env` as `MONGODB_URI`.

3. **OpenRouter** — get an API key at [openrouter.ai/keys](https://openrouter.ai/keys) and put it in `.env` as `OPENROUTER_API_KEY`. Add credits to your OpenRouter account to use paid models (many free models are also available and will show "Free" in the dropdown).

4. **Gmail SMTP (for the recap email)**
   - Turn on 2-Step Verification on the Gmail account: [myaccount.google.com/security](https://myaccount.google.com/security)
   - Generate an App Password: [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords)
   - Put the Gmail address in `GMAIL_USER` and the 16-character App Password in `GMAIL_APP_PASSWORD` in `.env`. **Do not use your normal Gmail password.**

5. **JWT secret** — replace `JWT_SECRET` in `.env` with a random string, e.g.:
   ```bash
   openssl rand -hex 32
   ```

6. **Run it**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) — you'll be redirected to `/register` to create your first account.

## Project structure
```
app/
  login/, register/        — auth pages
  page.jsx                  — main chat UI
  api/auth/...              — register, login, logout, me
  api/models                — live OpenRouter model list + pricing
  api/chat                  — streaming chat completions, saves messages
  api/chat/history, days    — per-day history + sidebar day list
  api/usage                 — running cost totals
  api/recap/send            — builds + emails the daily cheat-sheet
lib/
  db.js                     — MongoDB singleton (native driver, graceful fallback)
  auth.js, constants.js     — bcrypt/JWT helpers
  openrouter.js             — OpenRouter API wrapper + cost estimation
  mailer.js                 — Nodemailer/Gmail SMTP
  systemPrompt.js           — the bot's personality + the recap-generation prompt
middleware.js               — redirects unauthenticated visitors to /login
```

## Notes
- If `MONGODB_URI` isn't set, the app still boots, but auth/chat/recap routes return a clear "database isn't configured" error instead of crashing.
- The cost shown next to each model and in the header is an *estimate* computed from OpenRouter's published per-token pricing — it's informational, not a hard spending cap.
- This is an educational tool, not a certified language-proficiency assessment.
