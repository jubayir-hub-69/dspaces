<div align="center">

<br />

<h1>dSpaces</h1>

<p>
  <strong>Decentralized WebRTC Video Rooms, Moderated Spaces Stages &amp; Live AI Co-pilot</strong>
</p>

<p>
  Peer-routed real-time collaboration with ranked multi-node SFU failover, gasless Solana Mainnet SIWS &amp; Email OTP authentication, live 100+ language streaming transcription, and OpenRouter AI meeting intelligence.
</p>

<p>
  <a href="https://dspaces.vercel.app">
    <img src="https://img.shields.io/badge/Live_App-dspaces.vercel.app-7C5CFF?style=for-the-badge&logo=vercel&logoColor=white" alt="Live App" />
  </a>
  <a href="https://dspaces.vercel.app/docs">
    <img src="https://img.shields.io/badge/Interactive_Docs-%2Fdocs-0E7490?style=for-the-badge&logo=readthedocs&logoColor=white" alt="Interactive Docs" />
  </a>
  <a href="https://dspaces.vercel.app/api/health">
    <img src="https://img.shields.io/badge/System_Health-Live_JSON-10B981?style=for-the-badge&logo=statuspage&logoColor=white" alt="Health Endpoint" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/Next.js-14_App_Router-0F172A?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 14" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Media-Decentralized_WebRTC_SFU-7C5CFF?style=flat-square&logo=webrtc&logoColor=white" alt="WebRTC SFU" />
  <img src="https://img.shields.io/badge/Auth-Solana_SIWS_%2B_Email_OTP-14F195?style=flat-square&logo=solana&logoColor=0F172A" alt="Solana SIWS and Email OTP" />
  <img src="https://img.shields.io/badge/AI-OpenRouter_Multi--Model-F59E0B?style=flat-square&logo=openai&logoColor=white" alt="OpenRouter AI" />
  <img src="https://img.shields.io/badge/License-MIT-64748B?style=flat-square" alt="MIT License" />
</p>

<p>
  <a href="https://dspaces.vercel.app"><strong>Launch App</strong></a> &nbsp;·&nbsp;
  <a href="https://dspaces.vercel.app/docs"><strong>Interactive Docs</strong></a> &nbsp;·&nbsp;
  <a href="#system-architecture"><strong>Architecture</strong></a> &nbsp;·&nbsp;
  <a href="#api-surface-22-route-handlers"><strong>API Reference</strong></a> &nbsp;·&nbsp;
  <a href="#quick-start"><strong>Quick Start</strong></a>
</p>

<br />

<a href="https://dspaces.vercel.app/docs">
  <img src="public/images/docs-hero-collaboration.jpg" alt="dSpaces real-time decentralized collaboration studio" width="100%" />
</a>

<sub><em>Real-time peer-routed video collaboration, moderated Spaces stages, and Live AI notes — powered by dSpaces.</em></sub>

</div>

<br />

---

## Core Platform Pillars

<table>
  <tr>
    <td width="33.3%" valign="top">
      <a href="https://dspaces.vercel.app/docs/spaces">
        <img src="public/images/docs-spaces-hosts.jpg" alt="Moderated Spaces Stage Mode" width="100%" />
      </a>
      <br /><br />
      <strong>Moderated Spaces Stage</strong>
      <br />
      <sub>Run live townhalls, AMAs, and panel sessions. Guests enter audience-first, raise a hand to request the mic, and get promoted to Speaker or Co-Host with server-verified SFU publish grants.</sub>
      <br /><br />
      <a href="https://dspaces.vercel.app/docs/spaces">Explore Spaces Docs →</a>
    </td>
    <td width="33.3%" valign="top">
      <a href="https://dspaces.vercel.app/docs/ai-copilot">
        <img src="public/images/docs-ai-workspace.jpg" alt="Live AI Co-pilot & Optional Translation" width="100%" />
      </a>
      <br /><br />
      <strong>Live AI Co-pilot</strong>
      <br />
      <sub>Stream real-time 16 kHz speech-to-text across 100+ languages, query transcripts mid-call with <strong>Ask AI</strong>, and generate structured summaries &amp; action items with optional Bengali (<code>BN</code>) translation.</sub>
      <br /><br />
      <a href="https://dspaces.vercel.app/docs/ai-copilot">Explore AI Co-pilot Docs →</a>
    </td>
    <td width="33.3%" valign="top">
      <a href="https://dspaces.vercel.app/docs/authentication">
        <img src="public/images/docs-security-auth.jpg" alt="Zero-Trust Dual Authentication" width="100%" />
      </a>
      <br /><br />
      <strong>Zero-Trust Dual Identity</strong>
      <br />
      <sub>Authenticate via gasless <strong>Solana Mainnet SIWS</strong> (Phantom, Solflare, Backpack) or <strong>6-digit Email OTP</strong>. Both issue HMAC-signed <code>HttpOnly</code> sessions and link seamlessly into one profile.</sub>
      <br /><br />
      <a href="https://dspaces.vercel.app/docs/authentication">Explore Security Docs →</a>
    </td>
  </tr>
