import { createClient } from "@supabase/supabase-js";
import { createHash } from "crypto";
import { getServerPrice } from "@/lib/prices";

// Calcul du panier et des réductions entièrement côté serveur.
// Le navigateur n'envoie que les articles et les codes : prix et remises
// sont recalculés ici, jamais repris tels quels depuis la requête.

const MAX_QTY_PER_LINE = 20;

/** Erreur destinée au client (message affichable tel quel). Les autres erreurs restent internes. */
export class UserError extends Error {}

export function errorStatus(err: unknown): number {
  return err instanceof UserError ? 400 : 500;
}

/** Message à renvoyer au navigateur : le texte d'une UserError, sinon un message générique. */
export function publicMessage(err: unknown, fallback = "Une erreur est survenue. Merci de réessayer ou de nous contacter."): string {
  return err instanceof UserError ? err.message : fallback;
}
const REFERRAL_PERCENT = 20;
const FILET_SLUGS = ["essentiel", "signature", "fusion"];

type IncomingItem = {
  slug: string;
  quantity: number;
  name: string;
  colourLabel: string;
  size: string;
  [key: string]: unknown;
};

export type PricedCart<T extends IncomingItem> = {
  items: (T & { priceEUR: number; quantity: number })[];
  subtotalEUR: number;
  discountEUR: number;
  totalEUR: number;
  promoCode: string | null;
  referralCode: string | null;
};

function supabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function validateItems<T extends IncomingItem>(items: T[]) {
  if (!Array.isArray(items) || items.length === 0) throw new UserError("Panier vide");
  return items.map((item) => {
    const serverPrice = getServerPrice(item.slug);
    if (!serverPrice) throw new UserError("Un article du panier n'est plus disponible");
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY_PER_LINE) {
      throw new UserError(`Quantité invalide pour ${String(item.name ?? item.slug).slice(0, 150)}`);
    }
    return {
      ...item,
      name: String(item.name ?? "").slice(0, 150),
      colourLabel: String(item.colourLabel ?? "").slice(0, 60),
      size: String(item.size ?? "").slice(0, 20),
      priceEUR: serverPrice,
      quantity: qty,
    };
  });
}

export async function priceCart<T extends IncomingItem>({
  items,
  promoCode,
  referralCode,
  userId,
  shipping,
}: {
  items: T[];
  promoCode?: string | null;
  referralCode?: string | null;
  /** Identifiant du client connecté, lu dans sa session côté serveur (jamais dans la requête). */
  userId?: string | null;
  /** Adresse de livraison saisie, pour écarter un parrainage de soi-même. */
  shipping?: { email?: string; line1?: string; postalCode?: string } | null;
}): Promise<PricedCart<T>> {
  const validated = validateItems(items);
  const subtotal = round2(validated.reduce((s, i) => s + i.priceEUR * i.quantity, 0));
  const supabase = supabaseAdmin();

  // Code promo
  let promoDiscount = 0;
  let appliedPromo: string | null = null;
  const promo = promoCode?.trim().toUpperCase();
  if (promo) {
    const { data } = await supabase
      .from("promo_codes").select("*").eq("code", promo).eq("active", true).maybeSingle();
    const usable =
      data &&
      (data.max_uses === null || data.used_count < data.max_uses) &&
      (!data.valid_until || new Date(data.valid_until) >= new Date()) &&
      (data.product_restriction !== "filets" || validated.some((i) => FILET_SLUGS.includes(i.slug)));
    if (!usable) throw new UserError("Code promo invalide ou expiré");
    const value = Number(data.discount_value);
    promoDiscount = data.discount_type === "percent"
      ? round2((subtotal * value) / 100)
      : Math.min(value, subtotal);
    appliedPromo = data.code;
  }

  // Code parrainage : réservé à un client connecté, pour sa première commande,
  // qui n'est pas le parrain (ni par son compte, ni par son e-mail ou son adresse).
  let referralDiscount = 0;
  let appliedReferral: string | null = null;
  const ref = referralCode?.trim().toUpperCase();
  if (ref && userId && (await isReferralAllowed(supabase, ref, userId, shipping ?? null))) {
    referralDiscount = round2((subtotal * REFERRAL_PERCENT) / 100);
    appliedReferral = ref;
  }

  const discount = round2(Math.min(promoDiscount + referralDiscount, subtotal));
  return {
    items: validated,
    subtotalEUR: subtotal,
    discountEUR: discount,
    totalEUR: round2(subtotal - discount),
    promoCode: appliedPromo,
    referralCode: appliedReferral,
  };
}

