import { parquetWriteBuffer } from "hyparquet-writer";
import { FEED_COLUMNS, type FeedItem } from "@/lib/openai-feed";

/* Export Parquet (format privilégié par ChatGPT Business Hub), avec des types natifs :
   - textes        → BYTE_ARRAY (UTF8)
   - booléens      → BOOLEAN
   - entiers       → INT32
   - tableaux      → LIST<STRING>          (target_countries, additional_image_urls)
   - variant_dict  → texte JSON (BYTE_ARRAY, type logique JSON), nul si pas de variante.
     C'est l'encodage du fichier accepté par Business Hub le 10/12/2026. Le type natif
     MAP<STRING, STRING> a été refusé (« Valeur non valide pour variant_dict ») : ne pas y revenir. */
const BOOLEAN_COLS = new Set<keyof FeedItem>(["listing_has_variations", "accepts_returns", "is_eligible_search", "is_eligible_checkout", "is_ads_eligible"]);
const INT_COLS = new Set<keyof FeedItem>(["return_deadline_in_days", "review_count"]);
const LIST_COLS = new Set<keyof FeedItem>(["target_countries", "additional_image_urls"]);
const JSON_COLS = new Set<keyof FeedItem>(["variant_dict"]);
const REQUIRED_COLS = new Set<keyof FeedItem>(["item_id", "title", "description", "url", "brand", "seller_name", "image_url", "price", "availability", "store_country"]);

type SchemaElement = {
  name: string;
  type?: "BOOLEAN" | "INT32" | "BYTE_ARRAY";
  converted_type?: "UTF8" | "LIST" | "JSON";
  repetition_type?: "REQUIRED" | "OPTIONAL" | "REPEATED";
  num_children?: number;
};

const str = (name: string, repetition: "REQUIRED" | "OPTIONAL"): SchemaElement =>
  ({ name, type: "BYTE_ARRAY", converted_type: "UTF8", repetition_type: repetition });

function schemaFor(name: keyof FeedItem): SchemaElement[] {
  if (BOOLEAN_COLS.has(name)) return [{ name, type: "BOOLEAN", repetition_type: "REQUIRED" }];
  if (INT_COLS.has(name)) return [{ name, type: "INT32", repetition_type: name === "review_count" ? "OPTIONAL" : "REQUIRED" }];
  if (LIST_COLS.has(name)) return [
    { name, repetition_type: "REQUIRED", converted_type: "LIST", num_children: 1 },
    { name: "list", repetition_type: "REPEATED", num_children: 1 },
    str("element", "REQUIRED"),
  ];
  if (JSON_COLS.has(name)) return [{ name, type: "BYTE_ARRAY", converted_type: "JSON", repetition_type: "OPTIONAL" }];
  return [str(name, REQUIRED_COLS.has(name) ? "REQUIRED" : "OPTIONAL")];
}

export function toParquet(items: FeedItem[]): ArrayBuffer {
  const schema: SchemaElement[] = [{ name: "root", num_children: FEED_COLUMNS.length }, ...FEED_COLUMNS.flatMap(schemaFor)];
  const columnData = FEED_COLUMNS.map((name) => {
    const values = items.map((it) => it[name]);
    if (BOOLEAN_COLS.has(name) || LIST_COLS.has(name)) return { name, data: values };
    if (INT_COLS.has(name)) return { name, data: values.map((v) => (v === undefined ? null : v)) };
    if (JSON_COLS.has(name)) return { name, data: values.map((v) => (v === undefined ? null : v)) };
    return { name, data: values.map((v) => (v === undefined ? null : String(v))) };
  });
  return parquetWriteBuffer({ columnData, schema, codec: "UNCOMPRESSED" });
}
