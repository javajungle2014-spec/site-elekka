import type { Metadata } from "next";
import { guidesForProduct } from "@/lib/article-links";
import { ProductGuides } from "@/components/ressources/related-links";
import { PieceDetail } from "@/components/boutique/piece-detail";
import { MUSEROLLE } from "@/lib/pieces";

export const metadata: Metadata = {
  alternates: { canonical: "/boutique/muserolle" },
  title: "Muserolle en cuir pour filet — Pièce détachée",
  description: "Muserolle en cuir pleine fleur, simple ou rembourrée. Compatible avec tous les bridons Elekka.",
};

export default async function MuserollePage({ searchParams }: { searchParams: Promise<{ modele?: string; couleur?: string; taille?: string }> }) {
  const initial = await searchParams;
  return (
    <>
      <PieceDetail piece={MUSEROLLE} initial={initial} />
      <ProductGuides items={guidesForProduct("muserolle")} />
    </>
  );
}
