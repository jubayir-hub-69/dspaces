# dSpaces — প্রজেক্ট ডকুমেন্টেশন, আর্কিটেকচার ও ইমপ্রুভমেন্ট রোডম্যাপ

**dSpaces** হলো **dTelecom**-এর decentralized WebRTC SFU নেটওয়ার্কের উপর নির্মিত একটি আধুনিক ভিডিও কনফারেন্সিং ও কমিউনিটি অডিও/ভিডিও স্টেজ প্ল্যাটফর্ম। এতে রয়েছে **Solana Mainnet SIWS (Sign-In With Solana)** ও **Email OTP** ডুয়াল অথেনটিকেশন, হোস্ট-নিয়ন্ত্রিত **Spaces Mode (Important Meetings)** এবং রিয়েল-টাইম ট্রান্সক্রিপশন ও বাংলা/ইংরেজি সামারির জন্য **Google Gemini AI Co-pilot**।

---

## ১. কোর ফিচারসমূহ (Core Capabilities)

1. **Decentralized WebRTC Rooms** — dTelecom SFU নেটওয়ার্কের মাধ্যমে কম ল্যাটেন্সির ভিডিও, অডিও এবং স্ক্রিন শেয়ারিং।
2. **Pre-Join Studio Lobby** — কলে ঢোকার আগে লাইভ ক্যামেরা প্রিভিউ, ১২-বার মাইক্রোফোন অডিও মিটার এবং ইনপুট ডিভাইস সিলেকশন।
3. **Dual Identity & Linking** — গ্যাস-বিহীন Solana মেসেজ সিগনেচার (Phantom, Solflare, Backpack) অথবা ৬-ডিজিট Email OTP দিয়ে লগইন এবং প্রোফাইলে দুটি আইডেন্টিটি একসাথে লিংক করার সুবিধা।
4. **Spaces Mode (Important Meetings)** — টাউনহল বা AMA-এর জন্য বিশেষ স্টেজ মোড, যেখানে শুরুতে শুধু হোস্ট কথা বলতে পারেন; শ্রোতারা **✋ Raise Hand** করলে হোস্ট বা কো-হোস্ট তাদের স্টেজে আমন্ত্রণ জানাতে পারেন।
5. **Gemini Live AI Co-pilot** — সার্ভার-সাইড AI এজেন্ট রুমে যুক্ত হয়ে সবার কথা ট্রান্সক্রাইব করে, রোমানাইজড বাংলা/হিন্দিকে মূল লিপিতে রূপান্তর করে (`ai-native-script`), কলের ভেতরেই প্রশ্নের উত্তর দেয় এবং কল শেষে দ্বিভাষিক (English + বাংলা) রিপোর্ট তৈরি করে।
6. **Live Studio UX** — ফ্লোটিং গ্লাস কন্ট্রোল ডক, অ্যাক্টিভ স্পিকার রিং, ফ্লোটিং ইমোজি রিঅ্যাকশন (`👍 ❤️ 😂 🎉 👏 🔥`), কীবোর্ড শর্টকাট (`M`, `V`, `⌘K`) এবং প্রিন্টযোগ্য AI মিটিং রিপোর্ট পেজ।

---

## ২. সিস্টেম আর্কিটেকচার ও ডেটা ফ্লো (System Architecture)

