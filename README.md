# dSpaces

**dSpaces** is a decentralized WebRTC video conferencing, moderated Spaces stage, and Live AI Co-pilot platform built with Next.js 14, distributed SFU media routing, OpenRouter AI, and Solana Mainnet / Email OTP authentication.

- **Live App:** https://dspaces.vercel.app
- **Interactive Documentation:** https://dspaces.vercel.app/docs
- **Health Endpoint:** https://dspaces.vercel.app/api/health

---

## Key Features

- **Decentralized Video Rooms:** Launch instant encrypted WebRTC rooms with HD video grids, screen sharing, pre-join audio/camera studio preview, ranked multi-node automatic failover, and proactive session token renewal.
- **Moderated Spaces Mode:** Run townhalls, AMAs, and panel discussions where listeners join audience-first, raise a hand to request the mic, and get promoted to Speaker or Co-Host with server-verified role enforcement.
- **Live AI Co-pilot & Optional Translation:** Stream real-time speech-to-text across 100+ languages, ask contextual questions mid-call with **Ask AI**, and generate structured meeting summaries, decisions, and action items — with optional Bengali (`BN`) and multilingual translation.
- **Dual Passwordless Authentication:** Sign in via gasless **Solana Mainnet SIWS** (Phantom, Solflare, Backpack) or **6-digit Email OTP**, both minting HMAC-signed `HttpOnly` session cookies and linkable into a single profile.
- **Persistent Collaboration & Reports:** Private durable state storage for room chat, hand-raise queues, profiles, and dedicated meeting reports (`/meetings/[id]`) with Markdown and TXT export.
- **Built-in Interactive Docs (`/docs`):** Full multi-section documentation portal on the live site with instant `⌘K` search, interactive motion graphics, dark/light themes, and API reference.

---

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `DSPACES_MEDIA_API_KEY` | Yes | Real-time decentralized WebRTC SFU & Live STT API key |
| `DSPACES_MEDIA_API_SECRET` | Yes | Real-time decentralized WebRTC SFU & Live STT API secret |
| `OPENROUTER_API_KEY` | Yes (for AI) | OpenRouter API key for meeting recaps, Ask AI, and script normalization |
| `OPENROUTER_MODEL` | No | Primary model (default: `google/gemini-3.5-flash-lite` with automatic fallbacks) |
| `NEXTAUTH_SECRET` | Yes | 32+ character secret for signing `HttpOnly` sessions, OTP hashes, and room auth tokens |
| `BLOB_READ_WRITE_TOKEN` | Production | Private Vercel Blob token for durable serverless state |
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | Optional | Optional Upstash Redis REST store (takes priority over Blob when configured) |
| `EMAIL_USER` / `EMAIL_PASS` | For Email OTP | SMTP credentials (e.g. Gmail + 16-character App Password) for 6-digit login emails |

### 3. Run Locally

```bash
npm run dev
```

Open http://localhost:3000 for the app and http://localhost:3000/docs for the interactive documentation portal.

### 4. Production Build & Typecheck

```bash
npm run typecheck
npm run build
npm run start
```

---

## Documentation

Read the interactive documentation with motion graphics at **https://dspaces.vercel.app/docs**, or browse the repository guides directly:

- [Documentation Index](DOCS.md)
- [System Architecture](docs/architecture.md)
- [Real-Time Media & Live STT](docs/realtime-media-and-stt.md)
- [API Reference](docs/api-reference.md)
- [Deployment & Troubleshooting](docs/deployment-and-troubleshooting.md)

---

## Project Structure

```text
app/
  page.tsx                 # Landing experience & authenticated workspace dashboard
  room/page.tsx            # Decentralized WebRTC room, Spaces stage, Chat & AI Co-pilot
  docs/page.tsx            # Interactive Documentation portal (Overview)
  docs/[slug]/page.tsx     # Multi-section Docs pages (11 guides across 4 sectors)
  meetings/                # Meeting history & full AI meeting report pages
  profile/                 # Identity linking, avatar upload & workspace preferences
  api/                     # 22 server-verified Next.js Route Handlers
components/
  DocsShell.tsx            # 3-column interactive Docs shell with ⌘K search & scroll-spy
  DocsMotionGraphics.tsx   # Interactive motion graphics for routing, Spaces, AI & auth
  AppShell.tsx             # Authenticated dashboard navigation & command palette
  ImportantMeetingStage.tsx# Moderated Spaces stage grid & speaker strip
  PreJoinLobby.tsx         # Pre-join studio camera/mic preview & room summary
lib/
  docs-content.ts          # Structured catalog for live /docs portal
  openrouter.ts            # OpenRouter AI client with resilient model fallback chain
  kv.ts                    # Storage adapter (Upstash Redis -> Private Vercel Blob -> Local FS)
  session.ts               # HMAC-SHA256 HttpOnly session cookie management
  siws.ts                  # Ed25519 Sign-In With Solana verification
```

---

## License

MIT
