import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { userFromRequest } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function supabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export async function POST(req: Request) {
  try {
    const { orderNumber, postalCode } = await req.json();

    // Le compte est celui de la session du client connecté, jamais un identifiant envoyé par le navigateur
    const user = await userFromRequest(req);
    if (!user) return NextResponse.json({ error: "Connectez-vous pour rattacher une commande" }, { status: 401 });
    const userId = user.id;

    if (!orderNumber?.trim() || !postalCode?.trim()) {
      return NextResponse.json({ error: "Informations manquantes" }, { status: 400 });
    }

    const supabase = supabaseAdmin();

    // Chercher la commande par numéro, sans utilisateur associé
    const { data: order, error } = await supabase
      .from("orders")
      .select("id, shipping_address, user_id")
      .eq("order_number", orderNumber.trim().toUpperCase())
      .single();

    if (error || !order) {
      return NextResponse.json({ error: "Numéro de commande introuvable" });
    }

    if (order.user_id) {
      return NextResponse.json({ error: "Cette commande est déjà associée à un compte" });
    }

    // Vérifier le code postal (normalisé : majuscules, sans espaces)
    const normalize = (s: string) => s.trim().toUpperCase().replace(/\s/g, "");
    const orderPostal = normalize(order.shipping_address?.postalCode ?? "");
    if (!orderPostal || orderPostal !== normalize(postalCode)) {
      return NextResponse.json({ error: "Code postal incorrect" });
    }

    // Associer la commande au compte
    await supabase.from("orders").update({ user_id: userId }).eq("id", order.id);

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