```mermaid
flowchart TD
    subgraph Client["Next.js 14 App Router (Client Studio)"]
      LP["/ — Landing Page & Segmented Auth"]
      SH["AppShell — Sidebar · Topbar · ⌘K"]
      DB["/ — Dashboard (Logged-in)"]
      MH["/meetings & /meetings/[id] — History & AI Reports"]
      PR["/profile — Identity & Appearance Settings"]
      LB["/room — Pre-Join Lobby -> Live Studio -> Post-Call"]
    end

    subgraph Auth["Identity & Storage Layer"]
      SIWS["/api/siws — Solana Signature Verify"]
      OTP["/api/send-otp & /api/verify-otp"]
      GDB["/api/global-db — Account Sync"]
      KV[("Vercel KV / Upstash Redis")]
    end

    subgraph MediaAI["Real-time Media & AI Layer"]
      DT["/api/create-room & /api/get-token"]
      SFU["dTelecom Decentralized SFU"]
      AG["/api/transcription-agent (Node Agent)"]
      GM["Google Gemini Live STT + Text Models"]
    end

    LP --> SIWS & OTP
    SIWS & OTP --> GDB --> KV
    DB --> DT --> SFU
    LB <-->|WebRTC Audio/Video + DataChannel| SFU
    LB -->|Start AI| AG
    AG <-->|Subscribe Audio| SFU
    AG <-->|PCM Stream / Summary| GM
    AG -->|Transcript Segments| KV
```

---

## ৩. প্রজেক্ট ফোল্ডার ও ফাইল স্ট্রাকচার (Directory Structure)

```text
dspaces/
├── app/
│   ├── layout.tsx                 # Root layout, Google Fonts (Inter, Space Grotesk, JetBrains Mono), Theme & Toast providers
│   ├── globals.css                # Semantic CSS tokens, Aurora/Grid/Voice-ring layers, <dialog> & Wallet modal styles
│   ├── page.tsx                   # Public Marketing Landing Page (logged-out) + Workspace Dashboard (logged-in)
│   ├── meetings/
│   │   ├── page.tsx               # Searchable & filterable Meeting History hub
│   │   └── [id]/page.tsx          # Dedicated shareable & printable AI Meeting Report page
│   ├── profile/
│   │   └── page.tsx               # Profile photo, display name, Dual Identity linking, Theme & Motion settings
│   ├── room/
│   │   ├── page.tsx               # Token handshake -> PreJoinLobby -> Live Studio -> Post-meeting recap
│   │   └── room-layout.css        # LiveKit layout rules, floating glass dock, speaking glow rings
│   └── api/                       # Backend Route Handlers (নিচে সেকশন ৪ দেখুন)
├── components/
│   ├── AppShell.tsx               # Unified logged-in shell (Collapsible Sidebar, Topbar, ⌘K Quick Join, Mobile Tabs)
│   ├── SignalMesh.tsx             # Optimized DPR-aware Canvas mesh with pre-rendered glow sprites & data packets
│   ├── LandingSections.tsx        # LiveMeetingPreview mockup, Features Bento Grid, Spaces showcase, 3-step workflow
│   ├── PreJoinLobby.tsx           # Camera preview, 12-bar WebAudio mic meter & device selectors
│   ├── RoomLiveEnhancements.tsx   # DataChannel emoji reactions, People directory sync, M/V keyboard shortcuts
│   ├── RoomVideoConference.tsx    # Standard WebRTC grid/focus layout + persistent chat
│   ├── ImportantMeetingStage.tsx  # Spaces Mode Stage vs. Audience layout + speaker moderation menu
│   ├── ImportantMeetingControls.tsx # Raise-hand queue & host stage approval controls
│   ├── HostModeration.tsx         # Standard room host mute/remove wrapper
│   ├── RoomAgents.tsx             # Live avatar DOM sync & DataChannel transcript listener
│   ├── BilingualSummary.tsx       # English | বাংলা segmented summary viewer
│   ├── AboutDspacesModal.tsx      # Native <dialog closedby="any"> platform guide modal
│   ├── ThemeProvider.tsx          # Dark / Light / System scheme + Ambient motion pause state
│   ├── ToastProvider.tsx          # Stacked accessible top-right status/alert toasts
│   ├── SolanaNetworkBadge.tsx     # Mainnet status badge & account chip
│   └── WalletProvider.tsx         # Solana wallet-adapter + automatic SIWS challenge signing
└── lib/
    ├── account.ts                 # Local + server account hydration, primary auth resolution, avatar helpers
    ├── meeting-history.ts         # Local meeting history persistence & automatic summary title extraction
    ├── dtelecom.ts                # dTelecom token minting, SFU discovery & RoomServiceClient helpers
    ├── transcription-agent.ts     # Server-side LiveKit room bot streaming audio to Gemini Live
    ├── gemini-live-stt.ts         # Persistent WebSocket client for Gemini Live speech-to-text
    ├── important-meetings.ts      # Role metadata serialization (supreme_host, cohost, speaker, listener)
    ├── room-store.ts              # Vercel KV state store for rooms, hosts, co-hosts & transcripts
    ├── identity-store.ts          # Account uniqueness & wallet/email linking in KV
    └── siws.ts                    # Sign-In With Solana nonce & Ed25519 signature verification
```

