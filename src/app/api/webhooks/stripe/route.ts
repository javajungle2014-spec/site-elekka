import Stripe from "stripe";
import { NextResponse } from "next/server";
import { createOrderAndGetNumber, sendOrderEmails, incrementPromoUsage, DuplicateOrderError } from "@/lib/order-emails";
import type { OrderItem, OrderAddress } from "@/lib/order-emails";
import { consumePromo, releasePromo } from "@/lib/checkout-pricing";
import { alertAdmin } from "@/lib/alert";
import { supabaseAdmin } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const body = await req.text();
  const signature = req.headers.get("stripe-signature") ?? "";

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  } catch {
    return NextResponse.json({ error: "Signature invalide" }, { status: 400 });
  }

  // Paiement abandonné ou refusé : le code promo réservé redevient disponible
  if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const promoRef = session.metadata?.promoRef;
    if (promoRef) await releasePromo(promoRef, session.id);
    return NextResponse.json({ received: true });
  }

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object as Stripe.Checkout.Session;

    // Commande créée seulement quand l'argent est réellement encaissé
    // (un moyen de paiement différé arrive plus tard via async_payment_succeeded)
    if (session.payment_status !== "paid") {
      return NextResponse.json({ received: true });
    }

    // Idempotence : ignorer si session déjà traitée
    const supabase = supabaseAdmin();
    const { data: existing } = await supabase.from("orders").select("id").eq("stripe_session_id", session.id).maybeSingle();
    if (existing) return NextResponse.json({ received: true });

    const { userId, items: itemsJson, shippingAddress: addressJson, customerEmail, promoCode, referralCode, promoRef } =
      session.metadata ?? {};

    let items: OrderItem[];
    let address: OrderAddress;
    try {
      items = JSON.parse(itemsJson ?? "[]") as OrderItem[];
      address = JSON.parse(addressJson ?? "{}") as OrderAddress;
    } catch {
      console.error("Webhook Stripe : métadonnées invalides", session.id);
      await alertAdmin("Webhook Stripe — paiement reçu, données de commande illisibles", { session_id: session.id });
      return NextResponse.json({ received: true });
    }

    if (customerEmail) address.email = customerEmail;

    // Validation adresse minimale
    if (!address.email || !address.firstName || !address.lastName) {
      console.error("Webhook Stripe : adresse incomplète", session.id);
      await alertAdmin("Webhook Stripe — adresse incomplète", { session_id: session.id, email: address.email, prénom: address.firstName, nom: address.lastName });
      return NextResponse.json({ received: true });
    }

    const totalEUR = (session.amount_total ?? 0) / 100;

    let orderNumber: string;
    try {
      orderNumber = await createOrderAndGetNumber({
        userId: userId || null,
        items,
        address,
        totalEUR,
        referralCode: referralCode || null,
        stripeSessionId: session.id,
      });
    } catch (err) {
      if (err instanceof DuplicateOrderError) return NextResponse.json({ received: true });
      const msg = err instanceof Error ? err.message : String(err);
      console.error("Webhook Stripe : createOrder failed", msg);
      await alertAdmin("Webhook Stripe — échec création commande", { session_id: session.id, email: address.email, montant: `${totalEUR} €`, erreur: msg });
      return NextResponse.json({ error: "Order creation failed" }, { status: 500 });
    }

    if (promoCode) {
      try {
        // Sessions ouvertes avant la réservation des codes : ancien décompte
        const ok = promoRef ? await consumePromo(promoCode, promoRef) : await incrementPromoUsage(promoCode);
        if (ok === false) {
          await alertAdmin("Code promo — utilisé au-delà de sa limite", {
            commande: orderNumber, code: promoCode, session_id: session.id,
          });
        }
      } catch { /* non-bloquant */ }
    }

    if (address.email) {
      await sendOrderEmails({ orderNumber, items, address, totalEUR });
    }
  }

  return NextResponse.json({ received: true });
}
