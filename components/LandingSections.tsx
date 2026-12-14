"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

const DEMO_PARTICIPANTS = [
  { name: "Jubayir", role: "Host", initials: "JU", gradient: "from-cyan-500 to-blue-600" },
  { name: "Ariana", role: "Design", initials: "AR", gradient: "from-violet-500 to-fuchsia-600" },
  { name: "Tanvir", role: "Core Dev", initials: "TA", gradient: "from-emerald-500 to-teal-600" },
  { name: "Elena", role: "DAO Ops", initials: "EL", gradient: "from-amber-500 to-orange-600" },
];

const AI_SUMMARY_LINES = [
  "• Ship mobile Spaces hand-raise queue this sprint",
  "• Structured summary ready with 1-click Bengali & multilingual translation",
  "• Route media via dSpaces Edge SFU #SG-02 (38ms)",
];

export function handleSpotlightMove(e: ReactPointerEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--spot-x", `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty("--spot-y", `${e.clientY - rect.top}px`);
}

export function LiveMeetingPreview({ paused = false }: { paused?: boolean }) {
  const [speakerIdx, setSpeakerIdx] = useState(0);
  const [lineIdx, setLineIdx] = useState(0);
  const [seconds, setSeconds] = useState(761); // 12:41
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (paused) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;

    const speakerTimer = setInterval(() => {
      setSpeakerIdx((prev) => (prev + 1) % DEMO_PARTICIPANTS.length);
    }, 2800);

    const summaryTimer = setInterval(() => {
      setLineIdx((prev) => (prev + 1) % AI_SUMMARY_LINES.length);
    }, 3600);

    const clockTimer = setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);

    return () => {
      clearInterval(speakerTimer);
      clearInterval(summaryTimer);
      clearInterval(clockTimer);
    };
  }, [paused]);

  const onTiltMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = cardRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(1100px) rotateY(${(nx * 5).toFixed(2)}deg) rotateX(${(-ny * 5).toFixed(2)}deg)`;
  };

  const onTiltLeave = () => {
    if (cardRef.current) {
      cardRef.current.style.transform = "perspective(1100px) rotateY(0deg) rotateX(0deg)";
    }
  };

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  return (
    <div
      className="relative w-full max-w-xl mx-auto select-none"
      onPointerMove={onTiltMove}
      onPointerLeave={onTiltLeave}
      aria-hidden="true"
    >
      {/* Floating Encrypted Routing Chip */}
      <div className="hidden sm:inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-[#091512]/90 px-3 py-1.5 text-xs font-medium text-emerald-300 shadow-xl backdrop-blur-xl absolute -top-4 left-4 z-20">
        <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
        <span>dSpaces Edge SFU · SG-02 · 38ms</span>
      </div>

      {/* Floating Native Translation Chip */}
      <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-[#0b121c]/90 px-3 py-1.5 text-xs font-medium text-cyan-300 shadow-xl backdrop-blur-xl absolute -top-4 right-4 z-20">
        <span>🌐 Live Translate · EN / BN+</span>
      </div>

      {/* Main Studio Window */}
      <div
        ref={cardRef}
        style={{ transition: "transform 260ms cubic-bezier(0.16, 1, 0.3, 1)" }}
        className="rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)] backdrop-blur-2xl shadow-[0_28px_90px_-16px_rgba(0,0,0,0.65),0_0_60px_-20px_rgba(124,92,255,0.28)] overflow-hidden"
      >
        {/* Window Topbar */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-line)] bg-[var(--surface-2)] px-3.5 sm:px-4 py-3 text-xs whitespace-nowrap">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex gap-1.5 shrink-0">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
            </span>
            <span className="ml-1.5 font-mono font-semibold text-[var(--text-primary)] truncate">
              dSpaces-4092
            </span>
            <span className="hidden sm:inline-block rounded-md bg-[#7c5cff]/20 border border-[#7c5cff]/35 px-1.5 py-0.5 text-xs font-semibold text-[#c4b5fd]">
              Product Sync
            </span>
          </div>
          <div className="flex items-center gap-2.5 font-mono text-[var(--text-muted)] shrink-0">
            <span className="inline-flex items-center gap-1.5 text-cyan-400">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 shrink-0" />
              <span>AI Live</span>
            </span>
            <span>{mm}:{ss}</span>
          </div>
        </div>

        {/* 2x2 Participant Tiles */}
        <div className="grid grid-cols-2 gap-3 p-4">
          {DEMO_PARTICIPANTS.map((p, idx) => {
            const speaking = idx === speakerIdx;
            return (
              <div
                key={p.name}
                className={`relative aspect-[16/10] rounded-xl border bg-[#0b0d17] overflow-hidden flex flex-col items-center justify-center transition-all duration-300 ${
                  speaking
                    ? "border-emerald-400/80 shadow-[0_0_0_1px_rgba(52,211,153,0.45),0_0_24px_rgba(52,211,153,0.2)]"
                    : "border-white/10"
                }`}
              >
                <div className="relative flex items-center justify-center">
                  {speaking && (
                    <span className="absolute -inset-2.5 rounded-full border border-emerald-400/45 motion-safe:animate-ping" />
                  )}
                  <span
                    className={`relative flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br ${p.gradient} font-display text-sm font-bold text-white shadow-lg`}
                  >
                    {p.initials}
                  </span>
                </div>

                <div className="absolute bottom-2 inset-x-2 flex items-center justify-between rounded-lg bg-black/60 backdrop-blur-md px-2.5 py-1 text-xs">
                  <span className="font-medium text-slate-100 truncate">
                    {p.name}
                    {p.role === "Host" ? " 👑" : ""}
                  </span>
                  {speaking ? (
                    <span className="flex items-end gap-0.5 h-3">
                      <span className="w-0.5 h-2 bg-emerald-400 rounded-full" />
                      <span className="w-0.5 h-3 bg-emerald-400 rounded-full" />
                      <span className="w-0.5 h-1.5 bg-emerald-400 rounded-full" />
                    </span>
                  ) : (
                    <span className="text-slate-400 text-xs">{p.role}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Live AI Co-pilot Strip */}
        <div className="mx-4 mb-4 rounded-xl border border-cyan-400/25 bg-cyan-500/[0.07] p-3.5">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-cyan-text)]">
              <span>✦ AI Co-pilot</span>
              <span className="font-normal text-[var(--text-muted)]">· Instant recap</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="ai-dot" />
              <span className="ai-dot" />
              <span className="ai-dot" />
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-primary)] font-medium leading-relaxed min-h-[1.5rem]">
            {AI_SUMMARY_LINES[lineIdx]}
          </p>
        </div>

        {/* Mini Control Dock */}
        <div className="flex items-center justify-center gap-2 pb-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#151826] px-3.5 py-1.5 text-xs text-slate-300">
            <span className="rounded-full bg-white/10 p-1.5 text-emerald-400">🎤</span>
            <span className="rounded-full bg-white/10 p-1.5">📷</span>
            <span className="rounded-full bg-white/10 p-1.5">🖥️</span>
            <span className="rounded-full bg-amber-500/20 text-amber-300 px-2 py-0.5 font-semibold">✋ 2</span>
            <span className="rounded-full bg-rose-500/90 text-white px-2.5 py-0.5 font-semibold">Leave</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FeaturesBentoSection() {
  return (
    <section id="features" className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-20">
      <div className="text-center max-w-2xl mx-auto mb-12">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-400 mb-2">
          Built for Modern Web3 Teams
        </p>
        <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
          Everything a high-signal call needs —{" "}
          <span className="bg-brand-gradient bg-clip-text text-transparent">zero bloat</span>
        </h2>
        <p className="mt-3 text-sm sm:text-base text-[var(--text-muted)]">
          Decentralized media transport, cryptographic sign-in, host-controlled audio stages, and native-script AI notes in one workspace.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
        {/* Large Tile 1: Instant Rooms */}
        <article
          onPointerMove={handleSpotlightMove}
          className="spotlight-card md:col-span-3 dspaces-surface rounded-2xl p-6 flex flex-col justify-between gap-5 transition-colors hover:border-[var(--border-strong)]"
        >
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#7c5cff]/15 border border-[#7c5cff]/30 px-2.5 py-1 text-xs font-semibold text-[#c4b5fd] mb-3">
              Instant Rooms
            </span>
            <h3 className="font-display text-xl font-bold mb-2">
              One-click rooms with pre-join studio check
            </h3>
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
              Generate a <code className="font-mono text-xs text-cyan-300">dSpaces-XXXX</code> room instantly or paste any invite link. Test camera framing and live mic audio bars in the lobby before joining.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-mono text-xs sm:text-sm">
              <span className="text-[var(--text-muted)]">dspaces.app/room?id=</span>
              <span className="text-cyan-400 font-semibold">dSpaces-9223</span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1 text-xs font-semibold text-emerald-400 shrink-0">
              ✓ Ready
            </span>
          </div>
        </article>

        {/* Large Tile 2: Streaming STT & OpenRouter AI */}
        <article
          onPointerMove={handleSpotlightMove}
          className="spotlight-card md:col-span-3 dspaces-surface rounded-2xl p-6 flex flex-col justify-between gap-5 transition-colors hover:border-[var(--border-strong)]"
        >
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 px-2.5 py-1 text-xs font-semibold text-[var(--accent-cyan-text)] mb-3">
              ✦ Streaming STT + OpenRouter AI
            </span>
            <h3 className="font-display text-xl font-bold mb-2">
              Real-time transcription & smart summaries
            </h3>
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
              dSpaces Streaming STT captures live speech across 100+ languages while OpenRouter AI answers live questions and builds structured summaries with optional Bengali & multilingual translation.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-3.5 flex items-center justify-between gap-3 text-xs">
            <div className="space-y-1 min-w-0">
              <p className="text-[var(--text-muted)] truncate">“Let’s ship the mainnet stage release next Tuesday”</p>
              <p className="text-[var(--accent-cyan-text)] font-medium truncate">→ Action: Ship mainnet stage release · Optional BN translate</p>
            </div>
            <span className="rounded-lg bg-cyan-500/15 border border-cyan-500/30 px-2.5 py-1 font-semibold text-[var(--accent-cyan-text)] shrink-0">
              EN · BN
            </span>
          </div>
        </article>

        {/* Medium Tile 3: dSpaces SFU */}
        <article
          onPointerMove={handleSpotlightMove}
          className="spotlight-card md:col-span-2 dspaces-surface rounded-2xl p-6 flex flex-col justify-between gap-4 transition-colors hover:border-[var(--border-strong)]"
        >
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/12 border border-cyan-400/25 text-cyan-400 mb-4">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9" />
              </svg>
            </div>
            <h3 className="font-display text-lg font-bold mb-1.5">Decentralized SFU Mesh</h3>
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
              Powered by dSpaces’ distributed edge nodes with ranked multi-node failover and adaptive video scaling for 1 to 50+ participants.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>Peer-routed WebRTC</span>
          </div>
        </article>

        {/* Medium Tile 4: Screen Share & Focus */}
        <article
          onPointerMove={handleSpotlightMove}
          className="spotlight-card md:col-span-2 dspaces-surface rounded-2xl p-6 flex flex-col justify-between gap-4 transition-colors hover:border-[var(--border-strong)]"
        >
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/12 border border-violet-400/25 text-violet-400 mb-4">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13V6a2 2 0 012-2h14a2 2 0 012 2v7M3 13a2 2 0 002 2h14a2 2 0 002-2" />
              </svg>
            </div>
            <h3 className="font-display text-lg font-bold mb-1.5">Smart Focus & Reactions</h3>
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
              Automatic pin-on-screenshare layout, live speaking rings, keyboard shortcuts, and floating emoji reactions.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-sm" aria-hidden="true">
            <span className="rounded-lg bg-[var(--surface-2)] border border-[var(--border-line)] px-2 py-0.5">👍</span>
            <span className="rounded-lg bg-[var(--surface-2)] border border-[var(--border-line)] px-2 py-0.5">🎉</span>
            <span className="rounded-lg bg-[var(--surface-2)] border border-[var(--border-line)] px-2 py-0.5">🔥</span>
            <span className="text-xs text-[var(--text-muted)] ml-1">Live stage feedback</span>
          </div>
        </article>

        {/* Medium Tile 5: Dual Auth */}
        <article
          onPointerMove={handleSpotlightMove}
          className="spotlight-card md:col-span-2 dspaces-surface rounded-2xl p-6 flex flex-col justify-between gap-4 transition-colors hover:border-[var(--border-strong)]"
        >
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-fuchsia-500/12 border border-fuchsia-400/25 text-fuchsia-400 mb-4">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <h3 className="font-display text-lg font-bold mb-1.5">Solana SIWS + Email OTP</h3>
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
              Bring Web3 and Web2 teammates together. Verify via Phantom/Solflare/Backpack signature or 6-digit email code.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="rounded-md border border-[var(--border-line)] bg-[var(--surface-2)] px-2 py-0.5 font-semibold">Zero gas</span>
            <span>·</span>
            <span>Link both identities</span>
          </div>
        </article>
      </div>
    </section>
  );
}

export function SpacesShowcaseSection({ onScrollToAuth }: { onScrollToAuth: () => void }) {
  return (
    <section id="spaces" className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-12">
      <div className="rounded-3xl border border-amber-500/25 bg-gradient-to-br from-amber-500/[0.08] via-[var(--surface-1)] to-[#7c5cff]/[0.07] backdrop-blur-2xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-6 space-y-4">
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-300">
            🎙️ Spaces Stage Mode
          </span>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Host townhalls, DAO calls & AMAs with strict stage control
          </h2>
          <p className="text-sm sm:text-base text-[var(--text-muted)] leading-relaxed">
            In <strong className="text-[var(--text-primary)]">Important Meeting</strong> mode, everyone joins as a muted listener. Speakers are invited onto the stage when they raise a hand — with co-host delegation, instant demote, and zero mic chaos.
          </p>
          <div className="pt-2">
            <button type="button" onClick={onScrollToAuth} className="btn-spaces px-5 py-3 text-sm">
              Sign in to host a Spaces room →
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-amber-400/20 bg-[#0b0d17]/90 p-5 space-y-4" aria-hidden="true">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold uppercase tracking-wider text-amber-400">● On Stage (3)</span>
            <span className="text-slate-400">28 listening</span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              { name: "Jubayir", badge: "👑 Host", ring: "border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.3)]" },
              { name: "Sadia", badge: "🛡️ Co-Host", ring: "border-amber-400/50" },
              { name: "Rafiq", badge: "🎤 Speaker", ring: "border-white/15" },
            ].map((s) => (
              <div key={s.name} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col items-center text-center gap-1.5">
                <span className={`flex h-11 w-11 items-center justify-center rounded-full border-2 ${s.ring} bg-gradient-to-br from-amber-500/30 to-violet-500/30 font-display font-bold text-sm text-white`}>
                  {s.name.slice(0, 2).toUpperCase()}
                </span>
                <span className="text-xs font-semibold text-white truncate w-full">{s.name}</span>
                <span className="text-xs text-amber-300/90">{s.badge}</span>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-amber-200 font-medium">✋ <strong>Nabil</strong> requested the mic</span>
            <div className="flex items-center gap-1.5">
              <span className="rounded-lg bg-amber-400 px-2.5 py-1 font-bold text-black">Allow</span>
              <span className="rounded-lg border border-white/15 px-2.5 py-1 text-slate-300">Dismiss</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function HowItWorksSection() {
  const items = [
    {
      step: "01",
      title: "Authenticate in seconds",
      desc: "Sign a gasless SIWS challenge in Phantom, Solflare, or Backpack — or verify your email with a 6-digit code.",
    },
    {
      step: "02",
      title: "Preview in the Studio Lobby",
      desc: "Check your camera framing, verify live microphone levels, and share your dSpaces-XXXX invite link.",
    },
    {
      step: "03",
      title: "Meet, transcribe & export",
      desc: "Talk over dSpaces decentralized SFU while live STT & AI Co-pilot prepare structured notes with optional Bengali translation.",
    },
  ];

  return (
    <section id="how-it-works" className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-16">
      <div className="text-center max-w-xl mx-auto mb-10">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-400 mb-2">
          Simple Workflow
        </p>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
          From sign-in to AI meeting recap in 3 steps
        </h2>
      </div>
      <ol className="grid grid-cols-1 md:grid-cols-3 gap-4" role="list">
        {items.map((it) => (
          <li
            key={it.step}
            className="dspaces-surface rounded-2xl p-6 flex flex-col gap-3"
          >
            <span className="inline-flex w-fit items-center rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-xs font-bold text-cyan-300">
              STEP {it.step}
            </span>
            <h3 className="font-display text-lg font-bold">{it.title}</h3>
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">{it.desc}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
