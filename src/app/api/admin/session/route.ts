import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE, ADMIN_SESSION_SECONDS, checkAdminPassword, createAdminSession, hasAdminSession,
} from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
};

// GET — la session admin est-elle encore valide ?
export async function GET(req: Request) {
  return NextResponse.json({ ok: hasAdminSession(req) }, { status: hasAdminSession(req) ? 200 : 401 });
}

// POST — connexion : mot de passe dans l'en-tête Authorization (limite d'essais incluse)
export async function POST(req: Request) {
  if (!checkAdminPassword(req)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const token = createAdminSession();
  if (!token) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, token, { ...cookieOptions, maxAge: ADMIN_SESSION_SECONDS });
  return res;
}

// DELETE — déconnexion
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, "", { ...cookieOptions, maxAge: 0 });
  return res;
}
