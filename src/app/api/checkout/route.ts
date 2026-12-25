import { NextResponse } from "next/server";
import { priceCart, publicMessage, errorStatus, reservePromo, releasePromo, attachPromoSession, promoHoldRef } from "@/lib/checkout-pricing";
import { checkCartStock } from "@/lib/stock";
import { allowRequest, tooManyRequests } from "@/lib/rate-limit";
import { SITE_URL } from "@/lib/site";
import { userFromRequest } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await allowRequest(req, "checkout", 20, 600))) return tooManyRequests();
  let promoRef: string | null = null;
  let previousSession: string | null = null;
  try {
    const { items, address, promoCode, referralCode } = await req.json();
    // Le compte client vient de la session (jeton envoyé par le navigateur), jamais d'un identifiant libre
    const user = await userFromRequest(req);
    const userId = user?.id ?? null;
    if (!address?.email || !address?.firstName || !address?.lastName) {
      return NextResponse.json({ error: "Adresse incomplète" }, { status: 400 });
    }

    if (!items?.length) {
      return NextResponse.json({ error: "Panier vide" }, { status: 400 });
    }

    // Prix et réductions recalculés côté serveur (le montant envoyé par le navigateur est ignoré)
    const cart = await priceCart({ items, promoCode, referralCode, userId, shipping: address });
    const validatedItems = cart.items;
    const discountEUR = cart.discountEUR;

    // Vérification du stock (quantité demandée comprise) avant création de la session
    const siteUrl = SITE_URL;
    const stockError = await checkCartStock(validatedItems);
    if (stockError) return NextResponse.json({ error: stockError }, { status: 400 });

    // Code promo réservé pendant le paiement (libéré automatiquement s'il n'aboutit pas)
    if (cart.promoCode) {
      promoRef = promoHoldRef(cart.promoCode, userId, address.email);
      previousSession = await reservePromo(cart.promoCode, promoRef);
    }

    const secretKey = process.env.STRIPE_SECRET_KEY!;

    const discountedTotal = cart.totalEUR;

    const parts: string[] = [
      "mode=payment",
      // La session expire avant la réservation du code promo (35 min).
      // 32 min et non 30 : Stripe refuse toute durée inférieure à 30 min à la réception.
      `expires_at=${Math.floor(Date.now() / 1000) + 32 * 60}`,
      `customer_email=${encodeURIComponent(address.email)}`,
      `success_url=${encodeURIComponent(`${siteUrl}/checkout/success`)}`,
      `cancel_url=${encodeURIComponent(`${siteUrl}/checkout`)}`,
      `metadata[userId]=${encodeURIComponent(userId ?? "")}`,
      `metadata[customerEmail]=${encodeURIComponent(address.email)}`,
      `metadata[items]=${encodeURIComponent(JSON.stringify(validatedItems))}`,
      `metadata[shippingAddress]=${encodeURIComponent(JSON.stringify(address))}`,
      `metadata[promoCode]=${encodeURIComponent(cart.promoCode ?? "")}`,
      `metadata[discountEUR]=${discountEUR}`,
      `metadata[referralCode]=${encodeURIComponent(cart.referralCode ?? "")}`,
      `metadata[promoRef]=${encodeURIComponent(promoRef ?? "")}`,
    ];

    if (discountEUR > 0) {
      // Commande avec réduction : un seul article au total remisé
      const promoLabel = cart.promoCode ? ` (code ${cart.promoCode})` : "";
      parts.push(`line_items[0][price_data][currency]=eur`);
      parts.push(`line_items[0][price_data][product_data][name]=${encodeURIComponent(`Commande Elekka${promoLabel}`)}`);
      parts.push(`line_items[0][price_data][unit_amount]=${Math.round(discountedTotal * 100)}`);
      parts.push(`line_items[0][quantity]=1`);
    } else {
      validatedItems.forEach((item: {
        name: string; colourLabel: string; size: string; priceEUR: number; quantity: number;
      }, i: number) => {
        parts.push(`line_items[${i}][price_data][currency]=eur`);
        parts.push(`line_items[${i}][price_data][product_data][name]=${encodeURIComponent(item.name)}`);
        parts.push(`line_items[${i}][price_data][product_data][description]=${encodeURIComponent(`${item.colourLabel} - Taille ${item.size}`)}`);
        parts.push(`line_items[${i}][price_data][unit_amount]=${Math.round(item.priceEUR * 100)}`);
        parts.push(`line_items[${i}][quantity]=${item.quantity}`);
      });
    }

    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: parts.join("&"),
    });

    const data = await res.json();
    if (!res.ok) console.error("Stripe error:", res.status, data.error?.code);

    if (!res.ok || !data.url) {
      if (promoRef && !previousSession) await releasePromo(promoRef);
      return NextResponse.json({ error: "Le paiement n'a pas pu être ouvert. Merci de réessayer." }, { status: 500 });
    }

    if (promoRef) {
      await attachPromoSession(promoRef, data.id);
      // Un seul paiement ouvert par client avec ce code : l'ancien est annulé chez Stripe
      if (previousSession && previousSession !== data.id && previousSession.startsWith("cs_")) {
        try {
          await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(previousSession)}/expire`, {
            method: "POST",
            headers: { Authorization: `Bearer ${secretKey}` },
          });
        } catch { /* déjà payée ou expirée */ }
      }
    }

    return NextResponse.json({ url: data.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("Checkout error:", message);
    if (promoRef && !previousSession) await releasePromo(promoRef);
    return NextResponse.json({ error: publicMessage(err) }, { status: errorStatus(err) });
  }
}
