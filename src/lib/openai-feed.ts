/* ─── Flux produits pour ChatGPT (OpenAI Commerce, format « file upload ») ───
   Source unique : le catalogue du site (src/lib/products.ts + src/lib/pieces.ts)
   et le stock réel en base (tables stock_models / stock_variants).
   Aucune donnée dupliquée à mettre à jour à la main.

   Spécification : https://developers.openai.com/commerce/specs/file-upload/products
   - Prix au format « 175.00 EUR » (montant + code ISO 4217)
   - availability : in_stock | out_of_stock | pre_order | backorder | unknown
   - Une ligne par variante achetable, group_id commun + variant_dict
   - Recherche activée ; paiement dans ChatGPT et publicités désactivés
   Ne contient aucun secret, coût, marge, donnée client ou fournisseur. */

import { createClient } from "@supabase/supabase-js";
import { products, type Product, type ColourKey, type Size } from "@/lib/products";
import { PIECES } from "@/lib/pieces";
import { productDescriptions } from "@/lib/product-tabs";
import { BRIDLE_COMPONENTS, isBridle } from "@/lib/bridle-components";
import { SITE_URL } from "@/lib/site";

/* Marchés : la France en euros. Pour ajouter un pays réellement desservi
   (ex. la Suisse), l'ajouter ici — uniquement après accord d'OpenAI. */
export const FEED_MARKET = {
  targetCountries: ["FR"],
  storeCountry: "FR",
  currency: "EUR",
} as const;

export const FEED_SELLER = "Elekka Equestrian";
const BRAND = "Elekka";
const RETURN_DAYS = 14;
const RETURN_POLICY_URL = `${SITE_URL}/cgv`;
const MATERIAL = "Cuir pleine fleur";

// Produits retirés de la vente même s'ils ont des données (cohérent avec /api/stock/check)
const NEVER_SOLD = new Set(["enrenement-1", "enrenement-2", "renes-2"]);

// Les rênes n'ont pas de taille (stock enregistré avec size = "")
const NO_SIZE_SLUGS = new Set(["renes-1", "renes-2", "enrenement-1", "enrenement-2"]);

/* Catégories de la taxonomie officielle Google (fr-FR), réutilisées pour ChatGPT.
   https://www.google.com/basepages/producttype/taxonomy-with-ids.fr-FR.txt */
export const TAXONOMY: Record<string, { id: number; path: string }> = {
  Bridons: { id: 3426, path: "Équipements sportifs > Loisirs de plein air > Équitation > Harnachement > Brides" },
  Licols: { id: 499710, path: "Équipements sportifs > Loisirs de plein air > Équitation > Harnachement > Licous pour chevaux" },
  "Rênes": { id: 499709, path: "Équipements sportifs > Loisirs de plein air > Équitation > Harnachement > Rênes pour chevaux" },
  Pieces: { id: 3426, path: "Équipements sportifs > Loisirs de plein air > Équitation > Harnachement > Brides" },
};
const CATEGORY: Record<string, string> = Object.fromEntries(Object.entries(TAXONOMY).map(([k, v]) => [k, v.path]));
export const TAXONOMY_ID_BY_PATH: Record<string, number> = Object.fromEntries(Object.values(TAXONOMY).map((v) => [v.path, v.id]));

/** Type de produit lisible (attribut Google product_type) */
export function productTypeFor(item: FeedItem): string {
  const g = item.group_id;
  if (g.startsWith("elekka-muserolle") || g.startsWith("elekka-frontal") || g.startsWith("elekka-tetiere")) return "Équitation > Pièces détachées de filet";
  if (g === "elekka-licol-1") return "Équitation > Licols en cuir";
  if (g === "elekka-renes-1") return "Équitation > Rênes";
  return "Équitation > Filets et bridons en cuir";
}

export type Availability = "in_stock" | "out_of_stock" | "pre_order" | "backorder" | "unknown";

export type FeedItem = {
  item_id: string;
  title: string;
  description: string;
  url: string;
  brand: string;
  seller_name: string;
  seller_url: string;
  image_url: string;
  additional_image_urls: string[];
  price: string;
  availability: Availability;
  target_countries: string[];
  store_country: string;
  group_id: string;
  listing_has_variations: boolean;
  /** Uniquement pour les variantes (listing_has_variations = true) ; absent sinon */
  variant_dict?: Record<string, string>;
  offer_id: string;
  product_category: string;
  material: string;
  color: string;
  size?: string;
  condition: "new";
  shipping_price: string;
  accepts_returns: boolean;
  return_deadline_in_days: number;
  return_policy: string;
  is_eligible_search: boolean;
  is_eligible_checkout: boolean;
  is_ads_eligible: boolean;
};

