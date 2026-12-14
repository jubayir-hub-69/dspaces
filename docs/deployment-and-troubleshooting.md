# Deployment & Troubleshooting Guide

Deploy **dSpaces** to Vercel in minutes with zero external database setup required.

Interactive version: **https://dspaces.vercel.app/docs/deployment**

---

## 1. Vercel Deployment Steps

1. Push your repository to GitHub and import it into Vercel.
2. Attach a **Private Vercel Blob Store** (or **Upstash Redis**) in Vercel Storage so `BLOB_READ_WRITE_TOKEN` (or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) is automatically injected.
3. Configure the required environment variables under **Project Settings → Environment Variables** for Production (and Preview if desired):

| Variable | Required | Notes |
| --- | --- | --- |
| `DSPACES_MEDIA_API_KEY` | Yes | Real-time decentralized WebRTC SFU & Live STT API key |
| `DSPACES_MEDIA_API_SECRET` | Yes | Real-time decentralized WebRTC SFU & Live STT API secret |
| `OPENROUTER_API_KEY` | Yes (for AI) | OpenRouter API key for AI summaries and Ask AI |
| `OPENROUTER_MODEL` | No | Default: `google/gemini-3.5-flash-lite` (with automatic fallbacks) |
| `NEXTAUTH_SECRET` | Yes | Generate with `openssl rand -hex 32` |
| `BLOB_READ_WRITE_TOKEN` | Production | Auto-populated when Private Vercel Blob is linked |
| `EMAIL_USER` / `EMAIL_PASS` | For Email OTP | SMTP address and 16-character App Password |

4. Trigger a deployment and inspect `https://<your-domain>/api/health` to confirm:
   - `ok: true`
   - `storage.healthy: true`
   - `media.configured: true`
   - `ai.configured: true`

---

## 2. Local Development

```bash
npm install
cp .env.example .env.local
# Populate .env.local
npm run dev
```

Verify types and production build before pushing:

```bash
npm run typecheck
npm run build
```

---

## 3. Troubleshooting Checklist

### `GET /api/health` returns `503`
- Check `storage.healthy`: verify `BLOB_READ_WRITE_TOKEN` or Upstash Redis variables are present in the active environment.
- Check `media.configured`: ensure `DSPACES_MEDIA_API_KEY` and `DSPACES_MEDIA_API_SECRET` are set without trailing whitespace.

### `401 Authentication required` when creating a room
- Sign out and sign back in once with Solana SIWS or Email OTP to refresh the signed `HttpOnly` `dspaces_session` cookie.
- Ensure `NEXTAUTH_SECRET` is set consistently across all serverless functions.

### AI Summary or Ask AI fails or times out
- Confirm `OPENROUTER_API_KEY` is valid and has active credits.
- dSpaces automatically retries through its fallback chain (`google/gemini-3.5-flash-lite` → `anthropic/claude-haiku-5.5` → `openai/gpt-4o-mini` → `openrouter/auto`) if a single model returns an error or rate limit.

### Email OTP emails do not arrive
- For Gmail SMTP, enable **2-Step Verification** on the sender account and generate a 16-character **App Password** for `EMAIL_PASS` (regular account passwords are rejected by Gmail).

### Browser blocks camera/microphone preview
- WebRTC media capture requires HTTPS in production (or `http://localhost` locally). Verify browser site permissions allow microphone and camera access.
