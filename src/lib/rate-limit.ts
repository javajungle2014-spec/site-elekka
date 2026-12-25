import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/server-auth";

// Limite d'appels par visiteur, partagée entre toutes les instances du site.
// L'adresse IP n'est jamais stockée en clair : seule une empreinte l'est.

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip")?.trim() || "inconnue";
}

function fingerprint(value: string): string {
  return createHash("sha256").update(`elekka-rl:${value}`).digest("hex").slice(0, 32);
}

/** true si l'appel est autorisé. En cas de panne de la base, on laisse passer (le site reste utilisable). */
export async function allowRequest(
  req: Request,
  bucket: string,
  max: number,
  windowSeconds: number,
  extraKey = "",
): Promise<boolean> {
  try {
    // Avec extraKey (ex. identifiant de compte), la limite suit ce compte quelle que soit son adresse IP
    const key = `${bucket}:${fingerprint(extraKey || clientIp(req))}`;
    const { data, error } = await supabaseAdmin().rpc("hit_rate_limit", {
      p_key: key, p_max: max, p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error("rate-limit:", error.message);
      return true;
    }
    return data !== false;
  } catch {
    return true;
  }
}

export function tooManyRequests(message = "Trop de tentatives. Merci de réessayer dans quelques minutes.") {
  return NextResponse.json({ error: message }, { status: 429 });
}
