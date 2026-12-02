"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useSiwsAuth } from "../components/WalletProvider";
import "@solana/wallet-adapter-react-ui/styles.css";
import { AboutDspacesButton, AboutDspacesModal } from "../components/AboutDspacesModal";
import { AppShell, extractRoomFromInput } from "../components/AppShell";
import {
  FeaturesBentoSection,
  HowItWorksSection,
  LiveMeetingPreview,
  SpacesShowcaseSection,
  handleSpotlightMove,
} from "../components/LandingSections";
import { SignalMesh } from "../components/SignalMesh";
import { SolanaNetworkBadge } from "../components/SolanaNetworkBadge";
import { useTheme } from "../components/ThemeProvider";
import { useToast } from "../components/ToastProvider";
import {
  fetchServerAccount,
  getDb,
  mergeServerAccount,
  normalizeEmail,
  readJsonSafe,
  resolvePrimaryAuth,
  saveDb,
  withPrimaryAuth,
  writePrimaryAuthFlag,
} from "../lib/account";
import type { MeetingHistoryEntry } from "../lib/meeting-history";

const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((mod) => mod.WalletMultiButton),
  { ssr: false }
);

function parseDurationSeconds(raw?: string): number {
  if (!raw) return 0;
  let total = 0;
  const minMatch = raw.match(/(\d+)\s*min/i);
  const secMatch = raw.match(/(\d+)\s*sec/i);
  if (minMatch) total += parseInt(minMatch[1], 10) * 60;
  if (secMatch) total += parseInt(secMatch[1], 10);
  return total;
}

function formatTotalTalkTime(seconds: number): string {
  if (seconds <= 0) return "0m";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.max(1, Math.round((seconds % 3600) / 60));
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function greetingForNow(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 18) return "Good afternoon";
  return "Good evening";
}

