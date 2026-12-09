import { feedResponse } from "@/lib/openai-feed-response";

// Flux produits pour ChatGPT Business Hub — format jsonl
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return feedResponse("jsonl");
}
