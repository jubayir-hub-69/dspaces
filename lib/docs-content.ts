export type DocsMotionId =
  | "mesh-failover"
  | "spaces-stage"
  | "ai-copilot"
  | "auth-handshake";

export type DocsCallout = {
  tone: "info" | "tip" | "security";
  title: string;
  body: string;
};

export type DocsCodeBlock = {
  label?: string;
  language?: string;
  code: string;
};

export type DocsTable = {
  headers: string[];
  rows: string[][];
};

export type DocsSection = {
  id: string;
  heading: string;
  paragraphs?: string[];
  bullets?: Array<{ title: string; body: string }>;
  motion?: DocsMotionId;
  callout?: DocsCallout;
  table?: DocsTable;
  code?: DocsCodeBlock;
};

export type DocsPageData = {
  slug: string;
  group: "Get Started" | "Core Features" | "Authentication & Security" | "Architecture & Developers";
  navLabel: string;
  eyebrow: string;
  title: string;
  description: string;
  heroImage?: {
    src: string;
    alt: string;
    caption: string;
  };
  cards?: Array<{
    title: string;
    body: string;
    href: string;
    badge: string;
  }>;
  sections: DocsSection[];
};

export const DOCS_GROUPS = [
  "Get Started",
  "Core Features",
  "Authentication & Security",
  "Architecture & Developers",
] as const;

