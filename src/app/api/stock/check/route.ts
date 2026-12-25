import { NextResponse } from "next/server";
import { availableQuantity } from "@/lib/stock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug   = searchParams.get("slug");
  const colour = searchParams.get("colour");
  const size   = searchParams.get("size");

  if (!slug || !colour) {
    return NextResponse.json({ error: "Paramètres manquants" }, { status: 400 });
  }

  const quantity = await availableQuantity(slug, colour, size);
  return NextResponse.json({
    quantity,
    inStock: quantity === null || quantity > 0,
  });
}
