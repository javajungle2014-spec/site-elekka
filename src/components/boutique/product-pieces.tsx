import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { MUSEROLLE, FRONTAL, TETIERE } from "@/lib/pieces";
import type { Piece } from "@/components/boutique/piece-detail";

/** Modèle de chaque pièce détachée correspondant à un filet de la gamme */
const PIECES_BY_BRIDLE: Record<string, [Piece, string][]> = {
  essentiel: [[MUSEROLLE, "simple"], [FRONTAL, "classique"], [TETIERE, "classique"]],
  signature: [[MUSEROLLE, "rembourree"], [FRONTAL, "signature"], [TETIERE, "signature"]],
};

const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

/** Bloc « Pièces détachées de ce filet » sous la fiche d'un filet (rendu côté serveur) */
export function ProductPieces({ slug }: { slug: string }) {
  const pieces = PIECES_BY_BRIDLE[slug];
  if (!pieces) return null;
  return (
    <section className="border-t border-line">
      <div className="mx-auto max-w-[1400px] px-5 md:px-10 py-12 md:py-16">
        <nav aria-label="Pièces détachées de ce filet" className="max-w-[760px]">
          <p className="kicker text-muted mb-2">Pièces détachées de ce filet</p>
          <p className="text-sm text-muted leading-relaxed mb-5">
            Chaque pièce se remplace séparément, dans le même cuir et le même coloris.
          </p>
          <ul className="grid gap-3 sm:grid-cols-3">
            {pieces.map(([piece, modelKey]) => {
              const model = piece.models.find((m) => m.key === modelKey);
              if (!model) return null;
              return (
                <li key={piece.slug}>
                  <Link
                    href={`/boutique/${piece.slug}?modele=${modelKey}`}
                    className="press group flex h-full items-start justify-between gap-4 border border-line hover:border-ink transition-colors p-4"
                  >
                    <span className="space-y-1">
                      <span className="block text-sm font-medium leading-snug group-hover:text-muted transition-colors">
                        {model.label.toLowerCase().includes(piece.name.toLowerCase()) ? model.label : `${piece.name} ${model.label}`}
                      </span>
                      <span className="block text-xs text-muted">{eur(model.priceEUR ?? piece.priceEUR)}</span>
                    </span>
                    <ArrowRight size={14} className="text-muted shrink-0 mt-1 group-hover:translate-x-0.5 transition-transform duration-200" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </section>
  );
}
