# dSpaces System Architecture

dSpaces combines Next.js 14 App Router, decentralized WebRTC SFU edge routing, streaming speech-to-text, OpenRouter AI orchestration, and serverless durable storage into one cohesive real-time platform.

Interactive version with animated architecture diagrams: **https://dspaces.vercel.app/docs/architecture**

---

## High-Level Topology

```text
Browser (Next.js App Router + WebRTC Client + WebAudio PCM16)
  │
  ├── HTTPS REST ──► Vercel Route Handlers (/api/*)
  │                    ├── Auth Layer: Ed25519 SIWS + HMAC Email OTP -> HttpOnly dspaces_session
  │                    ├── Media Coordinator: Mints SFU join tokens + ranked fallbackUrls + /api/extend-token
  │                    ├── Live STT Coordinator: Issues single-use WSS transcription sessions (/api/stt-session)
  │                    ├── OpenRouter AI: Summaries, Ask AI & optional Bengali/multilingual translation
  │                    └── Durable Storage: Upstash Redis -> Private Vercel Blob -> Local FS (dev)
  │
  ├── WebRTC (DTLS-SRTP) ──► Decentralized SFU Edge Mesh (Ranked Multi-Node Failover)
  │
  └── WebSocket (PCM16) ───► Streaming STT Edge Endpoint (Real-Time Subtitles)
```

---

## 1. Identity & Session Layer

1. **Solana SIWS (`GET /api/siws` & `POST /api/siws`)**
   - Server issues a 5-minute single-use cryptographic challenge nonce (`GET /api/siws`).
   - Wallet signs an off-chain UTF-8 SIWS message (zero gas, no on-chain transaction).
   - Server consumes the nonce (preventing replay), verifies the Ed25519 signature via Node's `crypto.verify`, and binds the wallet identity to a signed `HttpOnly` `dspaces_session` cookie (`POST /api/siws`).
   - Enforces strict bidirectional Wallet ↔ Email uniqueness across `idx_wallet_*` and `idx_email_*` indexes so linked credentials resolve to one canonical `uid` and can never spawn duplicate accounts or bind to another profile.
2. **Passwordless Email OTP (`POST /api/send-otp` & `POST /api/verify-otp`)**
   - Sends a 6-digit OTP via Nodemailer SMTP and stores only its HMAC-SHA256 hash in `HttpOnly` cookies.
   - Enforces rate limits and max 5 verification attempts using constant-time digest comparisons (`crypto.timingSafeEqual`).
3. **Scoped Room Authorization**
   - Every room join returns a short-lived HMAC-signed `roomAuthToken` bound to `(room, identity, role)`.
   - All moderation, chat, avatar sync, and AI endpoints verify this bearer token server-side.

---

## 2. Real-Time Media & Spaces State Machine

- **Standard Video Rooms:** Guest Mode and signed-in participants receive `canPublish: true` and `canSubscribe: true` upon entering.
- **Moderated Spaces Mode (`mode=important`):**
  - Strictly login-protected (Email OTP or Solana Wallet required; unauthenticated guests receive HTTP `401`).
  - The authenticated host joins as `host` with publishing and moderation privileges.
  - Other signed-in participants enter as `listener` (`canPublish: false`).
  - Listeners click **Raise Hand** (`POST /api/room-signals`), notifying the host & co-hosts in real time.
  - Host or Co-Host promotes listeners to `speaker` or `cohost` (`POST /api/update-participant`), dynamically updating SFU publish permissions and syncing participant metadata in real time.

---

## 3. Durable Storage Adapter (`lib/kv.ts`)

dSpaces automatically selects the highest-priority durable store available:

1. **Upstash Redis REST** (when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set).
2. **Private Vercel Blob Store** (default in Vercel production via `BLOB_READ_WRITE_TOKEN`, using `access: "private"` so state objects are never publicly exposed).
3. **Local Filesystem** (`.dspaces-data/` fallback in local development).

---

## 4. OpenRouter AI Pipeline (`lib/openrouter.ts`)

- All AI calls run strictly server-side using `OPENROUTER_API_KEY`.
- Primary model defaults to `google/gemini-3.5-flash-lite` (overrideable via `OPENROUTER_MODEL`), with automatic resilient fallback across `anthropic/claude-haiku-5.5` → `openai/gpt-4o-mini` → `openrouter/auto`.
- English is the default language across the workspace, with optional Bengali (`BN`) and multilingual translation available on demand inside **AI Co-pilot** and **Meeting Reports**.
