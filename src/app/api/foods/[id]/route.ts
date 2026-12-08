import { NextResponse } from "next/server";
import { deleteUserSgFood } from "@/lib/repository";
import { authenticateApiRequest } from "@/lib/telegram-auth";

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
      return NextResponse.json({ error: "Missing food ID" }, { status: 400 });
    }

    const deleted = await deleteUserSgFood(user.userId, id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Saved food not found (or not owned by you)" },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("[api/foods DELETE] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete saved food" },
      { status: 500 }
    );
  }
}
