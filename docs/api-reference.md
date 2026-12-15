# dSpaces API Reference

All 22 backend endpoints are implemented as Next.js Route Handlers under `app/api/`.

Interactive version with copyable snippets: **https://dspaces.vercel.app/docs/api-reference**

---

## Authentication Models

| Auth Type | Mechanism | Used By |
| --- | --- | --- |
| **Session Cookie** | HMAC-signed `HttpOnly` `dspaces_session` cookie | `/api/create-room`, `/api/session`, `/api/global-db` |
| **Room Bearer** | `Authorization: Bearer <roomAuthToken>` issued by `/api/get-token` | Moderation, Chat, Room Signals, Avatar Sync, Live STT, OpenRouter AI |
| **Public** | Rate-limited unauthenticated endpoints | `/api/health`, `/api/siws`, `/api/send-otp`, `/api/verify-otp` |

---

## System & Health

| Method & Route | Auth | Purpose |
| --- | --- | --- |
| `GET /api/health` | Public | Returns durable storage health, media SFU configuration status, and active OpenRouter model. |

---

## Authentication & Accounts

| Method & Route | Auth | Purpose |
| --- | --- | --- |
| `GET /api/siws` | Public | Generates a 5-minute single-use SIWS challenge nonce stored durably. |
| `POST /api/siws` | Public | Consumes the nonce, verifies Solana Ed25519 signature, and sets `dspaces_session`. |
| `POST /api/send-otp` | Public (Rate-Limited) | Sends a 6-digit login code via SMTP and stores its HMAC hash in `HttpOnly` cookies. |
| `POST /api/verify-otp` | OTP Cookie | Verifies 6-digit code (max 5 attempts) and sets `dspaces_session`. |
| `GET /api/session` | Session Cookie | Returns authenticated user identity or `{ authenticated: false }`. |
| `DELETE /api/session` | Session Cookie | Clears the `HttpOnly` `dspaces_session` cookie. |
| `POST /api/global-db` | Mixed / Session | Account uniqueness `CHECK`, `GET_ACCOUNT`, `LINK` identities, and `UPDATE_PROFILE`. |

---

## Rooms, Media Tokens & Spaces Moderation

| Method & Route | Auth | Purpose |
| --- | --- | --- |
| `POST /api/create-room` | Guest (Normal) / Session (Important) | Creates a standard video room (Guest or signed-in) or moderated Spaces room (`mode: "important"`, signed-in only) and records the host. |
| `POST /api/get-token` | Guest (Normal) / Session (Important) | Mints WebRTC SFU `token`, `url`, ranked `fallbackUrls`, `expiresAt`, and `roomAuthToken` (returns `401` for guests on Important Spaces rooms). |
| `POST /api/extend-token` | Room Bearer | Proactively refreshes a live WebRTC token before expiry. |
| `POST /api/update-participant` | Host / Co-Host Bearer | Promotes or demotes Spaces participants (`listener`, `speaker`, `cohost`) and updates SFU publish grants. |
| `POST /api/mute` | Host / Co-Host Bearer | Server-enforced remote microphone or camera mute for a participant. |
| `POST /api/kick` | Host / Co-Host Bearer | Removes a disruptive participant from the active room. |
| `GET / POST /api/room-signals` | Room Bearer | Coordinates Spaces hand-raise signals and durable room state notifications. |
| `GET / POST /api/room-chat` | Room Bearer | Reads and appends persistent room chat messages (max 200 per room). |
| `POST /api/sync-avatar` | Session / Bearer | Sanitizes and updates participant avatar metadata live in the SFU room. |
| `POST /api/webhook` | Signed Webhook | Receives optional room/participant lifecycle webhook events. |

---

## Live STT & OpenRouter AI Co-pilot

| Method & Route | Auth | Purpose |
| --- | --- | --- |
| `POST / PATCH /api/stt-session` | Session / Bearer | Provisions or extends a streaming WebSocket speech-to-text session for live subtitles. |
| `POST /api/ai-summary` | Session / Bearer | Generates structured meeting recaps, decisions, and action items (English default, optional Bengali/multilingual translation). |
| `POST /api/ai-chat` | Session / Bearer | Context-aware Ask AI Q&A over live room transcripts. |
| `POST /api/ai-native-script` | Session / Bearer | Restores phonetic transcription lines into clean native script. |
| `GET / POST / DELETE /api/transcription-agent` | Room Bearer | Coordinates durable room transcript segments across participants. |
| `POST /api/transcribe-chunk` | Room Bearer | Compatibility endpoint directing clients to streaming `/api/stt-session`. |
