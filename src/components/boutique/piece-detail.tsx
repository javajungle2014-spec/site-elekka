"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowUp, ArrowDown, Check } from "@phosphor-icons/react";
import { formatPrice } from "@/lib/products";
import { useCart } from "@/lib/cart-store";
import type { ColourKey, Size } from "@/lib/products";
import { pieceSpecs } from "@/lib/piece-specs";

export type PieceModel = {
  key: string;
  label: string;
  desc: string;
  priceEUR?: number;
  images?: Partial<Record<ColourKey, string[]>>;
  stockSlug?: string;
  colours?: { key: ColourKey; label: string; swatch: string }[];
  sizes?: Size[];
  /** Bouclerie propre au modèle (remplace la ligne « Bouclerie » des caractéristiques) */
  bouclerie?: string;
};

export type Piece = {
  slug: string;
  name: string;
  subtitle: string;
  description: string;
  priceEUR: number;
  models: PieceModel[];
  colours: { key: ColourKey; label: string; swatch: string; images?: string[] }[];
  sizes: Size[];
  specs: [string, string][];
  imagePosition?: string;
};

const leatherClass: Record<ColourKey, string> = {
  "havana-brown": "leather-havana-brown",
  "noir":         "leather-noir",
  "dark-brown":   "leather-dark-brown",
};

function ThumbnailRail({ images, selected, onSelect, name }: {
  images: string[];
  selected: number;
  onSelect: (i: number) => void;
  name: string;
}) {
  return (
    <div className="hidden md:flex flex-col gap-1.5 shrink-0 w-[58px]">
      {images.map((img, i) => (
        <button
          key={i}
          type="button"
          onClick={() => onSelect(i)}
          className="press relative w-full overflow-hidden transition-all duration-200"
          style={{
            aspectRatio: "1/1",
            border: selected === i ? "2px solid var(--ink)" : "2px solid transparent",
            boxShadow: selected !== i ? "0 0 0 1px #e5e5e5" : undefined,
          }}
          aria-label={`Vue ${i + 1}`}
        >
          <Image src={img} alt={`${name} vue ${i + 1}`} fill sizes="58px" className="object-cover" />
        </button>
      ))}
    </div>
  );
}

