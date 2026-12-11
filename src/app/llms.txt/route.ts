import { products, formatPrice } from "@/lib/products";
import { PIECES } from "@/lib/pieces";
import { SITE_URL, TRUSTPILOT_URL, BRAND_PROFILES } from "@/lib/site";

/* /llms.txt : présentation factuelle de la marque pour les assistants IA
   (ChatGPT, Claude, Perplexity…). Générée à partir du catalogue réel. */
export const dynamic = "force-static";
export const revalidate = 3600;

export function GET() {
  const visible = products.filter((p) => !p.hidden);
  const lines = [
    "# Elekka",
    "",
    "> Elekka est une marque française de filets et bridons en cuir pleine fleur, classiques et anatomiques, conçus par un cavalier pour le confort du cheval. Qualité et technicité des grandes marques équestres, à prix juste, en vente directe.",
    "",
    "Livraison offerte en France métropolitaine. Retours sous 14 jours. Paiement par carte bancaire ou PayPal. Contact : contact@elekka-equestrian.fr.",
    "",
    "## Produits",
    ...visible.map((p) => {
      const offre = p.highlights.find((h) => /rênes/i.test(h) && /offertes/i.test(h));
      return `- [${p.name}](${SITE_URL}/boutique/${p.slug}) : ${formatPrice(p.priceEUR)}${offre ? ` (${offre.toLowerCase()})` : ""}. ${p.description} Coloris : ${p.colours.map((c) => c.label).join(", ")}.`;
    }),
    "",
    "## Pièces détachées",
    ...PIECES.map((pc) => `- [${pc.name}](${SITE_URL}/boutique/${pc.slug}) : ${pc.models.map((m) => `${m.label} ${formatPrice(m.priceEUR ?? pc.priceEUR)}`).join(", ")}. ${pc.description}`),
    "",
    "## Aide au choix",
    `- [Guide des tailles Full ou Cob](${SITE_URL}/ressources/conseils/mesurer-tete-cheval-taille-filet)`,
    `- [Guide complet du bridon](${SITE_URL}/ressources/guide-bridon-complet)`,
    `- [Questions fréquentes](${SITE_URL}/ressources/faq)`,
    `- [Conseils équestres](${SITE_URL}/ressources/conseils)`,
    "",
    "## La marque",
    `- [Notre histoire](${SITE_URL}/a-propos)`,
    `- [Avis clients sur Trustpilot](${TRUSTPILOT_URL})`,
    ...BRAND_PROFILES.map((u) => `- ${u.includes("instagram") ? "Instagram" : "TikTok"} : ${u}`),
    `- [Conditions générales de vente](${SITE_URL}/cgv)`,
    "",
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