---

## ৪. API এন্ডপয়েন্ট রেফারেন্স (Backend Routes)

| এন্ডপয়েন্ট | মেথড | কাজ |
|---|---|---|
| `/api/siws` | `GET`, `POST`, `DELETE` | SIWS চ্যালেঞ্জ তৈরি, Ed25519 সিগনেচার যাচাই ও সেশন কুকি ব্যবস্থাপনা |
| `/api/send-otp` | `POST` | ইমেইলে ৬-ডিজিট OTP পাঠানো এবং HMAC হ্যাশ কুকিতে সংরক্ষণ |
| `/api/verify-otp` | `POST` | OTP হ্যাশ যাচাই এবং লগইন বা প্রোফাইল ইমেইল লিংক সম্পন্ন করা |
| `/api/global-db` | `POST` | অ্যাকাউন্ট তৈরি (`ADD`), ইউনিকনেস চেক (`CHECK`), আইডেন্টিটি লিংক (`LINK`) ও ফেচ (`GET_ACCOUNT`) |
| `/api/create-room` | `POST` | নতুন রুমের হোস্ট ও মোড (`standard` / `important`) KV-তে নিবন্ধন |
| `/api/get-token` | `POST` | অংশগ্রহণকারীর রোল যাচাই করে dTelecom WebRTC JWT টোকেন ও SFU URL প্রদান |
| `/api/update-participant` | `POST` | Spaces মোডে শ্রোতাকে স্পিকার/কো-হোস্ট করা বা অডিয়েন্সে ফেরত পাঠানো |
| `/api/mute` | `POST` | হোস্ট/অ্যাডমিন কর্তৃক অংশগ্রহণকারীর অডিও বা ভিডিও মিউট করা |
| `/api/kick` | `POST` | হোস্ট/অ্যাডমিন কর্তৃক কাউকে রুম থেকে সরিয়ে দেওয়া |
| `/api/sync-avatar` | `POST` | প্রোফাইল অবতার সিঙ্ক ও লাইভ রুমের অংশগ্রহণকারীদের অবতার ম্যাপ রিটার্ন |
| `/api/room-chat` | `GET`, `POST` | রুমের চ্যাট মেসেজ সংরক্ষণ ও পুনরুদ্ধার |
| `/api/room-signals` | `GET`, `POST` | রুম সিগন্যাল ও ইভেন্ট সিঙ্ক |
| `/api/transcription-agent` | `GET`, `POST`, `DELETE` | সার্ভার-সাইড ট্রান্সক্রিপশন এজেন্ট চালু (SSE স্ট্রিম), স্ট্যাটাস দেখা ও বন্ধ করা |
| `/api/ai-native-script` | `POST` | রোমানাইজড ট্রান্সক্রিপ্টকে সঠিক মাতৃভাষার লিপিতে (যেমন বাংলা, দেবনাগরী) রূপান্তর |
| `/api/ai-summary` | `POST` | ট্রান্সক্রিপ্ট থেকে English, বাংলা অথবা উভয় ভাষায় মিটিং সামারি তৈরি |
| `/api/ai-chat` | `POST` | চলমান বা সম্পন্ন ট্রান্সক্রিপ্টের উপর ভিত্তি করে ইউজারের প্রশ্নের উত্তর প্রদান |

---

