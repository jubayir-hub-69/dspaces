import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { verifySignIn } from "@solana/wallet-standard-util";
import { kvDel, kvGet, kvSet } from "../../../lib/kv";
import {
  bindIdentity,
  findAccountByUid,
  findOrCreateAccountForLogin,
  IdentityConflictError,
  normalizeIdentity,
  resolveIdentityOwner,
  takenError,
} from "../../../lib/identity-store";
import { getServerSession, setSessionCookie } from "../../../lib/session";
import {
  buildClientSignInInput,
  deserializeSignInOutput,
  SIWS_CHAIN_ID,
  type SerializedSignInOutput,
} from "../../../lib/siws";
import type { SolanaSignInInput } from "@solana/wallet-standard-features";

export const dynamic = "force-dynamic";

function nonceKey(nonce: string) {
  return `dspaces_siws_${nonce}`;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const domain = url.searchParams.get("domain") || req.headers.get("host") || "dspaces.vercel.app";
    const uri =
      url.searchParams.get("uri") || `${url.protocol === "http:" ? "http" : "https"}://${domain}`;
    const nonce = randomBytes(16).toString("base64url");
    const input = buildClientSignInInput(nonce, domain, uri);

    await kvSet(nonceKey(nonce), { nonce, domain, createdAt: Date.now() }, 300);

    return NextResponse.json({ success: true, input, network: SIWS_CHAIN_ID });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Could not generate SIWS challenge.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      input?: SolanaSignInInput;
      output?: SerializedSignInOutput;
    };
    const input = body.input;
    const rawOutput = body.output;
    if (!input?.nonce || !rawOutput?.account?.address) {
      return NextResponse.json({ success: false, error: "Missing SIWS payload." }, { status: 400 });
    }

    const stored = await kvGet<{ nonce: string; domain?: string }>(nonceKey(input.nonce));
    if (!stored) {
      return NextResponse.json(
        { success: false, error: "SIWS challenge expired or already used. Please try signing in again." },
        { status: 401 }
      );
    }
    await kvDel(nonceKey(input.nonce));

    if (stored.domain && input.domain && stored.domain !== input.domain) {
      return NextResponse.json(
        { success: false, error: "SIWS challenge domain mismatch. Please try signing in again." },
        { status: 401 }
      );
    }

    const output = deserializeSignInOutput(rawOutput);
    if (!verifySignIn(input, output)) {
      return NextResponse.json(
        { success: false, error: "Sign-In With Solana verification failed." },
        { status: 401 }
      );
    }

    const wallet = normalizeIdentity("wallet", output.account.address);
    const session = await getServerSession();
    const sessionAccount = session ? await findAccountByUid(session.uid) : null;

    // When an active session exists, treat SIWS as an authenticated bind/verify on sessionAccount.uid.
    // Never silently switch sessions or overwrite the cookie on conflict.
    if (sessionAccount) {
      const walletOwner = await resolveIdentityOwner("wallet", wallet);

      if (walletOwner) {
        if (walletOwner.uid === sessionAccount.uid) {
          const res = NextResponse.json({
            success: true,
            address: wallet,
            network: SIWS_CHAIN_ID,
            account: walletOwner,
            linked: true,
          });
          setSessionCookie(res, {
            uid: walletOwner.uid,
            email: walletOwner.email,
            wallet: walletOwner.wallet,
            primaryAuth: walletOwner.primary_auth,
          });
          return res;
        }

        return NextResponse.json(
          {
            success: false,
            error: takenError("wallet"),
            code: "IDENTITY_TAKEN",
          },
          { status: 409 }
        );
      }

      if (sessionAccount.wallet && normalizeIdentity("wallet", sessionAccount.wallet) !== wallet) {
        return NextResponse.json(
          {
            success: false,
            error: "Your account already has a linked Solana wallet. Sign out first to switch accounts.",
            code: "SLOT_ALREADY_BOUND",
          },
          { status: 409 }
        );
      }

      try {
        const account = await bindIdentity(sessionAccount.uid, "wallet", wallet);
        const res = NextResponse.json({
          success: true,
          address: wallet,
          network: SIWS_CHAIN_ID,
          account,
          linked: true,
        });
        setSessionCookie(res, {
          uid: account.uid,
          email: account.email,
          wallet: account.wallet,
          primaryAuth: account.primary_auth,
        });
        return res;
      } catch (err) {
        if (err instanceof IdentityConflictError) {
          return NextResponse.json(
            { success: false, error: err.message, code: err.code },
            { status: 409 }
          );
        }
        throw err;
      }
    }

    // No active server session: resolve canonical owner via idx_wallet_<W> or create a new wallet account.
    // If W is already bound to an Email-primary account, this resolves to that canonical uid without creating a duplicate.
    const { account } = await findOrCreateAccountForLogin("wallet", wallet, {
      name: wallet.slice(0, 6),
    });

    const res = NextResponse.json({
      success: true,
      address: wallet,
      network: SIWS_CHAIN_ID,
      account,
    });

    setSessionCookie(res, {
      uid: account.uid,
      email: account.email,
      wallet: account.wallet,
      primaryAuth: account.primary_auth,
    });

    return res;
  } catch (error: unknown) {
    if (error instanceof IdentityConflictError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: 409 }
      );
    }
    const message = error instanceof Error ? error.message : "SIWS verification failed.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
