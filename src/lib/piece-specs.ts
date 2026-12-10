import type { Piece, PieceModel } from "@/components/boutique/piece-detail";

/** Caractéristiques d'une pièce pour un modèle donné : la bouclerie et les tailles
    reflètent le modèle choisi (ex. frontal Essentiel en Full uniquement). Utilisé par la
    fiche du site et par les flux marchands, pour qu'ils disent toujours la même chose. */
export function pieceSpecs(piece: Piece, model: PieceModel): [string, string][] {
  const sizes = model.sizes ?? piece.sizes;
  return piece.specs.map(([label, value]): [string, string] => {
    if (label === "Bouclerie" && model.bouclerie) return [label, model.bouclerie];
    if (label === "Tailles") return [label, sizes.join(", ")];
    return [label, value];
  });
}
