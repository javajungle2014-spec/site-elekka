import type { Product } from "./products";
import { SITE_URL } from "@/lib/site";

const BASE = SITE_URL;

export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Elekka",
    url: BASE,
    logo: `${BASE}/brand/ek-monogram.png`,
    description: "Marque française de bridons et sellerie en cuir pleine fleur. Qualité équestre, prix juste.",
    contactPoint: {
      "@type": "ContactPoint",
      email: "elekka.sellier@gmail.com",
      contactType: "customer service",
      availableLanguage: "French",
    },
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
    potentialAction: {
      "@type": "SearchAction",
      target: `${BASE}/boutique?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

export function productSchema(product: Product, inStock?: boolean, rating?: { avg: number; count: number } | null) {
  const availability = inStock === false
    ? "https://schema.org/OutOfStock"
    : "https://schema.org/InStock";

  const offerFor = (url: string) => ({
      "@type": "Offer",
      price: product.priceEUR,
      priceCurrency: "EUR",
      availability,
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
            minValue: 2,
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
    });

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
    return { ...common, "@type": "Product", color: defaultColour?.label, size: sizes[0], offers: offerFor(baseUrl) };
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
        sku: `${product.slug}-${c.key}${size ? `-${size.toLowerCase()}` : ""}`,
        color: c.label,
        ...(size ? { size } : {}),
        image: firstImage(c) ?? common.image,
        offers: offerFor(url),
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
  category: string;
  section?: "conseils" | "blog";
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.description,
    url: `${BASE}/ressources/${article.section ?? "conseils"}/${article.slug}`,
    datePublished: article.date,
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
