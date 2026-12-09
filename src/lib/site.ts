// Adresse officielle du site — à modifier ici uniquement en cas de changement de domaine.
export const SITE_DOMAIN = "elekka-equestrian.fr";
export const SITE_URL = `https://${SITE_DOMAIN}`;
// Adresse d'expédition des emails (domaine vérifié sur Resend).
export const CONTACT_EMAIL = `contact@${SITE_DOMAIN}`;

// Profils officiels de la marque (réseaux sociaux, etc.).
// Ils sont déclarés à Google pour relier la marque à ses présences en ligne.
// Ajouter ici chaque adresse complète, ex. "https://www.instagram.com/elekka.equestrian".
// Page d'avis Trustpilot de la marque
export const TRUSTPILOT_URL = "https://fr.trustpilot.com/review/elekka-equestrian.fr";

export const BRAND_PROFILES: string[] = [
  "https://www.instagram.com/elekka_equestrian/",
  "https://www.tiktok.com/@elekka_equestrian",
];

// Identité légale (mentions légales, CGV, factures) — minimum légal, sans données personnelles superflues
export const LEGAL = {
  owner: "Lucas Mourier",
  status: "Entrepreneur individuel (EI)",
  tradeName: "Elekka",
  siret: "938 379 104 00012",
  vat: "TVA non applicable, article 293 B du CGI",
};