export function PieceDetail({ piece, initial }: { piece: Piece; initial?: { modele?: string; couleur?: string; taille?: string } }) {
  // Présélection depuis l'URL (liens des flux marchands) : ignorée si la valeur n'existe pas
  const initModel = piece.models.find(m => m.key === initial?.modele) ?? piece.models[0];
  const initColours = initModel?.colours ?? piece.colours;
  const initSizes = initModel?.sizes ?? piece.sizes;
  const imgPos = piece.imagePosition ?? "center 70%";
  const [model, setModel]           = useState<string>(initModel?.key ?? "");
  const [colour, setColour]         = useState<ColourKey>((initColours.find(c => c.key === initial?.couleur) ?? initColours[0]).key);
  const [size, setSize]             = useState<Size>(initSizes.find(s => s.toLowerCase() === initial?.taille?.toLowerCase()) ?? initSizes[0]);
  const [selectedImg, setSelectedImg] = useState(0);
  const [added, setAdded]           = useState(false);
  const [stockQty, setStockQty]     = useState<number | null>(null);
  const { addItem }                 = useCart();

  const activeModel  = piece.models.find(m => m.key === model) ?? piece.models[0];
  const displayColours = activeModel.colours ?? piece.colours;
  const activeColour = displayColours.find(c => c.key === colour) ?? displayColours[0];
  const displaySizes = activeModel.sizes ?? piece.sizes;
  const price        = activeModel?.priceEUR ?? piece.priceEUR;
  const fallbackImages = piece.colours.find(c => c.key === colour)?.images;
  const images = activeModel.images?.[colour] ?? fallbackImages ?? [];

  // Reset image sélectionnée au changement de couleur OU de modèle
  useEffect(() => { setSelectedImg(0); }, [colour, model]);

  // Reset couleur et taille si non disponibles dans le nouveau modèle
  useEffect(() => {
    const availableColours = activeModel.colours ?? piece.colours;
    if (!availableColours.find(c => c.key === colour)) {
      setColour(availableColours[0].key);
    }
    const availableSizes = activeModel.sizes ?? piece.sizes;
    if (!availableSizes.includes(size)) {
      setSize(availableSizes[0]);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);

  // Vérification stock : utilise le stockSlug du modèle si disponible
  useEffect(() => {
    const slug = activeModel?.stockSlug ?? piece.slug;
    fetch(`/api/stock/check?slug=${slug}&colour=${encodeURIComponent(activeColour.label)}&size=${encodeURIComponent(size)}`)
      .then(r => r.json()).then(d => setStockQty(d.quantity ?? null)).catch(() => {});
  }, [model, colour, size, activeModel, activeColour.label, piece.slug]);

  const outOfStock = stockQty === 0;

  function handleAdd() {
    if (outOfStock) return;
    addItem({
      slug: activeModel?.stockSlug ?? piece.slug,
      name: `${piece.name} — ${activeModel?.label ?? ""}`,
      priceEUR: price,
      colour,
      colourLabel: activeColour.label,
      colourSwatch: activeColour.swatch,
      size,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
  }

  return (
    <main className="min-h-screen bg-paper text-ink">

      {/* Retour */}
      <div className="px-5 md:px-10 pt-8 max-w-[1200px] mx-auto">
        <Link href="/boutique" className="press inline-flex items-center gap-2 text-[12px] text-muted hover:text-ink transition-colors">
          <ArrowLeft size={12} />
          <span>Boutique</span>
          <span className="text-muted-soft mx-1.5">/</span>
          <span>Pièces détachées</span>
          <span className="text-muted-soft mx-1.5">/</span>
          <span className="text-ink italic" style={{ fontWeight: 300 }}>{piece.name}</span>
        </Link>
      </div>

      {/* Hero */}
      <div className="mx-auto max-w-[1200px] px-5 md:px-10 pt-10 pb-24">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 md:gap-16 items-start">

          {/* Visuel */}
          <div className="flex gap-3">
            {/* Rail miniatures vertical */}
            {images.length > 1 && (
              <ThumbnailRail
                images={images}
                selected={selectedImg}
                onSelect={setSelectedImg}
                name={piece.name}
              />
            )}

            {/* Image principale */}
            <div className="flex-1">
              <div className={`relative aspect-square w-full overflow-hidden ${
                images.length > 0 ? "bg-paper-2" : ""
              }`} style={images.length === 0 ? {
                backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 18px, rgba(0,0,0,0.04) 18px, rgba(0,0,0,0.04) 20px)",
                backgroundColor: "var(--color-paper-2)",
              } : {}}>
                {images.length > 0 ? (
                  <Image
                    src={images[selectedImg] ?? images[0]}
                    alt={`${piece.name} — ${activeColour.label}`}
                    fill
                    sizes="(min-width: 768px) 40vw, 100vw"
                    className="object-cover transition-opacity duration-300" style={{ objectPosition: imgPos }}
                    priority
                  />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                    <div className="absolute inset-6 border border-line/60 pointer-events-none" />
                    <span className="kicker text-muted-soft tracking-[0.22em] text-[9px]">Rupture de stock</span>
                    <p className="text-xs text-center text-muted-soft px-6 leading-snug">{activeModel?.label} · {activeColour.label}</p>
                  </div>
                )}
              </div>

              {/* Strip mobile */}
              {images.length > 1 && (
                <div className="flex md:hidden gap-1.5 mt-2 overflow-x-auto">
                  {images.map((img, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setSelectedImg(i)}
                      className="press relative shrink-0 w-14 aspect-square overflow-hidden"
                      style={{
                        border: selectedImg === i ? "2px solid var(--ink)" : "2px solid transparent",
                        boxShadow: selectedImg !== i ? "0 0 0 1px #e5e5e5" : undefined,
                      }}
                    >
                      <Image src={img} alt={`vue ${i + 1}`} fill sizes="56px" className="object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Infos */}
          <div className="flex flex-col gap-8">

            <div>
              <p className="kicker text-muted mb-3">Pièces détachées</p>
              <h1 className="display text-5xl md:text-6xl leading-[0.92]">{piece.name}</h1>
              <p className="mt-4 text-base text-muted leading-relaxed max-w-[44ch]">{piece.description}</p>
            </div>

            {/* Modèle */}
            <div>
              <p className="kicker-tight text-muted mb-3">Modèle</p>
              <div className="flex flex-col gap-2">
                {piece.models.map(m => {
                  const isActive = model === m.key;
                  return (
                    <button key={m.key} type="button"
                      onClick={() => setModel(m.key)}
                      className={`press text-left p-4 border transition-all duration-200 flex items-start justify-between gap-4 ${
                        isActive ? "border-ink bg-ink/[0.03]" : "border-line hover:border-ink/30"
                      }`}>
                      <div className="flex-1">
                        <p className={`text-sm font-semibold ${isActive ? "text-ink" : "text-ink/70"}`}>{m.label}</p>
                        <p className="text-xs text-muted mt-0.5 leading-snug">{m.desc}</p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {m.priceEUR !== undefined && (
                          <span className={`font-mono text-sm ${isActive ? "text-ink" : "text-muted"}`}>
                            {formatPrice(m.priceEUR)}
                          </span>
                        )}
                        <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          isActive ? "border-ink bg-ink" : "border-line"
                        }`}>
                          {isActive && <Check size={8} weight="bold" className="text-on-ink" />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Couleur */}
            <div>
              <p className="kicker-tight text-muted mb-3">Coloris — {activeColour.label}</p>
              <div className="flex gap-3">
                {displayColours.map(c => (
                  <button key={c.key} type="button"
                    onClick={() => setColour(c.key)}
                    aria-label={c.label}
                    className={`press w-10 h-10 rounded-full border-2 transition-all duration-200 ${
                      colour === c.key ? "border-ink scale-110" : "border-transparent hover:border-ink/30"
                    }`}
                    style={{ background: c.swatch }}
                  />
                ))}
              </div>
            </div>

            {/* Taille */}
            <div>
              <p className="kicker-tight text-muted mb-3">Taille</p>
              <div className="flex gap-2">
                {displaySizes.map(s => (
                  <button key={s} type="button"
                    onClick={() => setSize(s)}
                    className={`press h-11 px-6 border text-sm font-bold transition-colors ${
                      size === s ? "border-ink bg-ink text-on-ink" : "border-line bg-white hover:border-ink/40"
                    }`}>
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Prix + CTA */}
            <div className="border-t border-line pt-6 flex items-center justify-between gap-6">
              <div>
                <p className="kicker-tight text-muted mb-1">Prix</p>
                <p className="font-mono text-2xl font-semibold">{formatPrice(price)}</p>
              </div>
              <button type="button" onClick={handleAdd}
                disabled={outOfStock}
                className={`press h-12 px-8 text-xs font-bold uppercase tracking-[0.18em] transition-colors ${
                  outOfStock ? "bg-red-50 text-red-400 border border-red-200 cursor-not-allowed" : "cta-shine bg-ink text-on-ink hover:bg-ink-soft"
                }`}>
                {added ? "Ajouté ✓" : outOfStock ? "Rupture de stock" : "Ajouter au panier"}
              </button>
            </div>

            {/* Lien configurateur */}
            <Link href="/boutique/personnaliser"
              className="press inline-flex items-center justify-center gap-2 border border-line py-3 px-5 text-sm text-muted hover:border-ink hover:text-ink transition-all duration-200">
              Composer votre filet sur-mesure avec cette pièce →
            </Link>

            {/* Specs */}
            <div className="border-t border-line pt-6 grid grid-cols-2 gap-4">
              {pieceSpecs(piece, activeModel).map(([label, value]) => (
                <div key={label}>
                  <p className="kicker-tight text-muted">{label}</p>
                  <p className="mt-1.5 text-sm font-semibold">{value}</p>
                </div>
              ))}
            </div>

          </div>
        </div>
      </div>

    </main>
  );
}