</table>

### Highlights at a Glance

| Capability | Architectural Guarantee |
| :--- | :--- |
| **Decentralized Video Rooms** | Start or join normal calls instantly in **Guest Mode** (no login needed) or signed in, with pre-join studio preview, adaptive HD grid, multi-node failover, and proactive `/api/extend-token` renewal. |
| **Important Calls (Spaces)** | **Strictly login-protected** (Email OTP or Solana Wallet required server-side via HTTP `401` gate). Audience-first `listener` role (`canPublish: false`), hand-raise signals (`/api/room-signals`), and Host/Co-Host promotion (`/api/update-participant`). |
| **Live Streaming STT & AI** | Browser WebAudio PCM16 downsampling streamed to dedicated WSS STT endpoints (`/api/stt-session`), DataChannel caption broadcast, and OpenRouter AI with 4-tier automatic model fallback. |
| **Persistent Reports & Export** | Durable room chat, deduplicated transcripts, and dedicated post-call report pages (`/meetings/[id]`) with one-click Markdown and TXT export. |
| **Built-In Interactive `/docs`** | 11 structured documentation guides across 4 sectors featuring instant `⌘K` search, interactive motion graphics, Dark/Light themes, and copyable API snippets. |

---

## System Architecture

### 1. End-to-End Platform & Multi-Node Media Topology

dSpaces separates **real-time media transport**, **streaming speech transcription**, **serverless control-plane security**, and **durable state persistence** into distinct fault-isolated planes.

```mermaid
flowchart TB
  subgraph Client["Browser Studio (Next.js 14 App Router)"]
    UI["Landing · Dashboard · Pre-Join Lobby · Live Room · /docs"]
    RTC["WebRTC Media Engine + Auto-Failover Controller"]
    Audio["WebAudio 16kHz Mono PCM16 Downsampler"]
  end

  subgraph ControlPlane["Vercel Serverless Control Plane (/api/*)"]
    Auth["Auth Engine (Ed25519 SIWS + HMAC Email OTP)"]
    MediaCtrl["Media Coordinator (/api/create-room · /api/get-token · /api/extend-token)"]
    ModCtrl["Moderation & Collaboration (/api/update-participant · /api/mute · /api/kick · /api/room-chat)"]
    AICtrl["AI Orchestrator (/api/stt-session · /api/ai-native-script · /api/ai-summary · /api/ai-chat)"]
  end

  subgraph MediaMesh["Decentralized Media & STT Edge Plane"]
    SFU1["Primary Edge SFU Node (Geo-Nearest)"]
    SFU2["Ranked Fallback SFU Nodes (Auto-Switch)"]
    STT["Dedicated Streaming STT WebSocket"]
  end

  subgraph Intelligence["OpenRouter Resilient AI Fallback Chain"]
    M1["1. google/gemini-3.5-flash-lite"]
    M2["2. anthropic/claude-haiku-5.5"]
    M3["3. openai/gpt-4o-mini"]
    M4["4. openrouter/auto"]
    M1 -.-> M2 -.-> M3 -.-> M4
  end

  subgraph Storage["Durable Storage Adapter (lib/kv.ts)"]
    S1["Priority 1: Upstash Redis REST"]
    S2["Priority 2: Private Vercel Blob Store"]
    S3["Priority 3: Local FS (.dspaces-data dev)"]
    S1 -.-> S2 -.-> S3
  end

  UI -->|"HTTPS + HttpOnly Cookie / Room Bearer"| ControlPlane
  RTC <-->|"DTLS-SRTP Audio/Video + DataChannels"| SFU1
  RTC -.->|"Ranked Fallback on Node Failure"| SFU2
  Audio -->|"16kHz PCM16 Binary Frames"| STT

  Auth --> Storage
  MediaCtrl -->|"Mint Scoped JWT + fallbackUrls"| SFU1
  ModCtrl -->|"Server-Verified Track & Role Grants"| SFU1
  ModCtrl --> Storage
  AICtrl -->|"Provision Scoped WSS Token"| STT
  AICtrl -->|"Server-Side Prompting"| Intelligence
```

