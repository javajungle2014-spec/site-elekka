import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { insertUniquePromoCode, promoValidUntil } from "@/lib/prices";
import { CONTACT_EMAIL } from "@/lib/site";
import { isInternal } from "@/lib/server-auth";
import { alertAdmin } from "@/lib/alert";
import { esc } from "@/lib/prices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function supabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export async function POST(req: Request) {
  // Réservé au serveur (appelé après une commande payée)
  if (!isInternal(req)) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  try {
    const { referralCode, orderId } = await req.json();
    if (!referralCode || !orderId) return NextResponse.json({ success: false });

    const supabase = supabaseAdmin();

    // Trouver le parrain via son code
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, first_name")
      .eq("referral_code", referralCode)
      .single();

    if (!profile) return NextResponse.json({ success: false });

    // La commande doit exister, ne pas avoir déjà été récompensée,
    // et ne pas venir du parrain lui-même
    const { data: order } = await supabase.from("orders").select("id, user_id").eq("id", orderId).maybeSingle();
    if (!order || order.user_id === profile.id) return NextResponse.json({ success: false });
    const { data: already } = await supabase.from("referrals").select("id").eq("referee_order_id", orderId).maybeSingle();
    if (already) return NextResponse.json({ success: false });

    // Trouver l'email du parrain
    const { data: authUser } = await supabase.auth.admin.getUserById(profile.id);
    const email = authUser?.user?.email;
    if (!email) return NextResponse.json({ success: false });

    // Enregistrer le parrainage (reward_sent: false jusqu'à confirmation email)
    const { data: referralRow, error: referralError } = await supabase.from("referrals").insert({
      referrer_code: referralCode,
      referee_order_id: orderId ?? null,
      reward_sent: false,
    }).select("id").single();
    // Sans trace du parrainage, pas de bon : évite d'en offrir deux pour la même commande
    if (referralError || !referralRow) {
      console.error("referral/reward:", referralError?.message);
      await alertAdmin("Parrainage — récompense non enregistrée, à vérifier", {
        code_parrain: referralCode, commande_id: orderId, erreur: referralError?.message ?? "inconnue",
      });
      return NextResponse.json({ success: false });
    }

    const code = await insertUniquePromoCode(supabase, "PARRAIN", "fixed", 30, { product_restriction: "filets" });

    // Ajouter le code dans user_promotions du parrain
    await supabase.from("user_promotions").insert({
      user_id: profile.id,
      code,
      label: "Récompense parrainage",
      discount_type: "eur",
      discount_value: 30,
      valid_until: promoValidUntil(),
    });

    // Envoyer l'email au parrain
    const resend = new Resend(process.env.RESEND_API_KEY);
    await resend.emails.send({
      from: `Elekka <${CONTACT_EMAIL}>`,
      replyTo: "elekka.sellier@gmail.com",
      to: email,
      subject: "Votre filleul vient de commander — votre récompense Elekka",
      html: rewardEmail({ firstName: profile.first_name ?? "vous", code }),
    });

    // Marquer reward_sent: true après envoi email confirmé
    if (referralRow) {
      await supabase.from("referrals").update({ reward_sent: true }).eq("id", referralRow.id);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

function rewardEmail({ firstName, code }: { firstName: string; code: string }) {
  return `<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0a0a0a">
    <div style="background:#0a0a0a;padding:32px 40px">
      <p style="color:#fafaf9;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin:0">Elekka — Merci pour votre parrainage</p>
    </div>
    <div style="padding:40px;border:1px solid #e5e5e5;border-top:none">
      <h2 style="font-size:26px;font-weight:700;letter-spacing:-.02em;margin:0 0 8px">Bonne nouvelle, ${esc(firstName)}.</h2>
      <p style="color:#737373;font-size:14px;margin:0 0 32px;line-height:1.7">
        L'un de vos filleuls vient de passer sa première commande chez Elekka. Merci de nous faire confiance et de parler de nous autour de vous.
        Voici votre récompense : <strong>-30 € sur votre prochain filet</strong>.
      </p>

      <div style="background:#f2f1ef;padding:24px;text-align:center;margin-bottom:32px">
        <p style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#737373;margin:0 0 12px">Votre code</p>
        <p style="font-size:28px;font-weight:700;font-family:monospace;letter-spacing:.08em;margin:0">${code}</p>
        <p style="font-size:12px;color:#737373;margin:12px 0 0">-30 € · Valable une fois · Sur les filets Elekka</p>
      </div>

      <p style="font-size:14px;color:#737373;line-height:1.7;margin:0">
        Pour toute question : <a href="mailto:elekka.sellier@gmail.com" style="color:#0a0a0a">elekka.sellier@gmail.com</a>
      </p>
    </div>
    <div style="padding:20px 40px">
      <p style="font-size:11px;color:#a3a3a3;margin:0">Elekka · ${new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</p>
    </div>
  </div>`;
}