## ৫. ডিজাইন সিস্টেম ও UI/UX নীতিমালা

### কালার টোকেন ও অর্থ
- **Background (`#07080F`) ও Surfaces (`#0E1019`, `#151826`)** — গভীর স্টুডিও ডার্ক সারফেস (২ স্তরের বেশি নেস্টেড কার্ড নেই)।
- **Primary Brand (`#7C5CFF` Violet)** — মূল অ্যাকশন বাটন (`New meeting`, `Join room`, `Save`)।
- **Accent & AI (`#22D3EE` Cyan)** — ফোকাস রিং, লিংক এবং Gemini AI সংক্রান্ত সমস্ত ব্যাজ ও কন্ট্রোল।
- **Live Status (`#34D399` Emerald)** — শুধুমাত্র নেটওয়ার্ক কানেকশন (`Mainnet`), মাইক লেভেল এবং অ্যাক্টিভ স্পিকার গ্লো রিং বোঝাতে ব্যবহৃত।
- **Spaces Mode (`#F59E0B` Amber)** — শুধুমাত্র Important Meeting / Spaces স্টেজ এবং ✋ হ্যান্ড-রেইজ কিউ বোঝাতে ব্যবহৃত।
- **Danger (`#F43F5E` Rose)** — কল ত্যাগ (`Leave`), রিমুভ এবং সাইন-আউট।

### কনটেক্সট ভেদে ব্যাকগ্রাউন্ড মোশন নিয়ম
- **Landing Page:** সম্পূর্ণ ৪-লেয়ার **Live Signal Mesh** (Aurora + Perspective Grid + Data-packet Node Mesh + Hero Voice Rings)।
- **Dashboard (`/`):** হালকা Aurora + Grid + কম ঘনত্বের Signal Mesh।
- **Reading & Settings Pages (`/meetings`, `/meetings/[id]`, `/profile`):** সম্পূর্ণ স্থির (Static) অরোরা আভা — কোনো চলমান ক্যানভাস নেই যাতে পড়ায় মনোযোগ বজায় থাকে।
- **Live Video Call (`/room`):** **শূন্য ক্যানভাস অ্যানিমেশন।** ভিডিও ডিকোডিংয়ের সময় CPU/GPU ও ব্যাটারি বাঁচাতে কলের ভেতর থেকে পার্টিকেল ক্যানভাস সম্পূর্ণ সরিয়ে শান্ত স্টুডিও ভিগনেট রাখা হয়েছে।

---

## ৬. লোকাল সেটআপ ও ডিপ্লয়মেন্ট গাইড

```bash
# ১. ডিপেন্ডেন্সি ইনস্টল
npm install

# ২. এনভায়রনমেন্ট ভেরিয়েবল সেটআপ
cp .env.example .env.local
```

প্রয়োজনীয় `.env.local` ভেরিয়েবলসমূহ:
- `DTELECOM_API_KEY` এবং `DTELECOM_API_SECRET` — dTelecom Cloud ক্রেডেনশিয়াল
- `GEMINI_API_KEY` — Google Gemini API কী
- `EMAIL_USER` এবং `EMAIL_PASS` — ইমেইল OTP পাঠানোর জন্য SMTP ক্রেডেনশিয়াল
- `NEXTAUTH_SECRET` — কমপক্ষে ৩২ অক্ষরের শক্তিশালী র‍্যান্ডম সিক্রেট (OTP ও সেশন স্বাক্ষরের জন্য)
- `KV_REST_API_URL` এবং `KV_REST_API_TOKEN` — Vercel KV / Upstash Redis ক্রেডেনশিয়াল

```bash
# ৩. ডেভেলপমেন্ট সার্ভার চালু
npm run dev

# ৪. প্রোডাকশন বিল্ড যাচাই
npm run build
```

---

## ৭. প্রজেক্টের ভবিষ্যৎ ইমপ্রুভমেন্ট ও টেকনিক্যাল রোডম্যাপ (Future Improvements Audit)

