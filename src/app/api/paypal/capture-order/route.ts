import { NextResponse } from "next/server";
import { createOrderAndGetNumber, sendOrderEmails, DuplicateOrderError } from "@/lib/order-emails";
import { priceCart, consumePromo, cancelPromoUsage, promoHoldRef, publicMessage, errorStatus, UserError } from "@/lib/checkout-pricing";
import { allowRequest, tooManyRequests } from "@/lib/rate-limit";
import type { OrderItem, OrderAddress } from "@/lib/order-emails";
import { alertAdmin } from "@/lib/alert";
import { userFromRequest, supabaseAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAYPAL_BASE =
  process.env.PAYPAL_ENV === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";

async function getAccessToken(): Promise<string> {
  const credentials = Buffer.from(
    `${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`
  ).toString("base64");

  const res = await fetch(`${PAYPAL_BASE}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const data = await res.json();
  return data.access_token;
}

export async function POST(req: Request) {
  if (!(await allowRequest(req, "paypal-capture", 10, 600))) return tooManyRequests();
  try {
    const { orderId, items, address, promoCode, referralCode } = await req.json() as {
      orderId: string;
      items: OrderItem[];
      address: OrderAddress;
      promoCode?: string;
      referralCode?: string;
    };
    const user = await userFromRequest(req);
    const userId = user?.id ?? null;

    // Numéro PayPal : lettres et chiffres uniquement (il est inséré dans l'adresse appelée)
    if (typeof orderId !== "string" || !/^[A-Z0-9]{8,40}$/i.test(orderId)) {
      return NextResponse.json({ error: "Numéro de commande PayPal invalide" }, { status: 400 });
    }
    if (!address?.email || !address?.firstName || !address?.lastName) {
      return NextResponse.json({ error: "Adresse incomplète" }, { status: 400 });
    }

    // Paiement déjà enregistré (double clic, nouvelle tentative) : on renvoie la commande existante
    const { data: existing } = await supabaseAdmin()
      .from("orders").select("order_number").eq("paypal_order_id", orderId).maybeSingle();
    if (existing) return NextResponse.json({ success: true, orderNumber: existing.order_number });

    // Prix et réductions recalculés côté serveur
    const cart = await priceCart({ items, promoCode, referralCode, userId, shipping: address });
    const validatedItems: OrderItem[] = cart.items;
    const totalEUR = cart.totalEUR;

    const accessToken = await getAccessToken();

    // Avant de capturer : la commande PayPal doit exister et son montant correspondre au panier recalculé
    const orderRes = await fetch(`${PAYPAL_BASE}/v2/checkout/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (orderRes.status === 404) {
      // Numéro inventé : pas d'alerte (sinon n'importe qui pourrait remplir votre boîte)
      return NextResponse.json({ error: "Commande PayPal introuvable. Aucun paiement n'a été prélevé." }, { status: 400 });
    }
    const order = await orderRes.json();
    const unit = order?.purchase_units?.[0]?.amount;
    if (!orderRes.ok || unit?.currency_code !== "EUR" || Math.abs(Number(unit?.value) - totalEUR) > 0.01) {
      await alertAdmin("PayPal — montant incohérent, capture refusée", {
        paypal_order_id: orderId,
        montant_paypal: unit ? `${unit.value} ${unit.currency_code}` : "inconnu",
        montant_attendu: `${totalEUR.toFixed(2)} EUR`,
      });
      return NextResponse.json({ error: "Le montant de la commande ne correspond pas au panier. Aucun paiement n'a été prélevé." }, { status: 400 });
    }

    // Code promo : la réservation faite à l'ouverture devient une utilisation, avant de prélever
    if (cart.promoCode && !(await consumePromo(cart.promoCode, promoHoldRef(cart.promoCode, userId, address.email)))) {
      return NextResponse.json({ error: "Ce code promo a déjà été utilisé. Aucun paiement n'a été prélevé." }, { status: 400 });
    }

    const res = await fetch(
      `${PAYPAL_BASE}/v2/checkout/orders/${orderId}/capture`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
      }
    );

    const data = await res.json();

    if (!res.ok || data.status !== "COMPLETED") {
      console.error("PayPal capture error:", data?.name, data?.message);
      if (cart.promoCode) await cancelPromoUsage(cart.promoCode);
      await alertAdmin("PayPal — échec capture paiement", { paypal_order_id: orderId, erreur: data?.message ?? data?.name ?? "Statut non COMPLETED", statut: data?.status ?? "inconnu" });
      return NextResponse.json(
        { error: "Le paiement PayPal n'a pas abouti. Aucun montant n'a été prélevé." },
        { status: 500 }
      );
    }

    // Le client a payé : la commande doit être enregistrée. Une nouvelle tentative en cas d'échec.
    let orderNumber: string | null = null;
    for (let attempt = 1; attempt <= 2 && !orderNumber; attempt++) {
      try {
        orderNumber = await createOrderAndGetNumber({
          userId, items: validatedItems, address, totalEUR,
          referralCode: cart.referralCode, paypalOrderId: orderId,
        });
      } catch (err) {
        if (err instanceof DuplicateOrderError) {
          const { data: dup } = await supabaseAdmin()
            .from("orders").select("order_number").eq("paypal_order_id", orderId).maybeSingle();
          return NextResponse.json({ success: true, orderNumber: dup?.order_number ?? null });
        }
        if (attempt === 2) {
          await alertAdmin("PayPal — PAYÉ mais commande non enregistrée, à créer à la main", {
            paypal_order_id: orderId,
            montant: `${totalEUR.toFixed(2)} EUR`,
            client: `${address.firstName} ${address.lastName} <${address.email}>`,
            adresse: `${address.line1}, ${address.postalCode} ${address.city}`,
            articles: validatedItems.map((i) => `${i.name} (${i.colourLabel}, ${i.size}) x${i.quantity}`).join(" | "),
          });
          // Le paiement est bien reçu : le client voit la confirmation, vous recevez tout pour créer la commande
          return NextResponse.json({ success: true, orderNumber: null });
        }
      }
    }

    if (orderNumber && address?.email) {
      await sendOrderEmails({ orderNumber, items: validatedItems, address, totalEUR });
    }

    return NextResponse.json({ success: true, orderNumber });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("PayPal capture:", message);
    if (!(err instanceof UserError)) await alertAdmin("PayPal — erreur inattendue capture", { erreur: message });
    return NextResponse.json({ error: publicMessage(err) }, { status: errorStatus(err) });
  }
}
