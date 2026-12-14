"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AboutDspacesModal } from "./AboutDspacesModal";
import { useTheme } from "./ThemeProvider";
import { useToast } from "./ToastProvider";
import {
  clearServerSession,
  formatPrimaryIdentity,
  getDb,
  initialFromAccount,
  isImageAvatar,
  readJsonSafe,
  saveDb,
} from "../lib/account";
import type { MeetingHistoryEntry } from "../lib/meeting-history";

export type AppNavKey = "home" | "meetings" | "reports" | "settings";

type AppShellProps = {
  active: AppNavKey;
  title: string;
  subtitle?: string;
  account: any;
  onLogout: () => void;
  children: ReactNode;
};

export function extractRoomFromInput(raw: string): { id: string; mode: "" | "important" } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  let mode: "" | "important" = "";

  if (
    trimmed.includes("http") ||
    trimmed.includes("?") ||
    trimmed.includes("id=") ||
    trimmed.includes("room=")
  ) {
    try {
      const urlObj = new URL(trimmed.startsWith("http") ? trimmed : `https://dspaces.local/${trimmed}`);
      const extracted = urlObj.searchParams.get("room") || urlObj.searchParams.get("id");
      if (extracted) candidate = extracted.trim();
      if (urlObj.searchParams.get("mode") === "important") mode = "important";
    } catch {
      if (trimmed.includes("room=")) candidate = trimmed.split("room=")[1].split("&")[0];
      else if (trimmed.includes("id=")) candidate = trimmed.split("id=")[1].split("&")[0];
      if (trimmed.includes("mode=important")) mode = "important";
    }
  }

  if (/^dSpaces-[A-Za-z0-9_-]{3,24}$/i.test(candidate)) {
    const suffix = candidate.slice("dSpaces-".length);
    return { id: `dSpaces-${suffix}`, mode };
  }
  return null;
}