> **নোট:** নিচের বিষয়গুলো কোডবেস অডিট করে চিহ্নিত করা হয়েছে যাতে পরবর্তী ধাপে ফিচার ও ব্যাকএন্ড আপগ্রেডের সময় অগ্রাধিকার অনুযায়ী কাজ করা যায়।

### ৭.১ সিকিউরিটি ও অথেনটিকেশন ইমপ্রুভমেন্ট (উচ্চ অগ্রাধিকার)
1. **একীভূত সার্ভার-সাইড সেশন (HttpOnly JWT Cookie):**
   - বর্তমানে ক্লায়েন্ট সাইডে `localStorage.getItem("dspaces_active_session")` দিয়ে লগইন স্টেট ধরা হয় এবং শুধু SIWS-এ কুকি থাকে। Email OTP এবং SIWS উভয়ের জন্য একই রকম `HttpOnly, Secure, SameSite=Lax` স্বাক্ষরিত সেশন কুকি চালু করলে ক্লায়েন্ট-সাইড সেশন স্পুফিং পুরোপুরি বন্ধ হবে।
2. **OTP ব্রুট-ফোর্স প্রোটেকশন ও হার্ডকোডেড ফলব্যাক সরানো:**
   - `app/api/verify-otp/route.ts`-এ `process.env.NEXTAUTH_SECRET || 'fallback_secret'` ব্যবহার করা হয়েছে। প্রোডাকশনে `NEXTAUTH_SECRET` না থাকলে এরর থ্রো করা উচিত এবং প্রতি ইমেইলে সর্বোচ্চ ৫ বার ভুল OTP চেষ্টার পর কোড বাতিল (Rate-limit in KV) করা দরকার।
3. **AI ও ডাটাবেস এন্ডপয়েন্টে রেট-লিমিটিং ও অথেনটিকেশন:**
   - `/api/ai-chat`, `/api/ai-summary`, `/api/ai-native-script`, `/api/sync-avatar` এবং `/api/global-db` রাউটগুলোতে রুম টোকেন বা সেশন কুকি যাচাই এবং IP/User ভিত্তিক রেট-লিমিট যোগ করা জরুরি, যাতে কেউ বাইরে থেকে স্ক্রিপ্ট চালিয়ে Gemini API কোটা খরচ করতে না পারে বা অন্যের নাম দিয়ে অবতার ওভাররাইট করতে না পারে।

### ৭.২ পারফরম্যান্স ও স্কেলেবিলিটি ইমপ্রুভমেন্ট (মাঝারি–উচ্চ অগ্রাধিকার)
1. **Gemini Model Discovery ক্যাশিং (প্রতি কলে ~400ms সাশ্রয়):**
   - `/api/ai-chat`, `/api/ai-summary`, এবং `/api/ai-native-script` প্রতিবার রিকোয়েস্ট এলে প্রথমে `GET /v1beta/models` কল করে মডেল লিস্ট আনে এবং তারপর `generateContent` কল করে। মডেল আইডি এনভায়রনমেন্ট ভেরিয়েবলে (`GEMINI_MODEL`) নির্দিষ্ট করে রাখলে বা মেমোরিতে ক্যাশ করলে প্রতিটি AI রিকোয়েস্ট প্রায় ৩০–৪০% দ্রুত হবে।
2. **দীর্ঘ মিটিংয়ের জন্য ডেডিকেটেড ট্রান্সক্রিপশন ওয়ার্কার:**
   - `/api/transcription-agent` বর্তমানে Vercel Serverless ফাংশনের ভেতরে চলে (`maxDuration = 300`, অর্থাৎ সর্বোচ্চ ৫ মিনিট)। ৫ মিনিটের বেশি দীর্ঘ মিটিংয়ে এজেন্ট যাতে বিচ্ছিন্ন না হয়, সেজন্য ক্লায়েন্ট থেকে স্বয়ংক্রিয় রিকানেক্ট লুপ অথবা ছোট একটি দীর্ঘস্থায়ী Node.js ওয়ার্কার (Railway / Fly.io / Render) ব্যবহার করা উত্তম।
