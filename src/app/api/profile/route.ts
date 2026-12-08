import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrCreateProfile, updateProfileGoals } from "@/lib/repository";
import { authenticateApiRequest } from "@/lib/telegram-auth";

const UpdateProfileSchema = z.object({
  display_name: z.string().trim().min(1).max(60).optional(),
  daily_calories: z.number().int().min(800).max(8000).optional(),
  daily_protein_g: z.number().int().min(20).max(500).optional(),
  daily_carbs_g: z.number().int().min(0).max(1000).optional(),
  daily_fat_g: z.number().int().min(10).max(300).optional(),
});

export async function GET(request: Request) {
  try {
    const auth = await authenticateApiRequest(request);
    if (!auth.ok) return auth.response;
    const user = auth.user;
    const profile = await getOrCreateProfile(user.userId, {
      telegramId: user.telegramId,
      displayName: user.displayName,
    });
    return NextResponse.json({ profile });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load profile" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await authenticateApiRequest(request);
    if (!auth.ok) return auth.response;
    const user = auth.user;
    const body = await request.json();
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid goal values" },
        { status: 400 }
      );
    }

    const profile = await updateProfileGoals(user.userId, parsed.data);
    return NextResponse.json({ profile });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update goals" },
      { status: 500 }
    );
  }
}
