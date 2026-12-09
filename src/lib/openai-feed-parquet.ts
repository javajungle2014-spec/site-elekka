import { parquetWriteBuffer } from "hyparquet-writer";
import { FEED_COLUMNS, type FeedItem } from "@/lib/openai-feed";

/* Export Parquet (format privilégié par ChatGPT Business Hub).
   Types : texte en STRING, booléens en BOOLEAN, entiers en INT32,
   listes (pays, images) en listes de textes, variant_dict en JSON. */
const BOOLEAN_COLS = new Set<keyof FeedItem>(["listing_has_variations", "accepts_returns", "is_eligible_search", "is_eligible_checkout", "is_ads_eligible"]);
const INT_COLS = new Set<keyof FeedItem>(["return_deadline_in_days"]);
const LIST_COLS = new Set<keyof FeedItem>(["target_countries", "additional_image_urls"]);
const JSON_COLS = new Set<keyof FeedItem>(["variant_dict"]);

export function toParquet(items: FeedItem[]): ArrayBuffer {
  const columnData = FEED_COLUMNS.map((name) => {
    const values = items.map((it) => it[name]);
    if (BOOLEAN_COLS.has(name)) return { name, data: values as boolean[], type: "BOOLEAN" as const };
    if (INT_COLS.has(name)) return { name, data: values as number[], type: "INT32" as const };
    if (JSON_COLS.has(name)) return { name, data: values as object[], type: "JSON" as const };
    if (LIST_COLS.has(name)) return { name, data: values as string[][] };
    return { name, data: values.map((v) => (v === undefined ? null : String(v))), type: "STRING" as const };
  });
  return parquetWriteBuffer({ columnData, codec: "UNCOMPRESSED" });
}