---

### 2. Authentication, Room Token & Spaces Stage Lifecycle

Every privileged action—room creation, role promotion, remote moderation, chat persistence, and AI inference—is verified server-side via either an HMAC-signed `HttpOnly` session cookie or a room-scoped `roomAuthToken`.

```mermaid
sequenceDiagram
  autonumber
  participant User as Host / Participant
  participant API as dSpaces API (Vercel)
  participant Store as Durable Store (Blob / Redis)
  participant SFU as Decentralized SFU Edge

  Note over User,API: Phase 1 — Passwordless Cryptographic Authentication
  User->>API: GET /api/siws (or POST /api/send-otp)
  API->>Store: Store single-use 5m nonce (or HMAC OTP cookie)
  User->>API: POST /api/siws (Ed25519 Signature) / POST /api/verify-otp
  API-->>User: Set-Cookie: dspaces_session (HMAC-SHA256, HttpOnly, SameSite=Lax)

  Note over User,SFU: Phase 2 — Room Provisioning & Multi-Node Join
  User->>API: POST /api/create-room { mode: "important" }
  API->>Store: Persist host UID & Spaces room config
  User->>API: POST /api/get-token { room, username }
  API->>SFU: Mint WebRTC JWT + geo-ranked fallbackUrls
  API-->>User: { token, url, fallbackUrls, expiresAt, roomAuthToken, role }
  User->>SFU: Establish encrypted WebRTC DTLS-SRTP session
  SFU-->>User: Stream adaptive HD tracks & DataChannel events

  Note over User,SFU: Phase 3 — Moderated Spaces Stage & Proactive Renewal
  User->>API: POST /api/room-signals (Audience raises hand)
  API->>Store: Append to durable hand-raise queue
  User->>API: POST /api/update-participant (Host promotes Listener to Speaker)
  API->>SFU: Dynamically grant canPublish = true + sync metadata
  User->>API: POST /api/extend-token (Background renewal prior to expiresAt)
  API-->>User: Refreshed WebRTC JWT + extended expiresAt
```

---

### 3. Live AI Co-pilot & Optional Translation Pipeline

```mermaid
flowchart LR
  Mic["Participant Microphone"] --> PCM["WebAudio 16kHz Mono PCM16"]
  PCM --> WSS["Streaming STT WebSocket (/api/stt-session)"]
  WSS --> DC["WebRTC DataChannel (dspaces-transcript-v1)"]
  DC --> Log["Durable Room Transcript (/api/transcription-agent)"]
  Log --> Norm["Optional Script Normalization (/api/ai-native-script)"]
  Norm --> OR["OpenRouter Resilient Model Chain"]
  OR --> Sum["Structured Recap & Action Items (/api/ai-summary)"]
  OR --> QA["Live In-Call Q&A (/api/ai-chat)"]
  Sum --> Lang["English Default · Optional Bengali (BN) / Bilingual Export"]
  Lang --> Report["Printable Meeting Report (/meetings/[id] · MD / TXT)"]
```

---

## Security & Trust Boundary Matrix

