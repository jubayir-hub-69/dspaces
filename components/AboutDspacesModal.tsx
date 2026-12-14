"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

type AboutDspacesModalProps = {
  open: boolean;
  onClose: () => void;
  isDark?: boolean;
};

const features = [
  {
    title: "Instant Decentralized Rooms",
    body: "Launch a room in one click or join with a Room ID / invite link. Zero browser plugins or downloads required.",
    accent: "text-cyan-400 bg-cyan-500/10 border-cyan-400/20",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    title: "Live Streaming STT & AI Co-pilot",
    body: "Real-time speech-to-text across 100+ languages, live Ask AI Q&A, and structured meeting recaps with optional Bengali & multilingual translation.",
    accent: "text-cyan-500 bg-cyan-500/10 border-cyan-500/25",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
      </svg>
    ),
  },
  {
    title: "Decentralized SFU Network",
    body: "Real-time audio and video are routed across dSpaces' peer-routed SFU edge nodes with automatic multi-node failover.",
    accent: "text-violet-500 bg-violet-500/10 border-violet-500/25",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
      </svg>
    ),
  },
  {
    title: "HD Screen Share & Focus Rail",
    body: "Share your screen or application window while keeping active speakers visible in an adaptive side or bottom rail.",
    accent: "text-violet-400 bg-violet-500/10 border-violet-400/20",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13V6a2 2 0 012-2h14a2 2 0 012 2v7M3 13a2 2 0 002 2h14a2 2 0 002-2" />
      </svg>
    ),
  },
  {
    title: "Spaces Mode (Important Meetings)",
    body: "Stage-first rooms where only the host speaks initially. Listeners raise a hand and hosts or co-hosts promote speakers.",
    accent: "text-amber-400 bg-amber-500/10 border-amber-400/20",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
      </svg>
    ),
  },
  {
    title: "Dual Auth: Solana SIWS + Email",
    body: "Sign in with Phantom, Solflare, or Backpack using zero-gas message signing, or use passwordless 6-digit Email OTP.",
    accent: "text-fuchsia-400 bg-fuchsia-500/10 border-fuchsia-400/20",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    ),
  },
];

const steps = [
  {
    n: "01",
    title: "Verify your identity",
    body: "Sign a gasless Solana SIWS message or enter a 6-digit Email OTP. Link both later in Settings to unify your profile.",
  },
  {
    n: "02",
    title: "Check mic & camera in the Lobby",
    body: "Preview your video, test live microphone audio levels, and choose your preferred input devices before entering.",
  },
  {
    n: "03",
    title: "Collaborate with AI & Stage controls",
    body: "Invite teammates with one link, react live, manage raised hands in Spaces mode, and export bilingual AI reports.",
  },
];

