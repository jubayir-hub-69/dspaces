"use client";

import {
  createContext,
  FC,
  ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ConnectionProvider, WalletProvider, useWallet } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { WalletAdapterNetwork } from "@solana/wallet-adapter-base";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { BackpackWalletAdapter } from "@solana/wallet-adapter-backpack";
import { clusterApiUrl } from "@solana/web3.js";
import type { SolanaSignInInput, SolanaSignInOutput } from "@solana/wallet-standard-features";
import { createSignInMessageText } from "@solana/wallet-standard-util";
import { serializeSignInOutput } from "../lib/siws";
import { useToast } from "./ToastProvider";

import "@solana/wallet-adapter-react-ui/styles.css";

type SiwsAuthValue = {
  authenticated: boolean;
  authenticating: boolean;
  verifiedAccount: any | null;
};

const SiwsAuthContext = createContext<SiwsAuthValue>({
  authenticated: false,
  authenticating: false,
  verifiedAccount: null,
});

export function useSiwsAuth() {
  return useContext(SiwsAuthContext);
}

async function fetchSignInInput(): Promise<SolanaSignInInput> {
  const domain = window.location.host;
  const uri = window.location.origin;
  const res = await fetch(
    `/api/siws?domain=${encodeURIComponent(domain)}&uri=${encodeURIComponent(uri)}`,
    { cache: "no-store" }
  );
  const data = (await res.json()) as { success?: boolean; input?: SolanaSignInInput; error?: string };
  if (!res.ok || !data.input?.nonce) {
    throw new Error(data.error || "Could not start wallet sign-in challenge.");
  }
  return data.input;
}

async function verifySiws(input: SolanaSignInInput, output: SolanaSignInOutput) {
  const serialized = serializeSignInOutput(output);
  const res = await fetch("/api/siws", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input, output: serialized }),
  });
  const data = (await res.json()) as { success?: boolean; error?: string; account?: any };
  if (!res.ok || !data.success) {
    throw new Error(data.error || "Sign-In With Solana verification failed.");
  }
  return data.account || null;
}

function WalletModalEnhancer() {
  useEffect(() => {
    const enhance = () => {
      const title = document.querySelector(".wallet-adapter-modal-title");
      if (title && !title.querySelector("[data-dspaces-mainnet]")) {
        const badge = document.createElement("span");
        badge.setAttribute("data-dspaces-mainnet", "true");
        badge.className = "dspaces-wallet-mainnet";
        const dot = document.createElement("span");
        dot.className = "dspaces-wallet-mainnet-dot";
        dot.setAttribute("aria-hidden", "true");
        badge.appendChild(dot);
        badge.appendChild(document.createTextNode("Mainnet"));
        title.appendChild(badge);
      }
      const closeBtn = document.querySelector(".wallet-adapter-modal-button-close");
      if (closeBtn && !closeBtn.getAttribute("aria-label")) {
        closeBtn.setAttribute("aria-label", "Close wallet selector");
      }
    };
    enhance();
    const observer = new MutationObserver(enhance);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return null;
}

function SiwsAuthGate({ children }: { children: ReactNode }) {
  const { connected, publicKey, signMessage, disconnect } = useWallet();
  const { toast } = useToast();
  const [authenticated, setAuthenticated] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);
  const [verifiedAccount, setVerifiedAccount] = useState<any | null>(null);
  const pendingRef = useRef(false);
  const signedAddressRef = useRef<string | null>(null);

  const address = publicKey?.toBase58() || null;

  useEffect(() => {
    if (!connected || !address) {
      pendingRef.current = false;
      signedAddressRef.current = null;
      setAuthenticated(false);
      setAuthenticating(false);
      setVerifiedAccount(null);
      return;
    }
    if (signedAddressRef.current === address) {
      setAuthenticated(true);
      return;
    }
    if (!signMessage) {
      setAuthenticating(true);
      return;
    }
    if (pendingRef.current) return;

    pendingRef.current = true;
    setAuthenticating(true);
    setAuthenticated(false);

    (async () => {
      try {
        const input = await fetchSignInInput();
        const signedInput: SolanaSignInInput = { ...input, address };
        const messageText = createSignInMessageText({
          domain: input.domain || window.location.host,
          address,
          statement: input.statement,
          uri: input.uri,
          version: input.version,
          chainId: input.chainId,
          nonce: input.nonce,
          issuedAt: input.issuedAt,
          resources: input.resources,
        });
        const signedMessage = new TextEncoder().encode(messageText);
        const signature = await signMessage(signedMessage);
        const output: SolanaSignInOutput = {
          account: {
            address,
            publicKey: publicKey!.toBytes(),
            chains: ["solana:mainnet"] as const,
            features: [] as const,
          },
          signedMessage,
          signature,
          signatureType: "ed25519",
        };
        const account = await verifySiws(signedInput, output);
        signedAddressRef.current = address;
        setVerifiedAccount(account);
        setAuthenticated(true);
      } catch (err: unknown) {
        signedAddressRef.current = null;
        setAuthenticated(false);
        setVerifiedAccount(null);
        const msg = err instanceof Error ? err.message : "";
        if (msg && !/reject|cancel/i.test(msg)) {
          toast(msg, "error");
        }
        try {
          await disconnect();
        } catch {
          // Ignore disconnect races after a cancelled signature.
        }
      } finally {
        pendingRef.current = false;
        setAuthenticating(false);
      }
    })();
  }, [address, connected, disconnect, publicKey, signMessage, toast]);

  const value = useMemo(
    () => ({ authenticated, authenticating, verifiedAccount }),
    [authenticated, authenticating, verifiedAccount]
  );

  return (
    <SiwsAuthContext.Provider value={value}>
      <WalletModalEnhancer />
      {children}
    </SiwsAuthContext.Provider>
  );
}

export const AppWalletProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const network = WalletAdapterNetwork.Mainnet;
  const endpoint = useMemo(() => clusterApiUrl(network), [network]);
  const wallets = useMemo(
    () => [
      new PhantomWalletAdapter(),
      new SolflareWalletAdapter({ network }),
      new BackpackWalletAdapter(),
    ],
    [network]
  );

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect={false}>
        <WalletModalProvider>
          <SiwsAuthGate>{children}</SiwsAuthGate>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
};
