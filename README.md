# English Speaking Coach

A ChatGPT-style chatbot that helps you practice spoken English. Chat about anything — your day, opinions, whatever — and the bot weaves in corrections, new vocabulary, and fluency tips while keeping the conversation natural. Pick any model available on OpenRouter, see its live price, and email yourself a "cheat sheet" recap of any chat.

## Features
- Login / register (JWT in an httpOnly cookie, passwords hashed with bcrypt) — or "Continue with Google".
- Real ChatGPT-style chat sessions: a "+ New chat" button starts a fresh conversation (nothing is saved until you send your first message), with a sidebar list you can rename or delete. Old per-day history is migrated into sessions automatically the first time you load the app after updating.
- Voice input — click the mic in the composer and speak; uses the browser's built-in Speech Recognition, no API key or extra cost.
- Animated 3D space backdrop (Three.js: drifting planets, a twinkling starfield, and comets/meteors that wander randomly — click anywhere and a couple more streak through that exact point) with GSAP-driven entrance animations on messages, the sidebar, and the auth pages, plus smooth GSAP-tweened auto-scroll.
- A curated shortlist of 10 OpenRouter models (a strong default, several fast/cheap options, and two free fallbacks) well-suited to conversation practice, with live price per 1M tokens.
- Running estimated cost ("credits") shown per chat and all-time.
- "Email me this recap" button — sends a cheat-sheet (corrections, new vocab, tips) for the selected chat to your inbox via Gmail SMTP. On-demand only, no scheduler required.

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

6. **Google Sign-In (optional)** — create a Web application OAuth client at [console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials), add `http://localhost:3000` to its Authorized JavaScript origins, and put the Client ID in `.env` as **both** `GOOGLE_CLIENT_ID` and `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (same value). Leave both blank to hide the Google button — email/password still works.

7. **Run it**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) — you'll be redirected to `/register` to create your first account.

## Project structure
```
app/
  login/, register/        — auth pages (GSAP entrance animation)
  page.jsx                  — main chat UI (sessions, GSAP, mic)
  api/auth/...              — register, login, google, logout, me
  api/models                — curated OpenRouter model shortlist + live pricing
  api/chat                  — streaming chat completions; lazily creates a session, saves messages
  api/chat/sessions         — list sessions (+ one-time legacy day->session migration)
  api/chat/sessions/[id]     — rename (PATCH) / delete (DELETE) a session
  api/chat/history          — messages for one session
  api/usage                 — running cost totals (per-session + all-time)
  api/recap/send            — builds + emails a session's cheat-sheet
components/
  GoogleSignInButton.jsx     — renders Google's "Continue with Google" button
  AuroraBackground.jsx       — Three.js animated backdrop (planets, starfield, click-reactive comets)
  MicButton.jsx              — browser Speech Recognition voice input
lib/
  db.js                     — MongoDB singleton (native driver, graceful fallback)
  auth.js, constants.js     — bcrypt/JWT helpers
  openrouter.js             — OpenRouter API wrapper, curated model list, cost estimation
  mailer.js                 — Nodemailer/Gmail SMTP
  systemPrompt.js           — the bot's personality + the recap-generation prompt
middleware.js               — redirects unauthenticated visitors to /login
```

## Notes
- If `MONGODB_URI` isn't set, the app still boots, but auth/chat/recap routes return a clear "database isn't configured" error instead of crashing.
- The cost shown next to each model and in the header is an *estimate* computed from OpenRouter's published per-token pricing — it's informational, not a hard spending cap.
- Voice input relies on `SpeechRecognition`/`webkitSpeechRecognition`, which Chrome/Edge support well; the mic button simply doesn't render on browsers without it (e.g. Firefox).
- This is an educational tool, not a certified language-proficiency assessment.
