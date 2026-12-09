import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/auth/session";
import { findRoomByCode } from "@/lib/game/room-loader";

const forceActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("LOCK_PREDICTION") }),
  z.object({ action: z.literal("UNLOCK_PREDICTION") }),
  z.object({
    action: z.literal("FORCE_REVEAL_SLOT"),
    slotId: z.string().uuid(),
  }),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const room = await findRoomByCode(code);
    if (!room) {
      return NextResponse.json(
        { error: "指定されたルームが見つかりません。" },
        { status: 404 }
      );
    }

    if (!(await isAdminAuthenticated(room.id, room.code))) {
      return NextResponse.json(
        { error: "管理者認証が必要です。" },
        { status: 401 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = forceActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "入力内容が不正です。" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    if (
      parsed.data.action === "LOCK_PREDICTION" ||
      parsed.data.action === "UNLOCK_PREDICTION"
    ) {
      if (room.status !== "PREDICTION") {
        return NextResponse.json(
          { error: "1位予想フェーズ中のみロック状態を変更できます。" },
          { status: 409 }
        );
      }

      const nextLocked = parsed.data.action === "LOCK_PREDICTION";
      const { error } = await supabase
        .from("rooms")
        .update({ is_prediction_locked: nextLocked })
        .eq("id", room.id);

      if (error) throw error;
      return NextResponse.json({ ok: true, isPredictionLocked: nextLocked });
    }

    // FORCE_REVEAL_SLOT（先頭未確定スロットのみ開票可）
    const { data: targetSlot } = await supabase
      .from("auction_slots")
      .select("id, round_number, auction_table_index")
      .eq("id", parsed.data.slotId)
      .eq("room_id", room.id)
      .maybeSingle();

    if (!targetSlot) {
      return NextResponse.json(
        { error: "対象のスロットが見つかりません。" },
        { status: 404 }
      );
    }

    const { data: firstOpen } = await supabase
      .from("auction_slots")
      .select("id")
      .eq("room_id", room.id)
      .eq("round_number", targetSlot.round_number)
      .eq("auction_table_index", targetSlot.auction_table_index)
      .neq("status", "LOCKED")
      .order("slot_index", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!firstOpen || firstOpen.id !== targetSlot.id) {
      return NextResponse.json(
        { error: "前のスロットが確定するまでこのスロットは開票できません。" },
        { status: 409 }
      );
    }

    const { data, error } = await supabase.rpc("rpc_reveal_sealed_slot", {
      p_room_id: room.id,
      p_slot_id: parsed.data.slotId,
    });

    if (error) throw error;
    return NextResponse.json({ ok: true, result: data });
  } catch (err) {
    console.error("[POST /api/rooms/[code]/admin/force-action]", err);
    return NextResponse.json(
      { error: "強制操作の実行に失敗しました。" },
      { status: 500 }
    );
  }
}
