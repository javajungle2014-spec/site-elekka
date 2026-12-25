import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { internalHeaders } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function supabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

// GET — vérifier un token et récupérer les infos
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token");

  if (!token) {
    return NextResponse.json({ error: "Token manquant" }, { status: 400 });
  }

  const supabase = supabaseAdmin();
  const { data } = await supabase
    .from("review_tokens")
    .select("*")
    .eq("token", token)
    .single();

  if (!data) {
    return NextResponse.json({ error: "Lien invalide ou expiré" }, { status: 404 });
  }

  if (data.used) {
    return NextResponse.json({ error: "Vous avez déjà soumis un avis" }, { status: 400 });
  }

  return NextResponse.json({
    firstName: data.first_name,
    email: data.email,
    orderNumber: data.order_number,
  });
}

// POST — soumettre un avis
export async function POST(req: Request) {
  try {
    const { token, rating, text, name } = await req.json();

    if (!token || !rating || !text?.trim()) {
      return NextResponse.json({ error: "Données manquantes" }, { status: 400 });
    }
    if (typeof rating !== "number" || rating < 1 || rating > 5 || !Number.isInteger(rating)) {
      return NextResponse.json({ error: "Note invalide (1 à 5)" }, { status: 400 });
    }
    if (text.trim().length > 2000) {
      return NextResponse.json({ error: "Avis trop long (2000 caractères max)" }, { status: 400 });
    }

    const supabase = supabaseAdmin();

    // Consommer le lien d'un seul coup : deux envois simultanés ne peuvent pas donner deux bons
    const { data: consumed } = await supabase
      .from("review_tokens")
      .update({ used: true })
      .eq("token", token)
      .eq("used", false)
      .select("*");
    const tokenData = consumed?.[0];

    if (!tokenData) {
      return NextResponse.json({ error: "Lien invalide ou déjà utilisé" }, { status: 400 });
    }

    // Récupérer la date de commande
    let orderDate: string | null = null;
    if (tokenData.order_number) {
      const { data: orderData } = await supabase
        .from("orders")
        .select("created_at")
        .eq("order_number", tokenData.order_number)
        .single();
      if (orderData) orderDate = orderData.created_at;
    }

    // Enregistrer l'avis (en attente de modération)
    await supabase.from("reviews").insert({
      name: String(name || tokenData.first_name || "").slice(0, 80),
      rating,
      text: text.trim(),
      active: false,
      order_number: tokenData.order_number,
      order_date: orderDate,
      created_at: new Date().toISOString(),
    });

    // Envoyer le code de remerciement -25€
    try {
      await fetch(`${process.env.NEXT_PUBLIC_SITE_URL}/api/review-thanks`, {
        method: "POST",
        headers: internalHeaders(),
        body: JSON.stringify({ email: tokenData.email, firstName: tokenData.first_name }),
      });
    } catch { /* non-bloquant */ }

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("avis:", message);
    return NextResponse.json({ error: "Une erreur est survenue. Merci de réessayer ou de nous contacter." }, { status: 500 });
  }
}
