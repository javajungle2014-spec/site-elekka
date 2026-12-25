import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { insertUniquePromoCode, promoValidUntil, generatePromoCode } from "@/lib/prices";
import { alertAdmin } from "@/lib/alert";
import { CONTACT_EMAIL } from "@/lib/site";
import { esc } from "@/lib/prices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function supabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

function cleanName(value: unknown): string {
  return String(value ?? "").normalize("NFC").replace(/[^\p{L}\p{M}' -]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);
}

function generateReferralCode(firstName: string): string {
  const clean = firstName.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6);
  return `${clean}-${generatePromoCode("").slice(1, 5)}`;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const userId = typeof body.userId === "string" ? body.userId : "";
    if (!userId) return NextResponse.json({ error: "Compte manquant" }, { status: 400 });
    // Champs libres nettoyés : un prénom ne contient ni lien, ni balise, ni chiffre.
    // (L'e-mail part avant la confirmation de l'adresse : il ne doit rien pouvoir transporter.)
    const firstName = cleanName(body.firstName);
    const lastName = cleanName(body.lastName);
    const phone = String(body.phone ?? "").replace(/[^0-9+ ().-]/g, "").slice(0, 25);
    const referralCode = typeof body.referralCode === "string" ? body.referralCode.trim().toUpperCase().slice(0, 30) : "";

    const supabase = supabaseAdmin();

    // Le compte doit exister et avoir été créé il y a moins de 30 minutes ;
    // l'e-mail utilisé est celui du compte, jamais celui envoyé par le navigateur.
    const { data: authData } = await supabase.auth.admin.getUserById(userId);
    const account = authData?.user;
    if (!account?.email || Date.now() - new Date(account.created_at).getTime() > 30 * 60 * 1000) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
    }
    const email = account.email;
    // Un seul cadeau de bienvenue par compte
    const { data: existing } = await supabase.from("user_promotions")
      .select("id").eq("user_id", userId).eq("label", "Cadeau de bienvenue").limit(1);
    if (existing && existing.length > 0) return NextResponse.json({ success: true });

    // Sauvegarder profil avec client admin (bypasse RLS)
    if (userId) {
      const updates: Record<string, string> = {};
      if (phone) updates.phone = phone;
      if (lastName) updates.last_name = lastName;
      if (firstName) {
        updates.first_name = firstName;
        updates.referral_code = generateReferralCode(firstName);
      }
      if (Object.keys(updates).length > 0) {
        await supabase.from("profiles").update(updates).eq("id", userId);
      }
    }

    // Générer code bienvenue -15% dans promo_codes + user_promotions
    const welcomeCode = await insertUniquePromoCode(supabase, "BIENVENUE", "percent", 15);
    if (userId) {
      await supabase.from("user_promotions").insert({
        user_id: userId,
        code: welcomeCode,
        label: "Cadeau de bienvenue",
        discount_type: "percent",
        discount_value: 15,
        valid_until: promoValidUntil(),
      });
    }

    // Générer code parrainage -20% si applicable : le code doit appartenir à un autre client
    let parrainCode: string | null = null;
    let validReferral = false;
    if (referralCode) {
      const { data: referrer } = await supabase.from("profiles").select("id").eq("referral_code", referralCode).maybeSingle();
      validReferral = !!referrer && referrer.id !== userId;
    }
    if (validReferral) {
      parrainCode = await insertUniquePromoCode(supabase, "PARRAIN", "percent", 20);
      await supabase.from("user_promotions").insert({
        user_id: userId,
        code: parrainCode,
        label: "Offert par votre parrain",
        discount_type: "percent",
        discount_value: 20,
        valid_until: promoValidUntil(),
      });
    }

    // Email de bienvenue avec le code -15%
    const resend = new Resend(process.env.RESEND_API_KEY);
    await resend.emails.send({
      from: `Elekka <${CONTACT_EMAIL}>`,
      replyTo: "elekka.sellier@gmail.com",
      to: email,
      subject: "Bienvenue chez Elekka — votre cadeau de bienvenue",
      html: welcomeEmail({ firstName: firstName || "vous", welcomeCode }),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("Welcome route:", message);
    await alertAdmin("Création de compte — erreur bienvenue", { erreur: message });
    console.error("welcome:", message);
    return NextResponse.json({ error: "Une erreur est survenue. Merci de réessayer ou de nous contacter." }, { status: 500 });
  }
}

function welcomeEmail({ firstName, welcomeCode }: { firstName: string; welcomeCode: string }) {
  const date = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  return `<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#0a0a0a">
    <div style="background:#0a0a0a;padding:32px 40px">
      <p style="color:#fafaf9;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin:0">Elekka — Bienvenue</p>
    </div>
    <div style="padding:40px;border:1px solid #e5e5e5;border-top:none">
      <h2 style="font-size:26px;font-weight:700;letter-spacing:-.02em;margin:0 0 8px">Bienvenue, ${esc(firstName)}.</h2>
      <p style="color:#737373;font-size:14px;margin:0 0 32px;line-height:1.7">
        Votre compte Elekka est créé. Pour vous accueillir, voici un code de réduction de <strong>−15 %</strong> sur votre première commande.
      </p>
      <div style="background:#f2f1ef;padding:24px;text-align:center;margin-bottom:32px">
        <p style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#737373;margin:0 0 12px">Votre code de bienvenue</p>
        <p style="font-size:28px;font-weight:700;font-family:monospace;letter-spacing:.08em;margin:0">${welcomeCode}</p>
        <p style="font-size:12px;color:#737373;margin:12px 0 0">−15 % · Valable une fois · À saisir au moment du paiement</p>
      </div>
      <p style="font-size:14px;color:#737373;line-height:1.7;margin:0">
        Pour toute question : <a href="mailto:elekka.sellier@gmail.com" style="color:#0a0a0a">elekka.sellier@gmail.com</a>
      </p>
    </div>
    <div style="padding:20px 40px">
      <p style="font-size:11px;color:#a3a3a3;margin:0">Elekka · ${date}</p>
    </div>
  </div>`;
}
