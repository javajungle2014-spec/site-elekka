import { gzipSync } from "zlib";
import { buildFeed, toCsv, toJsonl } from "@/lib/openai-feed";
import { toParquet } from "@/lib/openai-feed-parquet";

/* Réponse HTTP commune aux exports du flux ChatGPT.
   - Catalogue régénéré à chaque demande, avec un cache court (15 min).
   - En cas d'échec de génération ou de contrôle : erreur 503, jamais de fichier vide. */
export type FeedFormat = "parquet" | "jsonl.gz" | "jsonl" | "csv";

const TYPES: Record<FeedFormat, string> = {
  parquet: "application/vnd.apache.parquet",
  "jsonl.gz": "application/gzip",
  jsonl: "application/x-ndjson; charset=utf-8",
  csv: "text/csv; charset=utf-8",
};

export async function feedResponse(format: FeedFormat): Promise<Response> {
  try {
    const { items, stockKnown } = await buildFeed();
    let body: BodyInit;
    if (format === "parquet") body = new Uint8Array(toParquet(items));
    else if (format === "jsonl.gz") body = new Uint8Array(gzipSync(Buffer.from(toJsonl(items), "utf8")));
    else if (format === "jsonl") body = toJsonl(items);
    else body = toCsv(items);
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": TYPES[format],
        "Content-Disposition": `inline; filename="openai-products.${format}"`,
        "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=3600",
        "X-Robots-Tag": "noindex",
        "X-Feed-Items": String(items.length),
        "X-Feed-Stock": stockKnown ? "live" : "unknown",
      },
    });
  } catch (err) {
    console.error("Flux OpenAI :", err instanceof Error ? err.message : err);
    return new Response("Flux temporairement indisponible", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "600", "Cache-Control": "no-store" },
    });
  }
}
