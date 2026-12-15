"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useSiwsAuth } from "../../components/WalletProvider";
import { AppShell } from "../../components/AppShell";
import { useTheme } from "../../components/ThemeProvider";
import { useToast } from "../../components/ToastProvider";
import {
  checkEmailAvailable,
  clearServerSession,
  compressAvatarFile,
  fetchServerAccount,
  fetchServerSessionAccount,
  getDb,
  initialFromAccount,
  isImageAvatar,
  isSameAccount,
  linkIdentityOnServer,
  mergeServerAccount,
  normalizeEmail,
  readJsonSafe,
  resolvePrimaryAuth,
  saveDb,
  withPrimaryAuth,
  writePrimaryAuthFlag,
} from "../../lib/account";
import type { MeetingHistoryEntry } from "../../lib/meeting-history";

const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((mod) => mod.WalletMultiButton),
  { ssr: false }
);

export default function ProfilePage() {
  const router = useRouter();
  const { connected, publicKey, disconnect } = useWallet();
  const { authenticated, verifiedAccount } = useSiwsAuth();
  const { scheme, setScheme, motionPaused, setMotionPaused } = useTheme();
  const { toast } = useToast();

  const [myAcc, setMyAcc] = useState<any>(null);
  const [userName, setUserName] = useState("User");
  const [avatar, setAvatar] = useState("");
  const [history, setHistory] = useState<MeetingHistoryEntry[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);

  const [linkingEmail, setLinkingEmail] = useState(false);
  const [linkEmailInput, setLinkEmailInput] = useState("");
  const [linkOtpInput, setLinkOtpInput] = useState("");
  const [linkOtpSent, setLinkOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [loading, setLoading] = useState(false);

  const linkedWalletNotifiedRef = useRef<string | null>(null);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setTimeout(() => setOtpCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [otpCooldown]);

  useEffect(() => {
    let cancelled = false;
    const sessionId = localStorage.getItem("dspaces_active_session");

    const applyAccount = (next: any, keyForHistory?: string) => {
      const primary = resolvePrimaryAuth(next);
      const nextAcc = withPrimaryAuth(next, primary);
      writePrimaryAuthFlag(primary);
      setMyAcc(nextAcc);
      setUserName(nextAcc.name || "User");
      setAvatar(isImageAvatar(nextAcc.avatar) ? nextAcc.avatar : "");
      const histKey =
        keyForHistory ||
        (primary === "wallet" && nextAcc.wallet ? nextAcc.wallet : nextAcc.email || nextAcc.wallet || "");
      if (histKey) {
        try {
          const savedHistory = JSON.parse(localStorage.getItem(`dspaces_history_${histKey}`) || "[]");
          setHistory(Array.isArray(savedHistory) ? savedHistory : []);
        } catch {
          setHistory([]);
        }
      }
    };

    const db = getDb();
    const localAcc = sessionId
      ? db.find(
          (a: any) =>
            (a.email && normalizeEmail(a.email) === normalizeEmail(sessionId)) ||
            a.wallet === sessionId
        )
      : null;

    if (localAcc) {
      applyAccount(localAcc, sessionId || undefined);
    }

    (async () => {
      const serverSessionAcc = await fetchServerSessionAccount();
      if (cancelled) return;
      if (serverSessionAcc) {
        const merged = mergeServerAccount(serverSessionAcc, localAcc || undefined);
        if (merged) {
          const primary = resolvePrimaryAuth(merged);
          const nextKey =
            primary === "wallet" && merged.wallet
              ? merged.wallet
              : merged.email || merged.wallet || sessionId || "";
          if (nextKey) localStorage.setItem("dspaces_active_session", nextKey);
          applyAccount(merged, nextKey);
          return;
        }
      }

      if (!sessionId) {
        router.push("/");
        return;
      }

      const serverAcc = await fetchServerAccount();
      if (cancelled) return;
      if (serverAcc) {
        const hydrated = mergeServerAccount(serverAcc, localAcc || undefined);
        if (hydrated) {
          const primary = resolvePrimaryAuth(hydrated);
          const nextKey =
            primary === "wallet" && hydrated.wallet
              ? hydrated.wallet
              : hydrated.email || hydrated.wallet || sessionId;
          if (nextKey) localStorage.setItem("dspaces_active_session", nextKey);
          applyAccount(hydrated, nextKey);
        }
      } else if (!localAcc) {
        router.push("/");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [router]);

  // Hydrate cryptographically verified Solana wallet binding completed by POST /api/siws.
  useEffect(() => {
    if (!connected || !publicKey || !myAcc || !authenticated) return;
    const walletStr = publicKey.toString();

    if (myAcc.wallet) {
      if (myAcc.wallet !== walletStr) {
        toast("Your account already has a linked Solana wallet. Sign out first to switch accounts.", "error");
        void disconnect();
      }
      return;
    }

    let cancelled = false;

    const finalizeWalletLink = async () => {
      let resolved =
        verifiedAccount &&
        verifiedAccount.wallet === walletStr &&
        (!myAcc.uid || verifiedAccount.uid === myAcc.uid)
          ? verifiedAccount
          : null;

      if (!resolved) {
        const sessionAcc = await fetchServerSessionAccount();
        if (cancelled) return;
        if (
          sessionAcc &&
          sessionAcc.wallet === walletStr &&
          (!myAcc.uid || sessionAcc.uid === myAcc.uid)
        ) {
          resolved = sessionAcc;
        }
      }

      if (!resolved) {
        const confirm = await linkIdentityOnServer("wallet", walletStr, myAcc);
        if (cancelled) return;
        if (!confirm.ok || !confirm.account) {
          toast(confirm.error || "This wallet is already used in another account.", "error");
          void disconnect();
          return;
        }
        resolved = confirm.account;
      }

      if (cancelled || !resolved) return;

      const hydrated = mergeServerAccount(resolved, myAcc);
      if (!hydrated) return;

      const primary = resolvePrimaryAuth(hydrated);
      const nextKey =
        primary === "wallet" && hydrated.wallet
          ? hydrated.wallet
          : hydrated.email || hydrated.wallet || "";
      if (nextKey) localStorage.setItem("dspaces_active_session", nextKey);

      setMyAcc(hydrated);
      if (linkedWalletNotifiedRef.current !== walletStr) {
        linkedWalletNotifiedRef.current = walletStr;
        toast("Solana wallet linked!", "success");
      }
    };

    void finalizeWalletLink();

    return () => {
      cancelled = true;
    };
  }, [authenticated, connected, publicKey, verifiedAccount, myAcc, disconnect, toast]);

  const handleSendLinkOTP = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const emailInput = normalizeEmail(linkEmailInput);
    if (!emailInput) {
      toast("Please enter a valid email address.", "error");
      return;
    }
    if (otpCooldown > 0) return;

    setLoading(true);
    try {
      const availability = await checkEmailAvailable(emailInput, myAcc);
      if (!availability.ok) {
        toast(availability.error || "This email is already connected to another account.", "error");
        return;
      }

      const res = await fetch("/api/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailInput,
          purpose: "link",
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok || !data.success) {
        const apiError = typeof data.error === "string" ? data.error.trim() : "";
        toast(apiError || "This email is already connected to another account.", "error");
        return;
      }
      setLinkOtpSent(true);
      setOtpCooldown(60);
      toast("Verification code sent to your email!", "success");
    } catch {
      toast("Error sending OTP.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyLinkOTP = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!linkOtpInput.trim()) {
      toast("Please enter the 6-digit code.", "error");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otp: linkOtpInput.trim(),
          purpose: "link",
        }),
      });
      const data = await readJsonSafe(res);
      if (res.ok && data.success && data.account) {
        const hydrated = mergeServerAccount(data.account, myAcc);
        if (hydrated) {
          const primary = resolvePrimaryAuth(hydrated);
          const nextKey =
            primary === "wallet" && hydrated.wallet
              ? hydrated.wallet
              : hydrated.email || hydrated.wallet || "";
          if (nextKey) localStorage.setItem("dspaces_active_session", nextKey);
          setMyAcc(hydrated);
        }
        setLinkingEmail(false);
        setLinkOtpSent(false);
        setLinkOtpInput("");
        toast("Email linked to your profile!", "success");
      } else {
        toast((typeof data.error === "string" && data.error.trim()) || "Invalid OTP.", "error");
      }
    } catch {
      toast("Verification error.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast("Image size must be under 5MB.", "error");
      return;
    }
    try {
      const compressed = await compressAvatarFile(file, 160);
      setAvatar(compressed);
    } catch {
      toast("Could not process that image. Please try a PNG, JPG, or WebP file.", "error");
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = userName.trim() || "User";
    setSavingProfile(true);
    const nextAvatar = isImageAvatar(avatar) ? avatar : "";

    try {
      const [profileRes] = await Promise.allSettled([
        fetch("/api/global-db", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "UPDATE_PROFILE",
            name: cleanName,
            avatar: nextAvatar,
          }),
        }),
        fetch("/api/sync-avatar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: cleanName, avatar: nextAvatar }),
        }),
      ]);

      if (profileRes.status === "fulfilled") {
        const data = await readJsonSafe(profileRes.value);
        if (!profileRes.value.ok || !data.success) {
          toast(
            (typeof data.error === "string" && data.error.trim()) ||
              "Could not save profile changes. Please sign in again.",
            "error"
          );
          setSavingProfile(false);
          return;
        }
        if (data.account) {
          const hydrated = mergeServerAccount(data.account, myAcc);
          setAvatar(nextAvatar);
          setUserName(cleanName);
          setMyAcc(hydrated || { ...myAcc, name: cleanName, avatar: nextAvatar });
          setSavingProfile(false);
          toast("Profile saved!", "success");
          return;
        }
      }

      const db = getDb();
      const updatedDb = db.map((a: any) =>
        isSameAccount(a, myAcc) ? { ...a, name: cleanName, avatar: nextAvatar } : a
      );
      saveDb(updatedDb);
      setAvatar(nextAvatar);
      setUserName(cleanName);
      setMyAcc({ ...myAcc, name: cleanName, avatar: nextAvatar });
      toast("Profile saved!", "success");
    } catch {
      toast("Could not save profile changes.", "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    await clearServerSession();
    localStorage.removeItem("dspaces_active_session");
    localStorage.removeItem("dspaces_primary_auth");
    if (connected) disconnect();
    router.push("/");
  };

  const badges = useMemo(() => {
    const list: Array<{ label: string; tone: string }> = [];
    if (myAcc?.wallet && myAcc?.email) {
      list.push({
        label: "Dual Identity Verified",
        tone: "border-emerald-500/35 bg-emerald-500/12 text-emerald-500 dark:text-emerald-300",
      });
    } else if (myAcc?.wallet) {
      list.push({
        label: "Solana SIWS",
        tone: "border-violet-500/35 bg-violet-500/12 text-[var(--accent-violet-text)]",
      });
    } else {
      list.push({
        label: "Email Verified",
        tone: "border-cyan-500/35 bg-cyan-500/12 text-[var(--accent-cyan-text)]",
      });
    }
    if (history.some((m) => m.role === "HOST")) {
      list.push({
        label: "👑 Room Host",
        tone: "border-amber-500/35 bg-amber-500/12 text-[var(--accent-amber-text)]",
      });
    }
    if (history.some((m) => !!m.summary?.trim())) {
      list.push({
        label: "✦ AI Power User",
        tone: "border-cyan-500/35 bg-cyan-500/12 text-[var(--accent-cyan-text)]",
      });
    }
    if (history.length >= 10) {
      list.push({
        label: "10+ Sessions",
        tone: "border-fuchsia-500/35 bg-fuchsia-500/12 text-fuchsia-600 dark:text-fuchsia-300",
      });
    }
    return list;
  }, [history, myAcc?.email, myAcc?.wallet]);

  if (!myAcc) return null;

  return (
    <>
      <div className="bg-aurora bg-aurora-static bg-aurora-subtle" />
      <AppShell
        active="settings"
        title="Profile & Settings"
        subtitle="Manage your display name, avatar, linked identities, and theme."
        account={myAcc}
        onLogout={() => void handleLogout()}
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 animate-enter">
          {/* Left Column: Identity & Avatar Form */}
          <form
            onSubmit={saveProfile}
            className="lg:col-span-5 min-w-0 dspaces-surface rounded-2xl p-5 sm:p-6 flex flex-col gap-5 h-fit"
          >
            <div className="flex flex-col items-center text-center">
              <div className="relative w-24 h-24 rounded-full p-[2.5px] bg-brand-gradient shadow-lg shadow-[#7c5cff]/25 mb-3">
                <div className="w-full h-full rounded-full overflow-hidden bg-[var(--surface-1-solid)] flex items-center justify-center">
                  {isImageAvatar(avatar) ? (
                    <img src={avatar} alt="Your profile avatar" className="w-full h-full object-cover" />
                  ) : (
                    <span className="font-display text-3xl font-bold">
                      {initialFromAccount(userName, myAcc.email, myAcc.wallet)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <label
                  htmlFor="avatar-upload-input"
                  className="btn-secondary px-3.5 py-1.5 text-xs cursor-pointer"
                >
                  Upload photo
                </label>
                <input
                  id="avatar-upload-input"
                  type="file"
                  accept="image/*"
                  className="visually-hidden"
                  onChange={(e) => void handleImageUpload(e)}
                />
                {avatar && (
                  <button
                    type="button"
                    onClick={() => setAvatar("")}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-rose-500 transition-colors"
                  >
                    Remove
                  </button>
                )}
              </div>
              <p className="mt-1.5 text-xs text-[var(--text-subtle)]">
                Auto-optimized to 160×160 WebP · Syncs to live rooms
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {badges.map((b) => (
                <span
                  key={b.label}
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${b.tone}`}
                >
                  {b.label}
                </span>
              ))}
            </div>

            <div className="pt-2 border-t border-[var(--border-line)] space-y-2">
              <label
                htmlFor="profile-display-name"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Display Name
              </label>
              <input
                id="profile-display-name"
                type="text"
                autoComplete="name"
                required
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                className="w-full h-11 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] px-4 text-sm font-semibold outline-none focus:border-cyan-500 transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="btn-primary w-full h-11 text-sm justify-center"
            >
              {savingProfile && (
                <span
                  className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white motion-safe:animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>{savingProfile ? "Saving…" : "Save profile changes"}</span>
            </button>
          </form>

          {/* Right Column: Linked Identities + Preferences + History Shortcut */}
          <div className="lg:col-span-7 min-w-0 space-y-5 sm:space-y-6">
            <section className="dspaces-surface rounded-2xl p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold">Linked Identities</h2>
                <p className="text-xs sm:text-sm text-[var(--text-muted)]">
                  Link both a Solana wallet and an email so you can sign in from any device with one unified account.
                </p>
              </div>

              {/* Row 1: Email */}
              <div className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] overflow-hidden">
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/12 border border-cyan-500/25 text-[var(--accent-cyan-text)]">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Email OTP
                      </p>
                      <p className="text-sm font-semibold truncate">
                        {myAcc.email || "Not linked"}
                      </p>
                    </div>
                  </div>

                  {myAcc.email ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-500 dark:text-emerald-400 shrink-0 self-start sm:self-auto">
                      ✓ Linked
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setLinkingEmail((v) => !v)}
                      className="btn-secondary px-3.5 py-2 text-xs shrink-0 w-full sm:w-auto justify-center"
                    >
                      {linkingEmail ? "Cancel" : "Link email"}
                    </button>
                  )}
                </div>

                {linkingEmail && !myAcc.email && (
                  <div className="border-t border-[var(--border-line)] bg-[var(--surface-1)] p-4">
                    {!linkOtpSent ? (
                      <form onSubmit={handleSendLinkOTP} className="space-y-3">
                        <label htmlFor="link-email-field" className="block text-xs font-semibold">
                          Email address to link
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <input
                            id="link-email-field"
                            type="email"
                            autoComplete="email"
                            required
                            placeholder="you@domain.com"
                            value={linkEmailInput}
                            onChange={(e) => setLinkEmailInput(e.target.value)}
                            className="min-w-0 w-full sm:flex-1 h-10 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] px-3.5 text-sm outline-none focus:border-cyan-500"
                          />
                          <button
                            type="submit"
                            disabled={loading || otpCooldown > 0}
                            className="btn-primary h-10 px-4 text-xs shrink-0 w-full sm:w-auto justify-center"
                          >
                            {loading ? "Sending…" : otpCooldown > 0 ? `Resend (${otpCooldown}s)` : "Send 6-digit code"}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <form onSubmit={handleVerifyLinkOTP} className="space-y-3">
                        <label htmlFor="link-otp-field" className="block text-xs font-semibold">
                          Enter the 6-digit code sent to {linkEmailInput}
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <input
                            id="link-otp-field"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            pattern="\d{6}"
                            maxLength={6}
                            required
                            placeholder="000000"
                            value={linkOtpInput}
                            onChange={(e) => setLinkOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                            className="min-w-0 w-full sm:flex-1 h-10 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] px-3.5 text-center font-mono text-base font-bold tracking-[0.3em] outline-none focus:border-cyan-500"
                          />
                          <button
                            type="submit"
                            disabled={loading}
                            className="btn-primary h-10 px-4 text-xs shrink-0 w-full sm:w-auto justify-center"
                          >
                            {loading ? "Verifying…" : "Verify & Link"}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>

              {/* Row 2: Solana Wallet */}
              <div className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#7c5cff]/15 border border-[#7c5cff]/30 text-[var(--accent-violet-text)]">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Solana Wallet
                    </p>
                    <p className="mt-0.5 font-mono text-xs sm:text-sm font-semibold truncate">
                      {myAcc.wallet || "Not linked"}
                    </p>
                  </div>
                </div>

                {myAcc.wallet ? (
                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(myAcc.wallet);
                        toast("Wallet address copied!", "success");
                      }}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      Copy
                    </button>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-500 dark:text-emerald-400">
                      ✓ Linked
                    </span>
                  </div>
                ) : (
                  <div className="shrink-0 w-full sm:w-auto [&_.wallet-adapter-dropdown]:w-full sm:[&_.wallet-adapter-dropdown]:w-auto [&_.wallet-adapter-button]:w-full sm:[&_.wallet-adapter-button]:w-auto [&_.wallet-adapter-button]:justify-center">
                    <WalletMultiButton
                      style={{
                        backgroundColor: "#7c5cff",
                        borderRadius: "12px",
                        height: "40px",
                        fontSize: "13px",
                        fontWeight: 600,
                      }}
                    />
                  </div>
                )}
              </div>
            </section>

            {/* Appearance & Accessibility */}
            <section className="dspaces-surface rounded-2xl p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-lg font-bold">Appearance & Accessibility</h2>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Color scheme</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Choose Dark studio, Light, or sync automatically with your OS.
                  </p>
                </div>
                <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto shrink-0 rounded-xl border border-[var(--border-line)] bg-[var(--surface-1)] p-1">
                  {(["dark", "light", "system"] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setScheme(opt)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors text-center ${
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

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--border-line)] bg-[var(--surface-2)] p-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Ambient background motion</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Pause decorative mesh & aurora animations on the landing page.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMotionPaused(!motionPaused)}
                  className="btn-secondary px-3.5 py-2 text-xs shrink-0 w-full sm:w-auto justify-center whitespace-nowrap"
                >
                  {motionPaused ? "Paused (Click to enable)" : "Active (Click to pause)"}
                </button>
              </div>
            </section>

            {/* Meeting History Shortcut */}
            <section className="dspaces-surface rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold">Meetings & AI Reports</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  You have {history.length} saved {history.length === 1 ? "session" : "sessions"} on this device.
                </p>
              </div>
              <Link
                href="/meetings"
                className="btn-secondary px-4 py-2 text-xs shrink-0 w-full sm:w-auto justify-center"
              >
                Open Meetings →
              </Link>
            </section>
          </div>
        </div>
      </AppShell>
    </>
  );
}
