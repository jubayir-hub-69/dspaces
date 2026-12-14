# dSpaces

**Meet without middlemen.** Decentralized WebRTC video rooms and Spaces audio/video stages powered by **[dTelecom Cloud v4](https://dtelecom.org/)**, with **Solana Mainnet SIWS** & **Email OTP** authentication, real-time **dTelecom Cloud Streaming STT**, and bilingual (English + বাংলা) AI meeting notes via **[OpenRouter](https://openrouter.ai/)**.

---

## Key Features

- **Decentralized WebRTC Rooms (dTelecom Cloud v4):** Low-latency audio, video, and HD screen sharing routed through dTelecom's global SFU network with ranked `fallbackUrls` failover and proactive token extension before hard TTL expiry.
- **Spaces Stage Mode (Important Meetings):** Host-moderated stage rooms for townhalls, AMAs, and community calls. Listeners join muted and click **✋ Raise Hand**; hosts and co-hosts promote speakers, assign co-hosts, mute tracks, or move speakers back to the audience.
- **Live Streaming STT + OpenRouter AI Co-pilot:** Real-time speech-to-text powered by dTelecom Cloud Streaming STT (`~100` languages) paired with OpenRouter AI for native-script restoration (বাংলা, हिन्दी, English), in-call Q&A (**Ask AI**), and structured bilingual meeting recaps.
- **Dual Identity & Unified Sessions:** Gasless **Sign-In With Solana (SIWS)** (Phantom, Solflare, Backpack on Solana Mainnet) or passwordless 6-digit **Email OTP** — backed by HMAC-SHA256 signed `HttpOnly` session cookies and account linking in Settings.
- **Studio Pre-Join Lobby & Clean UX:** Test camera framing, live 12-bar microphone levels, and input devices before entering; calm dark & light theme support, keyboard shortcuts (`M`, `V`, `⌘K`), floating emoji reactions, and printable AI reports.
- **Resilient Durable Storage:** Automatic storage priority supporting Upstash Redis REST (JSON POST) and Private Vercel Blob (`@vercel/blob`) so room roles, avatars, chat history, and transcripts survive across serverless invocations.

---

## System Architecture

```mermaid
flowchart LR
    User["Browser Studio (Next.js 14)"]

    subgraph Auth["Verified Identity Layer"]
        SIWS["/api/siws (Solana Mainnet)"]
        OTP["/api/send-otp & /api/verify-otp"]
        SESS["/api/session (HttpOnly HMAC Cookie)"]
    end

    subgraph Media["dTelecom Cloud v4"]
        TOK["/api/get-token & /api/extend-token"]
        SFU["dTelecom SFU + Ranked fallbackUrls"]
        STTAPI["/api/stt-session"]
        STTWS["dTelecom Cloud Streaming STT (WSS)"]
    end

    subgraph AI["OpenRouter AI"]
        OR["/api/ai-summary · /api/ai-chat · /api/ai-native-script"]
    end

    Store[("Durable State\n(Private Vercel Blob / Upstash Redis)")]

    User --> SIWS & OTP --> SESS
    User --> TOK --> SFU
    User <-->|WebRTC Media + DataChannel| SFU
    User --> STTAPI --> STTWS
    User <-->|16kHz PCM16 Stream| STTWS
    User --> OR
    SESS & TOK & STTAPI --> Store
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Framework** | Next.js `14.2.35` (App Router), React `18`, TypeScript `5` (`strict: true`), Tailwind CSS `3` |
| **Real-Time Media & STT** | `@dtelecom/server-sdk-js@^4.4.0` (`CloudClient`), `@dtelecom/livekit-client@^1.13.2`, `@dtelecom/components-react@^1.0.47`, `@dtelecom/components-styles@^1.0.28` |
| **AI Summaries & Q&A** | OpenRouter Chat Completions API (configurable `OPENROUTER_MODEL` with automatic fallback chain) |
| **Authentication** | Solana Wallet Adapter + `@solana/wallet-standard-util` (SIWS), Nodemailer Email OTP, signed `HttpOnly` cookie (`dspaces_session`) |
| **Durable Storage** | Private Vercel Blob (`@vercel/blob@^2.3.0`) or Upstash Redis REST (`UPSTASH_REDIS_REST_*`) |

---

## Quick Start

### Prerequisites

- **Node.js `20.18.0+`** (Node 22+ recommended)
- A **dTelecom Cloud** API key & secret from [cloud.dtelecom.org](https://cloud.dtelecom.org/) (`dtk_live_...` / `dts_...`)
- An **OpenRouter** API key from [openrouter.ai/keys](https://openrouter.ai/keys)
- A **Vercel Blob** store token (`BLOB_READ_WRITE_TOKEN`) or **Upstash Redis** REST credentials (optional for local dev — falls back to in-memory store locally)
- Gmail SMTP / App Password for Email OTP (`EMAIL_USER` / `EMAIL_PASS`)

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
| --- | --- | --- |
| `DTELECOM_API_KEY` | Yes | dTelecom Cloud v4 API key (`dtk_live_...`) |
| `DTELECOM_API_SECRET` | Yes | dTelecom Cloud v4 API secret (`dts_...`) |
| `DTELECOM_CLOUD_URL` | No | Defaults to `https://cloud.dtelecom.org` |
| `OPENROUTER_API_KEY` | Yes (for AI) | OpenRouter API key (`sk-or-v1-...`) |
| `OPENROUTER_MODEL` | No | Preferred model slug (default: `google/gemini-3.5-flash-lite`) |
| `BLOB_READ_WRITE_TOKEN` | Prod | Private Vercel Blob token (preferred durable storage) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Alt Prod | Optional Upstash Redis REST credentials (takes priority if set) |
| `NEXTAUTH_SECRET` | Yes | Strong 32+ char random secret for session cookies, OTP hashes & room auth tokens |
| `EMAIL_USER` / `EMAIL_PASS` | For Email OTP | SMTP username & App Password for 6-digit verification emails |
| `WEBHOOK_URL` | No | Optional HTTPS webhook URL (`https://your-domain/api/webhook`) |

### 3. Run & Build

```bash
# Start local dev server (http://localhost:3000)
npm run dev

# Type-check with strict TypeScript
npm run typecheck

# Production build check
npm run build
```

Check live service health anytime at `GET /api/health`.

---

## Documentation

Detailed technical guides live in the [`docs/`](./docs/) folder (and a quick Bengali + English overview in [`DOCS.md`](./DOCS.md)):

- [Architecture & Security](./docs/architecture.md) — System design, auth cookies, storage priority, and UI tokens
- [dTelecom Cloud v4 & Streaming STT Guide](./docs/dtelecom-v4.md) — `CloudClient`, ranked `fallbackUrls`, hard TTL extension, STT WebSocket protocol, and Spaces moderation
- [API Reference](./docs/api-reference.md) — Complete backend route documentation (`app/api/*`)
- [Deployment & Troubleshooting](./docs/deployment-and-troubleshooting.md) — Vercel setup, env var checklist, and common error fixes

---

## Official dTelecom Ecosystem Links

- **Website:** [dtelecom.org](https://dtelecom.org/)
- **Cloud Dashboard:** [cloud.dtelecom.org](https://cloud.dtelecom.org/)
- **Developer Docs:** [docs.dtelecom.org](https://docs.dtelecom.org/)
- **Whitepaper (v2.0):** [dTelecom_whitepaper.pdf](https://dtelecom.org/dTelecom_whitepaper.pdf)
- **GitHub Organization:** [github.com/dTelecom](https://github.com/dTelecom)
- **dMeet Reference App:** [dmeet.org](https://dmeet.org/) · [@dMeetApp](https://x.com/dMeetApp)
- **Official X / Twitter:** [@dtelecom](https://x.com/dtelecom)

---

## License

MIT
