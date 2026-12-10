import type { Metadata } from "next";
import { guidesForProduct } from "@/lib/article-links";
import { ProductGuides } from "@/components/ressources/related-links";
import { PieceDetail } from "@/components/boutique/piece-detail";
import { TETIERE } from "@/lib/pieces";

export const metadata: Metadata = {
  alternates: { canonical: "/boutique/tetiere" },
  title: "Têtière en cuir pour filet — Pièce détachée",
  description: "Têtière en cuir pleine fleur, classique ou anatomique. Compatible avec tous les bridons Elekka.",
};

export default async function TetierePage({ searchParams }: { searchParams: Promise<{ modele?: string; couleur?: string; taille?: string }> }) {
  const initial = await searchParams;
  return (
    <>
      <PieceDetail piece={TETIERE} initial={initial} />
      <ProductGuides items={guidesForProduct("tetiere")} />
    </>
  );
}
