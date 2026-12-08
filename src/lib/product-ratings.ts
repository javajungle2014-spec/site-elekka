import { createClient } from "@supabase/supabase-js";

/* Note moyenne d'un produit, calculée uniquement à partir d'avis vérifiés :
   avis publiés, reliés à une commande réelle qui contient ce produit.
   Les avis sans commande associée ne sont jamais comptés pour un produit. */

export type ProductRating = { avg: number; count: number };

export async function getProductRating(slug: string): Promise<ProductRating | null> {
  try {
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const { data: reviews } = await supabase
      .from("reviews").select("rating, order_number")
      .eq("active", true).not("order_number", "is", null);
    if (!reviews?.length) return null;

    const numbers = [...new Set(reviews.map((r) => String(r.order_number).toUpperCase()))];
    const { data: orders } = await supabase.from("orders").select("order_number, items").in("order_number", numbers);
    const withProduct = new Set(
      (orders ?? [])
        .filter((o) => Array.isArray(o.items) && o.items.some((i: { slug?: string }) => i.slug === slug))
        .map((o) => String(o.order_number).toUpperCase()),
    );
    const ratings = reviews
      .filter((r) => withProduct.has(String(r.order_number).toUpperCase()))
      .map((r) => Number(r.rating))
      .filter((n) => n >= 1 && n <= 5);
    if (ratings.length === 0) return null;
    return { avg: Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10, count: ratings.length };
  } catch {
    return null;
  }
}
