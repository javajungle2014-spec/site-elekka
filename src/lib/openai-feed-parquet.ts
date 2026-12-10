import { parquetWriteBuffer } from "hyparquet-writer";
import { FEED_COLUMNS, type FeedItem } from "@/lib/openai-feed";

/* Export Parquet (format privilégié par ChatGPT Business Hub), avec des types natifs :
   - textes        → BYTE_ARRAY (UTF8)
   - booléens      → BOOLEAN
   - entiers       → INT32
   - tableaux      → LIST<STRING>          (target_countries, additional_image_urls)
   - objets        → MAP<STRING, STRING>   (variant_dict)
   Aucun tableau ni objet n'est stocké sous forme de texte JSON. */
const BOOLEAN_COLS = new Set<keyof FeedItem>(["listing_has_variations", "accepts_returns", "is_eligible_search", "is_eligible_checkout", "is_ads_eligible"]);
const INT_COLS = new Set<keyof FeedItem>(["return_deadline_in_days"]);
const LIST_COLS = new Set<keyof FeedItem>(["target_countries", "additional_image_urls"]);
const MAP_COLS = new Set<keyof FeedItem>(["variant_dict"]);
const REQUIRED_COLS = new Set<keyof FeedItem>(["item_id", "title", "description", "url", "brand", "seller_name", "image_url", "price", "availability", "store_country"]);

type SchemaElement = {
  name: string;
  type?: "BOOLEAN" | "INT32" | "BYTE_ARRAY";
  converted_type?: "UTF8" | "LIST" | "MAP";
  repetition_type?: "REQUIRED" | "OPTIONAL" | "REPEATED";
  num_children?: number;
};

const str = (name: string, repetition: "REQUIRED" | "OPTIONAL"): SchemaElement =>
  ({ name, type: "BYTE_ARRAY", converted_type: "UTF8", repetition_type: repetition });

function schemaFor(name: keyof FeedItem): SchemaElement[] {
  if (BOOLEAN_COLS.has(name)) return [{ name, type: "BOOLEAN", repetition_type: "REQUIRED" }];
  if (INT_COLS.has(name)) return [{ name, type: "INT32", repetition_type: "REQUIRED" }];
  if (LIST_COLS.has(name)) return [
    { name, repetition_type: "REQUIRED", converted_type: "LIST", num_children: 1 },
    { name: "list", repetition_type: "REPEATED", num_children: 1 },
    str("element", "REQUIRED"),
  ];
  if (MAP_COLS.has(name)) return [
    { name, repetition_type: "REQUIRED", converted_type: "MAP", num_children: 1 },
    { name: "key_value", repetition_type: "REPEATED", num_children: 2 },
    str("key", "REQUIRED"),
    str("value", "REQUIRED"),
  ];
  return [str(name, REQUIRED_COLS.has(name) ? "REQUIRED" : "OPTIONAL")];
}

export function toParquet(items: FeedItem[]): ArrayBuffer {
  const schema: SchemaElement[] = [{ name: "root", num_children: FEED_COLUMNS.length }, ...FEED_COLUMNS.flatMap(schemaFor)];
  const columnData = FEED_COLUMNS.map((name) => {
    const values = items.map((it) => it[name]);
    if (BOOLEAN_COLS.has(name) || INT_COLS.has(name) || LIST_COLS.has(name) || MAP_COLS.has(name)) return { name, data: values };
    return { name, data: values.map((v) => (v === undefined ? null : String(v))) };
  });
  return parquetWriteBuffer({ columnData, schema, codec: "UNCOMPRESSED" });
}
