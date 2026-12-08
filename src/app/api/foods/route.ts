import { NextResponse } from "next/server";
import { z } from "zod";
import { listSgFoods, slugifyFood, upsertSgFood } from "@/lib/repository";
import { authenticateApiRequest } from "@/lib/telegram-auth";
import type { FoodCategory, FoodScope } from "@/types/nutrition";

const CreateFoodSchema = z.object({
  name: z.string().trim().min(1).max(160),
  brand: z.string().trim().nullable().optional().default(null),
  category: z
    .enum([
      "hawker",
      "fast_food",
      "bubble_tea",
      "kopitiam",
      "cafe_bakery",
      "supermarket",
      "protein_bowl",
      "other",
    ])
    .default("other"),
  aliases: z.array(z.string().trim()).optional().default([]),
  serving_desc: z.string().trim().min(1).max(120).default("1 serving"),
  calories: z.number().nonnegative().max(10000),
  protein_g: z.number().nonnegative().max(500),
  carbs_g: z.number().nonnegative().max(1000),
  fat_g: z.number().nonnegative().max(500),
  source_type: z
    .enum(["hpb_sg", "brand_official", "web_grounded", "user_verified", "estimate"])
    .default("user_verified"),
  source_name: z.string().trim().nullable().optional().default("User Verified SG Entry"),
  source_url: z.string().trim().nullable().optional().default(null),
  notes: z.string().trim().nullable().optional().default(null),
});

export async function GET(request: Request) {
  try {
    const auth = await authenticateApiRequest(request);
    if (!auth.ok) return auth.response;
    const user = auth.user;

    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? "";
    const category = (searchParams.get("category") ?? "all") as
      | FoodCategory
      | "all";
    const rawScope = searchParams.get("scope") ?? "all";
    const scope: FoodScope =
      rawScope === "mine" || rawScope === "sg" ? rawScope : "all";
    const limit = Math.min(Number(searchParams.get("limit") ?? "60") || 60, 120);

    const foods = await listSgFoods({
      query: q,
      category,
      limit,
      userId: user.userId,
      scope,
    });
    return NextResponse.json({ foods });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load foods" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authenticateApiRequest(request);
    if (!auth.ok) return auth.response;
    const user = auth.user;

    const body = await request.json();
    const parsed = CreateFoodSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid food entry" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const slug = slugifyFood(`${d.brand ?? "custom"}-${d.name}-${d.serving_desc}`);
    const saved = await upsertSgFood({
      slug,
      name: d.name,
      brand: d.brand || null,
      category: d.category,
      aliases: Array.from(
        new Set([d.name.toLowerCase(), ...d.aliases.map((a) => a.toLowerCase())])
      ),
      serving_desc: d.serving_desc,
      calories: Math.round(d.calories),
      protein_g: Math.round(d.protein_g * 10) / 10,
      carbs_g: Math.round(d.carbs_g * 10) / 10,
      fat_g: Math.round(d.fat_g * 10) / 10,
      source_type: d.source_type,
      source_name: d.source_name || null,
      source_url: d.source_url || null,
      notes: d.notes || null,
      owner_user_id: user.userId,
    });

    return NextResponse.json({ food: saved }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save food" },
      { status: 500 }
    );
  }
}
