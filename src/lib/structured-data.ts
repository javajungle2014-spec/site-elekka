import type { Product } from "./products";
import { SITE_URL, BRAND_PROFILES, TRUSTPILOT_URL } from "@/lib/site";

const BASE = SITE_URL;

export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${BASE}/#organization`,
    name: "Elekka",
    alternateName: ["Elekka Equestrian", "Elekka Sellier"],
    url: BASE,
    logo: {
      "@type": "ImageObject",
      url: `${BASE}/brand/ek-monogram.png`,
      width: 860,
      height: 860,
    },
    image: `${BASE}/brand/elekka-wordmark.jpg`,
    slogan: "Pensé pour le cheval. Conçu pour vous.",
    description:
      "Elekka est une marque française de filets et bridons en cuir pleine fleur, classiques et anatomiques, conçus par un cavalier pour le confort du cheval. Qualité et technicité des grandes marques équestres, à prix juste.",
    founder: {
      "@type": "Person",
      name: "Lucas Mourier",
      jobTitle: "Fondateur",
    },
    knowsAbout: ["Filet de bridon", "Filet anatomique", "Sellerie en cuir", "Équitation", "Bien-être du cheval"],
    areaServed: { "@type": "Country", name: "France" },
    email: "elekka.sellier@gmail.com",
    contactPoint: {
      "@type": "ContactPoint",
      email: "elekka.sellier@gmail.com",
      contactType: "customer service",
      availableLanguage: "French",
    },
    sameAs: [...BRAND_PROFILES, TRUSTPILOT_URL],
  };
}

export function websiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Elekka",
    url: BASE,
    description: "Bridons en cuir pleine fleur conçus par des cavaliers. Qualité des grandes marques équestres, prix juste. Livraison offerte.",
    inLanguage: "fr-FR",
    publisher: { "@id": `${BASE}/#organization` },
  };
}

/** Disponibilité d'une variante (même calcul que les flux marchands) */
export type VariantAvailability = (colourLabel: string, size?: string) => "in_stock" | "out_of_stock" | "pre_order" | "backorder" | "unknown";

const SCHEMA_AVAILABILITY: Record<string, string> = {
  in_stock: "https://schema.org/InStock",
  out_of_stock: "https://schema.org/OutOfStock",
  pre_order: "https://schema.org/PreOrder",
  backorder: "https://schema.org/BackOrder",
};

export function productSchema(product: Product, availabilityOf?: VariantAvailability, rating?: { avg: number; count: number } | null) {
  const offerFor = (url: string, colourLabel?: string, size?: string) => {
    const a = availabilityOf && colourLabel ? SCHEMA_AVAILABILITY[availabilityOf(colourLabel, size)] : undefined;
    return {
      "@type": "Offer",
      price: product.priceEUR.toFixed(2),
      priceCurrency: "EUR",
      ...(a ? { availability: a } : {}),
      itemCondition: "https://schema.org/NewCondition",
      url,
      seller: {
        "@type": "Organization",
        name: "Elekka",
      },
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingRate: {
          "@type": "MonetaryAmount",
          value: 0,
          currency: "EUR",
        },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          businessDays: {
            "@type": "OpeningHoursSpecification",
            dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
          },
          cutOffTime: "16:00:00+01:00",
          handlingTime: {
            "@type": "QuantitativeValue",
            minValue: 1,
            maxValue: 2,
            unitCode: "DAY",
          },
          transitTime: {
            "@type": "QuantitativeValue",
            minValue: 4,
            maxValue: 5,
            unitCode: "DAY",
          },
        },
        doesNotShip: false,
        shippingDestination: {
          "@type": "DefinedRegion",
          addressCountry: "FR",
        },
      },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "FR",
        returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: 14,
        returnMethod: "https://schema.org/ReturnByMail",
        returnFees: "https://schema.org/ReturnFeesCustomerResponsibility",
      },
    };
  };

  const firstImage = (c?: Product["colours"][number]) => {
    const main = c?.images?.find(img => !img.includes("|"));
    return main ? `${BASE}${main}` : undefined;
  };
  const defaultColour = product.colours.find(c => c.key === product.defaultColour) ?? product.colours[0];
  const baseUrl = `${BASE}/boutique/${product.slug}`;
  const common = {
    "@context": "https://schema.org",
    name: product.name,
    description: product.longDescription || product.description,
    brand: { "@type": "Brand", name: "Elekka" },
    material: "Cuir pleine fleur",
    url: baseUrl,
    image: firstImage(defaultColour),
    // Note moyenne : seulement à partir d'avis vérifiés rattachés à ce produit (et affichée sur la page)
    ...(rating && rating.count > 0 ? {
      aggregateRating: { "@type": "AggregateRating", ratingValue: rating.avg, reviewCount: rating.count, bestRating: 5, worstRating: 1 },
    } : {}),
  };

  // Un seul coloris et une seule taille : fiche produit simple
  // Les rênes n'ont pas de taille (Full/Cob ne concerne que les filets et licols)
  const sizes = product.category !== "Rênes" && product.sizes.length > 0 ? product.sizes : [undefined];
  if (product.colours.length <= 1 && sizes.length <= 1) {
    return {
      ...common, "@type": "Product", sku: [`elekka-${product.slug}`, defaultColour?.key, sizes[0]?.toLowerCase()].filter(Boolean).join("-"),
      color: defaultColour?.label, size: sizes[0], offers: offerFor(baseUrl, defaultColour?.label, sizes[0]),
    };
  }

  // Plusieurs coloris ou tailles : groupe de variantes (recommandé par Google)
  return {
    ...common,
    "@type": "ProductGroup",
    productGroupID: product.slug,
    variesBy: [
      ...(product.colours.length > 1 ? ["https://schema.org/color"] : []),
      ...(sizes.length > 1 ? ["https://schema.org/size"] : []),
    ],
    hasVariant: product.colours.flatMap(c => sizes.map(size => {
      const url = c.key === product.defaultColour ? baseUrl : `${baseUrl}?couleur=${c.key}`;
      return {
        "@type": "Product",
        name: `${product.name} — ${c.label}${size ? ` — ${size}` : ""}`,
        // Même identifiant que dans les flux Google et ChatGPT
        sku: `elekka-${product.slug}-${c.key}${size ? `-${size.toLowerCase()}` : ""}`,
        color: c.label,
        ...(size ? { size } : {}),
        ...(firstImage(c) ? { image: firstImage(c) } : {}),
        offers: offerFor(url, c.label, size),
      };
    })),
  };
}

export function breadcrumbSchema(items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function faqSchema(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
}

export function articleSchema(article: {
  title: string;
  description: string;
  slug: string;
  date: string;
  updated?: string;
  category: string;
  section?: "conseils" | "blog";
}) {
  const url = `${BASE}/ressources/${article.section ?? "conseils"}/${article.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.description,
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    datePublished: article.date,
    dateModified: article.updated ?? article.date,
    author: {
      "@type": "Person",
      name: "Lucas Mourier",
      jobTitle: "Fondateur d'Elekka",
    },
    publisher: {
      "@type": "Organization",
      name: "Elekka",
      logo: {
        "@type": "ImageObject",
        url: `${BASE}/brand/ek-monogram.png`,
      },
    },
    inLanguage: "fr-FR",
  };
}
