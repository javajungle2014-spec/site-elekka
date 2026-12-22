import { timingSafeEqual, createHmac } from "crypto";
import { createClient } from "@supabase/supabase-js";

/* Contrôles d'accès côté serveur (routes /api). */

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a), bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "inconnue";
}

/* ── Admin : mot de passe + limite d'essais ──
   Après 8 mauvais mots de passe en 15 minutes depuis une même adresse IP,
   tout essai est refusé pendant 15 minutes (même avec le bon mot de passe).
   La mémoire est propre à chaque instance du serveur : c'est un frein contre
   les robots, pas une garantie absolue. Un mot de passe long reste essentiel. */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 8;
const fails = new Map<string, { count: number; first: number }>();

/* ── Session admin ──
   Après une connexion réussie, le navigateur reçoit un cookie signé (httpOnly,
   8 heures). Le mot de passe n'est plus conservé dans le navigateur ni placé
   dans l'adresse des pages. Changer ADMIN_PASSWORD invalide toutes les sessions. */
export const ADMIN_COOKIE = "elekka_admin";
export const ADMIN_SESSION_SECONDS = 8 * 60 * 60;

function sessionSignature(exp: string, secret: string): string {
  return createHmac("sha256", `elekka-admin-session:${secret}`).update(exp).digest("hex");
}

export function createAdminSession(): string | null {
  const secret = process.env.ADMIN_PASSWORD ?? "";
  if (!secret) return null;
  const exp = String(Date.now() + ADMIN_SESSION_SECONDS * 1000);
  return `${exp}.${sessionSignature(exp, secret)}`;
}

export function isValidAdminSession(value: string | undefined | null): boolean {
  const secret = process.env.ADMIN_PASSWORD ?? "";
  if (!secret || !value) return false;
  const [exp, sig] = value.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  return safeEqual(sig, sessionSignature(exp, secret));
}

function cookieFromRequest(req: Request, name: string): string | null {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** Session admin valide (cookie) — sans compter d'essai. */
export function hasAdminSession(req: Request): boolean {
  return isValidAdminSession(cookieFromRequest(req, ADMIN_COOKIE));
}

/** Accès admin : session valide, ou mot de passe (limité en nombre d'essais). */
export function checkAdmin(req: Request): boolean {
  if (hasAdminSession(req)) return true;
  return checkAdminPassword(req);
}

export function checkAdminPassword(req: Request): boolean {
  const secret = process.env.ADMIN_PASSWORD ?? "";
  if (!secret) return false;
  const ip = clientIp(req);
  const now = Date.now();
  const entry = fails.get(ip);
  if (entry && now - entry.first > WINDOW_MS) fails.delete(ip);
  const current = fails.get(ip);
  if (current && current.count >= MAX_FAILS) return false;

  const ok = safeEqual(req.headers.get("Authorization") ?? "", `Bearer ${secret}`);
  if (!ok) {
    if (current) current.count += 1;
    else fails.set(ip, { count: 1, first: now });
  } else {
    fails.delete(ip);
  }
  return ok;
}

/* ── Appels internes serveur → serveur ──
   Secret partagé : CRON_SECRET, ou à défaut la clé de service Supabase
   (toujours présente en production). Ne quitte jamais le serveur. */
export const INTERNAL_HEADER = "x-elekka-internal";
const internalSecret = () => process.env.CRON_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export function internalHeaders(): Record<string, string> {
  return { "Content-Type": "application/json", [INTERNAL_HEADER]: internalSecret() };
}

/** Tâches planifiées Vercel : refusé si CRON_SECRET n'est pas configuré. */
export function isCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  return !!secret && safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`);
}

export function isInternal(req: Request): boolean {
  const secret = internalSecret();
  return !!secret && safeEqual(req.headers.get(INTERNAL_HEADER) ?? "", secret);
}

/* ── Client connecté : jeton de session Supabase envoyé par le navigateur ── */
export function supabaseAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}

export async function userFromRequest(req: Request) {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await supabaseAdmin().auth.getUser(token);
  return error ? null : data.user;
}
