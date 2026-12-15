"use client";

import { WalletAdapterNetwork } from "@solana/wallet-adapter-base";

/**
 * Intentionally renders no visible network badge in UI while preserving
 * internal Solana mainnet-beta RPC configuration for seamless wallet signing.
 */
export function SolanaNetworkBadge(_props: {
  compact?: boolean;
  className?: string;
}) {
  return null;
}

export function ConnectedAccountChip({
  display,
  onLogout,
}: {
  display: string;
  isWallet?: boolean;
  isDark?: boolean;
  onLogout: () => void;
}) {
  return (
    <div className="hidden sm:flex items-center gap-2 rounded-full border border-[var(--border-line)] bg-[var(--surface-2)] pl-3 pr-1.5 py-1 backdrop-blur-xl">
      <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" aria-hidden="true" />
      <span className="max-w-[9rem] truncate font-mono text-xs font-medium text-[var(--text-primary)]">
        {display}
      </span>
      <button
        type="button"
        onClick={onLogout}
        className="rounded-full px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 transition-colors hover:bg-rose-500/15 hover:text-rose-500 dark:hover:text-rose-300"
      >
        Sign out
      </button>
    </div>
  );
}

export const SOLANA_NETWORK = WalletAdapterNetwork.Mainnet;
