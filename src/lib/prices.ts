import { products } from "./products";
import { PIECES } from "./pieces";

const PROMO_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generatePromoCode(prefix: string): string {
  // Tirage cryptographique : un code ne peut pas être deviné à partir des précédents
  // (32 caractères possibles, donc aucun biais avec le modulo)
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return prefix + "-" + Array.from(bytes, (b) => PROMO_CHARS[b % PROMO_CHARS.length]).join("");
}

/** Durée de validité des codes créés par le site. */
const PROMO_VALID_DAYS = 90;

export function promoValidUntil(): string {
  const d = new Date();
  d.setDate(d.getDate() + PROMO_VALID_DAYS);
  return d.toISOString();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function insertUniquePromoCode(
  supabase: { from: (table: string) => any },
  prefix: string,
  discountType: "fixed" | "percent",
  discountValue: number,
  extraFields: Record<string, unknown> = {}
): Promise<string> {
  let code = generatePromoCode(prefix);
  for (let i = 0; i < 5; i++) {
    const { data } = await supabase.from("promo_codes").select("code").eq("code", code).single();
    if (!data) break;
    code = generatePromoCode(prefix);
  }

  const { error } = await supabase.from("promo_codes").insert({
    code,
    discount_type: discountType,
    discount_value: discountValue,
    max_uses: 1,
    used_count: 0,
    active: true,
    valid_until: promoValidUntil(),
    ...extraFields,
  });
  if (error) throw new Error(`Erreur création code promo : ${error.message}`);
  return code;
}

// Prix des pièces détachées : lus dans le catalogue des pièces (src/lib/pieces.ts),
// le même que celui affiché sur les fiches. Une seule source, donc pas d'écart
// possible entre le prix affiché et le prix facturé.
const PIECE_PRICES: Record<string, number> = Object.fromEntries(
  PIECES.flatMap((piece) =>
    piece.models
      .filter((m) => m.stockSlug)
      .map((m) => [m.stockSlug as string, m.priceEUR ?? piece.priceEUR]),
  ),
);

// Produits retirés de la vente : refusés au paiement même si une requête les envoie.
// (Les autres produits masqués restent facturables : ils servent d'options sur la fiche filet.)
const NOT_FOR_SALE = new Set(["fusion"]);

export function getServerPrice(slug: string): number | null {
  if (NOT_FOR_SALE.has(slug)) return null;
  const product = products.find(p => p.slug === slug);
  if (product) return product.priceEUR;
  return PIECE_PRICES[slug] ?? null;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Texte quelconque (client, base, formulaire) prêt à insérer dans du HTML. */
export function esc(value: unknown): string {
  return escapeHtml(String(value ?? ""));
}
