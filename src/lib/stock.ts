import { BRIDLE_COMPONENTS, isBridle } from "@/lib/bridle-components";
import { supabaseAdmin } from "@/lib/server-auth";

// Articles toujours indisponibles (pas de stock, quelle que soit la couleur)
export const ALWAYS_OUT_OF_STOCK = ["enrenement-1", "enrenement-2", "renes-2"];

/**
 * Quantité disponible pour une variante. null = stock non suivi (disponible).
 * Pour un filet, on prend la plus petite quantité parmi le filet et ses pièces.
 */
export async function availableQuantity(slug: string, colour: string, size: string | null): Promise<number | null> {
  if (ALWAYS_OUT_OF_STOCK.includes(slug)) return 0;
  const supabase = supabaseAdmin();

  const { data: model } = await supabase.from("stock_models").select("id").eq("slug", slug).single();
  if (!model) return null;

  const { data: variant } = await supabase
    .from("stock_variants").select("quantity")
    .eq("model_id", model.id).eq("colour", colour).eq("size", size).single();

  let quantity: number | null = variant?.quantity ?? null;

  if (quantity !== 0 && isBridle(slug)) {
    for (const compSlug of BRIDLE_COMPONENTS[slug] ?? []) {
      const { data: compModel } = await supabase.from("stock_models").select("id").eq("slug", compSlug).single();
      if (!compModel) continue;
      const { data: compVariant } = await supabase
        .from("stock_variants").select("quantity")
        .eq("model_id", compModel.id).eq("colour", colour).eq("size", size ?? "").single();
      const compQty: number | null = compVariant?.quantity ?? null;
      if (compQty === 0) { quantity = 0; break; }
      if (compQty !== null && (quantity === null || compQty < quantity)) quantity = compQty;
    }
  }
  return quantity;
}

/**
 * Vérifie que chaque ligne du panier est disponible dans la quantité demandée
 * (les lignes identiques sont additionnées). Renvoie un message d'erreur, ou null si tout va bien.
 */
export async function checkCartStock(
  items: { slug: string; name: string; colourLabel: string; size: string; quantity: number }[],
): Promise<string | null> {
  const wanted = new Map<string, { item: (typeof items)[number]; qty: number }>();
  for (const item of items) {
    const key = `${item.slug}|${item.colourLabel}|${item.size}`;
    const prev = wanted.get(key);
    wanted.set(key, { item, qty: (prev?.qty ?? 0) + item.quantity });
  }
  for (const { item, qty } of wanted.values()) {
    const available = await availableQuantity(item.slug, item.colourLabel, item.size);
    if (available === null) continue;
    if (available <= 0) return `${item.name} est en rupture de stock`;
    if (qty > available) {
      return `${item.name} : il n'en reste que ${available} en stock`;
    }
  }
  return null;
}
