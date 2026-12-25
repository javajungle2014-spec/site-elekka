import { NextResponse } from "next/server";
import { supabaseAdmin, userFromRequest } from "@/lib/server-auth";
import { allowRequest, tooManyRequests } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FAILED = "La suppression n'a pas abouti. Merci de réessayer ou de nous contacter.";

// Suppression du compte à la demande du client.
// Les commandes sont détachées du compte mais conservées telles quelles : ce sont des
// pièces comptables (10 ans, voir la page Confidentialité).
export async function DELETE(req: Request) {
  try {
    // Le compte supprimé est toujours celui de la session, jamais un identifiant reçu
    const user = await userFromRequest(req);
    if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    if (!(await allowRequest(req, "account-delete", 5, 3600, user.id))) return tooManyRequests();

    const { confirm } = await req.json().catch(() => ({ confirm: null }));
    if (confirm !== "SUPPRIMER") {
      return NextResponse.json({ error: "Confirmation requise" }, { status: 400 });
    }

    const admin = supabaseAdmin();

    // 1. Détacher les commandes AVANT tout : en cas d'échec, on ne supprime rien
    const { error: ordersError } = await admin.from("orders").update({ user_id: null }).eq("user_id", user.id);
    if (ordersError) {
      console.error("account/delete commandes:", ordersError.message);
      return NextResponse.json({ error: FAILED }, { status: 500 });
    }

    // 2. Données qui ne sont pas liées au compte par la base
    const { data: profile } = await admin.from("profiles").select("referral_code").eq("id", user.id).maybeSingle();
    if (profile?.referral_code) {
      await admin.from("referrals").delete().eq("referrer_code", profile.referral_code);
    }
    if (user.email) await admin.from("review_tokens").delete().eq("email", user.email);

    // 3. Le compte : profil, favoris, filets enregistrés et promotions partent avec lui
    const { error: userError } = await admin.auth.admin.deleteUser(user.id);
    if (userError) {
      console.error("account/delete compte:", userError.message);
      return NextResponse.json({ error: FAILED }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("account/delete:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: FAILED }, { status: 500 });
  }
}
