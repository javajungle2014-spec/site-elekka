import type { MetadataRoute } from "next";
import { products } from "@/lib/products";
import { blog, conseils } from "@/lib/ressources";
import { SITE_URL } from "@/lib/site";

const BASE = SITE_URL;

/* À mettre à jour à chaque modification du contenu de ces pages */
const GUIDE_UPDATED = "2026-12-10";
const COMPARATIF_UPDATED = "2026-12-10";

export default function sitemap(): MetadataRoute.Sitemap {
  // lastmod : seulement quand la date est connue et réelle. Les pages
  // catalogue (prix et stock vivants) n'en ont pas, plutôt qu'une date
  // fictive qui changerait à chaque mise en ligne.
  const lastArticleUpdate = [...conseils, ...blog].map((a) => a.updated ?? a.date).sort().at(-1)!;
  const lastConseil = conseils.map((a) => a.updated ?? a.date).sort().at(-1)!;
  const lastBlog = blog.map((a) => a.updated ?? a.date).sort().at(-1)!;

  const productUrls = products.filter((p) => !p.hidden).map((p) => ({
    url: `${BASE}/boutique/${p.slug}`,
    changeFrequency: "monthly" as const,
    priority: 0.8,
  }));

  const articleUrls = [
    ...conseils.map((a) => ({ a, path: `/ressources/conseils/${a.slug}`, priority: 0.7 })),
    ...blog.map((a) => ({ a, path: `/ressources/blog/${a.slug}`, priority: 0.6 })),
  ].map(({ a, path, priority }) => ({
    url: `${BASE}${path}`,
    lastModified: new Date(a.updated ?? a.date),
    changeFrequency: "yearly" as const,
    priority,
  }));

  return [
    { url: BASE,                              changeFrequency: "weekly",  priority: 1.0 },
    { url: `${BASE}/boutique`,                changeFrequency: "weekly",  priority: 0.9 },
    { url: `${BASE}/boutique/tetiere`,        changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/boutique/muserolle`,      changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/boutique/frontal`,        changeFrequency: "monthly", priority: 0.7 },
    ...productUrls,
    { url: `${BASE}/a-propos`,                changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/ressources`,              lastModified: new Date(lastArticleUpdate), changeFrequency: "weekly",  priority: 0.6 },
    { url: `${BASE}/ressources/blog`,         lastModified: new Date(lastBlog), changeFrequency: "weekly",  priority: 0.6 },
    { url: `${BASE}/ressources/conseils`,     lastModified: new Date(lastConseil), changeFrequency: "weekly",  priority: 0.6 },
    { url: `${BASE}/ressources/guide-bridon-complet`,      lastModified: new Date(GUIDE_UPDATED), changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/ressources/elekka-vs-grandes-marques`, lastModified: new Date(COMPARATIF_UPDATED), changeFrequency: "monthly", priority: 0.7 },
    ...articleUrls,
    { url: `${BASE}/ressources/faq`,          changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE}/confidentialite`,         changeFrequency: "yearly",  priority: 0.3 },
  ];
}
