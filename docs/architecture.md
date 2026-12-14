# dSpaces Architecture & Security

This document describes how dSpaces connects browser WebRTC clients, verified server sessions, durable serverless storage, dTelecom Cloud v4 media/STT, and OpenRouter AI.

---

## 1. High-Level Request & Media Flow

```mermaid
sequenceDiagram
    participant U as Browser Client
    participant API as Next.js Route Handlers
    participant DB as Private Vercel Blob / Upstash
    participant DT as dTelecom Cloud v4
    participant OR as OpenRouter AI

    U->>API: Sign in via /api/siws or /api/verify-otp
    API->>DB: Upsert per-account record (account_<uid>)
    API-->>U: Set HttpOnly HMAC cookie (dspaces_session)

    U->>API: POST /api/create-room (requires session)
    API->>DB: Store RoomState (hostId = session.uid, mode)

    U->>API: POST /api/get-token (room, username, avatar)
    API->>DT: cloud.createToken({ room, identity: uid, ttl: "6h", grants })
    DT-->>API: { token, wsUrl, fallbackUrls, sessionId, region, expiresAt }
    API-->>U: LiveKit token + wsUrl + fallbackUrls + signed roomAuthToken

    U<-->DT: LiveKitRoom connect(wsUrl, token, { fallbackUrls })

    U->>API: POST /api/stt-session (Bearer roomAuthToken)
    API->>DT: cloud.stt.createSession({ duration: "30m", language, webrtcSessionId })
    DT-->>API: { sessionId, token, streamUrl, expiresAt }
    U<-->DT: WebSocket PCM16 16kHz audio -> live partials & finals

    U->>API: POST /api/ai-summary (Bearer roomAuthToken)
    API->>OR: Chat Completions (OPENROUTER_MODEL + fallback chain)
    OR-->>API: Structured English / বাংলা summary
```

---

## 2. Authentication & Authorization Model

dSpaces enforces two distinct server-verified credentials so client-side state can never spoof host privileges or consume API quotas anonymously:

1. **`dspaces_session` (`HttpOnly`, `SameSite=Lax`, `Secure` in prod):**
   - Signed with `HMAC-SHA256` using `NEXTAUTH_SECRET` (`lib/session.ts`).
   - Issued exclusively by `POST /api/siws` (after cryptographic Ed25519 signature + one-time nonce verification) and `POST /api/verify-otp` (after constant-time HMAC verification with max 5 brute-force attempts).
   - Carries a stable `uid` (`w_<wallet>` or `e_<sha256(email)>`), so renaming your display name never breaks host ownership.
   - Required to create rooms (`POST /api/create-room`), link identities (`POST /api/global-db` `LINK`), and update account profiles.

2. **`roomAuthToken` (Bearer HMAC-SHA256 token):**
   - Issued alongside the dTelecom LiveKit JWT by `POST /api/get-token` (`lib/dtelecom.ts`).
   - Encodes `{ room, identity, name, role, roomAdmin, sessionId, exp }`.
   - Required on `Authorization: Bearer <roomAuthToken>` for room-scoped backend actions:
     - Moderation: `/api/mute`, `/api/kick`, `/api/update-participant`
     - Token renewal: `/api/extend-token`
     - Live STT sessions: `/api/stt-session`
     - Durable room chat & transcripts: `/api/room-chat`, `/api/transcription-agent`
     - AI endpoints (or valid `dspaces_session` cookie): `/api/ai-summary`, `/api/ai-chat`, `/api/ai-native-script`

3. **Security Hardening:**
   - **No Stored XSS:** Avatar rendering inside `.lk-participant-placeholder` uses strict URL validation (`sanitizeAvatarUrl`) and safe DOM APIs (`createElement` / `textContent`) rather than `innerHTML`.
   - **No Silent Wallet Bypass:** If SIWS verification fails or is rejected, the wallet is disconnected cleanly rather than falling back to unverified login.
   - **Rate Limiting:** Fixed-window rate limits backed by `lib/kv.ts` protect OTP sending, room creation, token minting, STT sessions, and OpenRouter AI endpoints.
   - **No Hardcoded Production Secrets:** `getAuthSecret()` throws in production if `NEXTAUTH_SECRET` is missing or shorter than 16 characters.

