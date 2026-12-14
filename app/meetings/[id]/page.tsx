"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { AppShell } from "../../../components/AppShell";
import { BilingualSummary } from "../../../components/BilingualSummary";
import { useToast } from "../../../components/ToastProvider";
import {
  clearServerSession,
  fetchServerAccount,
  fetchServerSessionAccount,
  getDb,
  mergeServerAccount,
  resolvePrimaryAuth,
  withPrimaryAuth,
  writePrimaryAuthFlag,
} from "../../../lib/account";
import type { MeetingHistoryEntry } from "../../../lib/meeting-history";

export default function MeetingReportPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { connected, disconnect } = useWallet();
  const { toast } = useToast();

  const [myAcc, setMyAcc] = useState<any>(null);
  const [entry, setEntry] = useState<MeetingHistoryEntry | null>(null);
  const [loaded, setLoaded] = useState(false);
  const visibleSummaryRef = useRef("");

  const reportId = decodeURIComponent(params?.id || "");

  useEffect(() => {
    let cancelled = false;
    const sessionId = localStorage.getItem("dspaces_active_session");

    const loadEntry = (key: string) => {
      try {
        const saved: MeetingHistoryEntry[] = JSON.parse(
          localStorage.getItem(`dspaces_history_${key}`) || "[]"
        );
        const hit = saved.find((m) => m.historyId === reportId || m.id === reportId) || null;
        setEntry(hit);
      } catch {
        setEntry(null);
      }
      setLoaded(true);
    };

    const db = getDb();
    const localAcc = sessionId
      ? db.find((a: any) => a.email === sessionId || a.wallet === sessionId)
      : null;

    if (localAcc && sessionId) {
      const primary = resolvePrimaryAuth(localAcc);
      writePrimaryAuthFlag(primary);
      setMyAcc(withPrimaryAuth(localAcc, primary));
      loadEntry(sessionId);
    }

    (async () => {
      const serverSessionAcc = await fetchServerSessionAccount();
      if (cancelled) return;
      if (serverSessionAcc) {
        const merged = mergeServerAccount(serverSessionAcc, localAcc || serverSessionAcc);
        if (merged) {
          const primary = resolvePrimaryAuth(merged);
          const nextKey =
            primary === "wallet" && merged.wallet
              ? merged.wallet
              : merged.email || merged.wallet || sessionId || "";
          if (nextKey) {
            localStorage.setItem("dspaces_active_session", nextKey);
            loadEntry(nextKey);
          }
          setMyAcc(merged);
          return;
        }
      }

      if (!sessionId) {
        router.push("/");
        return;
      }

      const looksLikeEmail = sessionId.includes("@");
      const seed =
        localAcc ||
        (looksLikeEmail
          ? { email: sessionId, wallet: null, name: sessionId.split("@")[0], avatar: "" }
          : { email: null, wallet: sessionId, name: sessionId.substring(0, 6), avatar: "" });

      if (!localAcc) {
        const primary = resolvePrimaryAuth(seed);
        writePrimaryAuthFlag(primary);
        setMyAcc(withPrimaryAuth(seed, primary));
        loadEntry(sessionId);
      }

      const serverAcc = await fetchServerAccount({
        email: looksLikeEmail ? sessionId : seed.email,
        wallet: looksLikeEmail ? seed.wallet : sessionId,
      });
      if (cancelled) return;
      if (serverAcc) {
        const merged = mergeServerAccount(serverAcc, seed);
        if (merged) setMyAcc(merged);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [reportId, router]);

  const handleLogout = async () => {
    await clearServerSession();
    localStorage.removeItem("dspaces_active_session");
    localStorage.removeItem("dspaces_primary_auth");
    if (connected) disconnect();
    router.push("/");
  };

  const handleCopy = () => {
    const text = visibleSummaryRef.current || entry?.summary || "";
    if (!text) return;
    navigator.clipboard.writeText(text);
    toast("AI summary copied to clipboard!", "success");
  };

  const handleDownloadTxt = () => {
    if (!entry) return;
    const body = [
      "=======================================",
      "         dSpaces AI Meeting Report",
      "=======================================",
      `Room ID: ${entry.id}`,
      `Title: ${entry.title || entry.roomName || entry.id}`,
      `Date: ${entry.date}${entry.time ? ` · ${entry.time}` : ""}`,
      `Duration: ${entry.duration}`,
      `Participants: ${entry.participants}`,
      "",
      entry.summary || "No summary recorded.",
      ...(entry.transcript
        ? [
            "",
            "=======================================",
            "            Full Transcript",
            "=======================================",
            entry.transcript,
          ]
        : []),
    ].join("\n");

    const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dSpaces_Report_${entry.id}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast("Report downloaded!", "success");
  };

  if (!myAcc) return null;

  return (
    <>
      <div className="bg-aurora bg-aurora-static bg-aurora-subtle no-print" />
      <AppShell
        active="reports"
        title="AI Meeting Report"
        subtitle={entry ? `${entry.id} · ${entry.date}` : "Structured post-call notes"}
        account={myAcc}
        onLogout={() => void handleLogout()}
      >
        {!loaded ? (
          <div className="h-64 rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)] animate-pulse" />
        ) : !entry ? (
          <div className="dspaces-surface rounded-2xl py-16 px-6 text-center">
            <h2 className="font-display text-xl font-bold">Meeting report not found</h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              This report may belong to a different browser session or was cleared.
            </p>
            <div className="mt-5">
              <Link href="/meetings" className="btn-primary px-5 py-2.5 text-sm">
                ← Back to Meetings
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-6 animate-enter">
            {/* Breadcrumb + Action Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
              <Link
                href="/meetings"
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[var(--text-muted)] hover:text-[var(--accent-cyan-text)] transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
                </svg>
                <span>Back to Meetings</span>
              </Link>

              <div className="flex flex-wrap items-center gap-2">
                {entry.summary && (
                  <>
                    <button type="button" onClick={handleCopy} className="btn-secondary px-3.5 py-2 text-xs">
                      Copy summary
                    </button>
                    <button type="button" onClick={handleDownloadTxt} className="btn-secondary px-3.5 py-2 text-xs">
                      Download .txt
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="btn-secondary px-3.5 py-2 text-xs"
                    >
                      Print / Save PDF
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const modeQ = entry.mode === "important" ? "&mode=important" : "";
                    router.push(
                      `/room?id=${encodeURIComponent(entry.id)}&name=${encodeURIComponent(myAcc.name || "Member")}${modeQ}`
                    );
                  }}
                  className="btn-primary px-4 py-2 text-xs"
                >
                  Rejoin {entry.id}
                </button>
              </div>
            </div>

            {/* Report Header Card */}
            <header className="dspaces-surface rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/12 px-3 py-1 font-semibold text-[var(--accent-cyan-text)]">
                  ✦ AI Meeting Report
                </span>
                <span className="rounded-md border border-[var(--border-line)] bg-[var(--surface-2)] px-2.5 py-1 font-mono text-[var(--text-muted)]">
                  {entry.id}
                </span>
                <span className="rounded-md border border-[var(--border-line)] bg-[var(--surface-2)] px-2.5 py-1 font-medium text-[var(--text-muted)]">
                  {entry.role === "HOST" ? "👑 Host" : "Member"}
                </span>
                {entry.mode === "important" && (
                  <span className="rounded-md border border-amber-500/30 bg-amber-500/12 px-2.5 py-1 font-semibold text-[var(--accent-amber-text)]">
                    Spaces
                  </span>
                )}
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                {entry.title || entry.roomName || entry.id}
              </h2>

              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[var(--border-line)] text-xs">
                <div>
                  <dt className="text-[var(--text-subtle)] uppercase tracking-wider font-semibold">Date</dt>
                  <dd className="mt-0.5 font-medium text-[var(--text-primary)]">{entry.date}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-subtle)] uppercase tracking-wider font-semibold">Start Time</dt>
                  <dd className="mt-0.5 font-medium text-[var(--text-primary)]">{entry.time || "—"}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-subtle)] uppercase tracking-wider font-semibold">Duration</dt>
                  <dd className="mt-0.5 font-medium text-[var(--accent-cyan-text)]">{entry.duration || "—"}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-subtle)] uppercase tracking-wider font-semibold">Participants</dt>
                  <dd className="mt-0.5 font-medium text-emerald-500 dark:text-emerald-400">{entry.participants ?? 1}</dd>
                </div>
              </dl>
            </header>

            {/* Summary Body */}
            <section className="dspaces-surface rounded-2xl p-6 sm:p-8">
              {entry.summary ? (
                <BilingualSummary
                  summary={entry.summary}
                  size="md"
                  onVisibleChange={(txt) => {
                    visibleSummaryRef.current = txt;
                  }}
                  className="text-sm sm:text-[15px] leading-7 whitespace-pre-wrap text-[var(--text-primary)]"
                />
              ) : (
                <p className="text-sm text-[var(--text-muted)]">
                  No AI summary was generated during this session.
                </p>
              )}
            </section>

            {/* Collapsible Raw Transcript */}
            {entry.transcript && (
              <details className="dspaces-surface rounded-2xl p-5 group">
                <summary className="cursor-pointer font-display text-sm font-bold flex items-center justify-between list-none">
                  <span>Full Room Transcript</span>
                  <span className="text-xs font-sans font-medium text-[var(--accent-cyan-text)]">Toggle ▾</span>
                </summary>
                <div className="mt-4 pt-4 border-t border-[var(--border-line)] text-xs sm:text-sm leading-relaxed whitespace-pre-wrap text-[var(--text-muted)] max-h-96 overflow-y-auto custom-scrollbar">
                  {entry.transcript}
                </div>
              </details>
            )}
          </div>
        )}
      </AppShell>
    </>
  );
}
