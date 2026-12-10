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

import { pieceSpecs } from "@/lib/piece-specs";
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
  /** Avis produits vérifiés (reliés à une commande contenant ce produit). 0 = aucun avis ;
      absent si la source d'avis est illisible. Jamais d'avis de la marque (Trustpilot). */
  review_count?: number;
  /** Moyenne sur 5, deux décimales — uniquement si review_count > 0 */
  star_rating?: string;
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
  "accepts_returns", "return_deadline_in_days", "return_policy", "review_count", "star_rating",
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

/* ── Avis produits vérifiés ──
   Même règle que la note affichée sur les fiches (src/lib/product-ratings.ts) : avis publiés,
   reliés à une commande réelle contenant le produit. Clé : slug du panier (group_id sans « elekka- »). */
type ReviewMap = Map<string, { count: number; avg: number }>;

export async function loadProductReviews(): Promise<ReviewMap | null> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    const supabase = createClient(url, key);
    const { data: reviews, error } = await supabase
      .from("reviews").select("rating, order_number").eq("active", true).not("order_number", "is", null);
    if (error || !reviews) return null;
    const map: ReviewMap = new Map();
    if (reviews.length === 0) return map;
    const numbers = [...new Set(reviews.map((r) => String(r.order_number).toUpperCase()))];
    const { data: orders, error: e2 } = await supabase.from("orders").select("order_number, items").in("order_number", numbers);
    if (e2 || !orders) return null;
    const slugsByOrder = new Map<string, Set<string>>();
    for (const o of orders as { order_number: string; items: { slug?: string }[] | null }[]) {
      slugsByOrder.set(String(o.order_number).toUpperCase(), new Set((Array.isArray(o.items) ? o.items : []).map((i) => i.slug).filter((s): s is string => !!s)));
    }
    const sums = new Map<string, { n: number; total: number }>();
    for (const r of reviews) {
      const rating = Number(r.rating);
      if (!(rating >= 1 && rating <= 5)) continue;
      for (const slug of slugsByOrder.get(String(r.order_number).toUpperCase()) ?? []) {
        const s = sums.get(slug) ?? { n: 0, total: 0 };
        s.n += 1; s.total += rating; sums.set(slug, s);
      }
    }
    for (const [slug, s] of sums) map.set(slug, { count: s.n, avg: s.total / s.n });
    return map;
  } catch {
    return null;
  }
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
/* Titres : type de produit + modèle + marque + matière, puis coloris et taille. */
const PRODUCT_TITLE: Record<string, string> = {
  signature: "Bridon anatomique Signature Elekka en cuir pleine fleur",
  essentiel: "Bridon classique Essentiel Elekka en cuir pleine fleur",
  "licol-1": "Licol Horizon Elekka en cuir pleine fleur",
  "renes-1": "Rênes caoutchouc Elekka à arrêtoirs en cuir",
};

/* Catégorie descriptive du flux OpenAI (du général au particulier). Sans rapport avec les
   identifiants numériques Google, gérés uniquement par le flux Google (googleCategoryId). */
const OPENAI_CATEGORY: Record<string, string> = {
  signature: "Sports et loisirs > Équitation > Sellerie > Bridons anatomiques",
  essentiel: "Sports et loisirs > Équitation > Sellerie > Bridons classiques",
  "licol-1": "Sports et loisirs > Équitation > Équipement du cheval > Licols en cuir",
  "renes-1": "Sports et loisirs > Équitation > Sellerie > Rênes",
  muserolle: "Sports et loisirs > Équitation > Sellerie > Pièces détachées > Muserolles",
  frontal: "Sports et loisirs > Équitation > Sellerie > Pièces détachées > Frontaux",
  tetiere: "Sports et loisirs > Équitation > Sellerie > Pièces détachées > Têtières",
};

/** Catégorie Google (taxonomie officielle, identifiant numérique) — flux Google uniquement */
export function googleCategoryId(item: FeedItem): number {
  if (item.group_id === "elekka-licol-1") return TAXONOMY.Licols.id;
  if (item.group_id === "elekka-renes-1") return TAXONOMY["Rênes"].id;
  return TAXONOMY.Bridons.id;
}

/* Textes factuels repris des fiches du site — aucune caractéristique ajoutée. */
const SIZE_GUIDE = "Taille Full : chevaux de selle et de sport standards, généralement à partir d'environ 1,65 m au garrot. Taille Cob : poneys D, petits chevaux ou têtes fines, généralement jusqu'à environ 1,65 m. Les modèles Elekka se règlent sur plusieurs crans.";
const USAGE: Record<string, string> = {
  Bridons: "Un filet pour cheval (bridon) en cuir pleine fleur, pour le travail quotidien sur le plat comme à l'obstacle (CSO), au club comme en concours. Les muserolles, frontaux et têtières Elekka sont aussi vendus à l'unité comme pièces détachées de sellerie, compatibles avec les bridons de la gamme.",
  Licols: "Un licol en cuir pour cheval, pour le pansage, la sortie au paddock et les déplacements en concours. Un équipement équestre sobre qui peut aussi faire un cadeau pour un cavalier ou un propriétaire.",
  "Rênes": "Des rênes caoutchouc pour le travail sur le plat comme à l'obstacle (CSO), compatibles avec les filets Elekka. Un équipement équestre qui peut aussi faire un cadeau pour un cavalier.",
};
const SELLER_LINE = "Vendu en direct par Elekka Equestrian, marque française de sellerie, sur sa boutique officielle. Livraison offerte en France métropolitaine (5 à 7 jours ouvrés), retours sous 14 jours.";

