import { NextResponse } from "next/server";
import { deleteMealLog } from "@/lib/repository";
import { authenticateApiRequest } from "@/lib/telegram-auth";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = authenticateApiRequest(request);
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
