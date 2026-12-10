import { buildFeed, productTypeFor, TAXONOMY_ID_BY_PATH, type FeedItem } from "@/lib/openai-feed";
import { SITE_URL } from "@/lib/site";

/* Flux Google Merchant Center (fiches gratuites et Shopping).
   Même source que le site et que le flux ChatGPT : src/lib/openai-feed.ts
   (catalogue products.ts + pieces.ts, stock réel, mêmes identifiants et prix). */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GOOGLE_AVAILABILITY: Record<string, string> = {
  in_stock: "in_stock",
  out_of_stock: "out_of_stock",
  pre_order: "preorder",
  backorder: "backorder",
};

const MPN_COLOR: Record<string, string> = { "Havana Brown": "HB", Noir: "NO", "Dark Brown": "DB" };
const MPN_SIZE: Record<string, string> = { Full: "FL", Cob: "CO" };

/** Référence interne Elekka (inchangée par rapport à l'ancien flux pour les produits existants) */
function mpn(item: FeedItem): string {
  const slug = item.group_id.replace(/^elekka-/, "");
  const base = slug.replace(/-/g, "").toUpperCase().slice(0, 6);
  return `ELK-${base}-${MPN_COLOR[item.color] ?? "XX"}${item.size ? `-${MPN_SIZE[item.size] ?? item.size.slice(0, 2).toUpperCase()}` : ""}`;
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cdata = (s: string) => `<![CDATA[${s.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;

function itemXml(it: FeedItem): string {
  const availability = GOOGLE_AVAILABILITY[it.availability];
  return `
    <item>
      <g:id>${xml(it.item_id)}</g:id>
      <g:title>${cdata(it.title)}</g:title>
      <g:description>${cdata(it.description)}</g:description>
      <g:link>${xml(it.url)}</g:link>
      <g:image_link>${xml(it.image_url)}</g:image_link>
${it.additional_image_urls.slice(0, 10).map((u) => `      <g:additional_image_link>${xml(u)}</g:additional_image_link>`).join("\n")}
      <g:availability>${availability}</g:availability>
      <g:price>${xml(it.price)}</g:price>
      <g:condition>new</g:condition>
      <g:brand>${xml(it.brand)}</g:brand>
      <g:identifier_exists>no</g:identifier_exists>
      <g:mpn>${xml(mpn(it))}</g:mpn>
      <g:google_product_category>${TAXONOMY_ID_BY_PATH[it.product_category]}</g:google_product_category>
      <g:product_type>${cdata(productTypeFor(it))}</g:product_type>
      <g:material>${xml(it.material)}</g:material>
      <g:color>${xml(it.color)}</g:color>
${it.size ? `      <g:size>${xml(it.size)}</g:size>\n` : ""}      <g:item_group_id>${xml(it.group_id)}</g:item_group_id>
      <g:adult>no</g:adult>
      <g:shipping>
        <g:country>FR</g:country>
        <g:service>Standard</g:service>
        <g:price>0.00 EUR</g:price>
      </g:shipping>
    </item>`;
}

export async function GET() {
  try {
    const { items, stockKnown } = await buildFeed();
    // Google exige une disponibilité réelle : si le stock est illisible, on ne publie pas
    // (Merchant Center garde alors la dernière version valide).
    if (!stockKnown || items.some((i) => !GOOGLE_AVAILABILITY[i.availability])) {
      throw new Error("Stock indisponible : flux Google non publié");
    }
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>Elekka — Catalogue produits</title>
    <link>${SITE_URL}</link>
    <description>Filets, bridons, licols, rênes et pièces détachées en cuir pleine fleur Elekka</description>${items.map(itemXml).join("")}
  </channel>
</rss>
`;
    return new Response(body, {
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=3600",
        "X-Robots-Tag": "noindex",
        "X-Feed-Items": String(items.length),
      },
    });
  } catch (err) {
    console.error("Flux Google :", err instanceof Error ? err.message : err);
    return new Response("Flux temporairement indisponible", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "600", "Cache-Control": "no-store" },
    });
  }
}
