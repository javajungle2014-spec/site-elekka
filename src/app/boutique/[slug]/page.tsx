import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { products, getProduct } from "@/lib/products";
import { ProductDetailClient } from "@/components/boutique/product-detail-client";
import { RenesProductDetail } from "@/components/boutique/renes-product-detail";
import { LicolProductDetail } from "@/components/boutique/licol-product-detail";
import { EnrenementProductDetail } from "@/components/boutique/enrenement-product-detail";
import { productSchema, breadcrumbSchema, faqSchema } from "@/lib/structured-data";
import { guidesForProduct } from "@/lib/article-links";
import { ProductGuides } from "@/components/ressources/related-links";
import { ProductPieces } from "@/components/boutique/product-pieces";
import { productFaq } from "@/lib/product-faq";
import { getProductRating } from "@/lib/product-ratings";
import { loadStock, availabilityFor } from "@/lib/openai-feed";
import { SITE_URL } from "@/lib/site";

export async function generateStaticParams() {
  return products.filter((p) => !p.hidden).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = getProduct(slug);
  if (!product) return { title: "Produit introuvable" };
  return {
    title: product.name,
    description: product.description,
    alternates: { canonical: `/boutique/${slug}` },
    ...(product.hidden && { robots: { index: false, follow: false } }),
    openGraph: {
      title: `${product.name} — Elekka`,
      description: product.description,
      type: "website",
      url: `${SITE_URL}/boutique/${slug}`,
      ...(product.colours[0]?.images?.[0] && {
        images: [{ url: `${SITE_URL}${product.colours[0].images[0]}`, width: 1200, height: 630 }],
      }),
    },
  };
}

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ couleur?: string; taille?: string }>;
}) {
  const { slug } = await params;
  const { couleur, taille } = await searchParams;
  const product = getProduct(slug);
  if (!product || product.hidden) notFound();

  const validColour = product.colours.find(c => c.key === couleur)?.key;
  const validSize = product.sizes.find(s => s.toLowerCase() === taille?.toLowerCase());

  const faqItems = productFaq[product.slug] ?? [];
  const [rating, stock] = await Promise.all([getProductRating(product.slug), loadStock()]);
  const noSize = product.category === "Rênes";
  const jsonLd = [
    productSchema(product, (colour, size) => availabilityFor(stock, product.slug, colour, noSize ? "" : size ?? ""), rating),
    breadcrumbSchema([
      { name: "Accueil", url: SITE_URL },
      { name: "Boutique", url: `${SITE_URL}/boutique` },
      { name: product.name, url: `${SITE_URL}/boutique/${product.slug}` },
    ]),
    ...(faqItems.length > 0 ? [faqSchema(faqItems)] : []),
  ];

  const schema = (
    <>
      {jsonLd.map((s, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(s) }} />
      ))}
    </>
  );

  const guides = <><ProductPieces slug={product.slug} /><ProductGuides items={guidesForProduct(product.slug)} /></>;

  if (product.category === "Rênes")        return <>{schema}<RenesProductDetail product={product} initialColour={validColour as import("@/lib/products").ColourKey | undefined} />{guides}</>;
  if (product.category === "Licols")      return <>{schema}<LicolProductDetail product={product} />{guides}</>;
  if (product.category === "Enrênements") return <>{schema}<EnrenementProductDetail product={product} />{guides}</>;

  return <>{schema}<ProductDetailClient product={product} rating={rating} initialColour={validColour} initialSize={validSize} />{guides}</>;
}