| Security Layer | Implementation | Protection Scope |
| :--- | :--- | :--- |
| **Session Cookies** | HMAC-SHA256 signed `dspaces_session` (`HttpOnly`, `SameSite=Lax`, `Secure` in prod) | Prevents XSS token theft and client-side session tampering |
| **Solana SIWS** | Server-issued single-use 5-minute nonce + Node `crypto.verify` Ed25519 verification | Eliminates signature replay attacks; zero gas, off-chain signing |
| **Email OTP** | HMAC-hashed OTP in `HttpOnly` cookies, constant-time `crypto.timingSafeEqual`, max 5 attempts | Blocks brute-force guessing and timing side-channels |
| **Room Authorization** | Short-lived HMAC `roomAuthToken` bound to `(room, identity, role)` | Prevents unauthorized guests from calling mute, kick, or promote APIs |
| **Avatar & Input Hygiene** | Strict allowlist validation (`https://` or sanitized `data:image/webp;base64,...`) | Blocks `javascript:` / SVG XSS injection via profile avatars |
| **Private Durable Storage** | Private Vercel Blob (`access: "private"`) or authenticated Upstash Redis REST | Ensures room state, transcripts, and profiles are never publicly exposed |

---

## Technology Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Application Framework** | Next.js 14 (App Router), React 18, TypeScript 5 | Hybrid SSG (`/docs`), dynamic SSR (`/meetings/[id]`), and 22 API Route Handlers |
| **Styling & Design System** | Tailwind CSS 3, Semantic CSS Tokens, Native `<dialog>` | Responsive Dark & Light themes, motion-reduced animations, accessible `⌘K` search |
| **Real-Time Media & STT** | Decentralized WebRTC SFU SDK & WebAudio PCM16 | Low-latency multi-node WebRTC routing, proactive token extension, live STT |
| **AI Intelligence** | OpenRouter API (`google/gemini-3.5-flash-lite` + 3 fallbacks) | Structured summaries, Ask AI Q&A, native-script restoration, optional Bengali translation |
| **Identity & Wallets** | Solana Mainnet Wallet Adapter (Phantom, Solflare, Backpack), Nodemailer | Dual passwordless onboarding with unified cross-device identity linking |
| **Durable Storage** | Upstash Redis REST / Private Vercel Blob / Local FS | Zero-config serverless persistence with automatic backend detection |

---

## API Surface (22 Route Handlers)

<details>
<summary><strong>Click to expand all 22 verified Next.js API Route Handlers</strong></summary>

<br />

### System & Authentication

| Route | Methods | Auth | Responsibility |
| :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | Public | Live JSON readiness check for storage, media SFU config, and active AI model |
| `/api/siws` | `GET`, `POST` | Public | Issues single-use SIWS challenge nonce and verifies Ed25519 Solana signature |
| `/api/send-otp` | `POST` | Rate-Limited | Sends 6-digit login OTP via SMTP and stores its HMAC digest |
| `/api/verify-otp` | `POST` | OTP Cookie | Verifies 6-digit OTP (max 5 attempts) and sets `dspaces_session` |
| `/api/session` | `GET`, `DELETE` | Session Cookie | Hydrates verified user session or signs out cleanly |
| `/api/global-db` | `POST` | Mixed / Session | Account uniqueness `CHECK`, `GET_ACCOUNT`, `LINK`, and `UPDATE_PROFILE` |

### Rooms, WebRTC & Moderation