export const DOCS_PAGES: DocsPageData[] = [
  // =========================================================================
  // 1. OVERVIEW (/docs)
  // =========================================================================
  {
    slug: "overview",
    group: "Get Started",
    navLabel: "Overview",
    eyebrow: "Get Started",
    title: "dSpaces Documentation",
    description:
      "Everything you need to host decentralized WebRTC video rooms, run moderated Spaces stages, stream live AI transcription, and deploy dSpaces in production.",
    heroImage: {
      src: "/images/docs-hero-collaboration.jpg",
      alt: "Founders and product designers collaborating live on dSpaces video rooms",
      caption: "Real-time peer-routed collaboration built for remote teams, DAOs, and communities.",
    },
    cards: [
      {
        title: "Quickstart Guide",
        body: "Go from zero to your first decentralized video call and AI meeting summary in 3 steps.",
        href: "/docs/quickstart",
        badge: "3 Min Read",
      },
      {
        title: "Spaces Stage Mode",
        body: "Run moderated townhalls and AMAs with audience hand-raising, speakers, and co-hosts.",
        href: "/docs/spaces",
        badge: "Stage Control",
      },
      {
        title: "Live AI Co-pilot",
        body: "Stream real-time speech-to-text, ask questions mid-call, and generate notes with optional Bengali translation.",
        href: "/docs/ai-copilot",
        badge: "Live AI",
      },
      {
        title: "API Reference",
        body: "Explore every verified route handler for sessions, room tokens, moderation, STT, and AI.",
        href: "/docs/api-reference",
        badge: "22 Routes",
      },
    ],
    sections: [
      {
        id: "what-is-dspaces",
        heading: "What is dSpaces?",
        paragraphs: [
          "dSpaces is a full-stack decentralized video conferencing and audio/video stage platform. Unlike legacy meeting apps tied to centralized corporate relays, dSpaces routes live media across distributed WebRTC SFU edge nodes with ranked multi-node failover.",
          "Participants sign in with a gasless Solana wallet signature (SIWS) or a passwordless 6-digit Email OTP, preview audio and camera levels in a dedicated studio lobby, and collaborate with persistent chat, live reactions, and an integrated AI Co-pilot.",
        ],
        bullets: [
          {
            title: "Instant Peer-Routed Rooms",
            body: "Launch open video rooms or moderated Spaces stages in one click with shareable invite links.",
          },
          {
            title: "Resilient Edge Routing",
            body: "Every join token returns ranked fallback edge nodes and automatically renews long sessions before expiry.",
          },
          {
            title: "Live AI Co-pilot with Optional Translation",
            body: "Real-time speech transcription across 100+ languages, live Ask AI Q&A, and structured meeting recaps with optional Bengali & multilingual translation.",
          },
          {
            title: "Server-Verified Security",
            body: "HMAC-signed HttpOnly session cookies, scoped room moderation tokens, XSS-safe avatar rendering, and rate-limited endpoints.",
          },
        ],
      },
      {
        id: "live-routing-preview",
        heading: "How Media Routes Across Edge Nodes",
        paragraphs: [
          "Try simulating a primary node outage below to see how dSpaces switches seamlessly to a ranked fallback node without dropping participants.",
        ],
        motion: "mesh-failover",
      },
    ],
  },

  // =========================================================================
  // 2. QUICKSTART (/docs/quickstart)
  // =========================================================================
  {
    slug: "quickstart",
    group: "Get Started",
    navLabel: "Quickstart",
    eyebrow: "Get Started",
    title: "Quickstart Guide",
    description:
      "Start hosting encrypted decentralized video calls and capturing structured AI notes in under three minutes.",
    sections: [
      {
        id: "step-1-sign-in",
        heading: "1. Choose Your Entry Mode",
        paragraphs: [
          "Open dSpaces and pick one of three clean entry options right on the front card: Email, Wallet, or Guest Mode. Email and Wallet both mint the same server-verified HttpOnly session cookie unlocking full access to Important Spaces calls, persistent history, and AI reports.",
        ],
        bullets: [
          {
            title: "Email OTP (Full Access)",
            body: "Enter your email address to receive a 6-digit verification code valid for 5 minutes (protected by constant-time verification and brute-force limits).",
          },
          {
            title: "Solana Wallet (Full Access)",
            body: "Connect Phantom, Solflare, or Backpack and approve the off-chain Ed25519 signature message. Zero gas fees and no on-chain transaction.",
          },
          {
            title: "Guest Mode (Normal Video Calls Only)",
            body: "Enter a display name to start or join a normal video room immediately with no login required. Important Spaces calls remain locked to signed-in Email or Wallet users.",
          },
        ],
        callout: {
          tone: "tip",
          title: "Link both identities anytime",
          body: "After signing in with Email or Wallet, open Settings (/profile) to link both identities into one unified profile so you can log in from any device.",
        },
      },
      {
        id: "step-2-create-or-join",
        heading: "2. Launch or Join a Room",
        paragraphs: [
          "Guests can immediately start or join a Normal Video Call. Signed-in users get the full Home workspace with New Video Call, Important Call (Spaces), AI Reports, and Meeting History.",
          "Before entering live media, dSpaces opens the Pre-Join Studio Lobby where you can confirm your display name, frame your camera, inspect the 12-bar live WebAudio microphone meter, and select your preferred input devices.",
        ],
        table: {
          headers: ["Room Type", "Access Policy", "Default Mic Policy", "Best For"],
          rows: [
            ["New Video Call (Normal)", "Guest Mode or Signed-In", "Everyone can unmute & share screen", "Quick calls, standups, pair programming"],
            ["Important Call (Spaces)", "Email or Wallet Sign-In Required", "Host-only mic; listeners raise hand to speak", "Townhalls, AMAs, protected community calls"],
          ],
        },
      },
      {
        id: "step-3-live-ai-notes",
        heading: "3. Enable Live AI Co-pilot & Export Recaps",
        paragraphs: [
          "Inside any call, click AI Co-pilot in the top right bar and start Live AI Transcription. A live status indicator appears in the room header for full transparency.",
          "While speaking, you can ask the AI Co-pilot questions in real time under Ask AI. When you click Stop & Generate Summary, dSpaces compiles an Executive Summary, Key Highlights, and Action Items — saved automatically under Meetings & Notes with one-click copy, .txt download, and Print / Save PDF.",
        ],
        code: {
          label: "Verify Local / Production Health",
          language: "bash",
          code: `curl -s https://dspaces.vercel.app/api/health
# {
#   "ok": true,
#   "storage": { "provider": "blob", "durable": true, "healthy": true },
#   "media": { "configured": true, "network": "decentralized-sfu" },
#   "ai": { "provider": "openrouter", "configured": true }
# }`,
        },
      },
    ],
  },

  // =========================================================================
  // 3. VIDEO ROOMS & LOBBY (/docs/rooms)
  // =========================================================================
  {
    slug: "rooms",
    group: "Core Features",
    navLabel: "Video Rooms & Lobby",
    eyebrow: "Core Features",
    title: "Video Rooms & Studio Lobby",
    description:
      "Adaptive HD video layouts, pre-join hardware checks, screen sharing, keyboard shortcuts, and seamless multi-node failover.",
    sections: [
      {
        id: "pre-join-lobby",
        heading: "Pre-Join Studio Lobby",
        paragraphs: [
          "Every room link routes participants through a dedicated pre-join lobby before publishing any camera or microphone track. Hardware tracks are released cleanly the moment you click Enter Room Now so the live call studio claims devices without conflicts.",
        ],
        bullets: [
          {
            title: "Live 12-Bar Audio Meter",
            body: "Real-time WebAudio analyser visualizes microphone gain before you join so you never enter muted or with the wrong mic.",
          },
          {
            title: "Independent Device Switching",
            body: "Changing your microphone selector preserves your active camera stream, and changing cameras preserves your microphone preview.",
          },
          {
            title: "1-Click Invite Link",
            body: "Copy the room link directly from the lobby (automatically preserving Spaces mode parameters when applicable).",
          },
        ],
      },
      {
        id: "adaptive-layout-and-controls",
        heading: "Adaptive Grid, Focus Rail & Shortcuts",
        paragraphs: [
          "During standard calls, dSpaces dynamically switches between an adaptive participant grid and a pinned focus view whenever someone shares their screen. Video quality scales automatically based on active tile count to conserve bandwidth.",
        ],
        table: {
          headers: ["Shortcut", "Scope", "Action"],
          rows: [
            ["M", "Inside live room (speakers/hosts)", "Toggle microphone mute / unmute"],
            ["V", "Inside live room (speakers/hosts)", "Toggle camera on / off"],
            ["Ctrl + K / ⌘K", "Workspace & Docs", "Open Quick Join / Instant Search palette"],
            ["Esc", "Modals & drawers", "Dismiss open dialogs cleanly"],
          ],
        },
        callout: {
          tone: "info",
          title: "Clean Single-Renderer Audio",
          body: "dSpaces mounts a single centralized audio renderer per room session, eliminating echoed or doubled voices across both Standard and Spaces modes.",
        },
      },
      {
        id: "token-lifetime-and-failover",
        heading: "Ranked Failover & Long-Call Token Extension",
        paragraphs: [
          "Room tokens are issued with a 6-hour hard lifetime along with a ranked array of signaling URLs. If a call runs longer than 5 hours 50 minutes, the client automatically invokes POST /api/extend-token in the background to add time without disconnecting the room.",
        ],
        motion: "mesh-failover",
      },
    ],
  },

  // =========================================================================
  // 4. SPACES STAGE MODE (/docs/spaces)
  // =========================================================================
  {
    slug: "spaces",
    group: "Core Features",
    navLabel: "Spaces Stage Mode",
    eyebrow: "Core Features",
    title: "Spaces Stage Mode",
    description:
      "Host-controlled audio and video stages designed for high-signal community calls, AMAs, townhalls, and large panels.",
    heroImage: {
      src: "/images/docs-spaces-hosts.jpg",
      alt: "Hosts speaking on studio broadcast microphones during a moderated Spaces session",
      caption: "Structured On-Stage and Audience zones keep large community events crisp and distraction-free.",
    },
    sections: [
      {
        id: "stage-lifecycle",
        heading: "Interactive Stage Lifecycle",
        paragraphs: [
          "Explore how a participant transitions from a muted Audience listener to an active Speaker or Co-Host using real-time permission updates:",
        ],
        motion: "spaces-stage",
      },
      {
        id: "role-permissions",
        heading: "Role & Permission Matrix",
        paragraphs: [
          "Permissions are enforced both in durable server storage and live on the media SFU nodes — never solely in browser UI state.",
        ],
        table: {
          headers: ["Role", "Publish Mic/Cam", "Raise Hand", "Promote / Demote", "Appoint Co-Host", "Remove Users"],
          rows: [
            ["Host (Supreme Host)", "Yes", "Not needed", "Yes", "Yes", "Yes"],
            ["Co-Host", "Yes", "Not needed", "Speakers & Listeners", "No", "Speakers & Listeners"],
            ["Speaker", "Yes", "Not needed", "No", "No", "No"],
            ["Listener", "No (Locked)", "Yes", "No", "No", "No"],
          ],
        },
        callout: {
          tone: "security",
          title: "Login-Only Access & Protected Host Ownership",
          body: "Important Spaces calls strictly require an authenticated Email OTP or Solana Wallet session to create or join (Guest Mode is blocked server-side with HTTP 401). Room host ownership is bound to your verified server session UID so nobody can mute, demote, or kick the room host.",
        },
      },
    ],
  },

  // =========================================================================
  // 5. LIVE AI CO-PILOT (/docs/ai-copilot)
  // =========================================================================
  {
    slug: "ai-copilot",
    group: "Core Features",
    navLabel: "Live AI Co-pilot",
    eyebrow: "Core Features",
    title: "Live AI Co-pilot & Translation",
    description:
      "Real-time browser-streamed speech-to-text, interactive Ask AI Q&A, and structured meeting recaps with optional Bengali & multilingual translation.",
    heroImage: {
      src: "/images/docs-ai-workspace.jpg",
      alt: "Software engineer reviewing structured live AI meeting notes at a modern workstation",
      caption: "Capture live speech, query decisions mid-call, and generate shareable recaps automatically.",
    },
    sections: [
      {
        id: "ai-pipeline-motion",
        heading: "How the Live STT + AI Pipeline Works",
        paragraphs: [
          "Instead of running fragile server-side bots that time out on serverless platforms, dSpaces captures live room audio in the browser, downsamples to 16 kHz PCM16 mono in 64ms chunks, and streams directly over a scoped WebSocket session — supporting unlimited call durations.",
        ],
        motion: "ai-copilot",
      },
      {
        id: "optional-translation",
        heading: "English Default + Optional Translation",
        paragraphs: [
          "The entire dSpaces interface stays clean and concise in English. When generating summaries or asking questions in the AI Co-pilot, you can keep output strictly in English or opt into Bengali or bilingual (English + Bengali) translation with one click.",
        ],
        bullets: [
          {
            title: "Live Partial & Final Captions",
            body: "Interim captions appear as people speak; finalized utterances are broadcast across the room DataChannel and persisted cleanly to durable storage.",
          },
          {
            title: "Native-Script Normalization",
            body: "Before summarizing, POST /api/ai-native-script cleans up romanized multilingual phrases while preserving speaker labels and timestamps.",
          },
          {
            title: "In-Call Ask AI",
            body: "Query decisions, deadlines, or action items grounded strictly in the live meeting transcript — including 1-click quick prompts.",
          },
          {
            title: "Multi-Model OpenRouter Resilience",
            body: "AI requests route through OpenRouter with automatic failover across fast production models if any upstream provider experiences downtime.",
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 6. COLLABORATION & REPORTS (/docs/collaboration)
  // =========================================================================
  {
    slug: "collaboration",
    group: "Core Features",
    navLabel: "Chat, Reactions & Reports",
    eyebrow: "Core Features",
    title: "Chat, Reactions & Meeting Reports",
    description:
      "Durable persistent room chat, floating real-time emoji reactions, optimized avatar sync, and printable post-call reports.",
    sections: [
      {
        id: "persistent-chat",
        heading: "Sender-Persisted Room Chat",
        paragraphs: [
          "Messages sent in the room chat travel instantaneously over WebRTC DataChannels and are persisted exclusively by the sending client via POST /api/room-chat. This sender-only write pattern prevents concurrent overwrite race conditions when dozens of participants are in the same call.",
          "Late joiners automatically hydrate up to the last 200 room messages on entry with timestamp and deduplication protection.",
        ],
      },
      {
        id: "reactions-and-avatars",
        heading: "Floating Reactions & Avatar Compression",
        paragraphs: [
          "Participants can trigger non-intrusive floating reactions (👍 ❤️ 😂 🎉 👏 🔥) over a dedicated DataChannel topic without interrupting active speakers.",
          "When uploading a profile photo in Settings, dSpaces automatically center-crops and compresses the image client-side to a crisp 160×160 WebP (~10 KB), keeping browser storage, live room metadata, and server sync fast.",
        ],
      },
      {
        id: "meetings-history-and-reports",
        heading: "Meetings Hub & Printable AI Reports",
        paragraphs: [
          "Every completed session is logged under Meetings & Notes (/meetings) with instant keyword search and filter tabs (All, AI Reports, Hosted, Spaces). Opening any report (/meetings/[id]) provides:",
        ],
        bullets: [
          {
            title: "Segmented Translation Viewer",
            body: "Toggle cleanly between English and Bengali sections when a bilingual recap was generated.",
          },
          {
            title: "Export Anywhere",
            body: "Copy to clipboard, download a formatted .txt transcript + summary bundle, or print directly to PDF with dedicated print stylesheets.",
          },
          {
            title: "Mode-Preserving Rejoin",
            body: "Rejoining a Spaces meeting automatically preserves its stage mode parameter.",
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 7. AUTHENTICATION (/docs/authentication)
  // =========================================================================
  {
    slug: "authentication",
    group: "Authentication & Security",
    navLabel: "Identity & Dual Auth",
    eyebrow: "Authentication & Security",
    title: "Identity & Dual Authentication",
    description:
      "Seamless Web3 and Web2 sign-in powered by Solana SIWS and passwordless Email OTP, unified under signed HttpOnly sessions.",
    heroImage: {
      src: "/images/docs-security-auth.jpg",
      alt: "Tech lead authenticating securely on a laptop in a minimalist studio",
      caption: "Cryptographic Ed25519 wallet sign-in and rate-limited Email OTP share one unified session model.",
    },
    sections: [
      {
        id: "auth-handshake",
        heading: "Interactive Authentication Flow",
        paragraphs: [
          "Switch between Solana SIWS and Email OTP below to inspect every verification step from challenge generation to signed session issuance:",
        ],
        motion: "auth-handshake",
      },
      {
        id: "identity-linking",
        heading: "Unified Account Linking",
        paragraphs: [
          "Accounts are indexed cleanly by stable per-user keys (account_<uid>, idx_email_<sha256>, idx_wallet_<address>). If you originally signed in with Email OTP, you can link your Phantom, Solflare, or Backpack wallet inside Settings — and vice versa — enforcing strict bidirectional uniqueness so no bound email or wallet can create a duplicate account or bind to another profile.",
        ],
        callout: {
          tone: "security",
          title: "Strict Cryptographic Verification",
          body: "dSpaces never falls back to unverified client-side wallet login. If a SIWS signature is rejected or a one-time nonce expires, authentication fails cleanly and the wallet disconnects.",
        },
      },
    ],
  },

  // =========================================================================
  // 8. SECURITY & STORAGE (/docs/security)
  // =========================================================================
  {
    slug: "security",
    group: "Authentication & Security",
    navLabel: "Security, Privacy & Storage",
    eyebrow: "Authentication & Security",
    title: "Security, Privacy & Durable Storage",
    description:
      "Defense-in-depth authorization, XSS prevention, fixed-window rate limiting, and resilient serverless state persistence.",
    sections: [
      {
        id: "credential-boundaries",
        heading: "Two-Tier Credential Model",
        table: {
          headers: ["Credential", "Storage", "Purpose"],
          rows: [
            ["dspaces_session", "HttpOnly, SameSite=Lax, Secure cookie", "Proves user identity (uid) for room creation, profile updates, and identity linking"],
            ["roomAuthToken", "Scoped Bearer HMAC-SHA256 token (8h)", "Authorizes in-room APIs: moderation, chat persistence, STT session minting, token extension, and AI endpoints"],
          ],
        },
      },
      {
        id: "hardening-controls",
        heading: "Runtime Protections",
        bullets: [
          {
            title: "Zero Stored XSS",
            body: "Avatar URLs pass strict protocol/character validation (sanitizeAvatarUrl) and render strictly via safe DOM element APIs (createElement / textContent) — never innerHTML.",
          },
          {
            title: "Brute-Force & Quota Rate Limiting",
            body: "Fixed-window rate limiters guard OTP dispatch (4 per 5 min), OTP attempts (max 5 before invalidation), room creation, token minting, STT sessions, and AI calls.",
          },
          {
            title: "Live Transcription Transparency",
            body: "Whenever Live AI Transcription is running, a pulsing status badge and elapsed timer are shown clearly in the room header.",
          },
        ],
      },
      {
        id: "durable-storage-priority",
        heading: "Multi-Backend Durable Storage Priority",
        paragraphs: [
          "dSpaces automatically selects the best healthy storage backend configured in your environment so ephemeral serverless containers never lose room roles, chat history, or nonces:",
        ],
        table: {
          headers: ["Priority", "Backend", "Notes"],
          rows: [
            ["1", "Upstash Redis REST (JSON POST)", "Uses POST JSON command arrays to avoid 414 URL length limits"],
            ["2", "Private Vercel Blob (@vercel/blob)", "Stores JSON envelopes with private access, overwrite support, and application-level TTLs"],
            ["3", "Legacy KV REST (Circuit-Broken)", "Automatically circuit-breaks unreachable hosts for 5 minutes to prevent fetch failures"],
            ["4", "In-Memory Map (Dev Only)", "Zero-config fallback for local development"],
          ],
        },
      },
    ],
  },

  // =========================================================================
  // 9. SYSTEM ARCHITECTURE (/docs/architecture)
  // =========================================================================
  {
    slug: "architecture",
    group: "Architecture & Developers",
    navLabel: "System Architecture",
    eyebrow: "Architecture & Developers",
    title: "System Architecture",
    description:
      "How the Next.js 14 App Router studio, serverless API handlers, decentralized WebRTC edge nodes, Streaming STT, and OpenRouter AI fit together.",
    sections: [
      {
        id: "end-to-end-topology",
        heading: "End-to-End Real-Time Topology",
        paragraphs: [
          "dSpaces separates lightweight control-plane operations (Next.js Route Handlers on serverless edge/Node runtimes) from real-time media transport (distributed WebRTC SFU edge nodes and direct browser-to-STT WebSocket streams).",
        ],
        motion: "mesh-failover",
      },
      {
        id: "codebase-structure",
        heading: "Repository Layout",
        code: {
          label: "Project Directory Structure",
          language: "text",
          code: `dspaces/
├── app/
│   ├── page.tsx                  # Landing page (logged-out) & Workspace Home (logged-in)
│   ├── docs/                     # Interactive Documentation Portal (/docs & /docs/[slug])
│   ├── room/page.tsx             # Token handshake -> PreJoinLobby -> Live Studio -> Recap
│   ├── meetings/                 # Searchable history & printable AI report viewer
│   ├── profile/page.tsx          # Profile, 160x160 WebP avatar, dual identity & settings
│   └── api/                      # 22 serverless Route Handlers (Auth, Rooms, STT, AI, Health)
├── components/
│   ├── AppShell.tsx              # Unified navigation sidebar, Topbar & ⌘K palette
│   ├── DocsShell.tsx             # 3-column interactive documentation layout + search
│   ├── DocsMotionGraphics.tsx    # Interactive animated visual explainers
│   ├── PreJoinLobby.tsx          # Camera preview, 12-bar mic meter & device pickers
│   ├── RoomVideoConference.tsx   # Standard video grid/focus layout + persistent chat
│   ├── ImportantMeetingStage.tsx # Spaces Stage vs Audience layout + moderation menu
│   └── WalletProvider.tsx        # Solana Wallet Adapter + strict SIWS gate
├── lib/
│   ├── media-coordinator         # Real-time SFU tokens, moderation, STT & roomAuthToken
│   ├── live-stt-client           # Browser 16kHz PCM16 downsampler & streaming STT client
│   ├── openrouter.ts             # OpenRouter AI client with automatic model fallback
│   ├── kv.ts                     # Upstash REST / Private Blob / memory storage layer
│   ├── session.ts                # Signed HttpOnly session cookies & rate limiter
│   └── docs-content.ts           # Structured documentation catalog
└── public/images/                # Photorealistic editorial studio photography`,
        },
      },
    ],
  },

  // =========================================================================
  // 10. API REFERENCE (/docs/api-reference)
  // =========================================================================
  {
    slug: "api-reference",
    group: "Architecture & Developers",
    navLabel: "API Reference",
    eyebrow: "Architecture & Developers",
    title: "Backend API Reference",
    description:
      "Complete reference for every active Next.js App Router endpoint powering authentication, rooms, moderation, live STT, and AI.",
    sections: [
      {
        id: "auth-and-system-routes",
        heading: "System & Authentication Endpoints",
        table: {
          headers: ["Endpoint", "Method", "Auth", "Purpose"],
          rows: [
            ["/api/health", "GET", "Public", "Live diagnostics for durable storage, media network, and AI provider"],
            ["/api/session", "GET / DELETE", "Cookie", "Hydrate verified session account or clear session cookie"],
            ["/api/siws", "GET / POST", "Public", "Mint one-time SIWS nonce and verify Solana Ed25519 signature"],
            ["/api/send-otp", "POST", "Rate-limited", "Send 6-digit verification code via SMTP and store HMAC hash"],
            ["/api/verify-otp", "POST", "OTP Cookies", "Verify 6-digit OTP (max 5 tries) for login or email linking"],
            ["/api/global-db", "POST", "Mixed", "Account uniqueness CHECK, GET_ACCOUNT, LINK, and UPDATE_PROFILE"],
          ],
        },
      },
      {
        id: "room-and-moderation-routes",
        heading: "Rooms, WebRTC & Moderation Endpoints",
        table: {
          headers: ["Endpoint", "Method", "Auth", "Purpose"],
          rows: [
            ["/api/create-room", "POST", "Guest (Normal) / Session (Important)", "Create a normal call (Guest or signed-in) or Important Spaces room (signed-in only)"],
            ["/api/get-token", "POST", "Guest (Normal) / Session (Important)", "Mint live WebRTC token, ranked fallbackUrls, and roomAuthToken (blocks guests on Important calls)"],
            ["/api/extend-token", "POST", "Room Bearer", "Extend active WebRTC session lifetime before hard expiry"],
            ["/api/mute", "POST", "Host / Co-Host", "Mute a participant audio or video track remotely"],
            ["/api/kick", "POST", "Host / Co-Host", "Disconnect a participant from the active room"],
            ["/api/update-participant", "POST", "Host / Co-Host", "Promote speaker, appoint co-host, or demote back to audience"],
            ["/api/room-chat", "GET / POST", "Room Bearer", "Load or append deduplicated persistent room chat messages"],
            ["/api/room-signals", "GET / POST", "Room Bearer", "Sync hand-raise queue and room coordination signals"],
            ["/api/sync-avatar", "POST", "Session / Bearer", "Sanitize and sync user avatar across durable storage & room"],
            ["/api/webhook", "POST", "Signed Webhook", "Receive participant lifecycle events and clear stale room flags"],
          ],
        },
      },
      {
        id: "stt-and-ai-routes",
        heading: "Live STT & OpenRouter AI Endpoints",
        table: {
          headers: ["Endpoint", "Method", "Auth", "Purpose"],
          rows: [
            ["/api/stt-session", "POST / PATCH", "Session / Bearer", "Create or extend a scoped live Streaming STT WebSocket session"],
            ["/api/transcription-agent", "GET / POST / DELETE", "Room Bearer", "Read, append, or clear durable room transcript segments"],
            ["/api/ai-native-script", "POST", "Session / Bearer", "Normalize romanized multilingual transcript lines before summary"],
            ["/api/ai-summary", "POST", "Session / Bearer", "Generate structured summary in English, Bengali, or Both"],
            ["/api/ai-chat", "POST", "Session / Bearer", "Answer in-call participant questions grounded in the transcript"],
          ],
        },
        code: {
          label: "Example: Requesting a Room Token",
          language: "json",
          code: `POST /api/get-token
Content-Type: application/json

{
  "room": "dSpaces-4092",
  "username": "Alice",
  "mode": "standard"
}

// 200 OK
{
  "token": "eyJhbGciOi...",
  "url": "wss://edge-node.example",
  "fallbackUrls": ["wss://edge-node.example", "wss://edge-backup.example"],
  "sessionId": "7ece3cee-4bb2-4a36-88a0-275d64668663",
  "region": "Panvel",
  "expiresAt": "2026-12-14T22:43:53.330Z",
  "roomAuthToken": "eyJyb29tIjoi...",
  "role": "host",
  "isAdmin": true
}`,
        },
      },
    ],
  },

  // =========================================================================
  // 11. DEPLOYMENT & TROUBLESHOOTING (/docs/deployment)
  // =========================================================================
  {
    slug: "deployment",
    group: "Architecture & Developers",
    navLabel: "Deployment & Troubleshooting",
    eyebrow: "Architecture & Developers",
    title: "Deployment & Troubleshooting",
    description:
      "Environment variable checklist, production build workflow, and step-by-step diagnostics for dSpaces deployments.",
    sections: [
      {
        id: "local-workflow",
        heading: "Local Development & Build",
        code: {
          label: "Install, Typecheck & Build",
          language: "bash",
          code: `# Requires Node.js 20.18.0+ (Node 22+ recommended)
npm install
cp .env.example .env.local

# Strict TypeScript check + production build
npm run typecheck
npm run build

# Start development server at http://localhost:3000
npm run dev`,
        },
      },
      {
        id: "env-variables",
        heading: "Required Environment Variables",
        table: {
          headers: ["Variable", "Required", "Description"],
          rows: [
            ["DSPACES_MEDIA_API_KEY / DSPACES_MEDIA_API_SECRET", "Yes", "Real-time WebRTC SFU & Streaming STT API credentials"],
            ["OPENROUTER_API_KEY", "Yes (for AI)", "OpenRouter key for summaries, Ask AI, and script normalization"],
            ["OPENROUTER_MODEL", "No", "Primary OpenRouter model (default: google/gemini-3.5-flash-lite)"],
            ["BLOB_READ_WRITE_TOKEN", "Production", "Private Vercel Blob token for durable serverless state"],
            ["UPSTASH_REDIS_REST_URL / TOKEN", "Optional Alt", "Optional Upstash Redis REST store (takes priority if set)"],
            ["NEXTAUTH_SECRET", "Yes", "Strong 32+ char secret for HttpOnly sessions, OTP hashes & room auth"],
            ["EMAIL_USER / EMAIL_PASS", "For Email OTP", "SMTP account & App Password for 6-digit login emails"],
          ],
        },
      },
      {
        id: "troubleshooting",
        heading: "Common Diagnostics",
        bullets: [
          {
            title: "Check /api/health first",
            body: "Verify storage.healthy === true, media.configured === true, and ai.configured === true before debugging client symptoms.",
          },
          {
            title: "401 Authentication Required on Room Creation",
            body: "Sign out and sign back in once with Solana SIWS or Email OTP to refresh your signed HttpOnly dspaces_session cookie.",
          },
          {
            title: "AI Summary or Ask AI Timeout",
            body: "Confirm OPENROUTER_API_KEY has available credits. dSpaces automatically falls back across google/gemini-3.5-flash-lite -> anthropic/claude-haiku-5.5 -> openai/gpt-4o-mini -> openrouter/auto.",
          },
          {
            title: "Email OTP Delivery",
            body: "For Gmail SMTP, enable 2-Step Verification and use a 16-character App Password in EMAIL_PASS.",
          },
        ],
      },
    ],
  },
];

export function getDocsPageBySlug(slug: string): DocsPageData | undefined {
  return DOCS_PAGES.find((p) => p.slug === slug);
}

export function getDocsHref(slug: string): string {
  return slug === "overview" ? "/docs" : `/docs/${slug}`;
}

export function getAdjacentDocsPages(slug: string): {
  prev: DocsPageData | null;
  next: DocsPageData | null;
} {
  const idx = DOCS_PAGES.findIndex((p) => p.slug === slug);
  if (idx < 0) return { prev: null, next: null };
  return {
    prev: idx > 0 ? DOCS_PAGES[idx - 1] : null,
    next: idx < DOCS_PAGES.length - 1 ? DOCS_PAGES[idx + 1] : null,
  };
}
