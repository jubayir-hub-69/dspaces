# Real-Time Media Routing & Live Streaming STT

This guide explains how **dSpaces** delivers low-latency WebRTC video/audio, multi-node failover, long-session token renewal, and real-time speech-to-text.

Interactive version with animated routing simulator: **https://dspaces.vercel.app/docs/rooms**

---

## 1. Edge SFU Token Minting & Ranked Failover

When a user enters a room, `POST /api/get-token` inspects the client's IP (to pick the geographically nearest edge cluster) and returns:

- `token` — Scoped WebRTC JWT containing participant identity, display name, metadata (`role`, `avatar`), and publish/admin grants.
- `wsUrl` — Primary edge SFU WebSocket signaling URL.
- `fallbackUrls` — Ordered list of backup edge SFU URLs returned by the coordinator.
- `expiresAt` — Exact Unix epoch timestamp when the token expires.
- `roomAuthToken` — Signed HMAC bearer token for dSpaces REST APIs (moderation, chat, AI).

If the primary SFU edge node becomes unreachable or drops during join, the room client automatically advances through `fallbackUrls` without requiring a page reload.

---

## 2. Proactive Session Renewal (`/api/extend-token`)

Default room tokens are issued with a 6-hour TTL. For long townhalls, workshops, or continuous studio rooms, the client schedules a background renewal before `expiresAt`:

1. Client calls `POST /api/extend-token` with its active `roomAuthToken`.
2. Server verifies the participant's identity and role and mints a refreshed WebRTC JWT with an updated `expiresAt`.
3. Active calls stay connected seamlessly past the original expiry window.

---

## 3. Live Streaming Speech-to-Text (`/api/stt-session`)

When a participant toggles **Live Transcript** inside the room's **AI Co-pilot** tab:

1. The browser calls `POST /api/stt-session` (authenticated with `roomAuthToken`).
2. Server provisions a short-lived WebSocket STT session URL and bearer token and returns them to the authenticated participant.
3. The browser captures microphone audio via WebAudio (`AudioContext`), downsamples cleanly to `16 kHz` mono PCM16 frames, and streams frames over WebSocket.
4. Streaming interim and final transcripts arrive in real time and are broadcast to room participants over the WebRTC data channel (`dspaces-transcript-v1`) so everyone sees live captions simultaneously.
5. For multilingual speakers, optional script restoration (`/api/ai-native-script`) converts phonetic output into crisp native script when requested.

---

## 4. Health Diagnostics

Verify media and AI readiness at any time via:

```bash
curl https://dspaces.vercel.app/api/health
```

Expected healthy response:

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
