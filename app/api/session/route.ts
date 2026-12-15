import { NextResponse } from "next/server";
import { findAccountByUid } from "../../../lib/identity-store";
import { clearSessionCookie, getServerSession, setSessionCookie } from "../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, session: null, account: null });
  }

  const account = await findAccountByUid(session.uid);
  if (!account) {
    const res = NextResponse.json({ authenticated: false, session: null, account: null });
    clearSessionCookie(res);
    return res;
  }

  const res = NextResponse.json({
    authenticated: true,
    session: {
      uid: account.uid,
      email: account.email,
      wallet: account.wallet,
      primaryAuth: account.primary_auth,
    },
    account,
  });

  // Refresh the signed cookie whenever the canonical server record has newer linked bindings.
  if (
    session.email !== account.email ||
    session.wallet !== account.wallet ||
    session.primaryAuth !== account.primary_auth
  ) {
    setSessionCookie(res, {
      uid: account.uid,
      email: account.email,
      wallet: account.wallet,
      primaryAuth: account.primary_auth,
    });
  }

  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ success: true });
  clearSessionCookie(res);
  return res;
}