---

## 3. Durable Storage Priority (`lib/kv.ts`)

`lib/kv.ts` automatically selects the healthiest configured backend in this strict order:

1. **Upstash Redis REST (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`):**
   - Uses `POST` JSON command arrays (`["SET", key, value, "EX", ttl]`) instead of URL-encoded path segments — completely eliminating `414 URI Too Long` errors on avatars or transcripts.
2. **Private Vercel Blob (`BLOB_READ_WRITE_TOKEN` via `@vercel/blob`):**
   - Stores JSON envelopes under `dspaces-state/<key>.json` with `access: "private"`, `allowOverwrite: true`, `addRandomSuffix: false`, `useCache: false`, and application-level TTL enforcement.
3. **Legacy `KV_REST_API_URL` / `KV_REST_API_TOKEN`:**
   - Supported for backwards compatibility with a **5-minute circuit breaker** so an uninstalled or unreachable legacy KV store never causes cascading `fetch failed` errors.
4. **In-Memory Map Fallback (local development only):**
   - Keeps `npm run dev` working smoothly before cloud storage credentials are added.

### Per-Record Key Design
- Accounts use individual keys (`account_<uid>`, `idx_email_<sha256>`, `idx_wallet_<addr>`) instead of one giant array — preventing concurrent write races.
- Room states (`dspaces_room_<room>`) expire automatically after 7 days and auto-recover stale `agentActive` flags after 6 minutes.
- Uploaded avatars are resized & compressed client-side to `160×160` WebP (`compressAvatarFile` in `lib/account.ts`) before saving.

---

## 4. Directory Map

```text
dspaces/
├── app/
│   ├── page.tsx                  # Landing page (logged-out) & focused Workspace Home (logged-in)
│   ├── dashboard/page.tsx        # Clean redirect /dashboard -> /
│   ├── room/page.tsx             # Token handshake -> PreJoinLobby -> Live Studio -> Recap
│   ├── meetings/
│   │   ├── page.tsx              # Searchable & filterable Meetings & AI Notes hub
│   │   └── [id]/page.tsx         # Printable bilingual AI Meeting Report view
│   ├── profile/page.tsx          # Profile, compressed avatar upload, dual identity linking & settings
│   └── api/                      # Verified serverless route handlers (see docs/api-reference.md)
├── components/
│   ├── AppShell.tsx              # Streamlined sidebar (Home, Meetings & Notes, Settings), Topbar & ⌘K
│   ├── PreJoinLobby.tsx          # Live camera preview, 12-bar mic meter & device selectors
│   ├── RoomVideoConference.tsx   # Standard video grid/focus layout & persistent chat
│   ├── ImportantMeetingStage.tsx # Spaces Stage vs Audience layout + host/co-host controls
│   ├── ImportantMeetingControls.tsx # Raise-hand queue & stage permissions
│   ├── RoomLiveEnhancements.tsx  # Audio track collector for STT, reactions, people sync & M/V hotkeys
│   ├── RoomAgents.tsx            # Safe DOM avatar sync & deduplicated DataChannel transcript listener
│   ├── PersistentChat.tsx        # Sender-only durable chat persistence (no N-way write races)
│   ├── BilingualSummary.tsx      # English | বাংলা segmented summary viewer
│   └── WalletProvider.tsx        # Solana Mainnet Wallet Adapter + strict SIWS authentication
├── lib/
│   ├── dtelecom.ts               # dTelecom Cloud v4 CloudClient, roomService, STT & roomAuthToken
│   ├── dtelecom-stt-client.ts    # Browser 16kHz PCM16 downsampler & WebSocket Streaming STT client
│   ├── openrouter.ts             # OpenRouter AI client with multi-model fallback chain
│   ├── kv.ts                     # Upstash REST / Private Vercel Blob / memory storage engine
│   ├── session.ts                # Signed HttpOnly session cookies & rate limiter
│   ├── identity-store.ts         # Per-account durable identity & linking store
│   ├── room-store.ts             # Per-room host/co-host/speaker/chat/transcript store
│   └── types.ts                  # Shared types, avatar sanitizer & transcript grouping helpers
└── docs/                         # Structured project documentation
```
