/* Test automatique du flux produits ChatGPT.
   Lancement : npx tsx --tsconfig tsconfig.json scripts/test-openai-feed.ts
   (avec les variables d'environnement Supabase pour tester aussi le stock réel)
   Sort avec un code d'erreur au moindre problème. */

import { existsSync, statSync } from "fs";
import { join } from "path";
import { gunzipSync, gzipSync } from "zlib";
import { parquetReadObjects, parquetMetadata } from "hyparquet";
import { buildFeed, toCsv, toJsonl, validateFeed, FEED_COLUMNS, TAXONOMY, TAXONOMY_ID_BY_PATH, type FeedItem } from "../src/lib/openai-feed";
import { toParquet } from "../src/lib/openai-feed-parquet";
import { getServerPrice } from "../src/lib/prices";
import { products } from "../src/lib/products";
import { SITE_URL } from "../src/lib/site";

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
  for (const it of items) check(validIds.has(TAXONOMY_ID_BY_PATH[it.product_category]), `${it.item_id} : catégorie Google inconnue`);
  for (const it of items.filter((i) => i.group_id === "elekka-renes-1")) check(!it.size, `${it.item_id} : les rênes ne doivent pas avoir de taille`);

  // 10. Offre Signature cohérente : 175 €, rênes offertes
  for (const it of items.filter((i) => i.group_id === "elekka-signature")) {
    check(it.price === "175.00 EUR", `${it.item_id} : prix Signature attendu 175.00 EUR`);
    check(/rênes caoutchouc offertes/i.test(it.description) && !/rênes caoutchouc incluses/i.test(it.description), `${it.item_id} : la description doit dire « rênes offertes »`);
  }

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
