import { NextResponse } from "next/server";
import { priceCart, reservePromo, attachPromoSession, promoHoldRef, publicMessage, errorStatus } from "@/lib/checkout-pricing";
import { checkCartStock } from "@/lib/stock";
import { allowRequest, tooManyRequests } from "@/lib/rate-limit";
import { userFromRequest } from "@/lib/server-auth";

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
  if (!(await allowRequest(req, "paypal-create", 20, 600))) return tooManyRequests();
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

    // Vérification du stock (quantité demandée comprise) avant création de la commande PayPal
    const stockError = await checkCartStock(validatedItems);
    if (stockError) return NextResponse.json({ error: stockError }, { status: 400 });

    const accessToken = await getAccessToken();

    const itemTotal = cart.totalEUR;
    const promoLabel = cart.promoCode ? ` (code ${cart.promoCode})` : "";

    const orderItems = validatedItems.map(
      (item: {
        name: string;
        colourLabel: string;
        size: string;
        priceEUR: number;
        quantity: number;
      }) => ({
        name: item.name,
        description: `${item.colourLabel} - Taille ${item.size}`,
        quantity: String(item.quantity),
        unit_amount: {
          currency_code: "EUR",
          value: item.priceEUR.toFixed(2),
        },
        category: "PHYSICAL_GOODS",
      })
    );

    const orderBody = {
      intent: "CAPTURE",
      // Nom affiché au client dans la fenêtre PayPal (sinon : nom du compte PayPal)
      application_context: { brand_name: "Elekka" },
      purchase_units: [
        {
          custom_id: JSON.stringify({ userId: userId ?? "", referralCode: cart.referralCode ?? "" }),
          description: `Elekka - Commande de ${address.firstName} ${address.lastName}${promoLabel}`,
          amount: {
            currency_code: "EUR",
            value: itemTotal.toFixed(2),
            breakdown: {
              item_total: {
                currency_code: "EUR",
                value: itemTotal.toFixed(2),
              },
            },
          },
          items: orderItems,
          shipping: {
            name: { full_name: `${address.firstName} ${address.lastName}` },
            address: {
              address_line_1: address.line1,
              ...(address.line2 ? { address_line_2: address.line2 } : {}),
              admin_area_2: address.city,
              postal_code: address.postalCode,
              country_code: "FR",
            },
          },
        },
      ],
      payer: {
        email_address: address.email,
        name: { given_name: address.firstName, surname: address.lastName },
      },
    };

    const res = await fetch(`${PAYPAL_BASE}/v2/checkout/orders`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(orderBody),
    });

    const data = await res.json();

    if (!res.ok || !data.id) {
      console.error("PayPal create-order error:", data?.name, data?.message);
      return NextResponse.json(
        { error: "Le paiement PayPal n'a pas pu être ouvert. Merci de réessayer." },
        { status: 500 }
      );
    }

    // Code promo réservé pendant le paiement (35 min), décompté à la capture
    if (cart.promoCode) {
      const ref = promoHoldRef(cart.promoCode, userId, address.email);
      await reservePromo(cart.promoCode, ref);
      await attachPromoSession(ref, `paypal-${data.id}`);
    }

    return NextResponse.json({ id: data.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("PayPal create-order:", message);
    return NextResponse.json({ error: publicMessage(err) }, { status: errorStatus(err) });
  }
}
