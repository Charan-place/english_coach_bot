import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { getModels } from "@/lib/openrouter";

export async function GET(req) {
  const user = getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  try {
    const models = await getModels();
    const envDefault = process.env.OPENROUTER_DEFAULT_MODEL || "";
    const fallback = models.some((m) => m.id === envDefault) ? envDefault : models[0]?.id || null;
    return NextResponse.json({ models, default: fallback });
  } catch (e) {
    return NextResponse.json(
      { error: "Couldn't load models from OpenRouter. Check OPENROUTER_API_KEY in .env. " + e.message },
      { status: 502 }
    );
  }
}
