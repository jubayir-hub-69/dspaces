"use client";

import { useEffect, useState } from "react";
import { useTheme } from "./ThemeProvider";

/**
 * 1. Interactive Decentralized SFU Mesh & Multi-Node Failover Motion Graphic
 * Shows live packet flow from participants through edge nodes and lets readers
 * simulate automatic ranked-fallback node failover in real time.
 */
export function MeshFailoverMotion() {
  const { motionPaused } = useTheme();
  const [failover, setFailover] = useState(false);
  const [latency, setLatency] = useState(28);

  useEffect(() => {
    setLatency(failover ? 34 : 28);
  }, [failover]);

  useEffect(() => {
    if (motionPaused) return;
    const id = setInterval(() => {
      setLatency((prev) => {
        const base = failover ? 34 : 28;
        const delta = Math.round((Math.random() - 0.5) * 4);
        return Math.max(18, base + delta);
      });
    }, 1800);
    return () => clearInterval(id);
  }, [failover, motionPaused]);

  return (
    <div className="my-6 rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)] overflow-hidden shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-line)] bg-[var(--surface-2)] px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span
            className={`h-2 w-2 rounded-full ${
              failover ? "bg-amber-400 shadow-[0_0_8px_#f59e0b]" : "bg-emerald-400 shadow-[0_0_8px_#34d399]"
            }`}
          />
          <span>
            {failover
              ? "Auto-Failover Active → Fallback Edge Node #EU-02"
              : "Primary Edge Node #SG-01 · Optimal Route"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-[var(--border-line)] bg-[var(--surface-1)] px-2.5 py-1 font-mono text-[11px] text-[var(--accent-cyan-text)]">
            RTT {latency}ms · E2E WebRTC
          </span>
          <button
            type="button"
            onClick={() => setFailover((v) => !v)}
            className="btn-secondary px-3 py-1 text-xs font-semibold"
          >
            {failover ? "Restore Primary Node" : "Simulate Node Failover"}
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-6 bg-[#07080F] text-slate-100">
        <svg
          viewBox="0 0 760 250"
          className="w-full h-auto"
          role="img"
          aria-label="Animated decentralized SFU routing and automatic multi-node failover diagram"
        >
          <defs>
            <linearGradient id="meshGradPrimary" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#7c5cff" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
            <linearGradient id="meshGradFallback" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#34d399" />
            </linearGradient>
          </defs>

          {/* Subtle background rings */}
          <circle cx="380" cy="125" r="95" fill="none" stroke="rgba(124,92,255,0.12)" strokeDasharray="4 6" />
          <circle cx="380" cy="125" r="145" fill="none" stroke="rgba(34,211,238,0.08)" strokeDasharray="4 8" />

          {/* Connection paths: Left Host -> Primary or Fallback */}
          <path
            d="M 155 125 C 235 125, 250 75, 325 75"
            fill="none"
            stroke={failover ? "rgba(244,63,94,0.35)" : "url(#meshGradPrimary)"}
            strokeWidth={failover ? 1.5 : 3}
            strokeDasharray={failover ? "4 6" : "10 8"}
            className={!failover ? "docs-flow-line" : ""}
          />
          <path
            d="M 155 125 C 235 125, 250 175, 325 175"
            fill="none"
            stroke={failover ? "url(#meshGradFallback)" : "rgba(148,163,184,0.22)"}
            strokeWidth={failover ? 3 : 1.5}
            strokeDasharray="10 8"
            className={failover ? "docs-flow-line" : ""}
          />

          {/* Connection paths: Active Node -> Right Participants */}
          {[55, 125, 195].map((py, idx) => (
            <path
              key={py}
              d={
                failover
                  ? `M 435 175 C 510 175, 520 ${py}, 600 ${py}`
                  : `M 435 75 C 510 75, 520 ${py}, 600 ${py}`
              }
              fill="none"
              stroke={failover ? "url(#meshGradFallback)" : "url(#meshGradPrimary)"}
              strokeWidth="2.5"
              strokeDasharray="9 8"
              className="docs-flow-line"
              style={{ animationDelay: `${idx * 180}ms` }}
            />
          ))}

          {/* Left Box: Host Browser */}
          <g transform="translate(20, 88)">
            <rect width="135" height="74" rx="14" fill="#0E1019" stroke="rgba(124,92,255,0.6)" strokeWidth="1.5" />
            <circle cx="24" cy="26" r="5" fill="#34d399" />
            <text x="36" y="30" fill="#f8fafc" fontSize="13" fontWeight="700" fontFamily="sans-serif">
              Host Studio
            </text>
            <text x="16" y="50" fill="#94a3b8" fontSize="10.5" fontFamily="monospace">
              Cam · Mic · Screen
            </text>
            <text x="16" y="64" fill="#22d3ee" fontSize="9.5" fontFamily="monospace">
              fallbackUrls[0..3]
            </text>
          </g>

          {/* Center Top: Primary Edge Node */}
          <g transform="translate(325, 42)">
            <rect
              width="110"
              height="66"
              rx="14"
              fill={failover ? "#1c1018" : "#111728"}
              stroke={failover ? "rgba(244,63,94,0.65)" : "rgba(34,211,238,0.75)"}
              strokeWidth="1.8"
            />
            <text x="55" y="26" textAnchor="middle" fill={failover ? "#fda4af" : "#67e8f9"} fontSize="11.5" fontWeight="700" fontFamily="sans-serif">
              Edge #SG-01
            </text>
            <text x="55" y="43" textAnchor="middle" fill={failover ? "#f43f5e" : "#34d399"} fontSize="10" fontFamily="monospace">
              {failover ? "UNREACHABLE" : "PRIMARY · LIVE"}
            </text>
            <text x="55" y="57" textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">
              SFU Forwarder
            </text>
          </g>

          {/* Center Bottom: Ranked Fallback Edge Node */}
          <g transform="translate(325, 142)">
            <rect
              width="110"
              height="66"
              rx="14"
              fill={failover ? "#1b160d" : "#0E1019"}
              stroke={failover ? "rgba(245,158,11,0.8)" : "rgba(148,163,184,0.3)"}
              strokeWidth="1.8"
            />
            <text x="55" y="26" textAnchor="middle" fill={failover ? "#fcd34d" : "#cbd5e1"} fontSize="11.5" fontWeight="700" fontFamily="sans-serif">
              Edge #EU-02
            </text>
            <text x="55" y="43" textAnchor="middle" fill={failover ? "#34d399" : "#64748b"} fontSize="10" fontFamily="monospace">
              {failover ? "ACTIVE FAILOVER" : "STANDBY #2"}
            </text>
            <text x="55" y="57" textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">
              Same Room Token
            </text>
          </g>

          {/* Right Nodes: 3 Participants */}
          {[
            { y: 28, label: "Participant 1", meta: "HD 1080p · Adaptive" },
            { y: 98, label: "Participant 2", meta: "Mobile · Low-Latency" },
            { y: 168, label: "Participant 3", meta: "DataChannel + Audio" },
          ].map((node) => (
            <g key={node.label} transform={`translate(600, ${node.y})`}>
              <rect width="140" height="54" rx="12" fill="#0E1019" stroke="rgba(255,255,255,0.14)" strokeWidth="1.2" />
              <circle cx="18" cy="21" r="4" fill="#34d399" />
              <text x="30" y="25" fill="#f8fafc" fontSize="11.5" fontWeight="700" fontFamily="sans-serif">
                {node.label}
              </text>
              <text x="14" y="42" fill="#94a3b8" fontSize="9.5" fontFamily="monospace">
                {node.meta}
              </text>
            </g>
          ))}
        </svg>

        <p className="mt-3 text-xs text-slate-400 leading-relaxed">
          Every room join receives a ranked list of signaling URLs (<code className="text-cyan-300">fallbackUrls</code>). If the primary edge node drops, the browser seamlessly switches to the next ranked node using the exact same signed session token — and long calls automatically renew before hard token expiry.
        </p>
      </div>
    </div>
  );
}

/**
 * 2. Interactive Spaces Stage Mode State Machine Motion Graphic
 * Lets readers watch or step through Raise Hand -> Host Approval -> On Stage Speaker -> Co-Host -> Demote.
 */
export function SpacesStageMotion() {
  const { motionPaused } = useTheme();
  const [step, setStep] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);

  const steps = [
    {
      title: "1. Audience Joins Muted",
      caption: "All non-host guests enter the Audience zone with canPublish = false — zero accidental mic noise.",
      guestZone: "audience" as const,
      handRaised: false,
      guestRole: "Listener",
      guestBadge: "Muted",
    },
    {
      title: "2. Listener Raises Hand",
      caption: "Clicking Raise Hand sends a signed DataChannel event to the Host and Co-Host stage queue.",
      guestZone: "audience" as const,
      handRaised: true,
      guestRole: "Listener",
      guestBadge: "Hand Raised",
    },
    {
      title: "3. Host Approves Speaker",
      caption: "Host clicks Allow -> POST /api/update-participant upgrades live WebRTC publish permissions across edge nodes.",
      guestZone: "stage" as const,
      handRaised: false,
      guestRole: "Speaker",
      guestBadge: "Live Mic Enabled",
    },
    {
      title: "4. Co-Host or Return to Audience",
      caption: "Hosts can promote speakers to Co-Host or move anyone back to the Audience instantaneously.",
      guestZone: "stage" as const,
      handRaised: false,
      guestRole: "Co-Host",
      guestBadge: "Can Moderate Stage",
    },
  ];

  useEffect(() => {
    if (!autoPlay || motionPaused) return;
    const id = setInterval(() => {
      setStep((s) => (s + 1) % steps.length);
    }, 3400);
    return () => clearInterval(id);
  }, [autoPlay, motionPaused, steps.length]);

  const current = steps[step];

  return (
    <div className="my-6 rounded-2xl border border-amber-500/30 bg-[var(--surface-1)] overflow-hidden shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-line)] bg-[var(--surface-2)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {steps.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              onClick={() => {
                setAutoPlay(false);
                setStep(idx);
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                step === idx
                  ? "bg-amber-500 text-black shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-tint)]"
              }`}
            >
              Step {idx + 1}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setAutoPlay((v) => !v)}
          className="btn-secondary px-2.5 py-1 text-xs"
        >
          {autoPlay ? "Pause Auto-Play" : "Play Animation"}
        </button>
      </div>

      <div className="p-5 bg-[#07080F] text-slate-100 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="font-display text-sm font-bold text-amber-300">{current.title}</p>
          <span className="font-mono text-[11px] text-slate-400">
            POST /api/update-participant
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* On Stage Zone */}
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/[0.05] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-300">
              <span>● On Stage ({current.guestZone === "stage" ? 2 : 1})</span>
              <span className="font-mono text-[10px] text-emerald-400">canPublish: true</span>
            </div>
            <div className="space-y-2.5">
              <div className="rounded-xl border border-emerald-400/50 bg-[#0E1019] p-3 flex items-center justify-between shadow-[0_0_20px_rgba(52,211,153,0.12)]">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-violet-600 text-xs font-bold text-white">
                    HO
                  </span>
                  <div>
                    <p className="text-xs font-bold text-white">Host</p>
                    <p className="text-[11px] text-amber-300">Supreme Host · Mic Live</p>
                  </div>
                </div>
                <span className="docs-eq-bars" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              </div>

              {current.guestZone === "stage" && (
                <div className="rounded-xl border border-cyan-400/50 bg-[#0E1019] p-3 flex items-center justify-between animate-enter">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-indigo-600 text-xs font-bold text-white">
                      AR
                    </span>
                    <div>
                      <p className="text-xs font-bold text-white">Ariana</p>
                      <p className="text-[11px] text-cyan-300">{current.guestRole} · {current.guestBadge}</p>
                    </div>
                  </div>
                  <span className="rounded-md border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                    PROMOTED
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Audience Zone */}
          <div className="rounded-xl border border-white/10 bg-[#0E1019]/80 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
              <span>Audience ({current.guestZone === "audience" ? 2 : 1})</span>
              <span className="font-mono text-[10px] text-slate-500">canPublish: false</span>
            </div>
            <div className="space-y-2.5">
              {current.guestZone === "audience" && (
                <div
                  className={`rounded-xl border p-3 flex items-center justify-between transition-all duration-300 ${
                    current.handRaised
                      ? "border-amber-400/70 bg-amber-500/12 shadow-[0_0_24px_rgba(245,158,11,0.16)]"
                      : "border-white/10 bg-[#151826]"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-700 text-xs font-bold text-white">
                      AR
                    </span>
                    <div>
                      <p className="text-xs font-bold text-white">Ariana</p>
                      <p className="text-[11px] text-slate-400">{current.guestBadge}</p>
                    </div>
                  </div>
                  {current.handRaised ? (
                    <span className="rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-black motion-safe:animate-pulse">
                      ✋ Hand Raised
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">Listening</span>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-white/10 bg-[#151826] p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-slate-300">
                    NA
                  </span>
                  <div>
                    <p className="text-xs font-bold text-slate-200">Nabil</p>
                    <p className="text-[11px] text-slate-500">Listening</p>
                  </div>
                </div>
                <span className="text-[11px] text-slate-500">Muted</span>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">{current.caption}</p>
      </div>
    </div>
  );
}

/**
 * 3. Interactive Live Streaming STT + OpenRouter AI Pipeline Motion Graphic
 * Visualizes live WebAudio -> 16kHz PCM16 streaming -> captions -> structured summary with optional Bengali translation.
 */
export function AiCopilotPipelineMotion() {
  const { motionPaused } = useTheme();
  const [phase, setPhase] = useState(0);
  const [translateToBengali, setTranslateToBengali] = useState(false);

  useEffect(() => {
    if (motionPaused) return;
    const id = setInterval(() => {
      setPhase((p) => (p + 1) % 4);
    }, 2400);
    return () => clearInterval(id);
  }, [motionPaused]);

  const stages = [
    { label: "Room Audio Mix", sub: "WebAudio 16kHz PCM16" },
    { label: "Live Streaming STT", sub: "64ms frames · 100+ langs" },
    { label: "DataChannel Sync", sub: "Shared live transcript" },
    { label: "OpenRouter AI", sub: "Summary · Ask AI · Translate" },
  ];

  return (
    <div className="my-6 rounded-2xl border border-cyan-500/30 bg-[var(--surface-1)] overflow-hidden shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-line)] bg-[var(--surface-2)] px-4 py-3">
        <span className="inline-flex items-center gap-2 text-xs font-bold text-[var(--accent-cyan-text)]">
          <span className="h-2 w-2 rounded-full bg-cyan-400 motion-safe:animate-pulse" />
          <span>Live AI Co-pilot Data Pipeline</span>
        </span>
        <div className="inline-flex rounded-lg border border-[var(--border-line)] bg-[var(--surface-1)] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTranslateToBengali(false)}
            className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
              !translateToBengali ? "bg-cyan-400 text-slate-950" : "text-[var(--text-muted)]"
            }`}
          >
            English Output
          </button>
          <button
            type="button"
            onClick={() => setTranslateToBengali(true)}
            className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
              translateToBengali ? "bg-cyan-400 text-slate-950" : "text-[var(--text-muted)]"
            }`}
          >
            Optional Bengali Translate
          </button>
        </div>
      </div>

      <div className="p-5 bg-[#07080F] text-slate-100 space-y-5">
        {/* 4 Animated Pipeline Nodes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {stages.map((st, idx) => {
            const active = phase === idx;
            return (
              <div
                key={st.label}
                className={`rounded-xl border p-3.5 transition-all duration-300 ${
                  active
                    ? "border-cyan-400 bg-cyan-500/12 shadow-[0_0_24px_rgba(34,211,238,0.18)] -translate-y-0.5"
                    : "border-white/10 bg-[#0E1019]"
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-mono text-[11px] font-bold text-cyan-300">0{idx + 1}</span>
                  {active && (
                    <span className="docs-eq-bars" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-white">{st.label}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">{st.sub}</p>
              </div>
            );
          })}
        </div>

        {/* Live Output Preview Box */}
        <div className="rounded-xl border border-cyan-400/25 bg-[#0E1019] p-4 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
            <span>{translateToBengali ? "SUMMARY OUTPUT · BENGALI TRANSLATION" : "SUMMARY OUTPUT · ENGLISH"}</span>
            <span className="text-emerald-400">Saved to Meetings</span>
          </div>
          {!translateToBengali ? (
            <div className="text-xs text-slate-200 leading-relaxed space-y-1">
              <p><strong className="text-cyan-300">Executive Summary:</strong> The team approved launching the v2 studio docs portal and confirmed mobile QA finishes Friday.</p>
              <p><strong className="text-cyan-300">Action Items:</strong> Ship documentation portal (Alice) · Complete mobile audio QA by Friday (Bob).</p>
            </div>
          ) : (
            <div lang="bn" className="text-xs text-slate-200 leading-relaxed space-y-1">
              <p><strong className="text-cyan-300">মূল সারসংক্ষেপ:</strong> টিম নতুন ডকুমেন্টেশন পোর্টাল চালুর অনুমোদন দিয়েছে এবং শুক্রবারের মধ্যে মোবাইল অডিও QA শেষ করার সিদ্ধান্ত নিয়েছে।</p>
              <p><strong className="text-cyan-300">করণীয় তালিকা:</strong> ডক্স পোর্টাল লঞ্চ (Alice) · শুক্রবারের মধ্যে মোবাইল QA সম্পন্ন করা (Bob)।</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 4. Interactive Dual Authentication Handshake Motion Graphic
 * Toggle between Solana SIWS (Ed25519) and Email OTP (6-Digit) flows.
 */
export function AuthHandshakeMotion() {
  const [mode, setMode] = useState<"siws" | "otp">("siws");

  const siwsSteps = [
    { step: "01", title: "One-Time Nonce", desc: "GET /api/siws mints a single-use cryptographic challenge stored for 5 minutes." },
    { step: "02", title: "Gasless Ed25519 Sign", desc: "Phantom, Solflare, or Backpack signs the statement off-chain — zero SOL spent." },
    { step: "03", title: "Server Verification", desc: "POST /api/siws consumes the nonce, verifies Ed25519 signature, and prevents replay." },
    { step: "04", title: "HttpOnly Session", desc: "Sets HMAC-SHA256 signed dspaces_session cookie with stable user UID." },
  ];

  const otpSteps = [
    { step: "01", title: "Rate-Limited Dispatch", desc: "POST /api/send-otp emails a 6-digit code and stores its HMAC hash in HttpOnly cookies." },
    { step: "02", title: "Brute-Force Shield", desc: "POST /api/verify-otp allows max 5 attempts using constant-time digest comparison." },
    { step: "03", title: "Unified Account", desc: "Links cleanly with an existing Solana wallet in Profile & Settings anytime." },
    { step: "04", title: "HttpOnly Session", desc: "Sets the exact same signed dspaces_session cookie for seamless room hosting." },
  ];

  const activeSteps = mode === "siws" ? siwsSteps : otpSteps;

  return (
    <div className="my-6 rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)] overflow-hidden shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-line)] bg-[var(--surface-2)] px-4 py-3">
        <span className="text-xs font-bold text-[var(--text-primary)]">
          Cryptographic Verification Flow
        </span>
        <div className="inline-flex rounded-lg border border-[var(--border-line)] bg-[var(--surface-1)] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMode("siws")}
            className={`rounded-md px-3 py-1 font-semibold transition-colors ${
              mode === "siws" ? "bg-[#7c5cff] text-white" : "text-[var(--text-muted)]"
            }`}
          >
            Solana SIWS
          </button>
          <button
            type="button"
            onClick={() => setMode("otp")}
            className={`rounded-md px-3 py-1 font-semibold transition-colors ${
              mode === "otp" ? "bg-[#7c5cff] text-white" : "text-[var(--text-muted)]"
            }`}
          >
            Email OTP
          </button>
        </div>
      </div>

      <div className="p-5 bg-[#07080F] text-slate-100">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {activeSteps.map((item, idx) => (
            <div
              key={`${mode}-${item.step}`}
              className="relative rounded-xl border border-white/10 bg-[#0E1019] p-4 space-y-1.5 animate-enter"
              style={{ animationDelay: `${idx * 65}ms` }}
            >
              <span className="inline-flex rounded-md border border-[#7c5cff]/40 bg-[#7c5cff]/15 px-2 py-0.5 font-mono text-[11px] font-bold text-violet-300">
                STEP {item.step}
              </span>
              <h4 className="font-display text-sm font-bold text-white pt-1">{item.title}</h4>
              <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