export default function Home() {
  const router = useRouter();
  const { connected, publicKey, disconnect } = useWallet();
  const { authenticated, authenticating } = useSiwsAuth();
  const { isDark, toggleScheme, motionPaused, setMotionPaused } = useTheme();
  const { toast } = useToast();
  const liveWalletRef = useRef(false);
  const authCardRef = useRef<HTMLDivElement>(null);

  const [myAcc, setMyAcc] = useState<any>(null);
  const [authTab, setAuthTab] = useState<"wallet" | "email">("wallet");
  const [roomId, setRoomId] = useState("");
  const [joinError, setJoinError] = useState("");
  const [userName, setUserName] = useState("");
  const [editingName, setEditingName] = useState(false);

  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [creatingMode, setCreatingMode] = useState<"" | "standard" | "important">("");
  const [statusMsg, setStatusMsg] = useState("");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [joinMode, setJoinMode] = useState<"" | "important">("");

  const [history, setHistory] = useState<MeetingHistoryEntry[]>([]);
  const [burstSignal, setBurstSignal] = useState(0);
  const [successFlash, setSuccessFlash] = useState(false);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setTimeout(() => setOtpCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [otpCooldown]);

  const loadHistoryForSession = (sessionKey: string) => {
    try {
      const saved = JSON.parse(localStorage.getItem(`dspaces_history_${sessionKey}`) || "[]");
      if (Array.isArray(saved)) setHistory(saved);
    } catch {
      setHistory([]);
    }
  };

  useEffect(() => {
    const sessionId = localStorage.getItem("dspaces_active_session");
    if (sessionId) {
      const db = getDb();
      let acc = db.find((a: any) => a.email === sessionId || a.wallet === sessionId);
      const looksLikeEmail = sessionId.includes("@");
      if (acc) {
        const primary = resolvePrimaryAuth(acc);
        if (acc.primary_auth !== primary || acc.primaryAuth !== primary) {
          acc = withPrimaryAuth(acc, primary);
          const dbAfter = db.map((a: any) =>
            a.email === acc.email && a.wallet === acc.wallet ? acc : a
          );
          saveDb(dbAfter);
        }
        writePrimaryAuthFlag(primary);
        setMyAcc(acc);
        setUserName(acc.name);
      }
      loadHistoryForSession(sessionId);

      fetchServerAccount({
        email: looksLikeEmail ? sessionId : acc?.email || null,
        wallet: looksLikeEmail ? acc?.wallet || null : sessionId,
      }).then((serverAcc) => {
        if (!serverAcc) {
          if (!acc) localStorage.removeItem("dspaces_active_session");
          return;
        }
        const hydrated = mergeServerAccount(serverAcc, acc || serverAcc);
        if (hydrated) {
          setMyAcc(hydrated);
          setUserName(hydrated.name);
        }
      });
    }

    const urlParams = new URLSearchParams(window.location.search);
    const joinId = urlParams.get("room") || urlParams.get("id");
    const incomingMode = urlParams.get("mode");
    if (joinId) {
      setRoomId(joinId);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    if (incomingMode === "important") {
      setJoinMode("important");
    }
  }, []);

  useEffect(() => {
    const sessionId = localStorage.getItem("dspaces_active_session");

    if (connected && publicKey && authenticated) {
      liveWalletRef.current = true;
      const walletStr = publicKey.toString();

      if (!sessionId) {
        setSuccessFlash(true);
        fetch("/api/global-db", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "ADD", type: "wallet", value: walletStr }),
        })
          .then((res) => res.json())
          .then(async (data) => {
            const fetched = await fetchServerAccount({
              email: data.account?.email || null,
              wallet: walletStr,
            });
            const serverAcc = fetched || data.account || null;
            const db = getDb();
            let local =
              db.find((a: any) => a.wallet === walletStr) ||
              db.find(
                (a: any) =>
                  serverAcc?.email &&
                  a.email &&
                  normalizeEmail(a.email) === normalizeEmail(serverAcc.email)
              );
            if (!local) {
              local = withPrimaryAuth(
                {
                  email: serverAcc?.email || null,
                  wallet: walletStr,
                  name: serverAcc?.name || walletStr.substring(0, 6),
                  avatar: serverAcc?.avatar || "",
                },
                "wallet"
              );
            }
            const acc = mergeServerAccount(serverAcc, local) || local;
            const primary = resolvePrimaryAuth(acc);
            writePrimaryAuthFlag(primary);
            const sessionKey = primary === "email" && acc.email ? acc.email : walletStr;
            localStorage.setItem("dspaces_active_session", sessionKey);
            loadHistoryForSession(sessionKey);
            setMyAcc(acc);
            setUserName(acc.name);
            toast(`Signed in as ${acc.name}`, "success");
          })
          .catch(() => {
            const db = getDb();
            let acc = db.find((a: any) => a.wallet === walletStr);
            if (!acc) {
              acc = withPrimaryAuth(
                { email: null, wallet: walletStr, name: walletStr.substring(0, 6), avatar: "" },
                "wallet"
              );
              db.push(acc);
              saveDb(db);
            }
            writePrimaryAuthFlag(resolvePrimaryAuth(acc));
            localStorage.setItem("dspaces_active_session", walletStr);
            loadHistoryForSession(walletStr);
            setMyAcc(acc);
            setUserName(acc.name);
          });
      }
    } else if (liveWalletRef.current && !connected && sessionId && myAcc && myAcc.wallet === sessionId) {
      liveWalletRef.current = false;
      handleLogout();
    }
  }, [authenticated, connected, publicKey]);

  const handleSendOTP = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!email.trim()) {
      toast("Please enter a valid email address.", "error");
      return;
    }
    if (otpCooldown > 0) return;
    setBurstSignal((n) => n + 1);
    setLoading(true);
    setStatusMsg("Sending verification code…");
    try {
      const res = await fetch("/api/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok || !data.success) {
        setStatusMsg(data.error || "Failed to send OTP.");
        toast(data.error || "Failed to send OTP.", "error");
        return;
      }
      setOtpSent(true);
      setOtpCooldown(60);
      setStatusMsg("6-digit code sent to your inbox.");
      toast("Verification code sent to your email!", "success");
    } catch {
      setStatusMsg("Error sending OTP.");
      toast("Error sending OTP.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!otp.trim()) {
      toast("Please enter the 6-digit verification code.", "error");
      return;
    }
    setBurstSignal((n) => n + 1);
    setLoading(true);
    setStatusMsg("Verifying code…");
    try {
      const res = await fetch("/api/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ otp: otp.trim() }),
      });
      const data = await readJsonSafe(res);
      if (data.success) {
        setSuccessFlash(true);
        const verifiedEmail = normalizeEmail(data.email || data.account?.email || email);
        const fetched = await fetchServerAccount({
          email: verifiedEmail,
          wallet: data.wallet || data.account?.wallet || null,
        });
        const serverAcc = fetched || data.account || null;
        fetch("/api/global-db", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "ADD", type: "email", value: verifiedEmail }),
        });
        const db = getDb();
        let local =
          db.find((a: any) => a.email && normalizeEmail(a.email) === verifiedEmail) ||
          db.find((a: any) => serverAcc?.wallet && a.wallet === serverAcc.wallet);
        if (!local) {
          local = withPrimaryAuth(
            {
              email: verifiedEmail,
              wallet: serverAcc?.wallet || data.wallet || null,
              name: serverAcc?.name || verifiedEmail.split("@")[0],
              avatar: serverAcc?.avatar || "",
            },
            "email"
          );
        }
        const acc = mergeServerAccount(serverAcc, local) || local;
        const primary = resolvePrimaryAuth(acc);
        writePrimaryAuthFlag(primary);
        const sessionKey = primary === "wallet" && acc.wallet ? acc.wallet : verifiedEmail;
        localStorage.setItem("dspaces_active_session", sessionKey);
        loadHistoryForSession(sessionKey);
        setMyAcc(acc);
        setUserName(acc.name);
        setStatusMsg("");
        toast(`Welcome, ${acc.name}!`, "success");
      } else {
        setStatusMsg(data.error || "Invalid code.");
        toast(data.error || "Invalid verification code.", "error");
      }
    } catch {
      setStatusMsg("Verification error.");
      toast("Verification error.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("dspaces_active_session");
    localStorage.removeItem("dspaces_primary_auth");
    setMyAcc(null);
    setEmail("");
    setOtp("");
    setOtpSent(false);
    setStatusMsg("");
    if (connected) disconnect();
    toast("Signed out.", "info");
  };

  const persistDisplayName = (nextName?: string) => {
    const clean = (nextName ?? userName).trim();
    if (!clean || !myAcc) return;
    const db = getDb();
    const updatedDb = db.map((a: any) =>
      a.email === myAcc.email && a.wallet === myAcc.wallet ? { ...a, name: clean } : a
    );
    saveDb(updatedDb);
    setMyAcc({ ...myAcc, name: clean });
    fetch("/api/sync-avatar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: clean,
        avatar: myAcc.avatar || "",
      }),
    }).catch(() => {});
  };

  const createAndEnterRoom = async (mode: "standard" | "important") => {
    const cleanName = userName.trim();
    if (!cleanName) {
      setEditingName(true);
      toast("Please enter a display name first.", "error");
      return;
    }
    persistDisplayName(cleanName);
    const randomCode = Math.floor(1000 + Math.random() * 9000);
    const room = `dSpaces-${randomCode}`;
    setCreatingMode(mode);
    try {
      const res = await fetch("/api/create-room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room, identity: cleanName, mode }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok || data.error) {
        toast(data.error || "Could not create the room.", "error");
        return;
      }
      const modeQuery = mode === "important" ? "&mode=important" : "";
      router.push(`/room?id=${room}&name=${encodeURIComponent(cleanName)}${modeQuery}`);
    } catch {
      toast("Could not create the room.", "error");
    } finally {
      setCreatingMode("");
    }
  };

  const parsedJoinRoom = useMemo(() => extractRoomFromInput(roomId), [roomId]);

  const handleJoinRoom = (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanName = userName.trim();
    if (!cleanName) {
      setEditingName(true);
      toast("Please enter your Display Name first.", "error");
      return;
    }
    persistDisplayName(cleanName);

    if (!roomId.trim()) {
      setJoinError("Enter a Room ID (e.g. dSpaces-1234) or paste an invite link.");
      return;
    }
    if (!parsedJoinRoom) {
      setJoinError("Format must match dSpaces-1234 (4 digits) or a valid dSpaces invite URL.");
      return;
    }

    setJoinError("");
    const effectiveMode = parsedJoinRoom.mode || joinMode;
    const modeQuery = effectiveMode === "important" ? "&mode=important" : "";
    router.push(
      `/room?id=${encodeURIComponent(parsedJoinRoom.id)}&name=${encodeURIComponent(cleanName)}${modeQuery}`
    );
  };

  const stats = useMemo(() => {
    const totalCalls = history.length;
    const totalSeconds = history.reduce((acc, item) => acc + parseDurationSeconds(item.duration), 0);
    const aiReports = history.filter((item) => !!item.summary?.trim()).length;
    return {
      totalCalls,
      talkTime: formatTotalTalkTime(totalSeconds),
      aiReports,
    };
  }, [history]);

  const scrollToAuth = () => {
    authCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  // =========================================================================
  // LOGGED-IN EXPERIENCE: Unified AppShell + Redesigned Dashboard
  // =========================================================================
  if (myAcc) {
    const todayLabel = new Date().toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });

    return (
      <>
        <div className="bg-aurora bg-aurora-subtle" />
        <div className="bg-grid" />
        <SignalMesh isDark={isDark} paused={motionPaused} density="subtle" />

        <AppShell
          active="home"
          title="Dashboard"
          subtitle="Start an instant room, launch a Spaces stage, or review AI meeting recaps."
          account={myAcc}
          onLogout={handleLogout}
        >
          <div className="space-y-6 animate-enter">
            {/* Greeting + Inline Editable Display Name */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                    {greetingForNow()},{" "}
                    <span className="bg-brand-gradient bg-clip-text text-transparent">
                      {myAcc.name || userName}
                    </span>
                  </h2>
                  {!editingName ? (
                    <button
                      type="button"
                      onClick={() => setEditingName(true)}
                      aria-label="Edit display name"
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-line)] bg-[var(--surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
                    >
                      <svg className="w-3.5 h-3.5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                      <span>Rename</span>
                    </button>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!userName.trim()) return;
                        persistDisplayName(userName);
                        setEditingName(false);
                        toast("Display name updated!", "success");
                      }}
                      className="inline-flex items-center gap-2"
                    >
                      <label htmlFor="inline-display-name" className="visually-hidden">
                        Display name
                      </label>
                      <input
                        id="inline-display-name"
                        type="text"
                        autoComplete="name"
                        value={userName}
                        onChange={(e) => setUserName(e.target.value)}
                        className="h-9 w-44 rounded-xl border border-cyan-400/50 bg-[var(--surface-2)] px-3 text-sm font-semibold outline-none"
                        autoFocus
                      />
                      <button type="submit" className="btn-primary h-9 px-3 text-xs">
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUserName(myAcc.name || "");
                          setEditingName(false);
                        }}
                        className="btn-secondary h-9 px-2.5 text-xs"
                      >
                        Cancel
                      </button>
                    </form>
                  )}
                </div>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  Rooms route over dTelecom’s decentralized SFU with optional Gemini AI transcription.
                </p>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                <span className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-1)] px-3 py-1.5 font-mono text-xs text-[var(--text-muted)]">
                  {todayLabel}
                </span>
              </div>
            </div>

            {/* Main Grid: Hero Action Card (Left 8 cols) + Stats & Network (Right 4 cols) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Hero Action Surface */}
              <div className="lg:col-span-8 dspaces-surface rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Action Tile 1: Instant Video Room */}
                  <button
                    type="button"
                    disabled={!!creatingMode}
                    onPointerMove={handleSpotlightMove}
                    onClick={() => void createAndEnterRoom("standard")}
                    className="spotlight-card group text-left rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] hover:border-[#7c5cff]/55 p-5 flex flex-col justify-between gap-5 transition-all duration-200 hover:-translate-y-0.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#7c5cff] text-white shadow-lg shadow-[#7c5cff]/35 transition-transform duration-200 group-hover:scale-105">
                        {creatingMode === "standard" ? (
                          <span className="h-5 w-5 rounded-full border-2 border-white/30 border-t-white motion-safe:animate-spin" />
                        ) : (
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                        )}
                      </span>
                      <span className="rounded-full bg-[#7c5cff]/15 border border-[#7c5cff]/30 px-2.5 py-0.5 text-xs font-semibold text-[#c4b5fd]">
                        Instant
                      </span>
                    </div>
                    <div>
                      <h3 className="font-display text-lg font-bold flex items-center justify-between">
                        <span>New video room</span>
                        <span className="text-[#a78bfa] transition-transform group-hover:translate-x-0.5" aria-hidden="true">→</span>
                      </h3>
                      <p className="mt-1 text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                        Open collaboration with HD grid, screen sharing & live AI notes.
                      </p>
                    </div>
                  </button>

                  {/* Action Tile 2: Spaces Stage Room */}
                  <button
                    type="button"
                    disabled={!!creatingMode}
                    onPointerMove={handleSpotlightMove}
                    onClick={() => void createAndEnterRoom("important")}
                    className="spotlight-card group text-left rounded-xl border border-amber-500/25 bg-[var(--surface-2)] hover:border-amber-400/60 p-5 flex flex-col justify-between gap-5 transition-all duration-200 hover:-translate-y-0.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500 text-black shadow-lg shadow-amber-500/30 transition-transform duration-200 group-hover:scale-105">
                        {creatingMode === "important" ? (
                          <span className="h-5 w-5 rounded-full border-2 border-black/30 border-t-black motion-safe:animate-spin" />
                        ) : (
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                          </svg>
                        )}
                      </span>
                      <span className="rounded-full bg-amber-500/15 border border-amber-400/35 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                        Spaces Mode
                      </span>
                    </div>
                    <div>
                      <h3 className="font-display text-lg font-bold flex items-center justify-between">
                        <span>Important meeting</span>
                        <span className="text-amber-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true">→</span>
                      </h3>
                      <p className="mt-1 text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                        Host-only mic by default. Listeners raise a hand ✋ to speak on stage.
                      </p>
                    </div>
                  </button>
                </div>

                {/* Smart Join Bar */}
                <form onSubmit={handleJoinRoom} className="pt-4 border-t border-[var(--border-line)]">
                  <div className="flex items-center justify-between mb-2">
                    <label htmlFor="dashboard-join-input" className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Join with a Room ID or Invite Link
                    </label>
                    {parsedJoinRoom && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-emerald-400">
                        <span>✓ Detected {parsedJoinRoom.id}</span>
                        {(parsedJoinRoom.mode === "important" || joinMode === "important") && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300 font-sans">
                            Spaces Listener
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      id="dashboard-join-input"
                      type="text"
                      value={roomId}
                      onChange={(e) => {
                        setRoomId(e.target.value);
                        if (joinError) setJoinError("");
                        if (!e.target.value.includes("mode=important")) setJoinMode("");
                      }}
                      aria-invalid={joinError ? "true" : undefined}
                      aria-describedby={joinError ? "dashboard-join-error" : undefined}
                      placeholder="Paste link or enter dSpaces-1234"
                      className="flex-1 h-12 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] px-4 font-mono text-sm text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-subtle)] focus:border-cyan-400 outline-none transition-colors"
                    />
                    <button type="submit" className="btn-primary h-12 px-6 text-sm shrink-0">
                      <span>Join room</span>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                      </svg>
                    </button>
                  </div>

                  {joinError && (
                    <p id="dashboard-join-error" className="mt-2 text-xs font-medium text-rose-400">
                      {joinError}
                    </p>
                  )}
                </form>
              </div>

              {/* Workspace Stats & Network Health */}
              <div className="lg:col-span-4 dspaces-surface rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Your Activity
                    </h3>
                    <Link href="/meetings" className="text-xs font-semibold text-cyan-400 hover:underline">
                      All history →
                    </Link>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-3.5">
                      <p className="font-display text-2xl font-bold">{stats.totalCalls}</p>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">Sessions</p>
                    </div>
                    <div className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-3.5">
                      <p className="font-display text-2xl font-bold">{stats.talkTime}</p>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">Talk time</p>
                    </div>
                    <div className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-3.5">
                      <p className="font-display text-2xl font-bold text-cyan-400">{stats.aiReports}</p>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">AI notes ✦</p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-muted)] font-medium">Media Network</span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" aria-hidden="true" />
                      dTelecom SFU Ready
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-muted)] font-medium">Identity Layer</span>
                    <SolanaNetworkBadge compact />
                  </div>
                </div>
              </div>
            </div>

            {/* Recent Meetings & AI Reports */}
            <section className="dspaces-surface rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-4 mb-4">
                <div>
                  <h3 className="font-display text-lg font-bold">Recent meetings</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Jump back into a room or open its bilingual AI recap.
                  </p>
                </div>
                {history.length > 0 && (
                  <Link href="/meetings" className="btn-secondary px-3.5 py-2 text-xs">
                    View all ({history.length})
                  </Link>
                )}
              </div>

              {history.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-line)] bg-[var(--surface-2)] py-10 px-4 text-center">
                  <p className="font-display text-base font-semibold">No rooms in your history yet</p>
                  <p className="mt-1 text-xs sm:text-sm text-[var(--text-muted)] max-w-md mx-auto">
                    Start your first decentralized room above. When you enable Gemini AI during a call, your bilingual meeting summary appears right here.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2.5" role="list">
                  {history.slice(0, 4).map((m) => {
                    const hasReport = !!m.summary?.trim();
                    const isSpaces = m.mode === "important";
                    const accentBar = hasReport
                      ? "before:bg-cyan-400"
                      : isSpaces
                        ? "before:bg-amber-400"
                        : "before:bg-[#7c5cff]/60";

                    return (
                      <li
                        key={m.historyId}
                        className={`relative overflow-hidden rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] pl-5 pr-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[var(--border-strong)] transition-colors before:content-[''] before:absolute before:left-0 before:inset-y-0 before:w-1 ${accentBar}`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[var(--text-primary)]">
                              {m.title || m.roomName || m.id}
                            </span>
                            {m.title && (
                              <span className="font-mono text-xs text-[var(--text-muted)]">
                                ({m.id})
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-line)] bg-[var(--surface-1)] px-2 py-0.5 text-xs font-medium text-[var(--text-muted)]">
                              {m.role === "HOST" ? "👑 Host" : "Participant"}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span>{m.date}{m.time ? ` · ${m.time}` : ""}</span>
                            <span>·</span>
                            <span>Duration: {m.duration || "—"}</span>
                            <span>·</span>
                            <span>{m.participants ?? 1} {(m.participants ?? 1) === 1 ? "person" : "people"}</span>
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {hasReport ? (
                            <Link
                              href={`/meetings/${encodeURIComponent(m.historyId)}`}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/12 px-3.5 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition-colors"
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
                              const clean = userName.trim() || myAcc.name || "Member";
                              router.push(`/room?id=${encodeURIComponent(m.id)}&name=${encodeURIComponent(clean)}`);
                            }}
                            className="btn-secondary px-3 py-2 text-xs"
                          >
                            Rejoin
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </AppShell>
      </>
    );
  }

  // =========================================================================
  // PUBLIC LANDING PAGE: Live Signal Mesh + 2-Col Hero + Bento + Spaces
  // =========================================================================
  return (
    <div className="min-h-screen relative overflow-x-hidden text-[var(--text-primary)]">
      <div className="bg-aurora" />
      <div className="bg-grid" />
      <SignalMesh
        isDark={isDark}
        paused={motionPaused}
        density="full"
        burstSignal={burstSignal}
        successFlash={successFlash}
      />

      {/* Sticky Header (Single wordmark span — only ONE <h1> on the page!) */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-line)] bg-[var(--surface-1)] backdrop-blur-2xl">
        <div className="max-w-6xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <a href="#" className="flex items-center gap-2.5 group">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gradient text-white font-display font-bold text-base shadow-lg shadow-[#7c5cff]/25">
              d
            </span>
            <span className="font-display text-xl sm:text-2xl font-bold tracking-tight bg-brand-gradient bg-clip-text text-transparent">
              dSpaces
            </span>
          </a>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--text-muted)]">
            <a href="#features" className="hover:text-[var(--text-primary)] transition-colors">
              Features
            </a>
            <a href="#spaces" className="hover:text-[var(--text-primary)] transition-colors">
              Spaces Mode
            </a>
            <a href="#how-it-works" className="hover:text-[var(--text-primary)] transition-colors">
              How it works
            </a>
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              className="hover:text-[var(--text-primary)] transition-colors"
            >
              Guide
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            <div className="md:hidden">
              <AboutDspacesButton onClick={() => setAboutOpen(true)} />
            </div>
            <button
              type="button"
              onClick={toggleScheme}
              aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
              className="btn-secondary h-10 w-10 p-0 rounded-xl"
            >
              {isDark ? (
                <svg className="w-4 h-4 text-amber-300" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4.22 4.22a1 1 0 011.415 0l.708.708a1 1 0 01-1.414 1.414l-.708-.708a1 1 0 010-1.414zM18 10a1 1 0 01-1 1h-1a1 1 0 110-2h1a1 1 0 011 1zM15.657 14.243a1 1 0 010 1.415l-.708.708a1 1 0 01-1.414-1.414l.708-.708a1 1 0 011.414 0zM10 18a1 1 0 01-1-1v-1a1 1 0 112 0v1a1 1 0 01-1 1zm-4.22-4.22a1 1 0 01-1.415 0l-.708-.708a1 1 0 011.414-1.414l.708.708a1 1 0 010 1.414zM2 10a1 1 0 011-1h1a1 1 0 110 2H3a1 1 0 01-1-1zm2.343-4.243a1 1 0 010-1.415l.708-.708a1 1 0 011.414 1.414l-.708.708a1 1 0 01-1.414 0zM10 5a5 5 0 100 10 5 5 0 000-10z" />
                </svg>
              ) : (
                <svg className="w-4 h-4 text-slate-700" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
                </svg>
              )}
            </button>
            <button
              type="button"
              onClick={scrollToAuth}
              className="btn-primary h-10 px-4 text-xs sm:text-sm"
            >
              Launch App
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* HERO SECTION */}
        <section className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
            {/* Left Column: Copy + Unified Segmented Auth Card */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2">
                <SolanaNetworkBadge />
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  · Peer WebRTC + Gemini AI
                </span>
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.35rem] font-bold tracking-tight leading-[1.08]">
                Meet without{" "}
                <span className="bg-brand-gradient bg-clip-text text-transparent">
                  middlemen.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-[var(--text-muted)] leading-relaxed max-w-xl">
                Decentralized video rooms routed over dTelecom with an in-room Gemini AI co-pilot that transcribes, translates, and summarizes in English & বাংলা.
              </p>

              {/* Unified Auth Card with Voice Ripple Rings */}
              <div ref={authCardRef} className="relative pt-1 max-w-md">
                <div className="voice-rings" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>

                <div className="relative z-10 dspaces-surface rounded-2xl p-5 sm:p-6 shadow-[0_24px_70px_-15px_rgba(0,0,0,0.55)]">
                  {/* Incoming Room Invite Banner */}
                  {roomId && (
                    <div className="mb-4 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <span className="text-cyan-200">
                        Invited to join <strong className="font-mono text-cyan-300">{roomId}</strong>
                        {joinMode === "important" ? " (Spaces)" : ""}
                      </span>
                      <span className="font-semibold text-cyan-300">Sign in →</span>
                    </div>
                  )}

                  {/* Segmented Auth Tabs */}
                  <div
                    role="tablist"
                    aria-label="Sign-in method"
                    className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-1 mb-5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authTab === "wallet"}
                      onClick={() => setAuthTab("wallet")}
                      className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs sm:text-sm font-semibold transition-all ${
                        authTab === "wallet"
                          ? "bg-[#7c5cff] text-white shadow-md shadow-[#7c5cff]/30"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                      <span>Solana Wallet</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authTab === "email"}
                      onClick={() => setAuthTab("email")}
                      className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs sm:text-sm font-semibold transition-all ${
                        authTab === "email"
                          ? "bg-[#7c5cff] text-white shadow-md shadow-[#7c5cff]/30"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                      <span>Email OTP</span>
                    </button>
                  </div>

                  {authTab === "wallet" ? (
                    <div className="space-y-4 text-center">
                      <div
                        className="dspaces-wallet-full flex justify-center w-full relative z-30"
                        onClick={() => setBurstSignal((n) => n + 1)}
                      >
                        <WalletMultiButton
                          style={{
                            width: "100%",
                            justifyContent: "center",
                            backgroundColor: "#7c5cff",
                            borderRadius: "12px",
                            height: "48px",
                            fontWeight: 600,
                            fontSize: "14px",
                          }}
                        />
                      </div>

                      <div className="flex items-start justify-center gap-2 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] px-3.5 py-2.5 text-xs text-[var(--text-muted)] leading-relaxed">
                        <svg className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                        </svg>
                        <span>
                          {authenticating
                            ? "Approve the gasless message signature in your wallet to verify ownership."
                            : "Phantom, Solflare & Backpack supported. Signs an off-chain message — zero gas, no transaction."}
                        </span>
                      </div>
                    </div>
                  ) : !otpSent ? (
                    <form onSubmit={handleSendOTP} className="space-y-3.5">
                      <div>
                        <label htmlFor="landing-email-input" className="block text-xs font-semibold text-[var(--text-primary)] mb-1.5">
                          Work or personal email
                        </label>
                        <input
                          id="landing-email-input"
                          type="email"
                          name="email"
                          autoComplete="email"
                          required
                          placeholder="you@domain.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full h-12 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] px-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:border-cyan-400 outline-none transition-colors"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={loading || otpCooldown > 0}
                        className="btn-primary w-full h-12 text-sm"
                      >
                        {loading ? (
                          <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white motion-safe:animate-spin" aria-hidden="true" />
                        ) : null}
                        <span>
                          {loading
                            ? "Sending code…"
                            : otpCooldown > 0
                              ? `Resend available in ${otpCooldown}s`
                              : "Send 6-digit code"}
                        </span>
                      </button>
                      {statusMsg && (
                        <p className="text-xs text-[var(--text-muted)] text-center">{statusMsg}</p>
                      )}
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyOTP} className="space-y-3.5">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label htmlFor="landing-otp-input" className="text-xs font-semibold text-[var(--text-primary)]">
                            Verification code
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setOtpSent(false);
                              setOtp("");
                              setStatusMsg("");
                            }}
                            className="text-xs font-semibold text-cyan-400 hover:underline"
                          >
                            Change email
                          </button>
                        </div>
                        <p id="landing-otp-hint" className="text-xs text-[var(--text-muted)] mb-2">
                          Enter the 6-digit code sent to <strong className="text-[var(--text-primary)]">{email}</strong>.
                        </p>
                        <input
                          id="landing-otp-input"
                          type="text"
                          name="otp"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          pattern="\d{6}"
                          maxLength={6}
                          aria-describedby="landing-otp-hint"
                          required
                          placeholder="000000"
                          value={otp}
                          onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                          className="w-full h-12 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] px-4 text-center font-mono text-xl font-bold tracking-[0.38em] text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:border-cyan-400 outline-none transition-colors"
                        />
                      </div>

                      <button type="submit" disabled={loading} className="btn-primary w-full h-12 text-sm">
                        {loading ? (
                          <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white motion-safe:animate-spin" aria-hidden="true" />
                        ) : null}
                        <span>{loading ? "Verifying…" : "Verify & Enter Workspace"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleSendOTP()}
                        disabled={loading || otpCooldown > 0}
                        className="btn-secondary w-full h-10 text-xs"
                      >
                        {otpCooldown > 0 ? `Resend code in ${otpCooldown}s` : "Resend code"}
                      </button>
                    </form>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAboutOpen(true)}
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-cyan-400 hover:underline underline-offset-4"
              >
                <span>New to dSpaces? Explore the full platform guide →</span>
              </button>
            </div>

            {/* Right Column: Live Interactive Studio Preview */}
            <div className="lg:col-span-6 pt-2 lg:pt-0">
              <LiveMeetingPreview paused={motionPaused} />
            </div>
          </div>
        </section>

        {/* Trust & Infrastructure Strip */}
        <div className="relative z-10 border-y border-[var(--border-line)] bg-[var(--surface-1)]/60 backdrop-blur-xl py-4">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-center sm:justify-between gap-4 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
            <span>Decentralized WebRTC on dTelecom</span>
            <span className="hidden sm:inline text-[var(--border-strong)]">•</span>
            <span>Solana Mainnet SIWS</span>
            <span className="hidden sm:inline text-[var(--border-strong)]">•</span>
            <span>Google Gemini Live Transcription</span>
          </div>
        </div>

        {/* Features Bento Grid */}
        <FeaturesBentoSection />

        {/* Spaces Showcase */}
        <SpacesShowcaseSection onScrollToAuth={scrollToAuth} />

        {/* 3-Step Workflow */}
        <HowItWorksSection />
      </main>

      {/* Footer with Pause Motion Control (WCAG 2.2.2) */}
      <footer className="relative z-10 border-t border-[var(--border-line)] bg-[var(--surface-1)] backdrop-blur-2xl py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-gradient text-white font-display font-bold text-xs">
              d
            </span>
            <span className="text-xs text-[var(--text-muted)]">
              <strong className="text-[var(--text-primary)]">dSpaces</strong> · Built for sovereign Web3 & AI-assisted conversations
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
            <button
              type="button"
              onClick={() => setMotionPaused(!motionPaused)}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              {motionPaused ? "Play background motion" : "Pause background motion"}
            </button>
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              className="hover:text-[var(--text-primary)] transition-colors px-2 py-1"
            >
              About & Contact
            </button>
            <a
              href="https://x.com/alr80171"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[var(--text-primary)] transition-colors px-2 py-1"
            >
              X / Twitter
            </a>
            <a
              href="https://github.com/jubayir-hub-69"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[var(--text-primary)] transition-colors px-2 py-1"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>

      <AboutDspacesModal open={aboutOpen} onClose={() => setAboutOpen(false)} isDark={isDark} />
    </div>
  );
}