/** Ordre des colonnes pour les exports tabulaires (CSV, Parquet) */
export const FEED_COLUMNS: (keyof FeedItem)[] = [
  "item_id", "title", "description", "url", "brand", "seller_name", "seller_url",
  "image_url", "additional_image_urls", "price", "availability", "target_countries",
  "store_country", "group_id", "listing_has_variations", "variant_dict", "offer_id",
  "product_category", "material", "color", "size", "condition", "shipping_price",
  "accepts_returns", "return_deadline_in_days", "return_policy",
  "is_eligible_search", "is_eligible_checkout", "is_ads_eligible",
];

/* ── Utilitaires ── */
export function money(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error(`Prix invalide : ${amount}`);
  return `${amount.toFixed(2)} ${FEED_MARKET.currency}`;
}

const abs = (path: string) => (path.startsWith("http") ? path : `${SITE_URL}${path}`);
/* Les flux pointent vers des copies JPEG optimisées des photos (mêmes images, mêmes
   dimensions, ~10 fois plus légères) : public/feed-images, générées par
   scripts/build-feed-images.py. Le site, lui, garde les fichiers d'origine. */
export const feedImagePath = (path: string) =>
  path.startsWith("/products/") ? path.replace(/^\/products\//, "/feed-images/").replace(/\.(png|jpe?g|webp)$/i, ".jpg") : path;
const cleanImages = (list: string[] = []) => list.filter((i) => !i.includes("|")).map(feedImagePath).map(abs);

/** Texte simple : retire la mise en forme **gras** et normalise les espaces */
function plain(text: string): string {
  return text.replace(/\*\*/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 5000);
}

/* ── Stock réel ── */
type StockMap = Map<string, number>; // clé : slug|couleur|taille → quantité

export async function loadStock(): Promise<StockMap | null> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    const supabase = createClient(url, key);
    const { data, error } = await supabase
      .from("stock_models").select("slug, stock_variants(colour, size, quantity)");
    if (error || !data) return null;
    const map: StockMap = new Map();
    for (const m of data as { slug: string | null; stock_variants: { colour: string; size: string | null; quantity: number }[] }[]) {
      if (!m.slug) continue;
      for (const v of m.stock_variants ?? []) map.set(`${m.slug}|${v.colour}|${v.size ?? ""}`, Number(v.quantity));
    }
    return map;
  } catch {
    return null;
  }
}

/** Même règle que la fiche produit : un filet est indisponible si une de ses pièces l'est */
export function availabilityFor(stock: StockMap | null, slug: string, colourLabel: string, size: string): Availability {
  if (NEVER_SOLD.has(slug)) return "out_of_stock";
  if (!stock) return "unknown";
  const own = stock.get(`${slug}|${colourLabel}|${size}`);
  let qty: number | undefined = own;
  if (qty !== 0 && isBridle(slug)) {
    for (const comp of BRIDLE_COMPONENTS[slug] ?? []) {
      const c = stock.get(`${comp}|${colourLabel}|${size}`);
      if (c === 0) { qty = 0; break; }
      if (c !== undefined && (qty === undefined || c < qty)) qty = c;
    }
  }
  if (qty === undefined) return "unknown";
  return qty > 0 ? "in_stock" : "out_of_stock";
}

/* ── Produits du catalogue (filets, licols, rênes) ── */
const PRODUCT_TITLE: Record<string, string> = {
  signature: "Bridon anatomique Elekka Signature",
  essentiel: "Bridon Elekka Essentiel",
  "licol-1": "Licol en cuir Elekka Horizon",
  "renes-1": "Rênes caoutchouc Elekka à arrêtoirs en cuir",
};

/* Une phrase d'usage par famille : vocabulaire de recherche (filet pour cheval, bridon,
   CSO, équipement équestre) employé naturellement, sans promesse nouvelle. */
const USAGE: Record<string, string> = {
  Bridons: "Un filet pour cheval en cuir pleine fleur, pensé pour le travail quotidien sur le plat comme à l'obstacle (CSO), au club comme en concours. Un équipement équestre de qualité sellerie, vendu en direct par Elekka Equestrian.",
  Licols: "Un licol en cuir pour cheval, pour le pansage, la sortie au paddock et les déplacements en concours. Un équipement équestre de qualité sellerie, vendu en direct par Elekka Equestrian.",
  "Rênes": "Des rênes pour cheval adaptées au travail sur le plat comme à l'obstacle (CSO), compatibles avec les filets Elekka. Vendues en direct par Elekka Equestrian.",
};

