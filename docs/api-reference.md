# Backend API Reference

All API routes live under `app/api/` as Next.js App Router Route Handlers (`export const dynamic = "force-dynamic"`).

---

## Authentication Legend

- **Public:** No credential required.
- **Session Cookie:** Requires a verified `dspaces_session` `HttpOnly` cookie set by `/api/siws` or `/api/verify-otp`.
- **Room Bearer:** Requires `Authorization: Bearer <roomAuthToken>` returned by `POST /api/get-token`.
- **Session or Bearer:** Accepts either a valid `dspaces_session` cookie or a `roomAuthToken` Bearer header.

---

## System & Session Routes

| Endpoint | Method | Auth | Description |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | Returns live health status for storage (`upstash` / `blob` / `kv` / `memory`), dTelecom Cloud v4 credentials, and OpenRouter AI configuration (`200` healthy / `503` degraded). |
| `/api/session` | `GET` | Session Cookie | Returns `{ authenticated, session, account }` hydrated from durable storage. |
| `/api/session` | `DELETE` | Public | Clears the `dspaces_session` `HttpOnly` cookie (server logout). |

---

## Identity & Authentication Routes

| Endpoint | Method | Auth | Description |
| --- | --- | --- | --- |
| `/api/siws` | `GET` | Public | Issues a single-use Solana Mainnet SIWS challenge (`nonce` stored for 5 minutes). |
| `/api/siws` | `POST` | Public | Consumes the one-time nonce, verifies the Ed25519 signature via `verifySignIn`, upserts the account record, and sets `dspaces_session`. |
| `/api/send-otp` | `POST` | Public (Rate-limited) | Sends a 6-digit verification code via SMTP (`EMAIL_USER` / `EMAIL_PASS`) and stores an HMAC-SHA256 hash in `HttpOnly` `SameSite=Lax` cookies. Max 4 sends per 5 min per email. |
| `/api/verify-otp` | `POST` | OTP Cookies | Verifies the 6-digit code in constant time (max 5 attempts before invalidation), supports `purpose: "login" \| "link"`, upserts the account, and sets `dspaces_session`. |
| `/api/global-db` | `POST` | Varies by `action` | Supports `CHECK`, `GET_ACCOUNT`, `ADD`, plus Session-protected `LINK` and `UPDATE_PROFILE`. |

---

## Room, WebRTC & Moderation Routes

| Endpoint | Method | Auth | Description |
| --- | --- | --- | --- |
| `/api/create-room` | `POST` | Session Cookie | Validates room code (`dSpaces-...`), enforces rate limit, and registers `hostId = session.uid` and `mode` (`standard` or `important`) in durable storage. |
| `/api/get-token` | `POST` | Optional Session | Mints a dTelecom Cloud v4 participant token (`cloud.createToken`) with `ttl: "6h"`, appropriate Spaces/host grants, and returns `{ token, url, fallbackUrls, sessionId, region, expiresAt, roomAuthToken, identity, important, role, isAdmin }`. |
| `/api/extend-token` | `POST` | Room Bearer | Calls `cloud.extendToken(sessionId, additional)` before hard expiry so long meetings stay connected seamlessly. |
| `/api/mute` | `POST` | Room Bearer (Host / Co-Host) | Mutes a participant's audio or video track via `cloud.roomService().mutePublishedTrack(...)`. Protects the host from being muted by others. |
| `/api/kick` | `POST` | Room Bearer (Host / Co-Host) | Disconnects a participant via `cloud.roomService().removeParticipant(...)`. Protects the host from removal. |
| `/api/update-participant` | `POST` | Room Bearer (Host / Co-Host) | Spaces stage control (`action: "allow" \| "demote" \| "make-cohost"`). Updates durable room state and live SFU permissions/metadata via `cloud.roomService().updateParticipant(...)`. |
| `/api/sync-avatar` | `POST` | Session or Bearer | Sanitizes and persists avatar URL/WebP, updates participant metadata (best-effort), and returns the room's avatar map. |
| `/api/room-chat` | `GET`, `POST` | Room Bearer | Loads or appends deduplicated persistent room chat messages (max 200 per room). |
| `/api/webhook` | `POST` | dTelecom Signature | Verifies dTelecom Cloud v4 webhook deliveries using `WebhookReceiver.receive()` and resets stale `agentActive` flags when rooms empty. |

---

## Streaming STT & OpenRouter AI Routes

| Endpoint | Method | Auth | Description |
| --- | --- | --- | --- |
| `/api/stt-session` | `POST` | Session or Bearer | Creates a 30-minute prepaid dTelecom Cloud v4 Streaming STT session (`cloud.stt.createSession`) and returns `{ sessionId, token, serverUrl, streamUrl, language, expiresAt }`. |
| `/api/stt-session` | `PATCH` | Room Bearer | Extends an active STT session (`cloud.stt.extend`) and returns a fresh `token` for the browser WebSocket `extend` command. |
| `/api/transcription-agent` | `GET` | Public (room param) | Returns current durable `{ transcript, segments, agentActive }` for the room. |
| `/api/transcription-agent` | `POST` | Room Bearer | Appends a finalized transcript segment (deduplicated) or updates `agentActive` state. |
| `/api/transcription-agent` | `DELETE` | Room Bearer | Marks transcription inactive (and clears transcript if `clear: true`). |
| `/api/ai-native-script` | `POST` | Session or Bearer | Restores romanized Bengali / Hindi transcript lines into native script via OpenRouter AI (`lib/openrouter.ts`). |
| `/api/ai-summary` | `POST` | Session or Bearer | Generates structured meeting notes in `English`, `Bengali`, or `Both` (`## English` + `## বাংলা`) via OpenRouter AI. |
| `/api/ai-chat` | `POST` | Session or Bearer | Answers participant questions grounded in the room transcript via OpenRouter AI. |

---

## Deprecated Endpoints (`410 Gone`)

- `POST /api/room-signals` — Replaced by authenticated `/api/mute` and `/api/kick`.
- `POST /api/transcribe-chunk` — Replaced by dTelecom Cloud v4 Streaming STT (`/api/stt-session`).
