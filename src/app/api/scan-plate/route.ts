import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { areAccesLaDate, type StareAcces } from "@/lib/acces-rute";
import { inLimita, MESAJ_LIMITA } from "@/lib/limita-rata";

// Clientul se creează la primul apel (cheia e citită atunci), nu la încărcarea rutei.
let _anthropic: Anthropic | null = null;
function getAnthropic() {
  if (!_anthropic) {
    _anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return _anthropic!;
}

// Fiecare apel este un apel platit catre Anthropic. Ruta era complet deschisa:
// oricine de pe internet putea rula un curl in bucla pe cheia platformei.
const DIMENSIUNE_MAXIMA = 8 * 1024 * 1024; // 8 MB
const TIPURI_PERMISE = ["image/jpeg", "image/png", "image/gif", "image/webp"];

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ plate: null, error: "Neautorizat" }, { status: 401 });
  }

  // Doar conturi cu plan valabil (sau angajații lor) și cel mult 30 de scanări pe
  // oră per utilizator: altfel orice cont nou ar putea rula scanări plătite în buclă.
  const { data: stare } = await supabase.rpc("stare_acces");
  if (!areAccesLaDate((stare ?? null) as unknown as StareAcces | null)) {
    return NextResponse.json({ plate: null, error: "Contul nu are un plan activ." }, { status: 403 });
  }
  if (!(await inLimita(`scan:${user.id}`, 3600, 30))) {
    return NextResponse.json({ plate: null, error: MESAJ_LIMITA }, { status: 429 });
  }

  const formData = await request.formData();
  const image = formData.get("image") as File | null;

  if (!image) {
    return NextResponse.json({ plate: null, error: "No image provided" }, { status: 400 });
  }

  if (image.size > DIMENSIUNE_MAXIMA) {
    return NextResponse.json({ plate: null, error: "Imagine prea mare (max 8 MB)" }, { status: 413 });
  }

  if (image.type && !TIPURI_PERMISE.includes(image.type)) {
    return NextResponse.json({ plate: null, error: "Format de imagine nesuportat" }, { status: 415 });
  }

  const bytes = await image.arrayBuffer();
  const base64 = Buffer.from(bytes).toString("base64");
  const mediaType = (
    image.type === "image/png" ? "image/png" :
    image.type === "image/gif" ? "image/gif" :
    image.type === "image/webp" ? "image/webp" :
    "image/jpeg"
  ) as "image/jpeg" | "image/png" | "image/gif" | "image/webp";

  const response = await getAnthropic().messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 50,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: mediaType, data: base64 },
          },
          {
            type: "text",
            text: `Extract the Romanian license plate number from this image.
Romanian plates follow these formats:
- "B 123 ABC" (Bucharest: 1 letter + 3 digits + 3 letters)
- "CJ 12 ABC" (county: 2 letters + 2-3 digits + 2-3 letters)

Return ONLY the plate number formatted as "XX 123 ABC" with single spaces. If no plate is visible or readable, return exactly: null`,
          },
        ],
      },
    ],
  });

  const text =
    response.content[0].type === "text" ? response.content[0].text.trim() : "";

  if (text === "null" || !text) {
    return NextResponse.json({ plate: null });
  }

  // Validate it matches a Romanian plate pattern
  const platePattern = /^[A-Z]{1,2}\s+\d{2,3}\s+[A-Z]{2,3}$/;
  // Also try to extract it if Claude returned extra text
  const extractPattern = /\b([A-Z]{1,2})\s*(\d{2,3})\s*([A-Z]{2,3})\b/;
  const match = text.match(extractPattern);

  if (!match) {
    return NextResponse.json({ plate: null });
  }

  const plate = `${match[1]} ${match[2]} ${match[3]}`;
  return NextResponse.json({ plate });
}
