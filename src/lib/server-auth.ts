import { timingSafeEqual } from "crypto";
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

export function checkAdmin(req: Request): boolean {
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
