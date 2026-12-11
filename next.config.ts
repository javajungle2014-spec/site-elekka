import type { NextConfig } from "next";

const securityHeaders = [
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
