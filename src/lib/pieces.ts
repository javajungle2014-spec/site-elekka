import type { Piece } from "@/components/boutique/piece-detail";

// Pièces détachées : source unique utilisée par les pages boutique et par les flux produits.
// (Déplacé depuis les pages /boutique/muserolle, /frontal et /tetiere, contenu inchangé.)

export const MUSEROLLE: Piece = {
      slug: "muserolle",
      name: "Muserolle",
      subtitle: "Le contact sur le chanfrein.",
      description: "En cuir pleine fleur, compatible avec tous les bridons de la gamme. Choisissez le modèle adapté à votre cheval.",
      priceEUR: 27.99,
      models: [
        { key: "simple", label: "Essentiel", desc: "Muserolle française classique, fermeture standard — Essentiel", priceEUR: 27.99, stockSlug: "muserolle-essentiel", images: {
          "havana-brown": ["/products/pieces/muserolle/muserolle-simple-havana-brown-01.png"],
        }, colours: [
          { key: "havana-brown", label: "Havana Brown", swatch: "#4a2a1a" },
          { key: "noir",         label: "Noir",          swatch: "#0a0a0a" },
        ]},
        { key: "rembourree", label: "Muserolle Signature", desc: "2,5 à 3 cm d'épaisseur — protège et adoucit le contact — Signature", priceEUR: 54.25, stockSlug: "muserolle-signature", bouclerie: "Acier inoxydable et laiton, finition argentée", images: {
          "havana-brown": ["/products/pieces/muserolle/muserolle-rembourree-havana-brown-01.png"],
          "noir":         ["/products/pieces/muserolle/muserolle-rembourree-noir-01.png"],
        }},

      ],
      colours: [
        { key: "havana-brown", label: "Havana Brown", swatch: "#4a2a1a" },
        { key: "noir",         label: "Noir",          swatch: "#0a0a0a" },
      ],
      sizes: ["Full", "Cob"],
      specs: [
        ["Cuir",          "Pleine fleur"],
        ["Bouclerie",     "Inox poli"],
        ["Compatibilité", "Tous bridons Elekka"],
        ["Livraison",     "5 à 7 jours ouvrés"],
        ["Tailles",       "Full, Cob"],
      ],
      imagePosition: "center 70%",
    };

export const FRONTAL: Piece = {
      slug: "frontal",
      name: "Frontal",
      subtitle: "La pièce qui traverse le front.",
      description: "En cuir pleine fleur, compatible avec tous les bridons de la gamme. Choisissez le modèle adapté à votre bridon.",
      priceEUR: 19.99,
      models: [
        {
          key: "classique",
          label: "Essentiel",
          desc: "Frontal rectiligne, sobre et élégant — Essentiel",
          priceEUR: 19.99,
          stockSlug: "frontal-essentiel",
          images: {
            "havana-brown": ["/products/pieces/frontal/frontal-essentiel-havana-brown-01.png"],
          },
          colours: [
            { key: "havana-brown", label: "Havana Brown", swatch: "#4a2a1a" },
            { key: "noir",         label: "Noir",          swatch: "#0a0a0a" },
          ],
          sizes: ["Full"],
        },
        {
          key: "signature",
          label: "Signature",
          desc: "Légèrement incurvé, suit la morphologie du front — Signature",
          priceEUR: 38.75,
          stockSlug: "frontal-signature",
          bouclerie: "Acier inoxydable et laiton, finition argentée",
          images: {
            "havana-brown": ["/products/pieces/frontal/frontal-signature-havana-brown-01.png"],
            "noir":         ["/products/pieces/frontal/frontal-signature-noir-01.png"],
          },
          colours: [
            { key: "havana-brown", label: "Havana Brown", swatch: "#4a2a1a" },
            { key: "noir",         label: "Noir",          swatch: "#0a0a0a" },
          ],
          sizes: ["Full", "Cob"],
        },

      ],
      colours: [
        { key: "havana-brown", label: "Havana Brown", swatch: "#4a2a1a" },
        { key: "noir",         label: "Noir",          swatch: "#0a0a0a" },
      ],
      sizes: ["Full", "Cob"],
      specs: [
        ["Cuir",          "Pleine fleur"],
        ["Bouclerie",     "Inox poli"],
        ["Compatibilité", "Tous bridons Elekka"],
        ["Livraison",     "5 à 7 jours ouvrés"],
        ["Tailles",       "Full, Cob"],
      ],
      imagePosition: "center 25%",
    };

export const TETIERE: Piece = {
      slug: "tetiere",
      name: "Têtière",
      subtitle: "La pièce principale, sur la nuque.",
      description: "En cuir pleine fleur, compatible avec tous les bridons de la gamme. Choisissez le modèle adapté à votre cheval.",
      priceEUR: 31.99,
      models: [
        { key: "classique", label: "Essentiel", desc: "Têtière standard, conception anglaise traditionnelle", priceEUR: 31.99, stockSlug: "tetiere-essentiel", images: {
          "havana-brown": ["/products/pieces/tetiere/tetiere-classique-havana-brown-01.png"],
        }, colours: [
          { key: "havana-brown", label: "Havana Brown", swatch: "#4a2a1a" },
          { key: "noir",         label: "Noir",          swatch: "#0a0a0a" },
        ]},
        { key: "signature", label: "Anatomique Signature", desc: "Incurvée — soulage la nuque et libère les oreilles", priceEUR: 62, stockSlug: "tetiere-signature", bouclerie: "Acier inoxydable et laiton, finition argentée", images: {
          "havana-brown": ["/products/pieces/tetiere/tetiere-signature-havana-brown-01.png"],
          "noir":         ["/products/pieces/tetiere/tetiere-signature-noir-01.png"],
        }},

      ],
      colours: [
        { key: "havana-brown", label: "Havana Brown", swatch: "#4a2a1a" },
        { key: "noir",         label: "Noir",          swatch: "#0a0a0a" },
      ],
      sizes: ["Full", "Cob"],
      specs: [
        ["Cuir",          "Pleine fleur"],
        ["Bouclerie",     "Inox poli"],
        ["Compatibilité", "Tous bridons Elekka"],
        ["Livraison",     "5 à 7 jours ouvrés"],
        ["Tailles",       "Full, Cob"],
      ],
    };

export const PIECES: Piece[] = [MUSEROLLE, FRONTAL, TETIERE];