3. **অবতার ইমেজ স্টোরেজ অপ্টিমাইজেশন (Object Storage):**
   - এখন ২ মেগাবাইট পর্যন্ত ইমেজ Base64 Data URL আকারে `localStorage` এবং LiveKit participant metadata-তে যায়। বড় রুমে এটি ব্রাউজারের `5MB localStorage` সীমা ছাড়িয়ে যেতে পারে। ইউজার ছবি আপলোড করলে তা ক্লায়েন্টেই `256×256 WebP`-তে রিসাইজ করা এবং Vercel Blob / Cloudflare R2-তে আপলোড করে শুধু ছোট URL সংরক্ষণ করা উচিত।
4. **সার্ভার-সাইড মিটিং হিস্ট্রি ও রিপোর্ট সিঙ্ক:**
   - বর্তমানে মিটিং হিস্ট্রি ও AI সামারি ব্রাউজারের `localStorage`-এ (`dspaces_history_<session>`) সেভ হয়। এটিকে Vercel KV বা Postgres-এ ইউজারের অ্যাকাউন্টের সাথে সংরক্ষণ করলে ইউজার যেকোনো ডিভাইস থেকে লগইন করলেই পুরনো সব মিটিং ও AI রিপোর্ট দেখতে পাবেন এবং রিপোর্টের লিংক অন্যদের সাথে পাবলিক/প্রাইভেট শেয়ার করতে পারবেন।

### ৭.৩ কোড কোয়ালিটি ও ডেভেলপার এক্সপেরিয়েন্স
1. **TypeScript Strict Build চালু করা:**
   - `next.config.mjs`-এ `typescript.ignoreBuildErrors: true` দেওয়া আছে। থার্ড-পার্টি SDK টাইপগুলোর জন্য ছোট `.d.ts` শিম তৈরি করে এটিকে `false` করে দিলে প্রোডাকশন বিল্ডে কোনো লুকানো টাইপ বাগ যেতে পারবে না।
2. **অব্যবহৃত লিগ্যাসি রাউট পরিষ্কার করা:**
   - `/api/transcribe-chunk/route.ts` এখন ডেপ্রিকেটেড স্টাব হিসেবে আছে; নিশ্চিত হয়ে এটি মুছে ফেলা যায়।
3. **অটোমেটেড টেস্ট স্যুট যোগ করা:**
   - `lib/siws.ts`, `lib/important-meetings.ts`, `lib/summary.ts`-এর জন্য **Vitest** ইউনিট টেস্ট এবং লগইন -> লবি -> রুম ফ্লো চেক করার জন্য **Playwright** E2E টেস্ট যোগ করা।

### ৭.৪ ভবিষ্যৎ প্রোডাক্ট ফিচারসমূহ (Product Roadmap)
1. **Streaming AI Responses & Structured JSON Notes:** Ask AI ও সামারিতে স্ট্রিমিং টেক্সট এবং সামারি থেকে আলাদাভাবে Action Items (`☐ Owner + Due Date`), Key Decisions ও Talk-time চার্ট বের করা।
2. **Scheduled Meetings & Calendar Integration:** কাস্টম রুম নাম ও সময় নির্ধারণ করে Google Calendar / `.ics` ইনভাইট তৈরির সুবিধা।
3. **Solana Token / NFT-Gated Spaces:** নির্দিষ্ট SPL টোকেন বা NFT হোল্ডারদের জন্য এক্সক্লুসিভ DAO মিটিং বা প্রিমিয়াম Spaces রুম তৈরির অপশন।
4. **Waiting Room (Knock to Join) ও Host End-for-All:** প্রাইভেট মিটিংয়ে গেস্টদের লবিতে রেখে হোস্টের অনুমোদনের পর রুমে প্রবেশ করানো এবং হোস্টের এক ক্লিকে সবার জন্য মিটিং সমাপ্ত করার API।
