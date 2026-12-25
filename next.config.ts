import type { NextConfig } from "next";

// ── Politique de sécurité du contenu ──
// Appliquée : les règles sans effet sur le site (pas de module externe, pas de page
// Elekka affichée dans un autre site, pas de détournement des liens relatifs).
const cspEnforced = "object-src 'none'; base-uri 'self'; frame-ancestors 'self'";

// En observation : la liste complète des sources autorisées. Rien n'est bloqué, le
// navigateur signale seulement les écarts dans sa console. À appliquer après un vrai
// paiement par carte et par PayPal sans aucun signalement.
const supabaseOrigin = (() => {
  try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin; } catch { return ""; }
})();
const paypal = "https://*.paypal.com https://*.paypalobjects.com";
const isDev = process.env.NODE_ENV === "development";
const cspObserved = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} ${paypal}${isDev ? " https://va.vercel-scripts.com" : ""}`,
  `style-src 'self' 'unsafe-inline' ${paypal}`,
  `img-src 'self' data: blob: ${paypal}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabaseOrigin} ${supabaseOrigin.replace(/^http/, "ws")} ${paypal}${isDev ? " ws://localhost:*" : ""}`,
  `frame-src 'self' ${paypal}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  `form-action 'self' ${paypal}`,
  "object-src 'none'",
  "base-uri 'self'",
].map((d) => d.replace(/\s+/g, " ").trim()).join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: cspEnforced },
  { key: "Content-Security-Policy-Report-Only", value: cspObserved },
  { key: "X-DNS-Prefetch-Control",  value: "on" },
  { key: "X-Frame-Options",         value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options",  value: "nosniff" },
  { key: "Referrer-Policy",         value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy",      value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["stripe", "resend"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "picsum.photos" },
      { protocol: "https", hostname: "*.googleusercontent.com" },
      { protocol: "https", hostname: "*.gravatar.com" },
    ],
  },
  async redirects() {
    return [
      // Adresse imprimée dans le QR code. Redirection temporaire (307) pour pouvoir
      // changer la destination plus tard sans réimprimer les supports.
      {
        source: "/qr",
        destination: "/?utm_source=qrcode&utm_medium=print&utm_campaign=imprimeur",
        permanent: false,
      },
      // La FAQ a une seule adresse officielle, dans la rubrique Ressources.
      { source: "/faq", destination: "/ressources/faq", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
