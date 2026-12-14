import { NextResponse } from "next/server";
import { findAccountRecord, upsertAccountRecord } from "../../../lib/identity-store";
import { clearSessionCookie, getServerSession } from "../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, session: null, account: null });
  }

  let account = await findAccountRecord({
    uid: session.uid,
    email: session.email,
    wallet: session.wallet,
  });

  if (!account) {
    account = await upsertAccountRecord({
      uid: session.uid,
      email: session.email,
      wallet: session.wallet,
      primary_auth: session.primaryAuth,
      name: session.email
        ? session.email.split("@")[0]
        : session.wallet
          ? session.wallet.slice(0, 6)
          : "Member",
    });
  }

  return NextResponse.json({
    authenticated: true,
    session: {
      uid: session.uid,
      email: account.email,
      wallet: account.wallet,
      primaryAuth: account.primary_auth,
    },
    account,
  });
}

export async function DELETE() {
  const res = NextResponse.json({ success: true });
  clearSessionCookie(res);
  return res;
}