function productDescription(p: Product, colour: string, size?: string): string {
  const base = productDescriptions[p.slug] ?? p.longDescription ?? p.description;
  const points = p.highlights.length ? `\n\nPoints clés :\n- ${p.highlights.join("\n- ")}` : "";
  const usage = USAGE[p.category] ? `\n\n${USAGE[p.category]}` : "";
  const variant = `${usage}\n\nVariante : coloris ${colour}${size ? `, taille ${size}` : ""}. ${MATERIAL}. Livraison offerte en France, retours sous ${RETURN_DAYS} jours.`;
  return plain(`${base}${points}${variant}`);
}

function productItems(p: Product, stock: StockMap | null): FeedItem[] {
  const sizes: (Size | undefined)[] = NO_SIZE_SLUGS.has(p.slug) || p.sizes.length === 0 ? [undefined] : p.sizes;
  const colours = p.colours.filter((c) => cleanImages(c.images).length > 0);
  const multi = colours.length * sizes.length > 1;
  const group = `elekka-${p.slug}`;
  const items: FeedItem[] = [];
  for (const c of colours) {
    const imgs = cleanImages(c.images);
    for (const size of sizes) {
      const item_id = [group, c.key, size?.toLowerCase()].filter(Boolean).join("-");
      // Lien qui ouvre la fiche avec ce coloris et cette taille déjà sélectionnés
      const query = multi ? new URLSearchParams({ couleur: c.key, ...(size ? { taille: size } : {}) }).toString() : "";
      const url = `${SITE_URL}/boutique/${p.slug}${query ? `?${query}` : ""}`;
      const baseTitle = PRODUCT_TITLE[p.slug] ?? p.name;
      items.push({
        item_id,
        title: [baseTitle, c.label, size].filter(Boolean).join(" – "),
        description: productDescription(p, c.label, size),
        url,
        brand: BRAND,
        seller_name: FEED_SELLER,
        seller_url: SITE_URL,
        image_url: imgs[0],
        additional_image_urls: imgs.slice(1, 10),
        price: money(p.priceEUR),
        availability: availabilityFor(stock, p.slug, c.label, size ?? ""),
        target_countries: [...FEED_MARKET.targetCountries],
        store_country: FEED_MARKET.storeCountry,
        group_id: group,
        listing_has_variations: multi,
        ...(multi ? { variant_dict: { color: c.label, ...(size ? { size } : {}) } } : {}),
        offer_id: `offer-${item_id}`,
        product_category: CATEGORY[p.category] ?? CATEGORY.Bridons,
        material: MATERIAL,
        color: c.label,
        ...(size ? { size } : {}),
        condition: "new",
        shipping_price: `0.00 ${FEED_MARKET.currency}`,
        accepts_returns: true,
        return_deadline_in_days: RETURN_DAYS,
        return_policy: RETURN_POLICY_URL,
        is_eligible_search: true,
        is_eligible_checkout: false,
        is_ads_eligible: false,
      });
    }
  }
  return items;
}

/* ── Pièces détachées (muserolle, frontal, têtière) ── */
function pieceItems(stock: StockMap | null): FeedItem[] {
  const items: FeedItem[] = [];
  for (const piece of PIECES) {
    for (const model of piece.models) {
      const slug = model.stockSlug ?? `${piece.slug}-${model.key}`;
      const price = model.priceEUR ?? piece.priceEUR;
      const colours = (model.colours ?? piece.colours).filter((c) => (model.images?.[c.key as ColourKey] ?? []).length > 0);
      const sizes = model.sizes ?? piece.sizes;
      const multi = colours.length * sizes.length > 1;
      const group = `elekka-${slug}`;
      // « Muserolle » + « Muserolle Signature » → « Muserolle Signature » (pas de répétition)
      const modelName = model.label.toLowerCase().startsWith(piece.name.toLowerCase()) ? model.label.slice(piece.name.length).trim() : model.label;
      const specs = piece.specs.filter(([k]) => !["Expédition", "Livraison"].includes(k)).map(([k, v]) => `${k} : ${v}`).join(". ");
      for (const c of colours) {
        const imgs = cleanImages(model.images?.[c.key as ColourKey]);
        for (const size of sizes) {
          const item_id = `${group}-${c.key}-${size.toLowerCase()}`;
          items.push({
            item_id,
            title: [`${piece.name} ${modelName} Elekka en cuir pleine fleur`, c.label, size].join(" – "),
            description: plain(`${piece.name} ${modelName} : ${model.desc}. ${piece.description} ${specs}.\n\nPièce détachée de rechange pour filet de cheval Elekka, à commander en ligne comme en sellerie : elle permet de remplacer une pièce usée ou d\'adapter son bridon sans racheter l\'ensemble. Variante : coloris ${c.label}, taille ${size}. Livraison offerte en France, retours sous ${RETURN_DAYS} jours.`),
            url: `${SITE_URL}/boutique/${piece.slug}?${new URLSearchParams({ modele: model.key, couleur: c.key, taille: size })}`,
            brand: BRAND,
            seller_name: FEED_SELLER,
            seller_url: SITE_URL,
            image_url: imgs[0],
            additional_image_urls: imgs.slice(1, 10),
            price: money(price),
            availability: availabilityFor(stock, slug, c.label, size),
            target_countries: [...FEED_MARKET.targetCountries],
            store_country: FEED_MARKET.storeCountry,
            group_id: group,
            listing_has_variations: multi,
            ...(multi ? { variant_dict: { color: c.label, size } } : {}),
            offer_id: `offer-${item_id}`,
            product_category: CATEGORY.Pieces,
            material: MATERIAL,
            color: c.label,
            size,
            condition: "new",
            shipping_price: `0.00 ${FEED_MARKET.currency}`,
            accepts_returns: true,
            return_deadline_in_days: RETURN_DAYS,
            return_policy: RETURN_POLICY_URL,
            is_eligible_search: true,
            is_eligible_checkout: false,
            is_ads_eligible: false,
          });
        }
      }
    }
  }
  return items;
}

