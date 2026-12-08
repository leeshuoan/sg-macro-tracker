import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidIsoDate } from "@/lib/date-sg";
import { deleteMealLog, updateMealLog } from "@/lib/repository";
import { authenticateApiRequest } from "@/lib/telegram-auth";

const UpdateMealLogSchema = z.object({
  item_name: z.string().trim().min(1).max(200).optional(),
  serving_desc: z.string().trim().min(1).max(160).optional(),
  meal_type: z
    .enum(["breakfast", "lunch", "dinner", "snack", "drink"])
    .optional(),
  logged_date: z
    .string()
    .refine(isValidIsoDate, "logged_date must be YYYY-MM-DD")
    .optional(),
  quantity: z.number().positive().max(50).optional(),
  calories: z.number().nonnegative().max(15000).optional(),
  protein_g: z.number().nonnegative().max(1000).optional(),
  carbs_g: z.number().nonnegative().max(2000).optional(),
  fat_g: z.number().nonnegative().max(1000).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateApiRequest(request);
    if (!auth.ok) return auth.response;
    const user = auth.user;
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: "Missing log ID" }, { status: 400 });
    }

    const body = await request.json();
    const parsed = UpdateMealLogSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update payload" },
        { status: 400 }
      );
    }

    const updated = await updateMealLog(user.userId, id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "Meal log not found" }, { status: 404 });
    }

    return NextResponse.json({ log: updated });
  } catch (err) {
    console.error("[api/logs PATCH] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update log" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateApiRequest(request);
    if (!auth.ok) return auth.response;
    const user = auth.user;
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: "Missing log ID" }, { status: 400 });
    }

    const deleted = await deleteMealLog(user.userId, id);
    if (!deleted) {
      return NextResponse.json({ error: "Meal log not found" }, { status: 404 });
    }
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("[api/logs DELETE] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete log" },
      { status: 500 }
    );
  }
}
