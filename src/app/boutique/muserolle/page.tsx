import type { Metadata } from "next";
import { PieceDetail } from "@/components/boutique/piece-detail";
import { MUSEROLLE } from "@/lib/pieces";

export const metadata: Metadata = {
  alternates: { canonical: "/boutique/muserolle" },
  title: "Muserolle en cuir pour filet — Pièce détachée",
  description: "Muserolle en cuir pleine fleur, simple ou rembourrée. Compatible avec tous les bridons Elekka.",
};

export default function MuserollePage() {
  return (
    <PieceDetail piece={MUSEROLLE} />
  );
}
