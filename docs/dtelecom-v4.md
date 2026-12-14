# dTelecom Cloud v4 & Streaming STT Guide

dSpaces runs on **dTelecom Cloud v4** (`https://cloud.dtelecom.org`) using the official v4 server and browser SDKs.

---

## 1. SDK Versions Used

| Package | Version | Purpose |
| --- | --- | --- |
| `@dtelecom/server-sdk-js` | `^4.4.0` | `CloudClient`, `createToken`, `extendToken`, `roomService()`, `stt.createSession`, `stt.extend`, `WebhookReceiver`, `CloudApiError` |
| `@dtelecom/livekit-client` | `^1.13.2` | WebRTC client supporting ranked `fallbackUrls` signaling failover |
| `@dtelecom/components-react` | `^1.0.47` | React UI primitives (`LiveKitRoom`, `RoomAudioRenderer`, `ControlBar`, `Chat`, hooks) |
| `@dtelecom/components-styles` | `^1.0.28` | Base component theme styles |
| `@dtelecom/components-core` | `^0.6.20` | Core track/layout utilities |

> Requires **Node.js `>= 20.18.0`** (Node `22+` recommended).

---

## 2. Key Changes from v3 to v4

| Area | Legacy v3 (`3.3.0`) | Current v4 (`4.4.0`) in dSpaces |
| --- | --- | --- |
| **Token minting** | Local `new AccessToken(...)` + `getWsUrl()` | `cloud.createToken({ room, identity, name, metadata, ttl, clientIp, grants })` |
| **Node failover** | Single `wsUrl` | Ranked `fallbackUrls` passed via `<LiveKitRoom connectOptions={{ autoSubscribe: true, fallbackUrls }} />` |
| **Room creation** | `roomService.createRoom(...)` | Rooms are created implicitly when the first participant joins (`createRoom` & `listRooms` removed) |
| **Room moderation** | `new RoomServiceClient(apiUrl, key, secret)` | `cloud.roomService()` (authenticates with short-lived admin tokens and broadcasts writes across nodes) |
| **Token lifetime** | Soft expiry | **Hard expiry** (default `6h`, max `24h`). Unextended sessions disconnect 60–90s after `expiresAt`. Extended proactively via `POST /api/extend-token` (`cloud.extendToken(sessionId, "2h")`) |
| **Webhooks** | Project-wide setting | Per-token `webhookUrls` option (verified with `new WebhookReceiver()` at `POST /api/webhook`) |
| **Environment vars** | `API_KEY` / `API_SECRET` | `DTELECOM_API_KEY` (`dtk_live_...`), `DTELECOM_API_SECRET` (`dts_...`), `DTELECOM_CLOUD_URL` |

---

## 3. Live Streaming Speech-to-Text (STT) Architecture

In dSpaces v1, a server-side `werift` WebRTC bot tried to join rooms inside a Vercel Serverless function, hitting Vercel's execution timeout and lacking native Opus/WebRTC support on serverless runtimes.

In dSpaces v2, live transcription uses **dTelecom Cloud v4 Streaming STT** directly from the browser (`lib/dtelecom-stt-client.ts`):

1. **Session Minting (Server — `POST /api/stt-session`):**
   - Verifies the caller's `roomAuthToken` (or `dspaces_session`) and calls:
     ```ts
     const session = await cloud.stt.createSession({
       duration: "30m",
       language,
       webrtcSessionId,
     });
     ```
   - Returns the short-lived, client-safe speech session key `{ sessionId, token, streamUrl, expiresAt }` (per [dTelecom Authentication Docs](https://docs.dtelecom.org/concepts/authentication/), speech session keys contain no API secret and are scoped to one WebSocket connection).
2. **Real-Time Browser Audio Streaming (`lib/dtelecom-stt-client.ts`):**
   - Mixes active room audio tracks (local mic + subscribed remote mics, or local mic fallback) via WebAudio.
   - Downsamples to **PCM16 little-endian, mono, 16 kHz** and streams **2,048-byte (64ms)** binary frames over `new WebSocket(streamUrl)` (within dTelecom's 20–100ms / 320–3,200 byte requirement).
   - Sends the required handshake config within 10s:
     ```json
     { "type": "config", "language": "auto", "session_key": "<token>", "partials": true }
     ```
   - Maintains connection health with `{"type":"ping"}` every 25s and extends long sessions automatically via `PATCH /api/stt-session` (`{"type":"extend","session_key":"..."}`) before expiry.
   - On stop, sends `{"type":"flush"}` so the final utterance completes cleanly before closing.
3. **Transcript Sync & OpenRouter AI Post-Processing:**
   - Partial results render live in the AI Co-pilot panel.
   - Final utterances are broadcast over the room DataChannel (`dspaces-transcript`) and persisted via `POST /api/transcription-agent`.
   - When recording stops, dSpaces restores native scripts (`/api/ai-native-script`) and builds a bilingual English + বাংলা summary (`/api/ai-summary`) via OpenRouter AI.

---

## 4. Error Handling Reference (`formatDtelecomError`)

`lib/dtelecom.ts` translates `CloudApiError` codes into actionable HTTP status codes and user-friendly messages:

| HTTP | `CloudApiError.code` | Cause & Resolution |
| --- | --- | --- |
| `402` | `insufficient_balance` | Credit balance on `cloud.dtelecom.org` is too low — top up credits or enable auto top-up |
| `403` | `room_participant_limit` | Room reached the 1,000 issued-token limit |
| `429` | `concurrency_limit` | Concurrent issued-token slot limit reached for the current plan |
| `429` | `rate_limited` | Too many requests per second — retry after `Retry-After` |
| `503` | `nodes_unavailable` / `registry_sync_pending` | Temporary node availability hiccup — retry shortly |

---

## 5. Official References

- [dTelecom Cloud Docs](https://docs.dtelecom.org/)
- [Server SDK Reference (`@dtelecom/server-sdk-js` 4.x)](https://docs.dtelecom.org/reference/server-sdk/)
- [Migrating from Server SDK 3.x](https://docs.dtelecom.org/reference/migrate-from-3x/)
- [Streaming Speech-to-Text Protocol](https://docs.dtelecom.org/ai/speech-to-text/)
- [dTelecom Whitepaper v2.0 (PDF)](https://dtelecom.org/dTelecom_whitepaper.pdf)
- [GitHub: `dTelecom/server-sdk-js` (`v4` branch)](https://github.com/dTelecom/server-sdk-js)
