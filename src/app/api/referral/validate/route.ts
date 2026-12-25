import { NextResponse } from "next/server";
import { allowRequest, tooManyRequests } from "@/lib/rate-limit";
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
  if (!(await allowRequest(req, "referral-validate", 15, 600))) {
    return NextResponse.json({ valid: false, error: "Trop de tentatives. Merci de réessayer dans quelques minutes." }, { status: 429 });
  }
  try {
    const { referralCode } = await req.json();
    const user = await userFromRequest(req);
    const currentUserId = user?.id ?? null;

    if (!referralCode?.trim()) {
      return NextResponse.json({ valid: false, error: "Code manquant" });
    }

    const supabase = supabaseAdmin();
    const { data, error } = await supabase
      .from("profiles")
      .select("id, first_name")
      .eq("referral_code", referralCode.trim().toUpperCase())
      .single();

    if (error || !data) {
      return NextResponse.json({ valid: false, error: "Code de parrainage invalide" });
    }

    // Empêcher l'auto-parrainage
    if (currentUserId && data.id === currentUserId) {
      return NextResponse.json({ valid: false, error: "Vous ne pouvez pas utiliser votre propre code" });
    }

    // Réduction de parrainage réservée aux clients connectés (vérifiée aussi au paiement)
    if (!currentUserId) {
      return NextResponse.json({ valid: false, needsLogin: true, error: "Connectez-vous pour profiter de la réduction de parrainage" });
    }
    const { count } = await supabase
      .from("orders").select("id", { count: "exact", head: true }).eq("user_id", currentUserId);
    if ((count ?? 0) > 0) {
      return NextResponse.json({ valid: false, error: "Le parrainage s'applique à la première commande" });
    }

    return NextResponse.json({
      valid: true,
      discountEUR: 0,
      discountPercent: 20,
      label: "-20 %",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("referral/validate:", message);
    return NextResponse.json({ valid: false, error: "Une erreur est survenue. Merci de réessayer ou de nous contacter." }, { status: 500 });
  }
}
