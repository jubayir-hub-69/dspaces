"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { AppShell } from "../../components/AppShell";
import { useToast } from "../../components/ToastProvider";
import {
  clearServerSession,
  fetchServerAccount,
  fetchServerSessionAccount,
  getDb,
  mergeServerAccount,
  resolvePrimaryAuth,
  withPrimaryAuth,
  writePrimaryAuthFlag,
} from "../../lib/account";
import type { MeetingHistoryEntry } from "../../lib/meeting-history";

type FilterKey = "all" | "hosted" | "ai" | "spaces";

function MeetingsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { connected, disconnect } = useWallet();
  const { toast } = useToast();

  const initialFilter = (searchParams.get("filter") === "ai" ? "ai" : "all") as FilterKey;

  const [myAcc, setMyAcc] = useState<any>(null);
  const [history, setHistory] = useState<MeetingHistoryEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>(initialFilter);

  useEffect(() => {
    setFilter(searchParams.get("filter") === "ai" ? "ai" : "all");
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    const sessionId = localStorage.getItem("dspaces_active_session");

    const loadHist = (key: string) => {
      try {
        const saved = JSON.parse(localStorage.getItem(`dspaces_history_${key}`) || "[]");
        setHistory(Array.isArray(saved) ? saved : []);
      } catch {
        setHistory([]);
      }
      setHydrated(true);
    };

    const db = getDb();
    const localAcc = sessionId
      ? db.find((a: any) => a.email === sessionId || a.wallet === sessionId)
      : null;

    if (localAcc && sessionId) {
      const primary = resolvePrimaryAuth(localAcc);
      writePrimaryAuthFlag(primary);
      setMyAcc(withPrimaryAuth(localAcc, primary));
      loadHist(sessionId);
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
            loadHist(nextKey);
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
        loadHist(sessionId);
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
  }, [router]);

  const handleLogout = async () => {
    await clearServerSession();
    localStorage.removeItem("dspaces_active_session");
    localStorage.removeItem("dspaces_primary_auth");
    if (connected) disconnect();
    router.push("/");
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      if (filter === "hosted" && item.role !== "HOST") return false;
      if (filter === "ai" && !item.summary?.trim()) return false;
      if (filter === "spaces" && item.mode !== "important") return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        (item.roomName || "").toLowerCase().includes(q) ||
        (item.title || "").toLowerCase().includes(q) ||
        (item.date || "").toLowerCase().includes(q) ||
        (item.summary || "").toLowerCase().includes(q)
      );
    });
  }, [filter, history, search]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, MeetingHistoryEntry[]>();
    const todayStr = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    for (const item of filtered) {
      const label = item.date === todayStr ? "Today" : item.date || "Recent";
      const bucket = map.get(label) || [];
      bucket.push(item);
      map.set(label, bucket);
    }
    return Array.from(map.entries());
  }, [filtered]);

  if (!myAcc) return null;

  return (
    <>
      <div className="bg-aurora bg-aurora-static bg-aurora-subtle" />
      <AppShell
        active={filter === "ai" ? "reports" : "meetings"}
        title={filter === "ai" ? "AI Meeting Reports" : "Meetings & Notes"}
        subtitle="Search past calls, open bilingual AI recaps, or rejoin any room."
        account={myAcc}
        onLogout={() => void handleLogout()}
      >
        <div className="space-y-6 animate-enter">
          {/* Search & Filter Toolbar */}
          <div className="dspaces-surface rounded-2xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex-1 flex items-center gap-2.5 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] px-3.5 h-11">
              <svg className="w-4 h-4 text-[var(--text-muted)] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z" />
              </svg>
              <label htmlFor="meetings-search" className="visually-hidden">
                Search meetings
              </label>
              <input
                id="meetings-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Room ID, topic, date, or summary keywords…"
                className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--text-subtle)]"
              />
            </div>

            <div
              role="tablist"
              aria-label="Filter meetings"
              className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-1"
            >
              {(
                [
                  { key: "all", label: `All (${history.length})` },
                  { key: "ai", label: "AI Reports ✦" },
                  { key: "hosted", label: "Hosted" },
                  { key: "spaces", label: "Spaces" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.key}
                  onClick={() => setFilter(tab.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    filter === tab.key
                      ? "bg-[#7c5cff] text-white shadow-sm"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {!hydrated ? (
            <div className="space-y-3" aria-hidden="true">
              {[1, 2, 3].map((k) => (
                <div key={k} className="h-24 rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)] animate-pulse" />
              ))}
            </div>
          ) : groupedByDate.length === 0 ? (
            <div className="dspaces-surface rounded-2xl py-16 px-6 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-line)] bg-[var(--surface-2)] text-[var(--accent-cyan-text)]">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <h2 className="font-display text-lg font-bold">
                {history.length === 0 ? "No meetings recorded yet" : "No matching meetings found"}
              </h2>
              <p className="mt-1.5 text-sm text-[var(--text-muted)] max-w-md mx-auto">
                {history.length === 0
                  ? "Rooms you host or join appear here automatically along with any AI transcripts and summaries."
                  : "Try clearing your search query or switching to the All filter."}
              </p>
              <div className="mt-5">
                {history.length === 0 ? (
                  <Link href="/" className="btn-primary px-5 py-2.5 text-sm">
                    Go to Home →
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setFilter("all");
                    }}
                    className="btn-secondary px-4 py-2 text-xs"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedByDate.map(([dateLabel, items]) => (
                <section key={dateLabel} className="space-y-2.5">
                  <h2 className="px-1 text-xs font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
                    {dateLabel}
                  </h2>
                  <ul className="space-y-2.5" role="list">
                    {items.map((m) => {
                      const hasReport = !!m.summary?.trim();
                      const isSpaces = m.mode === "important";
                      const barClass = hasReport
                        ? "before:bg-cyan-400"
                        : isSpaces
                          ? "before:bg-amber-400"
                          : "before:bg-[#7c5cff]/65";

                      return (
                        <li
                          key={m.historyId}
                          className={`relative overflow-hidden dspaces-surface rounded-2xl pl-5 pr-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[var(--border-strong)] transition-colors before:content-[''] before:absolute before:left-0 before:inset-y-0 before:w-1 ${barClass}`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-base font-bold text-[var(--text-primary)] truncate">
                                {m.title || m.roomName || m.id}
                              </h3>
                              <span className="font-mono text-xs text-[var(--text-muted)] rounded-md border border-[var(--border-line)] bg-[var(--surface-2)] px-2 py-0.5">
                                {m.id}
                              </span>
                              <span className="text-xs font-medium text-[var(--text-muted)]">
                                {m.role === "HOST" ? "👑 Host" : "Member"}
                              </span>
                              {isSpaces && (
                                <span className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-xs font-semibold text-[var(--accent-amber-text)]">
                                  Spaces
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span>{m.time || m.date}</span>
                              <span>·</span>
                              <span>⏱ {m.duration || "—"}</span>
                              <span>·</span>
                              <span>
                                👥 {m.participants ?? 1}{" "}
                                {(m.participants ?? 1) === 1 ? "participant" : "participants"}
                              </span>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {hasReport ? (
                              <Link
                                href={`/meetings/${encodeURIComponent(m.historyId)}`}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/12 px-4 py-2 text-xs font-semibold text-[var(--accent-cyan-text)] hover:bg-cyan-500/20 transition-colors"
                              >
                                <span>View report ✦</span>
                              </Link>
                            ) : (
                              <span className="text-xs text-[var(--text-subtle)] px-2">
                                — No summary
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                const modeQ = isSpaces ? "&mode=important" : "";
                                const link = `${window.location.origin}/room?id=${m.id}${modeQ}`;
                                navigator.clipboard.writeText(link);
                                toast(`Invite link copied for ${m.id}`, "success");
                              }}
                              aria-label={`Copy invite link for ${m.id}`}
                              className="btn-secondary px-3 py-2 text-xs"
                            >
                              Copy link
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                const modeQ = isSpaces ? "&mode=important" : "";
                                router.push(
                                  `/room?id=${encodeURIComponent(m.id)}&name=${encodeURIComponent(myAcc.name || "Member")}${modeQ}`
                                );
                              }}
                              className="btn-secondary px-3.5 py-2 text-xs"
                            >
                              Rejoin
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </AppShell>
    </>
  );
}

export default function MeetingsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--bg-base)]" />}>
      <MeetingsContent />
    </Suspense>
  );
}