export function AppShell({
  active,
  title,
  subtitle,
  account,
  onLogout,
  children,
}: AppShellProps) {
  const router = useRouter();
  const { isDark, scheme, setScheme } = useTheme();
  const { toast } = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [creatingMode, setCreatingMode] = useState<"" | "standard" | "important">("");

  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [recentHistory, setRecentHistory] = useState<MeetingHistoryEntry[]>([]);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  const cmdDialogRef = useRef<HTMLDialogElement>(null);
  const logoutDialogRef = useRef<HTMLDialogElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("dspaces_sidebar_collapsed") === "1");
      const sessionId = localStorage.getItem("dspaces_active_session");
      if (sessionId) {
        const items = JSON.parse(localStorage.getItem(`dspaces_history_${sessionId}`) || "[]");
        if (Array.isArray(items)) setRecentHistory(items);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("dspaces_sidebar_collapsed", next ? "1" : "0");
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const d = cmdDialogRef.current;
    if (!d) return;
    if (cmdOpen && !d.open) {
      try {
        d.showModal();
      } catch {}
    } else if (!cmdOpen && d.open) {
      d.close();
    }
  }, [cmdOpen]);

  useEffect(() => {
    const d = cmdDialogRef.current;
    if (!d) return;
    const onClose = () => setCmdOpen(false);
    d.addEventListener("close", onClose);
    let cleanup: (() => void) | undefined;
    if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
      const onClick = (e: MouseEvent) => {
        if (e.target !== d) return;
        const r = d.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
          d.close();
        }
      };
      d.addEventListener("click", onClick);
      cleanup = () => d.removeEventListener("click", onClick);
    }
    return () => {
      d.removeEventListener("close", onClose);
      cleanup?.();
    };
  }, []);

  useEffect(() => {
    const d = logoutDialogRef.current;
    if (!d) return;
    if (confirmLogoutOpen && !d.open) {
      try {
        d.showModal();
      } catch {}
    } else if (!confirmLogoutOpen && d.open) {
      d.close();
    }
  }, [confirmLogoutOpen]);

  useEffect(() => {
    const d = logoutDialogRef.current;
    if (!d) return;
    const onClose = () => setConfirmLogoutOpen(false);
    d.addEventListener("close", onClose);
    return () => d.removeEventListener("close", onClose);
  }, []);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [userMenuOpen]);

  const userName = (account?.name || "Member").trim();
  const avatar = isImageAvatar(account?.avatar) ? account.avatar : "";
  const primaryIdentity = formatPrimaryIdentity(account);

  const launchRoom = useCallback(
    async (mode: "standard" | "important") => {
      if (creatingMode) return;
      const name = userName || "Host";
      const db = getDb();
      if (account) {
        saveDb(
          db.map((a: any) =>
            a.email === account.email && a.wallet === account.wallet ? { ...a, name } : a
          )
        );
      }
      const code = Math.floor(1000 + Math.random() * 9000);
      const room = `dSpaces-${code}`;
      setCreatingMode(mode);
      try {
        const res = await fetch("/api/create-room", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ room, identity: name, mode }),
        });
        const data = await readJsonSafe(res);
        if (!res.ok || data.error) {
          toast(data.error || "Could not create the room.", "error");
          return;
        }
        const modeQuery = mode === "important" ? "&mode=important" : "";
        router.push(`/room?id=${room}&name=${encodeURIComponent(name)}${modeQuery}`);
      } catch {
        toast("Could not create the room. Please check your connection.", "error");
      } finally {
        setCreatingMode("");
      }
    },
    [account, creatingMode, router, toast, userName]
  );

  const parsedCmdRoom = extractRoomFromInput(cmdQuery);
  const filteredMeetings = recentHistory.filter((m) => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      m.id.toLowerCase().includes(q) ||
      (m.roomName || "").toLowerCase().includes(q) ||
      (m.title || "").toLowerCase().includes(q) ||
      (m.date || "").toLowerCase().includes(q) ||
      (m.summary || "").toLowerCase().includes(q)
    );
  });

  // Streamlined 3-item primary navigation (Meetings + AI Reports live together cleanly with tabs)
  const navItems: Array<{
    key: "home" | "meetings" | "settings";
    label: string;
    href: string;
    isCurrent: boolean;
    icon: ReactNode;
  }> = [
    {
      key: "home",
      label: "Home",
      href: "/",
      isCurrent: active === "home",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5.5v-6h-5v6H4a1 1 0 01-1-1v-9.5z" />
        </svg>
      ),
    },
    {
      key: "meetings",
      label: "Meetings & Notes",
      href: "/meetings",
      isCurrent: active === "meetings" || active === "reports",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      key: "settings",
      label: "Settings",
      href: "/profile",
      isCurrent: active === "settings",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
  ];

  const handleConfirmSignOut = async () => {
    setConfirmLogoutOpen(false);
    await clearServerSession();
    onLogout();
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row relative text-[var(--text-primary)] overflow-x-clip">
      <a
        href="#app-main-heading"
        className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-[9999] focus:rounded-xl focus:bg-[#7c5cff] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Clean Collapsible Desktop Sidebar */}
      <aside
        aria-label="Workspace navigation"
        className={`hidden md:flex flex-col shrink-0 sticky top-0 h-screen border-r border-[var(--border-line)] bg-[var(--surface-1)] backdrop-blur-2xl z-30 transition-[width] duration-200 ease-expo-out no-print ${
          collapsed ? "w-[74px]" : "w-56"
        }`}
      >
        <div className="flex items-center justify-between h-16 px-4 border-b border-[var(--border-line)]">
          <Link
            href="/"
            className="flex items-center gap-2.5 min-w-0 group"
            aria-label="dSpaces Home"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white font-display font-bold text-sm shadow-md shadow-[#7c5cff]/25">
              d
            </span>
            {!collapsed && (
              <span className="font-display text-lg font-bold tracking-tight bg-brand-gradient bg-clip-text text-transparent truncate">
                dSpaces
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-tint)] transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              {collapsed ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 5l7 7-7 7M5 5l7 7-7 7" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              )}
            </svg>
          </button>
        </div>

        <nav aria-label="Primary" className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={item.isCurrent ? "page" : undefined}
              title={collapsed ? item.label : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                item.isCurrent
                  ? "bg-[#7c5cff]/14 text-[var(--text-primary)] border border-[#7c5cff]/30"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-tint)] border border-transparent"
              } ${collapsed ? "justify-center px-0" : ""}`}
            >
              <span className={item.isCurrent ? "text-[#7c5cff]" : ""}>{item.icon}</span>
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          ))}
        </nav>

        <div className="p-3 border-t border-[var(--border-line)] space-y-1">
          <Link
            href="/docs"
            title={collapsed ? "Documentation" : undefined}
            className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--accent-cyan-text)] hover:bg-[var(--hover-tint)] transition-colors ${
              collapsed ? "justify-center px-0" : ""
            }`}
          >
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
            {!collapsed && <span>Documentation</span>}
          </Link>
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            title={collapsed ? "Quick Guide" : undefined}
            className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-tint)] transition-colors ${
              collapsed ? "justify-center px-0" : ""
            }`}
          >
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            {!collapsed && <span>Quick Guide</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0 relative z-10">
        {/* Clean, Uncluttered Topbar */}
        <header className="sticky top-0 z-20 h-16 border-b border-[var(--border-line)] bg-[var(--surface-1)] backdrop-blur-2xl px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="md:hidden flex items-center gap-2 shrink-0" aria-label="dSpaces Home">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-gradient text-white font-display font-bold text-sm">
                d
              </span>
            </Link>
            <div className="min-w-0">
              <h1
                id="app-main-heading"
                tabIndex={-1}
                className="font-display text-base sm:text-lg font-bold tracking-tight truncate outline-none"
              >
                {title}
              </h1>
              {subtitle && (
                <p className="hidden lg:block text-xs text-[var(--text-muted)] truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Quick Search / Join Trigger */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="btn-secondary h-9 px-3 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="Search meetings or join room by code"
            >
              <svg className="w-4 h-4 text-[var(--accent-cyan-text)] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z" />
              </svg>
              <span className="hidden sm:inline">Search or join…</span>
              <kbd className="hidden lg:inline-flex items-center rounded border border-[var(--border-line)] bg-[var(--bg-base)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-subtle)]">
                ⌘K
              </kbd>
            </button>

            {/* Show quick "+ New call" in topbar only on sub-pages so Home stays uncluttered */}
            {active !== "home" && (
              <button
                type="button"
                disabled={!!creatingMode}
                onClick={() => void launchRoom("standard")}
                className="btn-primary hidden sm:inline-flex h-9 px-3.5 text-xs"
              >
                <span>{creatingMode ? "Starting…" : "+ New call"}</span>
              </button>
            )}

            {/* Avatar Profile Menu */}
            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                aria-expanded={userMenuOpen}
                aria-label="Account menu"
                className="flex items-center gap-2 rounded-full border border-[var(--border-line)] bg-[var(--surface-2)] p-1 pr-2.5 hover:border-[var(--border-strong)] transition-colors"
              >
                <span className="relative flex h-7 w-7 items-center justify-center rounded-full overflow-hidden bg-brand-gradient text-white font-display font-bold text-xs">
                  {avatar ? (
                    <img src={avatar} alt="" className="h-full w-full object-cover" />
                  ) : (
                    initialFromAccount(userName, account?.email, account?.wallet)
                  )}
                </span>
                <span className="hidden sm:block max-w-[7rem] truncate text-xs font-semibold">
                  {userName}
                </span>
                <svg className="w-3.5 h-3.5 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-12 w-60 rounded-xl border border-[var(--border-line)] bg-[var(--surface-1-solid)] p-2 shadow-2xl z-50 animate-enter">
                  <div className="px-2.5 py-2 border-b border-[var(--border-line)]">
                    <p className="text-sm font-semibold truncate">{userName}</p>
                    <p className="font-mono text-xs text-[var(--text-muted)] truncate">
                      {primaryIdentity || "Verified session"}
                    </p>
                  </div>

                  <div className="py-1.5 space-y-0.5">
                    <Link
                      href="/profile"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--hover-tint)] transition-colors"
                    >
                      <span>Profile & Settings</span>
                    </Link>

                    <div className="flex items-center justify-between px-2.5 py-1.5 text-xs">
                      <span className="text-[var(--text-muted)]">Theme</span>
                      <div className="inline-flex rounded-lg border border-[var(--border-line)] bg-[var(--surface-2)] p-0.5">
                        {(["dark", "light", "system"] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setScheme(opt)}
                            className={`rounded-md px-2 py-0.5 text-xs font-medium capitalize transition-colors ${
                              scheme === opt
                                ? "bg-[#7c5cff] text-white"
                                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-[var(--border-line)] pt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setConfirmLogoutOpen(true);
                      }}
                      className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/12 transition-colors"
                    >
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Page Content */}
        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>

      {/* Clean Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 border-t border-[var(--border-line)] bg-[var(--surface-1-solid)]/95 backdrop-blur-2xl px-4 flex items-center justify-around no-print"
      >
        <Link
          href="/"
          aria-current={active === "home" ? "page" : undefined}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-medium ${
            active === "home" ? "text-[#7c5cff]" : "text-[var(--text-muted)]"
          }`}
        >
          {navItems[0].icon}
          <span>Home</span>
        </Link>
        <Link
          href="/meetings"
          aria-current={active === "meetings" || active === "reports" ? "page" : undefined}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-medium ${
            active === "meetings" || active === "reports"
              ? "text-[#7c5cff]"
              : "text-[var(--text-muted)]"
          }`}
        >
          {navItems[1].icon}
          <span>Meetings</span>
        </Link>
        <button
          type="button"
          onClick={() => void launchRoom("standard")}
          aria-label="Start new video room"
          className="btn-primary -mt-5 h-12 w-12 rounded-2xl shadow-xl"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" d="M12 4v16m8-8H4" />
          </svg>
        </button>
        <Link
          href="/profile"
          aria-current={active === "settings" ? "page" : undefined}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-medium ${
            active === "settings" ? "text-[#7c5cff]" : "text-[var(--text-muted)]"
          }`}
        >
          {navItems[2].icon}
          <span>Settings</span>
        </Link>
      </nav>

      {/* Command / Quick Join Dialog (⌘K) */}
      <dialog
        ref={cmdDialogRef}
        {...({ closedby: "any" } as Record<string, string>)}
        aria-labelledby="quick-join-dialog-title"
        className="w-full max-w-lg rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1-solid)] text-[var(--text-primary)] shadow-2xl overflow-hidden m-auto"
      >
        <div className="p-4 border-b border-[var(--border-line)]">
          <label
            htmlFor="cmd-search-input"
            id="quick-join-dialog-title"
            className="block text-xs font-semibold uppercase tracking-wider text-[var(--accent-cyan-text)] mb-2"
          >
            Quick Join or Search Meetings
          </label>
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] px-3 py-2.5">
            <svg className="w-4 h-4 text-[var(--text-muted)] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z" />
            </svg>
            <input
              id="cmd-search-input"
              type="text"
              value={cmdQuery}
              onChange={(e) => setCmdQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing && parsedCmdRoom) {
                  e.preventDefault();
                  setCmdOpen(false);
                  const modeQ = parsedCmdRoom.mode === "important" ? "&mode=important" : "";
                  router.push(`/room?id=${parsedCmdRoom.id}&name=${encodeURIComponent(userName)}${modeQ}`);
                }
              }}
              placeholder="Paste invite link, dSpaces-1234, or search notes…"
              className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--text-subtle)]"
            />
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto p-3 space-y-2 custom-scrollbar">
          {parsedCmdRoom && (
            <button
              type="button"
              onClick={() => {
                setCmdOpen(false);
                const modeQ = parsedCmdRoom.mode === "important" ? "&mode=important" : "";
                router.push(`/room?id=${parsedCmdRoom.id}&name=${encodeURIComponent(userName)}${modeQ}`);
              }}
              className="w-full flex items-center justify-between rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3.5 py-3 text-left hover:bg-cyan-500/15 transition-colors"
            >
              <div>
                <p className="text-sm font-semibold text-[var(--accent-cyan-text)]">
                  Join room <span className="font-mono">{parsedCmdRoom.id}</span>
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {parsedCmdRoom.mode === "important" ? "Joining Spaces stage room" : "Open pre-join lobby"}
                </p>
              </div>
              <span className="text-xs font-bold text-[var(--accent-cyan-text)]">Enter ↵</span>
            </button>
          )}

          <div className="space-y-1">
            <p className="px-2 pt-1 text-xs font-semibold text-[var(--text-subtle)] uppercase tracking-wider">
              Quick Actions
            </p>
            <button
              type="button"
              onClick={() => {
                setCmdOpen(false);
                void launchRoom("standard");
              }}
              className="w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-sm hover:bg-[var(--hover-tint)] transition-colors"
            >
              <span>Start instant video room</span>
              <span className="text-xs text-[var(--accent-violet-text)] font-medium">Create →</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCmdOpen(false);
                void launchRoom("important");
              }}
              className="w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-sm hover:bg-[var(--hover-tint)] transition-colors"
            >
              <span>Start Spaces stage meeting</span>
              <span className="text-xs text-[var(--accent-amber-text)] font-medium">Spaces →</span>
            </button>
            <Link
              href="/docs"
              onClick={() => setCmdOpen(false)}
              className="w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-sm hover:bg-[var(--hover-tint)] transition-colors"
            >
              <span>Open dSpaces Documentation</span>
              <span className="text-xs text-[var(--accent-cyan-text)] font-medium">Docs →</span>
            </Link>
          </div>

          {filteredMeetings.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-[var(--border-line)]">
              <p className="px-2 text-xs font-semibold text-[var(--text-subtle)] uppercase tracking-wider">
                Recent Rooms
              </p>
              {filteredMeetings.slice(0, 5).map((m) => (
                <div
                  key={m.historyId}
                  className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 hover:bg-[var(--hover-tint)]"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold truncate">{m.title || m.roomName || m.id}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {m.date} · {m.duration}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {m.summary && (
                      <Link
                        href={`/meetings/${encodeURIComponent(m.historyId)}`}
                        onClick={() => setCmdOpen(false)}
                        className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-[var(--accent-cyan-text)] hover:bg-cyan-500/20"
                      >
                        Report
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCmdOpen(false);
                        const modeQ = m.mode === "important" ? "&mode=important" : "";
                        router.push(`/room?id=${encodeURIComponent(m.id)}&name=${encodeURIComponent(userName)}${modeQ}`);
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      Rejoin
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-[var(--border-line)] bg-[var(--surface-2)] px-4 py-2.5">
          <form method="dialog">
            <button type="submit" className="btn-secondary px-3.5 py-1.5 text-xs">
              Close
            </button>
          </form>
        </div>
      </dialog>

      {/* Sign-out Confirmation Dialog */}
      <dialog
        ref={logoutDialogRef}
        aria-labelledby="logout-confirm-title"
        className="w-full max-w-sm rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1-solid)] text-[var(--text-primary)] p-6 shadow-2xl m-auto"
      >
        <h2 id="logout-confirm-title" className="font-display text-lg font-bold">
          Sign out of dSpaces?
        </h2>
        <p className="mt-2 text-sm text-[var(--text-muted)] leading-relaxed">
          You can sign back in anytime with your Solana wallet or Email OTP. Your local meeting history stays saved on this browser.
        </p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <form method="dialog">
            <button type="submit" autoFocus className="btn-secondary px-4 py-2 text-sm">
              Cancel
            </button>
          </form>
          <button
            type="button"
            onClick={() => void handleConfirmSignOut()}
            className="inline-flex items-center justify-center rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-semibold px-4 py-2 text-sm transition-colors"
          >
            Sign out
          </button>
        </div>
      </dialog>

      <AboutDspacesModal open={aboutOpen} onClose={() => setAboutOpen(false)} isDark={isDark} />
    </div>
  );
}
