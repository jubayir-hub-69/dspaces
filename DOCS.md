# dSpaces Documentation Hub

dSpaces এর সম্পূর্ণ টেকনিক্যাল ডকুমেন্টেশন এখন `docs/` ফোল্ডারে সাজানো আছে। নিচে প্রতিটি গাইডের সংক্ষিপ্ত তালিকা দেওয়া হলো:

## Documentation Index

| Document | Topic |
| --- | --- |
| [README.md](./README.md) | প্রজেক্ট পরিচিতি, ফিচার, Quick Start, এনভায়রনমেন্ট ভেরিয়েবল ও অফিশিয়াল dTelecom লিংক |
| [docs/architecture.md](./docs/architecture.md) | সিস্টেম আর্কিটেকচার, সেশন ও সিকিউরিটি মডেল, Private Vercel Blob / Upstash স্টোরেজ ও ফোল্ডার স্ট্রাকচার |
| [docs/dtelecom-v4.md](./docs/dtelecom-v4.md) | dTelecom Cloud v4 (`@dtelecom/server-sdk-js@4.4.0`), `fallbackUrls` ফেইলওভার, টোকেন এক্সটেনশন ও Streaming STT প্রোটোকল |
| [docs/api-reference.md](./docs/api-reference.md) | সকল ব্যাকএন্ড API রাউট (`app/api/*`), অথেনটিকেশন রিকোয়ারমেন্ট ও পে-লোড ফরম্যাট |
| [docs/deployment-and-troubleshooting.md](./docs/deployment-and-troubleshooting.md) | লোকাল সেটআপ, Vercel ডিপ্লয়মেন্ট চেকলিস্ট এবং সাধারণ সমস্যার সমাধান |

---

## সাম্প্রতিক বড় আপগ্রেডসমূহ (v2 Overhaul)

1. **dTelecom Cloud v4.4.0 মাইগ্রেশন:** পুরনো v3 `AccessToken` সরিয়ে `CloudClient`, ranked `fallbackUrls` ফেইলওভার, `cloud.roomService()` মডারেশন এবং ৬ ঘণ্টার হার্ড টোকেন মেয়াদ শেষ হওয়ার আগেই `/api/extend-token` অটো-রিনিউয়াল যুক্ত করা হয়েছে।
2. **dTelecom Cloud Streaming STT + OpenRouter AI:** Vercel Serverless-এ `werift` বটের ৫-মিনিট টাইমআউট সমস্যা দূর করে ব্রাউজার থেকেই সরাসরি 16 kHz PCM16 অডিও স্ট্রিমিং STT এবং OpenRouter AI (বাংলা + English সামারি, Ask AI ও নেটিভ স্ক্রিপ্ট রেস্টোরেশন) চালু করা হয়েছে।
3. **নির্ভরযোগ্য স্টোরেজ (No More `fetch failed`):** আনইনস্টল হওয়া লিগ্যাসি Upstash KV-এর পরিবর্তে প্রাইভেট Vercel Blob (`@vercel/blob`) এবং JSON POST Upstash REST সাপোর্ট যুক্ত করা হয়েছে।
4. **সিকিউরিটি ও অডিও ফিক্স:** `HttpOnly` স্বাক্ষরিত সেশন কুকি, রুম অথ টোকেন, রেট-লিমিটিং, XSS ফিক্স (কোনো `innerHTML` নেই) এবং ডুপ্লিকেট `<RoomAudioRenderer />` সরিয়ে পরিষ্কার অডিও নিশ্চিত করা হয়েছে।
5. **সহজ ও পরিচ্ছন্ন UI/UX:** হোম ওয়ার্কস্পেস, সাইডবার, লাইট/ডার্ক কনট্রাস্ট এবং লাইভ রুম স্টুডিও আরও গোছানো ও ব্যবহারবান্ধব করা হয়েছে।
