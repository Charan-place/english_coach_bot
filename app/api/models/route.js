import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { getModels } from "@/lib/openrouter";

export async function GET(req) {
  const user = getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  try {
    const models = await getModels();
    return NextResponse.json({ models, default: process.env.OPENROUTER_DEFAULT_MODEL || null });
  } catch (e) {
    return NextResponse.json(
      { error: "Couldn't load models from OpenRouter. Check OPENROUTER_API_KEY in .env. " + e.message },
      { status: 502 }
    );
  }
}