function productDescription(p: Product, colour: string, size?: string): string {
  const base = productDescriptions[p.slug] ?? p.longDescription ?? p.description;
  // Les points « Coloris … » et « Tailles … » sont remplacés par la variante précise de la ligne
  const kept = p.highlights.filter((h) => !/^(coloris|tailles?)\b/i.test(h));
  const points = kept.length ? `\n\nPoints clés :\n- ${kept.join("\n- ")}` : "";
  const usage = USAGE[p.category] ? `\n\n${USAGE[p.category]}` : "";
  const priceFr = `${p.priceEUR.toFixed(2).replace(".", ",").replace(/,00$/, "")} €`;
  const offer = p.category === "Bridons" ? `\n\nPrix : ${priceFr}, rênes caoutchouc offertes avec le filet.` : "";
  const sizeInfo = size && p.category === "Bridons" ? ` ${SIZE_GUIDE}` : "";
  const variant = `\n\nCette référence : coloris ${colour}${size ? `, taille ${size}` : ""}, ${MATERIAL.toLowerCase()}.${sizeInfo}`;
  return plain(`${base}${points}${usage}${offer}${variant}\n\n${SELLER_LINE}`);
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
        product_category: OPENAI_CATEGORY[p.slug] ?? OPENAI_CATEGORY.essentiel,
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
const PIECE_TITLE: Record<string, string> = {
  "muserolle-essentiel": "Muserolle française Essentiel",
  "muserolle-signature": "Muserolle rembourrée Signature",
  "frontal-essentiel": "Frontal droit Essentiel",
  "frontal-signature": "Frontal incurvé Signature",
  "tetiere-essentiel": "Têtière classique Essentiel",
  "tetiere-signature": "Têtière anatomique Signature",
};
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
      const specs = pieceSpecs(piece, model).filter(([k]) => !["Expédition", "Livraison"].includes(k)).map(([k, v]) => `${k} : ${v}`).join(". ");
      for (const c of colours) {
        const imgs = cleanImages(model.images?.[c.key as ColourKey]);
        for (const size of sizes) {
          const item_id = `${group}-${c.key}-${size.toLowerCase()}`;
          items.push({
            item_id,
            title: [`${PIECE_TITLE[slug] ?? `${piece.name} ${modelName}`} Elekka en cuir pleine fleur`, c.label, size].join(" – "),
            description: plain(`${PIECE_TITLE[slug] ?? `${piece.name} ${modelName}`} Elekka : ${model.desc}. ${piece.description} ${specs}.\n\nPièce détachée de sellerie vendue à l\'unité : elle permet de remplacer une pièce usée ou de faire évoluer son filet pour cheval sans racheter le bridon complet.\n\nCette référence : coloris ${c.label}, taille ${size}, ${MATERIAL.toLowerCase()}. ${SIZE_GUIDE}\n\n${SELLER_LINE}`),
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
            product_category: OPENAI_CATEGORY[piece.slug],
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
  const keysByGroup = new Map<string, string>();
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
      const vd = it.variant_dict;
      if (!vd || typeof vd !== "object" || Array.isArray(vd) || Object.keys(vd).length === 0) errors.push(`${it.item_id} : variant_dict manquant ou vide`);
      else {
        for (const [k, v] of Object.entries(vd)) if (typeof k !== "string" || !k || typeof v !== "string" || !v) errors.push(`${it.item_id} : clé ou valeur de variant_dict invalide`);
        if (vd.color !== undefined && vd.color !== it.color) errors.push(`${it.item_id} : variant_dict.color ≠ color`);
        if ((vd.size ?? undefined) !== (it.size ?? undefined)) errors.push(`${it.item_id} : variant_dict.size ≠ size`);
        const keys = Object.keys(vd).sort().join(",");
        const groupKeys = keysByGroup.get(it.group_id);
        if (groupKeys !== undefined && groupKeys !== keys) errors.push(`${it.group_id} : options différentes entre variantes (${groupKeys} / ${keys})`);
        keysByGroup.set(it.group_id, keys);
      }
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
  const [stock, reviews] = await Promise.all([loadStock(), loadProductReviews()]);
  const items = [
    ...products.filter((p) => !p.hidden && !NEVER_SOLD.has(p.slug)).flatMap((p) => productItems(p, stock)),
    ...pieceItems(stock),
  ];
  // Avis mutualisés par produit (même agrégat sur chaque variante, jamais additionné)
  if (reviews) for (const it of items) {
    const r = reviews.get(it.group_id.replace(/^elekka-/, ""));
    it.review_count = r?.count ?? 0;
    if (r && r.count > 0) it.star_rating = r.avg.toFixed(2);
  }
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

