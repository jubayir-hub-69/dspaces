# Deployment & Troubleshooting Guide

---

## 1. Local Development Setup

```bash
# 1. Use Node.js 20.18.0+ (Node 22+ recommended)
node -v

# 2. Install updated dependencies
npm install

# 3. Copy the environment template and fill in your credentials
cp .env.example .env.local

# 4. Run typecheck and dev server
npm run typecheck
npm run dev
```

Open `http://localhost:3000` and verify `http://localhost:3000/api/health` returns `"ok": true`.

---

## 2. Vercel Production Checklist

### Required Environment Variables (Production, Preview, Development)

| Variable | Notes |
| --- | --- |
| `DTELECOM_API_KEY` | dTelecom Cloud v4 key (`dtk_live_...`) from [cloud.dtelecom.org](https://cloud.dtelecom.org/) |
| `DTELECOM_API_SECRET` | Matching dTelecom Cloud v4 secret (`dts_...`) |
| `DTELECOM_CLOUD_URL` | Optional — defaults to `https://cloud.dtelecom.org` |
| `OPENROUTER_API_KEY` | OpenRouter API key (`sk-or-v1-...`) from [openrouter.ai/keys](https://openrouter.ai/keys) |
| `OPENROUTER_MODEL` | Optional — defaults to `google/gemini-3.5-flash-lite` (with automatic fallback chain) |
| `BLOB_READ_WRITE_TOKEN` | Automatically provisioned when you connect a **Private Vercel Blob** store in Vercel Storage |
| `NEXTAUTH_SECRET` | Random 32+ character string (required in production for signed sessions, OTP hashes & room auth tokens) |
| `EMAIL_USER` | Gmail / SMTP address for Email OTP |
| `EMAIL_PASS` | 16-character Gmail App Password for SMTP |

> **Optional cleanup:** If your Vercel project previously had legacy `GEMINI_API_KEY`, `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `KV_REST_API_READ_ONLY_TOKEN`, `KV_URL`, or `REDIS_URL` from an uninstalled KV database, you can delete them in **Vercel Project → Settings → Environment Variables**. Even if left behind, `lib/kv.ts` prioritizes `BLOB_READ_WRITE_TOKEN` and circuit-breaks dead legacy KV hosts automatically.

### Build & Deploy Commands

```bash
npm install
npm run typecheck
npm run build
git add .
git commit -m "feat: upgrade to dTelecom Cloud v4, OpenRouter AI & private Blob storage"
git push
```

---

## 3. Troubleshooting Common Issues

### `fetch failed` when creating or joining a room
- **Cause:** Usually caused by an uninstalled or unreachable Upstash/KV database URL in `KV_REST_API_URL` or `UPSTASH_REDIS_REST_URL`, or missing `BLOB_READ_WRITE_TOKEN`.
- **Fix:** Check `GET /api/health` to inspect `storage.provider` and `storage.healthy`. Ensure a healthy **Private Vercel Blob** store (`BLOB_READ_WRITE_TOKEN`) or active **Upstash Redis** store is connected in Vercel Storage, and remove dead `KV_*` URLs.

### `dTelecom Cloud balance is insufficient` (`402`)
- **Cause:** Your dTelecom Cloud project credit balance is exhausted.
- **Fix:** Sign in to [cloud.dtelecom.org](https://cloud.dtelecom.org/) and check your monthly free credits or top up your balance.

### `401 Authentication required` when creating a room
- **Cause:** You had an old pre-upgrade `localStorage` session without the new signed `dspaces_session` `HttpOnly` cookie, or `NEXTAUTH_SECRET` changed.
- **Fix:** Sign out and sign back in once with Solana SIWS or Email OTP to mint a fresh `dspaces_session` cookie.

### Live STT fails to connect or stops immediately
- **Cause:** Browser microphone permission was blocked, no active audio track was available, or dTelecom Cloud credits were insufficient for `/v1/stt/session`.
- **Fix:** Allow microphone access in the browser, verify `GET /api/health` shows `dtelecom.configured: true`, and check that your dTelecom Cloud account has available credits (`$0.004 / min`).

### AI Summary or Ask AI returns an error
- **Cause:** Missing or invalid `OPENROUTER_API_KEY`, insufficient OpenRouter credits, or selected `OPENROUTER_MODEL` temporarily unavailable.
- **Fix:** Verify `OPENROUTER_API_KEY` on Vercel and check your account balance at [openrouter.ai](https://openrouter.ai/). `lib/openrouter.ts` automatically falls back across `google/gemini-3.5-flash-lite` → `anthropic/claude-haiku-5.5` → `openai/gpt-4o-mini` → `openrouter/auto`.

### Email OTP does not arrive
- **Cause:** `EMAIL_USER` / `EMAIL_PASS` missing or Gmail rejected standard password auth.
- **Fix:** Enable 2-Step Verification on your Google Account and generate a 16-character **App Password** for `EMAIL_PASS`. Check the spam folder and ensure you did not hit the 4-requests-per-5-minutes rate limit.
