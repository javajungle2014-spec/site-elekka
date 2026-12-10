/* Test automatique du flux produits ChatGPT.
   Lancement : npx tsx --tsconfig tsconfig.json scripts/test-openai-feed.ts
   (avec les variables d'environnement Supabase pour tester aussi le stock réel)
   Sort avec un code d'erreur au moindre problème. */

import { existsSync, statSync } from "fs";
import { join } from "path";
import { gunzipSync, gzipSync } from "zlib";
import { parquetReadObjects, parquetMetadata } from "hyparquet";
import { buildFeed, toCsv, toJsonl, validateFeed, FEED_COLUMNS, TAXONOMY, googleCategoryId, type FeedItem } from "../src/lib/openai-feed";
import { toParquet } from "../src/lib/openai-feed-parquet";
import { getServerPrice } from "../src/lib/prices";
import { products } from "../src/lib/products";
import { SITE_URL } from "../src/lib/site";
import { PIECES } from "../src/lib/pieces";

const failures: string[] = [];
const check = (ok: boolean, msg: string) => { if (!ok) failures.push(msg); };

async function main() {
  const a = await buildFeed();
  const b = await buildFeed();
  const items = a.items;

  // 1. Contrôles de structure (les mêmes que ceux appliqués avant chaque publication)
  validateFeed(items).forEach((e) => failures.push(e));

  // 2. Identifiants stables entre deux générations
  check(JSON.stringify(a.items.map((i) => i.item_id)) === JSON.stringify(b.items.map((i) => i.item_id)), "Identifiants instables entre deux générations");

  // 3. Prix identiques à ceux encaissés par le serveur de paiement
  for (const it of items) {
    const cartSlug = it.group_id.replace(/^elekka-/, "");
    const server = getServerPrice(cartSlug);
    check(server !== null, `${it.item_id} : produit inconnu du serveur de paiement (${cartSlug})`);
    if (server !== null) check(it.price === `${server.toFixed(2)} EUR`, `${it.item_id} : prix ${it.price} ≠ prix serveur ${server}`);
  }

  // 4. Aucun produit masqué ou en développement
  const hidden = new Set(products.filter((p) => p.hidden).map((p) => p.slug));
  for (const it of items) check(!hidden.has(it.group_id.replace(/^elekka-/, "")), `${it.item_id} : produit masqué présent`);

  // 5. Photos : fichiers réellement présents dans le site, couleur cohérente avec la variante
  for (const it of items) {
    for (const url of [it.image_url, ...it.additional_image_urls]) {
      const file = join(process.cwd(), "public", url.replace(SITE_URL, ""));
      check(existsSync(file) && statSync(file).size > 10_000, `${it.item_id} : image absente ou trop petite ${url}`);
    }
    const colourSlug = it.color.toLowerCase().replace(/\s+/g, "-");
    check(it.image_url.includes(colourSlug), `${it.item_id} : la photo principale ne correspond pas au coloris ${it.color}`);
  }

  // 6. Signature Havana Brown : photo officielle du cheval blanc
  const sigHB = items.filter((i) => i.group_id === "elekka-signature" && i.color === "Havana Brown");
  check(sigHB.length === 2, "Signature Havana Brown : 2 variantes attendues (Full, Cob)");
  for (const it of sigHB) check(it.image_url.endsWith("/feed-images/signature/signature-havana-brown-cheval-01.jpg"), `${it.item_id} : photo principale inattendue`);

  // 7. Aucune donnée sensible
  const all = toJsonl(items);
  for (const forbidden of ["sk_live", "sk_test", "service_role", "SUPABASE", "@gmail.com", "supplier", "fournisseur", "marge"]) {
    check(!all.includes(forbidden), `Donnée sensible détectée : ${forbidden}`);
  }

  // 8. Exports relisibles et cohérents
  const lines = all.trim().split("\n");
  check(lines.length === items.length, "JSONL : nombre de lignes incorrect");
  lines.forEach((l, i) => { try { JSON.parse(l); } catch { failures.push(`JSONL : ligne ${i + 1} invalide`); } });
  check(gunzipSync(gzipSync(Buffer.from(all))).toString() === all, "JSONL.GZ : compression incohérente");
  const csv = toCsv(items);
  check(csv.split("\r\n").filter(Boolean).length === items.length + 1, "CSV : nombre de lignes incorrect");
  check(csv.split("\r\n")[0] === FEED_COLUMNS.join(","), "CSV : en-tête incorrect");
  const parquetRows = (await parquetReadObjects({ file: toParquet(items) })) as Record<string, unknown>[];
  check(parquetRows.length === items.length, "Parquet : nombre de lignes incorrect");
  const p0 = parquetRows[0], i0 = items[0] as FeedItem;
  check(p0.item_id === i0.item_id && p0.price === i0.price, "Parquet : contenu différent du JSONL");
  check(Array.isArray(p0.target_countries) && (p0.target_countries as string[])[0] === "FR", "Parquet : target_countries n'est pas une liste");
  check(p0.is_eligible_search === true && p0.is_eligible_checkout === false, "Parquet : booléens incorrects");
  // Parquet = JSONL, champ par champ et ligne par ligne
  parquetRows.forEach((row, n) => {
    const it = items[n] as Record<string, unknown>;
    for (const k of FEED_COLUMNS) {
      let got = row[k] ?? null;
      if (k === "variant_dict" && typeof got === "string") got = JSON.parse(got);
      check(JSON.stringify(got) === JSON.stringify(it[k] ?? null), `Parquet ≠ JSONL : ${it.item_id} / ${k}`);
    }
    check(Array.isArray(row.additional_image_urls) && Array.isArray(row.target_countries), `Parquet : ${it.item_id} listes non natives`);
  });

  // Régression du 10/12/2026 (« Valeur non valide pour variant_dict ») : variant_dict doit rester
  // un texte JSON (BYTE_ARRAY + JSON) — jamais un MAP/STRUCT natif — et ne jamais être doublement encodé.
  {
    const buf = toParquet(items);
    const vd = parquetMetadata(buf).schema.filter((e) => e.name === "variant_dict");
    check(vd.length === 1 && vd[0].type === "BYTE_ARRAY" && vd[0].converted_type === "JSON" && !vd[0].num_children, "Parquet : variant_dict n'est plus encodé en texte JSON (régression du 10/12)");
    const raw = (await parquetReadObjects({ file: buf, columns: ["variant_dict"], utf8: true })) as { variant_dict: unknown }[];
    raw.forEach((r, n) => {
      const v = r.variant_dict;
      if (items[n].listing_has_variations) {
        const obj = typeof v === "string" ? JSON.parse(v) : v;
        check(obj && typeof obj === "object" && !Array.isArray(obj), `Parquet : ${items[n].item_id} variant_dict n'est pas un objet`);
        check(typeof obj !== "string", `Parquet : ${items[n].item_id} variant_dict doublement encodé`);
      } else check(v === null || v === undefined, `Parquet : ${items[n].item_id} variant_dict présent sans variante`);
    });
  }

  // 11. Chaque copie JPEG du flux correspond à une photo du site, en mêmes dimensions
  for (const url of new Set(items.flatMap((i) => [i.image_url, ...i.additional_image_urls]))) {
    const rel = url.replace(SITE_URL, "");
    check(rel.startsWith("/feed-images/") && rel.endsWith(".jpg"), `Image de flux non optimisée : ${rel}`);
    const original = ["png", "jpg", "jpeg", "webp"].map((e) => rel.replace("/feed-images/", "/products/").replace(/\.jpg$/, `.${e}`)).find((r) => existsSync(join(process.cwd(), "public", r)));
    check(!!original, `Image de flux sans photo d'origine : ${rel}`);
    if (original) check(statSync(join(process.cwd(), "public", rel)).mtimeMs >= statSync(join(process.cwd(), "public", original)).mtimeMs, `Copie JPEG périmée (relancer scripts/build-feed-images.py) : ${rel}`);
  }

  // 12. Vendeur, titres, liens présélectionnés
  for (const it of items) {
    check(it.seller_name === "Elekka Equestrian", `${it.item_id} : vendeur ≠ Elekka Equestrian`);
    check(!/\b(\p{L}+) \1\b/iu.test(it.title), `${it.item_id} : mot répété dans le titre « ${it.title} »`);
    const q = new URL(it.url).searchParams;
    if (it.listing_has_variations) {
      const colourKey = it.color.toLowerCase().replace(/\s+/g, "-");
      check(q.get("couleur") === colourKey, `${it.item_id} : le lien ne présélectionne pas le coloris`);
      if (it.size) check(q.get("taille") === it.size, `${it.item_id} : le lien ne présélectionne pas la taille`);
    }
  }

  // 9. Google : catégorie valide (taxonomie officielle), rênes sans taille
  const validIds = new Set(Object.values(TAXONOMY).map((t) => t.id));
  for (const it of items) check(validIds.has(googleCategoryId(it)), `${it.item_id} : catégorie Google inconnue`);
  for (const it of items) check(/^Sports et loisirs > Équitation > /.test(it.product_category) && !/\d/.test(it.product_category), `${it.item_id} : catégorie OpenAI non descriptive`);
  for (const it of items.filter((i) => i.group_id === "elekka-renes-1")) check(!it.size, `${it.item_id} : les rênes ne doivent pas avoir de taille`);

  // 10. Offre Signature cohérente : 175 €, rênes offertes
  for (const it of items.filter((i) => i.group_id === "elekka-signature")) {
    check(it.price === "175.00 EUR", `${it.item_id} : prix Signature attendu 175.00 EUR`);
    check(/rênes caoutchouc offertes/i.test(it.description) && !/rênes caoutchouc incluses/i.test(it.description), `${it.item_id} : la description doit dire « rênes offertes »`);
  }

  // 13. Schéma Stable OpenAI : uniquement des champs documentés, types attendus
  const STABLE_FIELDS = new Set(["item_id","title","description","url","brand","seller_name","image_url","availability","price","is_eligible_search","group_id","listing_has_variations","variant_dict","offer_id","gtin","mpn","condition","product_category","material","color","size","gender","age_group","dimensions","length","width","height","dimensions_unit","weight","item_weight_unit","additional_image_urls","sale_price","seller_url","shipping_price","shipping","accepts_returns","return_deadline_in_days","return_policy","review_count","star_rating","marketplace_seller","size_system","store_review_count","store_star_rating","accepts_exchanges","is_digital","target_countries","store_country","is_ads_eligible","ads_metadata","is_eligible_checkout","seller_privacy_policy","seller_tos"]);
  const REQUIRED = ["item_id","title","description","url","brand","seller_name","image_url","availability","price","target_countries","store_country"] as const;
  const NOT_ENABLED = ["shipping","marketplace_seller","size_system","store_review_count","store_star_rating","accepts_exchanges","is_digital","ads_metadata","gtin","mpn","sale_price","gender","age_group","dimensions","weight"];
  for (const it of items) {
    const rec = it as Record<string, unknown>;
    for (const k of Object.keys(rec)) check(STABLE_FIELDS.has(k), `${it.item_id} : champ non documenté « ${k} »`);
    for (const k of NOT_ENABLED) check(!(k in rec), `${it.item_id} : champ « ${k} » envoyé sans donnée réelle ni activation`);
    for (const k of REQUIRED) {
      const v = rec[k];
      check(v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0), `${it.item_id} : champ obligatoire vide (${k})`);
    }
    for (const k of ["item_id","title","description","url","brand","seller_name","image_url","price","store_country","group_id","offer_id","product_category","material","color","condition","shipping_price","return_policy","seller_url"])
      check(typeof rec[k] === "string", `${it.item_id} : ${k} doit être une chaîne`);
    for (const k of ["listing_has_variations","accepts_returns","is_eligible_search","is_eligible_checkout","is_ads_eligible"]) check(typeof rec[k] === "boolean", `${it.item_id} : ${k} doit être un booléen`);
    check(Number.isInteger(it.return_deadline_in_days) && it.return_deadline_in_days > 0, `${it.item_id} : délai de retour invalide`);
    check(["in_stock","out_of_stock","pre_order","backorder","unknown"].includes(it.availability), `${it.item_id} : disponibilité invalide`);
    check(/^\d+\.\d{2} EUR$/.test(it.price) && /^\d+\.\d{2} EUR$/.test(it.shipping_price) && it.shipping_price === "0.00 EUR", `${it.item_id} : prix ou livraison mal formés`);
    check(JSON.stringify(it.target_countries) === '["FR"]' && it.store_country === "FR", `${it.item_id} : marché modifié`);
    check(it.is_eligible_search === true && it.is_eligible_checkout === false && it.is_ads_eligible === false, `${it.item_id} : drapeaux OpenAI modifiés`);
    check(it.accepts_returns === true && it.return_deadline_in_days === 14 && it.return_policy === `${SITE_URL}/cgv`, `${it.item_id} : conditions de retour`);
    check(it.seller_url === SITE_URL && it.brand === "Elekka" && it.condition === "new", `${it.item_id} : vendeur / marque / état`);
    check(it.title.length <= 150 && it.description.length <= 5000, `${it.item_id} : titre ou description trop long`);
    check(!/[€]/.test(it.price) && !/\*\*|<[a-z]/i.test(it.description), `${it.item_id} : symbole € ou mise en forme dans un champ technique`);
    check(!it.url.match(/\.(png|jpe?g|webp)(\?|$)/i), `${it.item_id} : url pointe vers une image`);
    check(!it.additional_image_urls.includes(it.image_url) && new Set(it.additional_image_urls).size === it.additional_image_urls.length, `${it.item_id} : photos en double`);
    const colourSlug = it.color.toLowerCase().replace(/\s+/g, "-");
    for (const u of it.additional_image_urls) check(u.includes(colourSlug), `${it.item_id} : photo d'un autre coloris ${u}`);
    // Avis : jamais de note sans avis, jamais d'avis de marque
    if (it.review_count !== undefined) check(Number.isInteger(it.review_count) && it.review_count >= 0, `${it.item_id} : review_count invalide`);
    check(it.star_rating === undefined || ((it.review_count ?? 0) > 0 && /^\d\.\d{2}$/.test(it.star_rating) && Number(it.star_rating) <= 5), `${it.item_id} : star_rating sans avis ou mal formé`);
    // Pas de variante = pas de variant_dict
    if (!it.listing_has_variations) check(it.variant_dict === undefined, `${it.item_id} : variant_dict sans variantes`);
  }
  // Groupes : même ensemble de clés, combinaisons uniques, group_id ≠ item_id
  const byGroup = new Map<string, FeedItem[]>();
  for (const it of items) byGroup.set(it.group_id, [...(byGroup.get(it.group_id) ?? []), it]);
  for (const [g, list] of byGroup) {
    check(list.every((i) => i.listing_has_variations === (list.length > 1)), `${g} : listing_has_variations incohérent`);
    check(new Set(list.map((i) => Object.keys(i.variant_dict ?? {}).sort().join(","))).size === 1, `${g} : options différentes dans le groupe`);
    check(new Set(list.map((i) => i.review_count)).size === 1 && new Set(list.map((i) => i.star_rating)).size === 1, `${g} : avis différents entre variantes`);
  }
  // Cas particuliers demandés
  const sig = items.filter((i) => i.group_id === "elekka-signature");
  check(["Havana Brown|Full","Havana Brown|Cob","Noir|Full","Noir|Cob"].every((c) => sig.some((i) => `${i.color}|${i.size}` === c)), "Signature : une des 4 combinaisons manque");
  for (const i of sig.filter((x) => x.color === "Noir")) check(i.image_url.includes("signature-noir"), `${i.item_id} : photo principale non noire`);
  check(items.some((i) => !i.listing_has_variations), "Aucun produit sans variante testé");
  check(items.some((i) => i.availability === "out_of_stock"), "Aucune référence en rupture testée");
  // Intégration automatique : une variante du catalogue est dans le flux SI ET SEULEMENT SI
  // son coloris a une photo officielle (jamais la photo d'un autre coloris).
  const expected = new Set<string>();
  for (const p of products.filter((p) => !p.hidden && !["enrenement-1", "enrenement-2", "renes-2"].includes(p.slug)))
    for (const c of p.colours) if (c.images.some((i) => !i.includes("|"))) expected.add(`elekka-${p.slug}|${c.label}`);
  for (const piece of PIECES) for (const m of piece.models)
    for (const c of m.colours ?? piece.colours) if ((m.images?.[c.key] ?? []).length > 0) expected.add(`elekka-${m.stockSlug}|${c.label}`);
  const present = new Set(items.map((i) => `${i.group_id}|${i.color}`));
  for (const e of expected) check(present.has(e), `Variante avec photo absente du flux : ${e}`);
  for (const e of present) check(expected.has(e), `Variante sans photo officielle dans le flux : ${e}`);
  // Tailles réellement commercialisées
  check(items.filter((i) => i.group_id === "elekka-licol-1").every((i) => i.size === "Full"), "Licol Horizon : taille autre que Full");
  check(items.filter((i) => i.group_id === "elekka-frontal-essentiel").every((i) => i.size === "Full"), "Frontal Essentiel : taille autre que Full");
  // Bouclerie Signature : jamais présentée comme uniquement en inox
  for (const i of items.filter((x) => /signature/.test(x.group_id))) check(/laiton/i.test(i.description) && !/Inox poli/.test(i.description), `${i.item_id} : bouclerie Signature incomplète`);

  // 14. JSONL : une ligne = un objet complet, UTF-8 sans BOM, aucun double encodage
  const jsonlText = toJsonl(items);
  check(!jsonlText.startsWith("﻿") && !jsonlText.trimStart().startsWith("["), "JSONL : BOM ou tableau englobant");
  jsonlText.trim().split("\n").forEach((line, n) => {
    const o = JSON.parse(line);
    check(o && typeof o === "object" && !Array.isArray(o), `JSONL ligne ${n + 1} : pas un objet`);
    check(o.variant_dict === undefined || (typeof o.variant_dict === "object" && !Array.isArray(o.variant_dict)), `JSONL ligne ${n + 1} : variant_dict n'est pas un objet JSON`);
    check(Array.isArray(o.additional_image_urls) && Array.isArray(o.target_countries), `JSONL ligne ${n + 1} : tableaux mal formés`);
  });

  // 15. CSV relu par un vrai parseur, puis normalisé et comparé au JSONL
  const csvRows = parseCsv(toCsv(items));
  const header = csvRows.shift()!;
  check(!toCsv(items).startsWith("﻿"), "CSV : BOM");
  csvRows.forEach((cells, n) => {
    const it = items[n] as Record<string, unknown>;
    check(cells.length === header.length, `CSV ligne ${n + 2} : nombre de cellules`);
    header.forEach((k, c) => {
      const raw = cells[c];
      const want = it[k];
      let got: unknown = raw === "" ? undefined : raw;
      if (k === "additional_image_urls") got = raw ? raw.split(",") : [];
      else if (k === "target_countries" || k === "variant_dict") got = raw ? JSON.parse(raw) : undefined;
      else if (typeof want === "boolean") { check(raw === "true" || raw === "false", `CSV ${it.item_id} : booléen ${k} = ${raw}`); got = raw === "true"; }
      else if (typeof want === "number") got = Number(raw);
      check(JSON.stringify(got) === JSON.stringify(want), `CSV ≠ JSONL : ${it.item_id} / ${k}`);
    });
  });

  // 16. Jeux de test locaux (distincts du flux réel) : la validation doit refuser les structures fautives
  const base = items.find((i) => i.listing_has_variations)!;
  const bad = (patch: Record<string, unknown>) => validateFeed([{ ...base, ...patch } as FeedItem, { ...base, item_id: base.item_id + "-x", offer_id: base.offer_id + "-x", variant_dict: { ...base.variant_dict, color: "Autre" }, color: "Autre" } as FeedItem]);
  check(bad({ variant_dict: [["color", base.color]] }).length > 0, "Régression : tableau de paires accepté pour variant_dict");
  check(bad({ variant_dict: JSON.stringify(base.variant_dict) }).length > 0, "Régression : variant_dict doublement encodé accepté");
  check(bad({ variant_dict: {} }).length > 0, "Régression : variant_dict vide accepté pour une variante");
  check(bad({ variant_dict: { ...base.variant_dict, color: "" } }).length > 0, "Régression : valeur vide acceptée");
  check(bad({ variant_dict: { ...base.variant_dict, color: "Noir" } }).length > 0, "Régression : variant_dict ≠ color accepté");
  check(bad({ variant_dict: { colour: base.color } }).length > 0, "Régression : clés différentes dans un groupe acceptées");
  check(bad({ group_id: base.item_id }).length > 0, "Régression : group_id = item_id accepté");
  check(bad({ price: "175,00 €" }).length > 0, "Régression : prix mal formé accepté");
  check(validateFeed([]).length > 0, "Régression : flux vide accepté");

  // Résumé
  const groups = new Set(items.map((i) => i.group_id));
  const byAvail = items.reduce<Record<string, number>>((acc, i) => ({ ...acc, [i.availability]: (acc[i.availability] ?? 0) + 1 }), {});
  console.log(`Produits (groupes) : ${groups.size} · Variantes : ${items.length} · Stock : ${a.stockKnown ? "réel" : "inconnu"}`);
  console.log("Disponibilités :", byAvail);
  for (const g of groups) {
    const v = items.filter((i) => i.group_id === g);
    console.log(`  ${g.padEnd(28)} ${String(v.length).padStart(2)} variante(s) · ${v[0].price} · ${v.map((x) => x.availability).join(", ")}`);
  }
  if (failures.length) {
    console.error(`\n❌ ${failures.length} problème(s) :\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\n✅ Tous les contrôles sont passés.");
}

main().catch((e) => { console.error("❌", e instanceof Error ? e.message : e); process.exit(1); });

/** Lecteur CSV minimal conforme RFC 4180 (guillemets doublés, retours à la ligne entre guillemets) */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\r" && text[i + 1] === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; i++; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
