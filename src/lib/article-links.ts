/* Maillage interne des ressources : articles liés entre eux, guides d'achat
   liés depuis les fiches produits. Les titres viennent toujours des articles
   eux-mêmes (ressources.ts) : un article masqué ou supprimé disparaît
   automatiquement de tous les liens. */
import { blog, conseils } from "@/lib/ressources";

export type ResourceLink = { href: string; title: string; desc: string };

/** Pages de référence hors articles */
export const GUIDE_BRIDON: ResourceLink = {
  href: "/ressources/guide-bridon-complet",
  title: "Guide complet du bridon : choisir, ajuster, entretenir",
  desc: "Tous nos conseils réunis : modèles, tailles, réglages et entretien du cuir.",
};
export const COMPARATIF: ResourceLink = {
  href: "/ressources/elekka-vs-grandes-marques",
  title: "Elekka face aux grandes marques : le comparatif",
  desc: "Cuir, conception, confort du cheval, prix : ce qui nous rapproche et ce qui nous distingue.",
};

const BY_SLUG = new Map<string, ResourceLink>([
  ...conseils.map((a) => [a.slug, { href: `/ressources/conseils/${a.slug}`, title: a.title, desc: a.description }] as const),
  ...blog.map((a) => [a.slug, { href: `/ressources/blog/${a.slug}`, title: a.title, desc: a.description }] as const),
]);

/** Lien vers un article publié (undefined s'il est masqué ou absent) */
export function articleLink(slug: string): ResourceLink | undefined {
  if (slug === "guide-bridon-complet") return GUIDE_BRIDON;
  if (slug === "elekka-vs-grandes-marques") return COMPARATIF;
  return BY_SLUG.get(slug);
}

export function links(slugs: string[]): ResourceLink[] {
  return slugs.map(articleLink).filter((l): l is ResourceLink => Boolean(l));
}

/* Articles liés, par groupe de sujets */
const RELATED: Record<string, string[]> = {
  // Choisir son filet
  "choisir-filet-bridon":        ["debuter-bridon-filet-cheval", "mesurer-tete-cheval-taille-filet", "filet-anatomique-bienfaits"],
  "debuter-bridon-filet-cheval": ["choisir-filet-bridon", "muserolle-francaise-cheval", "ajuster-filet-bridon-cheval"],
  "filet-anatomique-bienfaits":  ["concevoir-filet-cheval-lucas-fondateur", "bien-etre-cheval-equipement-elekka", "ajuster-filet-bridon-cheval"],
  "collection-2026":             ["choisir-filet-bridon", "filet-anatomique-bienfaits", "elekka-vs-grandes-marques"],
  // Tailles et réglages
  "mesurer-tete-cheval-taille-filet": ["ajuster-filet-bridon-cheval", "choisir-filet-bridon", "guide-bridon-complet"],
  "ajuster-filet-bridon-cheval":      ["mesurer-tete-cheval-taille-filet", "muserolle-francaise-cheval", "bridon-competition-cheval"],
  "muserolle-francaise-cheval":       ["ajuster-filet-bridon-cheval", "debuter-bridon-filet-cheval", "bridon-cross-cheval"],
  "bridon-competition-cheval":        ["bridon-cross-cheval", "ajuster-filet-bridon-cheval", "filet-anatomique-bienfaits"],
  "bridon-cross-cheval":              ["bridon-competition-cheval", "filet-anatomique-bienfaits", "muserolle-francaise-cheval"],
  // Entretien du cuir
  "entretien-cuir-equestre":     ["entretenir-filet-hiver", "patine-cuir-filet-elekka", "cuir-pleine-fleur-difference"],
  "entretenir-filet-hiver":      ["entretien-cuir-equestre", "patine-cuir-filet-elekka", "cuir-pleine-fleur-difference"],
  "patine-cuir-filet-elekka":    ["entretien-cuir-equestre", "cuir-pleine-fleur-difference", "entretenir-filet-hiver"],
  "cuir-pleine-fleur-difference":["patine-cuir-filet-elekka", "entretien-cuir-equestre", "elekka-vs-grandes-marques"],
  // Rênes et licols
  "choisir-renes-equitation":    ["licol-cuir-vs-synthetique", "entretien-cuir-equestre", "choisir-filet-bridon"],
  "licol-cuir-vs-synthetique":   ["choisir-renes-equitation", "cuir-pleine-fleur-difference", "entretien-cuir-equestre"],
  // Marque
  "naissance-elekka":                       ["concevoir-filet-cheval-lucas-fondateur", "bien-etre-cheval-equipement-elekka", "elekka-vs-grandes-marques"],
  "bien-etre-cheval-equipement-elekka":     ["filet-anatomique-bienfaits", "concevoir-filet-cheval-lucas-fondateur", "naissance-elekka"],
  "concevoir-filet-cheval-lucas-fondateur": ["filet-anatomique-bienfaits", "naissance-elekka", "bien-etre-cheval-equipement-elekka"],
  "elekka-grandes-marques-difference":      ["elekka-vs-grandes-marques", "cuir-pleine-fleur-difference", "naissance-elekka"],
  // Parrainage
  "programme-parrainage": ["parrainez-vos-amis", "collection-2026"],
  "parrainez-vos-amis":   ["programme-parrainage", "collection-2026"],
};

/** Articles liés à un article (repli : le guide complet) */
export function relatedFor(slug: string): ResourceLink[] {
  const l = links(RELATED[slug] ?? []);
  return l.length > 0 ? l : [GUIDE_BRIDON];
}

/* Guides d'achat par fiche produit (slug produit ou pièce détachée) */
const PRODUCT_GUIDES: Record<string, string[]> = {
  signature:  ["filet-anatomique-bienfaits", "ajuster-filet-bridon-cheval", "mesurer-tete-cheval-taille-filet", "elekka-vs-grandes-marques"],
  essentiel:  ["debuter-bridon-filet-cheval", "muserolle-francaise-cheval", "mesurer-tete-cheval-taille-filet", "entretien-cuir-equestre"],
  "renes-1":  ["choisir-renes-equitation", "entretien-cuir-equestre", "guide-bridon-complet"],
  "licol-1":  ["licol-cuir-vs-synthetique", "entretien-cuir-equestre", "cuir-pleine-fleur-difference"],
  muserolle:  ["muserolle-francaise-cheval", "ajuster-filet-bridon-cheval", "mesurer-tete-cheval-taille-filet"],
  frontal:    ["mesurer-tete-cheval-taille-filet", "ajuster-filet-bridon-cheval", "guide-bridon-complet"],
  tetiere:    ["filet-anatomique-bienfaits", "ajuster-filet-bridon-cheval", "mesurer-tete-cheval-taille-filet"],
};

export function guidesForProduct(slug: string): ResourceLink[] {
  return links(PRODUCT_GUIDES[slug] ?? ["guide-bridon-complet", "entretien-cuir-equestre"]);
}

/** Tous les slugs référencés (contrôle de cohérence dans les tests) */
export const REFERENCED_SLUGS = [
  ...new Set([...Object.keys(RELATED), ...Object.values(RELATED).flat(), ...Object.values(PRODUCT_GUIDES).flat()]),
];
