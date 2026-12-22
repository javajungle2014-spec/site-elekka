import { products } from "./products";
import { PIECES } from "./pieces";

const PROMO_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generatePromoCode(prefix: string): string {
  let code = prefix + "-";
  for (let i = 0; i < 6; i++) {
    code += PROMO_CHARS[Math.floor(Math.random() * PROMO_CHARS.length)];
  }
  return code;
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

  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + 90);

  const { error } = await supabase.from("promo_codes").insert({
    code,
    discount_type: discountType,
    discount_value: discountValue,
    max_uses: 1,
    used_count: 0,
    active: true,
    valid_until: validUntil.toISOString(),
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