export function AboutDspacesModal({ open, onClose }: AboutDspacesModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute("open", "");
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("close", handleClose);

    // Fallback for browsers without native dialog `closedby="any"` support
    let cleanupFallback: (() => void) | undefined;
    if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        if (e.target === dialog) pressedOutside = isOutside(e);
        else pressedOutside = false;
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && e.target === dialog && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
      cleanupFallback = () => {
        dialog.removeEventListener("pointerdown", onDown);
        dialog.removeEventListener("pointerup", onUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      cleanupFallback?.();
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby="about-dspaces-title"
      className="w-full max-w-3xl rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1-solid)] text-[var(--text-primary)] shadow-[0_24px_90px_rgba(0,0,0,0.65)] overflow-hidden m-auto"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-line)] px-6 pt-6 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-400 mb-1">
              Platform Guide
            </p>
            <h1 id="about-dspaces-title" className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              About{" "}
              <span className="bg-brand-gradient bg-clip-text text-transparent">
                dSpaces
              </span>
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-muted)] max-w-xl leading-relaxed">
              Peer-routed Web3 video rooms on dSpaces with Solana SIWS identity, Spaces stages, live speech transcription, and AI recaps with optional translation.
            </p>
          </div>
          <form method="dialog">
            <button
              type="submit"
              aria-label="Close About dSpaces"
              className="btn-secondary p-2 rounded-xl"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </form>
        </div>

        <div className="overflow-y-auto px-6 py-6 space-y-7 custom-scrollbar">
          <section>
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-400 mb-3">
              Core Capabilities
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {features.map((feature) => (
                <article
                  key={feature.title}
                  className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-4 transition-colors hover:border-[var(--border-strong)]"
                >
                  <div className="flex items-center gap-3 mb-2">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${feature.accent}`}>
                      {feature.icon}
                    </span>
                    <h3 className="font-display font-semibold text-sm">{feature.title}</h3>
                  </div>
                  <p className="text-xs sm:text-sm leading-relaxed text-[var(--text-muted)]">
                    {feature.body}
                  </p>
                </article>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-400 mb-3">
              How a Session Flows
            </h2>
            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-3.5" role="list">
              {steps.map((step) => (
                <li
                  key={step.n}
                  className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-4 flex flex-col gap-2"
                >
                  <span className="inline-flex w-fit items-center rounded-lg bg-[#7c5cff]/15 border border-[#7c5cff]/30 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#a78bfa]">
                    {step.n}
                  </span>
                  <h3 className="font-display font-semibold text-sm">{step.title}</h3>
                  <p className="text-xs leading-relaxed text-[var(--text-muted)]">{step.body}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="rounded-xl border border-cyan-500/25 bg-cyan-500/[0.06] p-4">
            <h2 className="text-sm font-semibold text-[var(--accent-cyan-text)] mb-1">Privacy & Transparency</h2>
            <p className="text-xs sm:text-sm leading-relaxed text-[var(--text-muted)]">
              Camera, microphone, and screen sharing stay strictly under your control. Whenever live transcription is active, a clear indicator appears in the room header for participants.
            </p>
          </section>

          <section className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-400 mb-1">
              Creator & Community
            </p>
            <h2 className="font-display text-base font-bold mb-3.5">
              Built by JUBAYIR · Connect & Feedback
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href="https://jubayir-69.vercel.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3 rounded-xl border border-[var(--border-line)] bg-[var(--surface-1-solid)] px-3.5 py-2.5 transition-colors hover:border-cyan-400/40"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400 border border-cyan-400/20">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 21a9 9 0 100-18 9 9 0 000 18zM3.6 9h16.8M3.6 15h16.8" />
                  </svg>
                </span>
                <span>
                  <span className="block text-xs text-[var(--text-muted)]">Website</span>
                  <span className="block text-sm font-semibold group-hover:text-cyan-400 transition-colors">Developer Portfolio</span>
                </span>
              </a>
              <a
                href="https://x.com/alr80171"
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3 rounded-xl border border-[var(--border-line)] bg-[var(--surface-1-solid)] px-3.5 py-2.5 transition-colors hover:border-violet-400/40"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-[var(--text-primary)] border border-[var(--border-line)]">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4" aria-hidden="true">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.005 4.15H5.059z" />
                  </svg>
                </span>
                <span>
                  <span className="block text-xs text-[var(--text-muted)]">X / Twitter</span>
                  <span className="block text-sm font-semibold group-hover:text-violet-400 transition-colors">@alr80171</span>
                </span>
              </a>
              <a
                href="https://discordapp.com/users/775330417414635530"
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3 rounded-xl border border-[var(--border-line)] bg-[var(--surface-1-solid)] px-3.5 py-2.5 transition-colors hover:border-violet-400/40"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-400/20">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4" aria-hidden="true">
                    <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286z" />
                  </svg>
                </span>
                <span>
                  <span className="block text-xs text-[var(--text-muted)]">Discord</span>
                  <span className="block text-sm font-semibold group-hover:text-indigo-400 transition-colors">Developer Discord</span>
                </span>
              </a>
              <a
                href="https://t.me/JUBAYIR69"
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3 rounded-xl border border-[var(--border-line)] bg-[var(--surface-1-solid)] px-3.5 py-2.5 transition-colors hover:border-cyan-400/40"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 border border-sky-400/20">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4" aria-hidden="true">
                    <path d="M21.946 4.337c.1 0 .2.3.192.553-.21 2.21-1.12 7.58-1.585 10.05-.197 1.05-.585 1.4-1.01 1.43-.92.08-1.62-.61-2.51-1.2-1.4-.92-2.19-1.49-3.55-2.39-1.57-1.04-.55-1.61.34-2.54.234-.24 4.27-3.92 4.35-4.25.01-.04.02-.19-.07-.27-.09-.08-.23-.05-.33-.03-.14.03-2.37 1.51-6.69 4.43-.63.43-1.2.64-1.71.63-.56-.01-1.65-.32-2.45-.58-.99-.32-1.77-.49-1.7-1.03.03-.28.42-.57 1.16-.86 4.56-1.99 7.6-3.3 9.13-3.94 4.36-1.81 5.26-2.13 5.85-2.14z" />
                  </svg>
                </span>
                <span>
                  <span className="block text-xs text-[var(--text-muted)]">Telegram</span>
                  <span className="block text-sm font-semibold group-hover:text-sky-400 transition-colors">@JUBAYIR69</span>
                </span>
              </a>
            </div>
          </section>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-[var(--border-line)] bg-[var(--surface-2)] px-6 py-4">
          <Link
            href="/docs"
            onClick={onClose}
            className="text-xs sm:text-sm font-semibold text-[var(--accent-cyan-text)] hover:underline"
          >
            Open Full Interactive Docs →
          </Link>
          <form method="dialog">
            <button type="submit" autoFocus className="btn-primary px-5 py-2.5 text-sm">
              Got it
            </button>
          </form>
        </div>
      </div>
    </dialog>
  );
}

export function AboutDspacesButton({
  onClick,
  compact = false,
}: {
  onClick: () => void;
  isDark?: boolean;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={compact ? "Guide" : undefined}
      className={`btn-secondary text-xs sm:text-sm ${
        compact ? "px-2.5 py-2" : "px-3.5 py-2"
      }`}
    >
      <svg className="w-4 h-4 text-cyan-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      {!compact && <span>Guide</span>}
    </button>
  );
}
