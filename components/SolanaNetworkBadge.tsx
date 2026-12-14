"use client";

import { WalletAdapterNetwork } from "@solana/wallet-adapter-base";

export function SolanaNetworkBadge({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-xs font-semibold tracking-wide text-emerald-600 dark:text-emerald-400 ${className}`}
    >
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 motion-safe:animate-ping" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
      </span>
      {compact ? "Mainnet" : "Solana Mainnet"}
    </span>
  );
}

export function ConnectedAccountChip({
  display,
  isWallet,
  onLogout,
}: {
  display: string;
  isWallet: boolean;
  isDark?: boolean;
  onLogout: () => void;
}) {
  return (
    <div className="hidden sm:flex items-center gap-2 rounded-full border border-[var(--border-line)] bg-[var(--surface-2)] pl-3 pr-1.5 py-1 backdrop-blur-xl">
      <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" aria-hidden="true" />
      <span className="max-w-[9rem] truncate font-mono text-xs font-medium text-[var(--text-primary)]">
        {display}
      </span>
      {isWallet && (
        <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-400">
          Mainnet
        </span>
      )}
      <button
        type="button"
        onClick={onLogout}
        className="rounded-full px-2.5 py-1 text-xs font-semibold text-rose-400 transition-colors hover:bg-rose-500/15 hover:text-rose-300"
      >
        Sign out
      </button>
    </div>
  );
}

export const SOLANA_NETWORK = WalletAdapterNetwork.Mainnet;
