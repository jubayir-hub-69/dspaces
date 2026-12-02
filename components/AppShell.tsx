"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AboutDspacesModal } from "./AboutDspacesModal";
import { useTheme } from "./ThemeProvider";
import { useToast } from "./ToastProvider";
import {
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

  if (trimmed.includes("http") || trimmed.includes("?") || trimmed.includes("id=") || trimmed.includes("room=")) {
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

  if (/^dSpaces-\d{4}$/i.test(candidate)) {
    const digits = candidate.split("-")[1];
    return { id: `dSpaces-${digits}`, mode };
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
  const { isDark, scheme, setScheme, motionPaused, setMotionPaused } = useTheme();
  const { toast } = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [creatingMode, setCreatingMode] = useState<"" | "standard" | "important">("");

  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [recentHistory, setRecentHistory] = useState<MeetingHistoryEntry[]>([]);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  const cmdDialogRef = useRef<HTMLDialogElement>(null);
  const logoutDialogRef = useRef<HTMLDialogElement>(null);
  const newMenuRef = useRef<HTMLDivElement>(null);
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

  // Global Cmd/Ctrl + K shortcut for Quick Join & Search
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

  // Sync Command Dialog
  useEffect(() => {
    const d = cmdDialogRef.current;
    if (!d) return;
    if (cmdOpen && !d.open) {
      try { d.showModal(); } catch {}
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

  // Sync Confirm Logout Dialog
  useEffect(() => {
    const d = logoutDialogRef.current;
    if (!d) return;
    if (confirmLogoutOpen && !d.open) {
      try { d.showModal(); } catch {}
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

  // Close dropdown menus on outside click / Escape
  useEffect(() => {
    if (!newMenuOpen && !userMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (newMenuOpen && newMenuRef.current && !newMenuRef.current.contains(target)) {
        setNewMenuOpen(false);
      }
      if (userMenuOpen && userMenuRef.current && !userMenuRef.current.contains(target)) {
        setUserMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNewMenuOpen(false);
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [newMenuOpen, userMenuOpen]);

  const userName = (account?.name || "Member").trim();
  const avatar = isImageAvatar(account?.avatar) ? account.avatar : "";
  const primaryIdentity = formatPrimaryIdentity(account);

  const launchRoom = useCallback(
    async (mode: "standard" | "important", copyOnly = false) => {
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
      setNewMenuOpen(false);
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
        if (copyOnly) {
          const link = `${window.location.origin}/room?id=${room}${modeQuery}`;
          await navigator.clipboard.writeText(link);
          toast(`Invite link copied for ${room}!`, "success");
        } else {
          router.push(`/room?id=${room}&name=${encodeURIComponent(name)}${modeQuery}`);
        }
      } catch {
        toast("Could not create the room.", "error");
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
      (m.date || "").toLowerCase().includes(q) ||
      (m.summary || "").toLowerCase().includes(q)
    );
  });

  const navItems: Array<{
    key: AppNavKey;
    label: string;
    href: string;
    icon: ReactNode;
  }> = [
    {
      key: "home",
      label: "Dashboard",
      href: "/",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5.5v-6h-5v6H4a1 1 0 01-1-1v-9.5z" />
        </svg>
      ),
    },
    {
      key: "meetings",
      label: "Meetings",
      href: "/meetings",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      key: "reports",
      label: "AI Reports",
      href: "/meetings?filter=ai",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
        </svg>
      ),
    },
    {
      key: "settings",
      label: "Settings",
      href: "/profile",
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
  ];

  return (
    <div className="min-h-screen flex flex-col md:flex-row relative text-[var(--text-primary)]">
      <a
        href="#app-main-heading"
        className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-[9999] focus:rounded-xl focus:bg-[#7c5cff] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Workspace sidebar"
        className={`hidden md:flex flex-col shrink-0 sticky top-0 h-screen border-r border-[var(--border-line)] bg-[var(--surface-1)] backdrop-blur-2xl z-30 transition-[width] duration-200 ease-expo-out no-print ${
          collapsed ? "w-[74px]" : "w-60"
        }`}
      >
        <div className="flex items-center justify-between h-16 px-4 border-b border-[var(--border-line)]">
          <Link
            href="/"
            className="flex items-center gap-2.5 min-w-0 group"
            aria-label="dSpaces Dashboard"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white font-display font-bold text-base shadow-lg shadow-[#7c5cff]/25">
              d
            </span>
            {!collapsed && (
              <span className="font-display text-xl font-bold tracking-tight bg-brand-gradient bg-clip-text text-transparent truncate">
                dSpaces
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/5 transition-colors"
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
          {navItems.map((item) => {
            const isCurrent = active === item.key;
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={isCurrent ? "page" : undefined}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  isCurrent
                    ? "bg-[#7c5cff]/15 text-[var(--text-primary)] border border-[#7c5cff]/35 shadow-sm"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/[0.04] border border-transparent"
                } ${collapsed ? "justify-center px-0" : ""}`}
              >
                <span className={isCurrent ? "text-cyan-400" : ""}>{item.icon}</span>
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            title={collapsed ? "Platform Guide" : undefined}
            className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/[0.04] transition-colors ${
              collapsed ? "justify-center px-0" : ""
            }`}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            {!collapsed && <span>Platform Guide</span>}
          </button>
        </nav>

        <div className="p-3 border-t border-[var(--border-line)]">
          {collapsed ? (
            <div className="flex justify-center py-1" title={`Solana Mainnet · ${primaryIdentity}`}>
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" aria-hidden="true" />
                  Mainnet
                </span>
                <span className="text-[var(--text-subtle)] font-mono">dTelecom</span>
              </div>
              {primaryIdentity && (
                <button
                  type="button"
                  onClick={() => {
                    const full = account?.wallet || account?.email || primaryIdentity;
                    navigator.clipboard.writeText(full);
                    toast("Account identifier copied!", "success");
                  }}
                  className="w-full flex items-center justify-between gap-2 text-left font-mono text-xs text-[var(--text-muted)] hover:text-cyan-400 transition-colors truncate"
                >
                  <span className="truncate">{primaryIdentity}</span>
                  <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                </button>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0 relative z-10">
        {/* Topbar */}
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
              className="btn-secondary h-10 px-3 sm:px-3.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="Search meetings or join room by ID"
            >
              <svg className="w-4 h-4 text-cyan-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z" />
              </svg>
              <span className="hidden sm:inline">Join ID or search…</span>
              <kbd className="hidden lg:inline-flex items-center rounded border border-[var(--border-line)] bg-[var(--bg-base)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-subtle)]">
                ⌘K
              </kbd>
            </button>

            {/* Split Primary Action: + New Meeting */}
            <div ref={newMenuRef} className="relative hidden sm:inline-flex">
              <button
                type="button"
                disabled={!!creatingMode}
                onClick={() => void launchRoom("standard")}
                className="btn-primary h-10 pl-3.5 pr-3 rounded-r-none text-xs sm:text-sm"
              >
                {creatingMode === "standard" ? (
                  <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white motion-safe:animate-spin" aria-hidden="true" />
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M12 4v16m8-8H4" />
                  </svg>
                )}
                <span>New meeting</span>
              </button>
              <button
                type="button"
                disabled={!!creatingMode}
                onClick={() => setNewMenuOpen((v) => !v)}
                aria-label="More new meeting options"
                aria-expanded={newMenuOpen}
                className="btn-primary h-10 px-2 rounded-l-none border-l border-l-white/25"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {newMenuOpen && (
                <div className="absolute right-0 top-12 w-64 rounded-xl border border-[var(--border-line)] bg-[var(--surface-1-solid)] p-1.5 shadow-2xl z-50 animate-enter">
                  <button
                    type="button"
                    onClick={() => void launchRoom("standard")}
                    className="w-full flex items-start gap-3 rounded-lg p-2.5 text-left hover:bg-white/[0.06] transition-colors"
                  >
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#7c5cff]/15 text-[#a78bfa]">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      </svg>
                    </span>
                    <span>
                      <span className="block text-sm font-semibold">Instant video room</span>
                      <span className="block text-xs text-[var(--text-muted)]">Open mic & camera for all</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void launchRoom("important")}
                    className="w-full flex items-start gap-3 rounded-lg p-2.5 text-left hover:bg-white/[0.06] transition-colors"
                  >
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                      </svg>
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-amber-400">Spaces stage room</span>
                      <span className="block text-xs text-[var(--text-muted)]">Host-only mic, raise-hand queue</span>
                    </span>
                  </button>
                  <div className="my-1 border-t border-[var(--border-line)]" />
                  <button
                    type="button"
                    onClick={() => void launchRoom("standard", true)}
                    className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] transition-colors"
                  >
                    <svg className="w-4 h-4 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                    </svg>
                    <span>Create & copy invite link for later</span>
                  </button>
                </div>
              )}
            </div>

            {/* Avatar Profile Menu */}
            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                aria-expanded={userMenuOpen}
                aria-label="Account menu"
                className="flex items-center gap-2 rounded-full border border-[var(--border-line)] bg-[var(--surface-2)] p-1 pr-2.5 hover:border-[var(--border-strong)] transition-colors"
              >
                <span className="relative flex h-8 w-8 items-center justify-center rounded-full overflow-hidden bg-brand-gradient text-white font-display font-bold text-xs">
                  {avatar ? (
                    <img src={avatar} alt="" className="h-full w-full object-cover" />
                  ) : (
                    initialFromAccount(userName, account?.email, account?.wallet)
                  )}
                </span>
                <span className="hidden sm:block max-w-[7.5rem] truncate text-xs font-semibold">
                  {userName}
                </span>
                <svg className="w-3.5 h-3.5 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-12 w-64 rounded-xl border border-[var(--border-line)] bg-[var(--surface-1-solid)] p-2 shadow-2xl z-50 animate-enter">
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
                      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-white/[0.06] transition-colors"
                    >
                      <svg className="w-4 h-4 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                      <span>Profile & Linked Accounts</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setAboutOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-white/[0.06] transition-colors"
                    >
                      <svg className="w-4 h-4 text-violet-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span>About dSpaces</span>
                    </button>
                  </div>

                  <div className="border-t border-[var(--border-line)] py-2 px-2.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text-muted)]">Theme</span>
                      <div className="inline-flex rounded-lg border border-[var(--border-line)] bg-[var(--surface-2)] p-0.5">
                        {(["dark", "light", "system"] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setScheme(opt)}
                            className={`rounded-md px-2 py-1 text-xs font-medium capitalize transition-colors ${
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

                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text-muted)]">Ambient motion</span>
                      <button
                        type="button"
                        onClick={() => setMotionPaused(!motionPaused)}
                        className="rounded-lg border border-[var(--border-line)] bg-[var(--surface-2)] px-2.5 py-1 text-xs font-medium hover:border-[var(--border-strong)]"
                      >
                        {motionPaused ? "Resume" : "Pause"}
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-[var(--border-line)] pt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setConfirmLogoutOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-500/15 transition-colors"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                      </svg>
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Page Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 border-t border-[var(--border-line)] bg-[var(--surface-1-solid)]/95 backdrop-blur-2xl px-2 flex items-center justify-around no-print"
      >
        <Link
          href="/"
          aria-current={active === "home" ? "page" : undefined}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-medium ${
            active === "home" ? "text-cyan-400" : "text-[var(--text-muted)]"
          }`}
        >
          {navItems[0].icon}
          <span>Home</span>
        </Link>
        <Link
          href="/meetings"
          aria-current={active === "meetings" ? "page" : undefined}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-medium ${
            active === "meetings" ? "text-cyan-400" : "text-[var(--text-muted)]"
          }`}
        >
          {navItems[1].icon}
          <span>Meetings</span>
        </Link>
        <button
          type="button"
          onClick={() => void launchRoom("standard")}
          aria-label="Start new meeting"
          className="btn-primary -mt-5 h-12 w-12 rounded-2xl shadow-xl"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" d="M12 4v16m8-8H4" />
          </svg>
        </button>
        <Link
          href="/meetings?filter=ai"
          aria-current={active === "reports" ? "page" : undefined}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-medium ${
            active === "reports" ? "text-cyan-400" : "text-[var(--text-muted)]"
          }`}
        >
          {navItems[2].icon}
          <span>Reports</span>
        </Link>
        <Link
          href="/profile"
          aria-current={active === "settings" ? "page" : undefined}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-medium ${
            active === "settings" ? "text-cyan-400" : "text-[var(--text-muted)]"
          }`}
        >
          {navItems[3].icon}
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
          <label htmlFor="cmd-search-input" id="quick-join-dialog-title" className="block text-xs font-semibold uppercase tracking-wider text-cyan-400 mb-2">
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
              className="w-full flex items-center justify-between rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-3 text-left hover:bg-cyan-500/15 transition-colors"
            >
              <div>
                <p className="text-sm font-semibold text-cyan-300">
                  Join room <span className="font-mono">{parsedCmdRoom.id}</span>
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {parsedCmdRoom.mode === "important" ? "Joining Spaces stage room" : "Jump into pre-join lobby"}
                </p>
              </div>
              <span className="text-xs font-bold text-cyan-300">Enter ↵</span>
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
              className="w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-sm hover:bg-white/[0.06] transition-colors"
            >
              <span>Start new instant video room</span>
              <span className="text-xs text-[#a78bfa] font-medium">Create →</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCmdOpen(false);
                void launchRoom("important");
              }}
              className="w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-sm hover:bg-white/[0.06] transition-colors"
            >
              <span>Start Spaces stage meeting (Host-only mic)</span>
              <span className="text-xs text-amber-400 font-medium">Spaces →</span>
            </button>
          </div>

          {filteredMeetings.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-[var(--border-line)]">
              <p className="px-2 text-xs font-semibold text-[var(--text-subtle)] uppercase tracking-wider">
                Recent Rooms
              </p>
              {filteredMeetings.slice(0, 5).map((m) => (
                <div
                  key={m.historyId}
                  className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 hover:bg-white/[0.05]"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold truncate">{m.roomName || m.id}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {m.date} · {m.duration}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {m.summary && (
                      <Link
                        href={`/meetings/${encodeURIComponent(m.historyId)}`}
                        onClick={() => setCmdOpen(false)}
                        className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
                      >
                        Report ✦
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCmdOpen(false);
                        router.push(`/room?id=${encodeURIComponent(m.id)}&name=${encodeURIComponent(userName)}`);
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

      {/* Destructive Sign-out Confirmation Dialog (Cancel autofocused per accessibility guide) */}
      <dialog
        ref={logoutDialogRef}
        aria-labelledby="logout-confirm-title"
        className="w-full max-w-sm rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1-solid)] text-[var(--text-primary)] p-6 shadow-2xl m-auto"
      >
        <h1 id="logout-confirm-title" className="font-display text-lg font-bold">
          Sign out of dSpaces?
        </h1>
        <p className="mt-2 text-sm text-[var(--text-muted)] leading-relaxed">
          You can sign back in anytime using your Solana wallet or Email OTP. Your local meeting history stays saved on this browser.
        </p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <form method="dialog">
            <button type="submit" autoFocus className="btn-secondary px-4 py-2 text-sm">
              Cancel
            </button>
          </form>
          <button
            type="button"
            onClick={() => {
              setConfirmLogoutOpen(false);
              onLogout();
            }}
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