const norm = (v: unknown) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

async function isReferralAllowed(
  supabase: ReturnType<typeof supabaseAdmin>,
  ref: string,
  userId: string,
  shipping: { email?: string; line1?: string; postalCode?: string } | null,
): Promise<boolean> {
  const { data: referrer } = await supabase
    .from("profiles").select("id, address_line1, postal_code").eq("referral_code", ref).maybeSingle();
  if (!referrer || referrer.id === userId) return false;

  // Première commande uniquement
  const { count } = await supabase
    .from("orders").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if ((count ?? 0) > 0) return false;

  // Même e-mail ou même adresse que le parrain : refusé
  const { data: auth } = await supabase.auth.admin.getUserById(referrer.id);
  const referrerEmail = auth?.user?.email?.trim().toLowerCase();
  if (referrerEmail && shipping?.email?.trim().toLowerCase() === referrerEmail) return false;
  if (
    norm(referrer.address_line1) && norm(referrer.postal_code) &&
    norm(referrer.address_line1) === norm(shipping?.line1) &&
    norm(referrer.postal_code) === norm(shipping?.postalCode)
  ) return false;

  return true;
}

// ── Réservation des codes promo pendant le paiement ──
// Un code à usage limité est réservé à l'ouverture du paiement : deux paiements
// ouverts en même temps ne peuvent plus utiliser le même code.

export const PROMO_HOLD_MINUTES = 35;

/** Identifiant de réservation : le code et le client (compte, sinon e-mail). */
export function promoHoldRef(code: string, userId: string | null | undefined, email: string | null | undefined): string {
  const holder = userId
    ? `u:${userId}`
    : `m:${createHash("sha256").update(String(email ?? "").trim().toLowerCase()).digest("hex").slice(0, 24)}`;
  return `${code.trim().toUpperCase()}:${holder}`;
}

/**
 * Réserve le code pour ce client. Renvoie le paiement précédemment associé à cette
 * réservation (à annuler pour qu'un seul paiement reste ouvert avec ce code).
 */
export async function reservePromo(code: string, ref: string): Promise<string | null> {
  const supabase = supabaseAdmin();
  const { data: previous } = await supabase
    .from("promo_reservations").select("session_ref").eq("ref", ref).maybeSingle();
  const { data, error } = await supabase.rpc("reserve_promo", {
    p_code: code, p_ref: ref, p_minutes: PROMO_HOLD_MINUTES,
  });
  if (error) {
    console.error("reserve_promo:", error.message);
    throw new UserError("Code promo momentanément indisponible. Merci de réessayer.");
  }
  if (data !== true) throw new UserError("Ce code promo a déjà été utilisé");
  return previous?.session_ref ?? null;
}

/** Associe le paiement ouvert (session Stripe, commande PayPal) à la réservation. */
export async function attachPromoSession(ref: string, sessionRef: string): Promise<void> {
  await supabaseAdmin().from("promo_reservations").update({ session_ref: sessionRef }).eq("ref", ref);
}

/** Paiement réussi : décompte définitif. false si le code était déjà épuisé. */
export async function consumePromo(code: string, ref: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin().rpc("consume_promo", { p_code: code, p_ref: ref });
  if (error) {
    console.error("consume_promo:", error.message);
    return false;
  }
  return data === true;
}

export async function releasePromo(ref: string, sessionRef?: string): Promise<void> {
  try { await supabaseAdmin().rpc("release_promo", { p_ref: ref, p_session: sessionRef ?? null }); } catch { /* non-bloquant */ }
}

export async function cancelPromoUsage(code: string): Promise<void> {
  try { await supabaseAdmin().rpc("decrement_promo_usage", { p_code: code }); } catch { /* non-bloquant */ }
}
