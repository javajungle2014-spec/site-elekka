import type { Metadata } from "next";
import { PieceDetail } from "@/components/boutique/piece-detail";
import { TETIERE } from "@/lib/pieces";

export const metadata: Metadata = {
  alternates: { canonical: "/boutique/tetiere" },
  title: "Têtière en cuir pour filet — Pièce détachée",
  description: "Têtière en cuir pleine fleur, classique ou anatomique. Compatible avec tous les bridons Elekka.",
};

export default function TetierePage() {
  return (
    <PieceDetail piece={TETIERE} />
  );
}