| Route | Methods | Auth | Responsibility |
| :--- | :--- | :--- | :--- |
| `/api/create-room` | `POST` | Guest (Normal) / Session (Important) | Creates a normal call (Guest or signed-in) or Important Spaces room (signed-in only) |
| `/api/get-token` | `POST` | Guest (Normal) / Session (Important) | Mints WebRTC SFU JWT, geo-ranked `fallbackUrls`, `expiresAt`, and `roomAuthToken` (401 for guests on Important calls) |
| `/api/extend-token` | `POST` | Room Bearer | Proactively extends an active WebRTC token before hard expiry |
| `/api/update-participant` | `POST` | Host / Co-Host | Promotes/demotes Spaces roles (`listener`, `speaker`, `cohost`) & SFU publish grants |
| `/api/mute` | `POST` | Host / Co-Host | Server-enforced remote microphone/camera mute |
| `/api/kick` | `POST` | Host / Co-Host | Disconnects a disruptive participant from the live SFU room |
| `/api/room-signals` | `GET`, `POST` | Room Bearer | Coordinates Spaces hand-raise signals and durable room state flags |
| `/api/room-chat` | `GET`, `POST` | Room Bearer | Loads and appends deduplicated persistent room chat (sender-only write pattern) |
| `/api/sync-avatar` | `POST` | Session / Bearer | Sanitizes and broadcasts participant avatar updates across the room |
| `/api/webhook` | `POST` | Signed Webhook | Processes optional real-time media participant lifecycle events |

### Live Streaming STT & OpenRouter AI

| Route | Methods | Auth | Responsibility |
| :--- | :--- | :--- | :--- |
| `/api/stt-session` | `POST`, `PATCH` | Session / Bearer | Creates or extends a scoped WebSocket Streaming STT session |
| `/api/transcription-agent` | `GET`, `POST`, `DELETE` | Room Bearer | Reads, appends, or clears durable room transcript segments |
| `/api/ai-native-script` | `POST` | Session / Bearer | Restores romanized multilingual lines into clean native script |
| `/api/ai-summary` | `POST` | Session / Bearer | Generates structured meeting recaps in English, Bengali, or Both |
| `/api/ai-chat` | `POST` | Session / Bearer | Context-aware Ask AI Q&A grounded in the room's live transcript |
| `/api/transcribe-chunk` | `POST` | Room Bearer | Compatibility endpoint routing legacy callers to streaming `/api/stt-session` |

</details>

---

## Quick Start

### Prerequisites

- **Node.js `20.18.0+`** (Node 22 LTS recommended)
- Credentials for decentralized WebRTC SFU media, OpenRouter AI, SMTP (for Email OTP), and Vercel Blob or Upstash Redis (for production state)

### 1. Clone & Install

```bash
git clone https://github.com/jubayir-hub-69/dspaces.git
cd dspaces
npm install
```

### 2. Configure Environment Variables

```bash
cp .env.example .env.local
```

<details open>
<summary><strong>Environment Variable Reference</strong></summary>

<br />

| Variable | Required | Description |
| :--- | :---: | :--- |
| `DSPACES_MEDIA_API_KEY` | **Yes** | Real-time decentralized WebRTC SFU & Streaming STT API key |
| `DSPACES_MEDIA_API_SECRET` | **Yes** | Real-time decentralized WebRTC SFU & Streaming STT API secret |
| `OPENROUTER_API_KEY` | **Yes (AI)** | OpenRouter API key powering summaries, Ask AI, and script restoration |
| `OPENROUTER_MODEL` | Optional | Primary LLM model (default: `google/gemini-3.5-flash-lite` + 3 fallbacks) |
| `NEXTAUTH_SECRET` | **Yes** | 32+ char random secret (`openssl rand -hex 32`) for sessions, OTP & room tokens |
| `BLOB_READ_WRITE_TOKEN` | **Prod** | Private Vercel Blob token for durable serverless state storage |
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | Optional | Optional Upstash Redis REST store (takes priority over Blob when set) |
| `EMAIL_USER` / `EMAIL_PASS` | **OTP** | SMTP account and 16-character App Password for 6-digit Email OTP delivery |

</details>

### 3. Run Development Server

```bash
npm run dev
```

- **App:** `http://localhost:3000`
- **Interactive Docs:** `http://localhost:3000/docs`
- **Health Check:** `http://localhost:3000/api/health`

### 4. Typecheck & Production Build

```bash
npm run typecheck
npm run build
npm run start
```

### 5. Verify Production Health

```bash
curl -s https://dspaces.vercel.app/api/health
```

```json
{
  "ok": true,
  "storage": { "provider": "blob", "durable": true, "healthy": true },
  "media": { "configured": true, "network": "decentralized-sfu" },
  "ai": {
    "provider": "openrouter",
    "configured": true,
    "model": "google/gemini-3.5-flash-lite"
  }
}
```