/* ── Contrôles avant publication : jamais de fichier vide ou incohérent ── */
export function validateFeed(items: FeedItem[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>(), offers = new Set<string>();
  const groups = new Map<string, Set<string>>();
  const required: (keyof FeedItem)[] = ["item_id", "title", "description", "url", "brand", "seller_name", "image_url", "price", "availability", "target_countries", "store_country"];
  if (items.length === 0) errors.push("Flux vide");
  for (const it of items) {
    for (const f of required) {
      const v = it[f];
      if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) errors.push(`${it.item_id} : champ obligatoire manquant (${f})`);
    }
    if (ids.has(it.item_id)) errors.push(`Identifiant en double : ${it.item_id}`);
    ids.add(it.item_id);
    if (offers.has(it.offer_id)) errors.push(`offer_id en double : ${it.offer_id}`);
    offers.add(it.offer_id);
    if (!/^\d+\.\d{2} [A-Z]{3}$/.test(it.price) || parseFloat(it.price) <= 0) errors.push(`${it.item_id} : prix invalide (${it.price})`);
    if (!/^https:\/\//.test(it.url) || !it.url.startsWith(SITE_URL)) errors.push(`${it.item_id} : URL produit invalide`);
    if (!/^https:\/\/.+\.(png|jpe?g|webp)$/i.test(it.image_url)) errors.push(`${it.item_id} : image principale invalide`);
    if (it.title.length > 150) errors.push(`${it.item_id} : titre trop long`);
    if (it.listing_has_variations) {
      if (it.group_id === it.item_id) errors.push(`${it.item_id} : group_id identique à item_id`);
      const combo = JSON.stringify(it.variant_dict);
      const set = groups.get(it.group_id) ?? new Set();
      if (set.has(combo)) errors.push(`${it.group_id} : combinaison de variante en double ${combo}`);
      set.add(combo); groups.set(it.group_id, set);
    }
  }
  return errors;
}

/** Catalogue complet, prêt à exporter. Lève une erreur si un contrôle échoue. */
export async function buildFeed(): Promise<{ items: FeedItem[]; stockKnown: boolean }> {
  const stock = await loadStock();
  const items = [
    ...products.filter((p) => !p.hidden && !NEVER_SOLD.has(p.slug)).flatMap((p) => productItems(p, stock)),
    ...pieceItems(stock),
  ];
  const errors = validateFeed(items);
  if (errors.length) throw new Error(`Flux OpenAI invalide :\n${errors.join("\n")}`);
  return { items, stockKnown: stock !== null };
}

/* ── Exports ── */
export function toJsonl(items: FeedItem[]): string {
  return items.map((it) => JSON.stringify(it)).join("\n") + "\n";
}

function csvCell(v: unknown, key: keyof FeedItem): string {
  let s: string;
  if (v === undefined || v === null) s = "";
  else if (key === "additional_image_urls") s = (v as string[]).map((u) => u.replace(/,/g, "%2C")).join(",");
  else if (Array.isArray(v) || typeof v === "object") s = JSON.stringify(v);
  else s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(items: FeedItem[]): string {
  const lines = [FEED_COLUMNS.join(",")];
  for (const it of items) lines.push(FEED_COLUMNS.map((k) => csvCell(it[k], k)).join(","));
  return lines.join("\r\n") + "\r\n";
}

