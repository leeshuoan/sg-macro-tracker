import { NextResponse } from "next/server";
import { z } from "zod";
import { lookupSgNutrition } from "@/lib/nutrition-engine";
import { authenticateApiRequest } from "@/lib/telegram-auth";

const LookupRequestSchema = z.object({
  query: z.string().trim().min(1, "Please enter a food or drink to look up").max(400),
  forceWebSearch: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  try {
    const auth = await authenticateApiRequest(request);
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const parsed = LookupRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 }
      );
    }

    const result = await lookupSgNutrition(parsed.data.query, {
      forceWebSearch: parsed.data.forceWebSearch,
      userId: auth.user.userId,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[api/lookup] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lookup failed" },
      { status: 500 }
    );
  }
}