---

## Documentation Hub

Browse the full **interactive documentation portal** with motion graphics and `⌘K` instant search at **[https://dspaces.vercel.app/docs](https://dspaces.vercel.app/docs)**:

| Sector | Live Interactive Guides | Repository Reference |
| :--- | :--- | :--- |
| **Get Started** | [Overview](https://dspaces.vercel.app/docs) · [Quickstart](https://dspaces.vercel.app/docs/quickstart) | [DOCS.md](DOCS.md) |
| **Core Features** | [Video Rooms](https://dspaces.vercel.app/docs/rooms) · [Spaces Stage](https://dspaces.vercel.app/docs/spaces) · [AI Co-pilot](https://dspaces.vercel.app/docs/ai-copilot) · [Collaboration](https://dspaces.vercel.app/docs/collaboration) | [docs/realtime-media-and-stt.md](docs/realtime-media-and-stt.md) |
| **Auth & Security** | [Authentication](https://dspaces.vercel.app/docs/authentication) · [Security Architecture](https://dspaces.vercel.app/docs/security) | [docs/architecture.md](docs/architecture.md) |
| **Developers** | [System Architecture](https://dspaces.vercel.app/docs/architecture) · [API Reference](https://dspaces.vercel.app/docs/api-reference) · [Deployment](https://dspaces.vercel.app/docs/deployment) | [docs/api-reference.md](docs/api-reference.md) · [docs/deployment-and-troubleshooting.md](docs/deployment-and-troubleshooting.md) |

---

## Repository Blueprint

<details>
<summary><strong>Inspect project directory structure</strong></summary>

```text
dspaces/
├── app/
│   ├── page.tsx                    # Public landing experience & authenticated workspace home
│   ├── docs/
│   │   ├── page.tsx                # Live interactive Documentation portal (Overview)
│   │   └── [slug]/page.tsx         # Statically prerendered Docs guides (10 sub-pages)
│   ├── room/page.tsx               # Pre-join lobby, WebRTC studio, Spaces stage & AI Co-pilot
│   ├── meetings/                   # Searchable history & printable AI report viewer ([id])
│   ├── profile/page.tsx            # Identity linking, 160x160 WebP avatar & theme settings
│   └── api/                        # 22 server-verified Next.js Route Handlers
├── components/
│   ├── DocsShell.tsx               # 3-column Docs shell with ⌘K search, TOC & theme switch
│   ├── DocsMotionGraphics.tsx      # Interactive SVG & state-machine architectural explainers
│   ├── AppShell.tsx                # Workspace sidebar, header & global command palette
│   ├── PreJoinLobby.tsx            # Studio camera preview, 12-bar mic meter & device selectors
│   ├── RoomVideoConference.tsx     # Adaptive HD grid/focus stage + persistent room chat
│   ├── ImportantMeetingStage.tsx   # Moderated Spaces speaker stage, audience & role controls
│   └── WalletProvider.tsx          # Solana Mainnet Wallet Adapter + strict SIWS gate
├── lib/
│   ├── docs-content.ts             # Structured 4-sector / 11-page documentation catalog
│   ├── openrouter.ts               # OpenRouter client with 4-tier automatic model fallback
│   ├── kv.ts                       # Durable storage waterfall (Upstash -> Private Blob -> FS)
│   ├── session.ts                  # HMAC-SHA256 HttpOnly sessions & sliding rate limiter
│   └── siws.ts                     # Ed25519 Sign-In With Solana cryptographic verification
├── docs/                           # Markdown architecture, media, API & deployment guides
└── public/images/                  # Photorealistic studio editorial photography
```

</details>

---

<div align="center">

Built with precision for decentralized real-time collaboration.

**[Live App](https://dspaces.vercel.app)** &nbsp;·&nbsp; **[Interactive Docs](https://dspaces.vercel.app/docs)** &nbsp;·&nbsp; **[API Reference](https://dspaces.vercel.app/docs/api-reference)** &nbsp;·&nbsp; **[License: MIT](LICENSE)**

</div>
