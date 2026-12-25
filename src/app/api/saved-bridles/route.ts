import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

function adminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

async function getUserId(req: NextRequest): Promise<string | null> {
  const authHeader = req.headers.get("authorization");
  if (!authHeader) return null;
  const token = authHeader.replace("Bearer ", "");
  const { data } = await adminClient().auth.getUser(token);
  return data.user?.id ?? null;
}

export async function GET(req: NextRequest) {
  const userId = await getUserId(req);
  if (!userId) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const { data, error } = await adminClient()
    .from("saved_bridles")
    .select("id, name, snapshot, total, code, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) { console.error("saved-bridles:", error.message); return NextResponse.json({ error: "Une erreur est survenue. Merci de réessayer ou de nous contacter." }, { status: 500 }); }
  return NextResponse.json({ bridles: data ?? [] });
}

export async function POST(req: NextRequest) {
  const userId = await getUserId(req);
  if (!userId) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const name = String(body?.name ?? "").trim().slice(0, 80);
  const code = String(body?.code ?? "").slice(0, 500);
  const total = Number(body?.total);
  const snapshot = body?.snapshot;
  // Un filet enregistré pèse environ 150 caractères : on refuse tout ce qui n'y ressemble pas
  if (
    !name || !Number.isFinite(total) || total < 0 || total > 10000 ||
    !snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) || JSON.stringify(snapshot).length > 2000
  ) {
    return NextResponse.json({ error: "Filet invalide" }, { status: 400 });
  }
  const { count } = await adminClient()
    .from("saved_bridles").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if ((count ?? 0) >= 50) {
    return NextResponse.json({ error: "Vous avez atteint 50 filets enregistrés. Supprimez-en un pour continuer." }, { status: 400 });
  }

  const { data, error } = await adminClient()
    .from("saved_bridles")
    .insert({ user_id: userId, name, snapshot, total, code })
    .select("id")
    .single();

  if (error) { console.error("saved-bridles:", error.message); return NextResponse.json({ error: "Une erreur est survenue. Merci de réessayer ou de nous contacter." }, { status: 500 }); }
  return NextResponse.json({ id: data.id });
}

export async function DELETE(req: NextRequest) {
  const userId = await getUserId(req);
  if (!userId) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const { id } = await req.json();
  const { error } = await adminClient()
    .from("saved_bridles")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);

  if (error) { console.error("saved-bridles:", error.message); return NextResponse.json({ error: "Une erreur est survenue. Merci de réessayer ou de nous contacter." }, { status: 500 }); }
  return NextResponse.json({ ok: true });
}
