import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAdminAuthenticated, verifyPlayerToken } from "@/lib/auth/session";
import { findRoomByCode } from "@/lib/game/room-loader";

const drawBodySchema = z.object({
  candidatePlayerIds: z
    .array(z.string().uuid())
    .min(1, "抽選対象を1名以上選択してください"),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string; slotId: string }> }
) {
  try {
    const { code, slotId } = await context.params;
    const room = await findRoomByCode(code);
    if (!room) {
      return NextResponse.json(
        { error: "指定されたルームが見つかりません。" },
        { status: 404 }
      );
    }

    const token = request.headers.get("x-player-token");
    const [player, isAdmin] = await Promise.all([
      verifyPlayerToken(room.id, token),
      isAdminAuthenticated(room.id, room.code),
    ]);

    if (!isAdmin && !player) {
      return NextResponse.json(
        { error: "認証が必要です。" },
        { status: 401 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = drawBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "抽選対象を選択してください" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: slot, error: slotErr } = await supabase
      .from("auction_slots")
      .select("id, room_id, round_number, auction_table_index, status")
      .eq("id", slotId)
      .eq("room_id", room.id)
      .maybeSingle();

    if (slotErr || !slot) {
      return NextResponse.json(
        { error: "対象のスロットが見つかりません。" },
        { status: 404 }
      );
    }

    if (slot.status === "LOCKED" && !isAdmin) {
      return NextResponse.json(
        { error: "既に確定済みのスロットでは抽選できません。" },
        { status: 409 }
      );
    }

    // 当該オークション卓のメンバー一覧を取得して検証
    const { data: tableMembers, error: mErr } = await supabase
      .from("round_assignments")
      .select("player_id")
      .eq("room_id", room.id)
      .eq("round_number", slot.round_number)
      .eq("auction_table_index", slot.auction_table_index);

    if (mErr) throw mErr;

    const validMemberSet = new Set(
      (tableMembers ?? []).map((m) => m.player_id as string)
    );

    if (!isAdmin) {
      if (
        room.status !== "AUCTION" ||
        slot.round_number !== room.currentRound ||
        !validMemberSet.has(player!.playerId)
      ) {
        return NextResponse.json(
          { error: "自分が所属するオークション卓でのみ抽選できます。" },
          { status: 403 }
        );
      }
    }

    const uniqueCandidates = Array.from(
      new Set(parsed.data.candidatePlayerIds)
    ).filter((id) => validMemberSet.has(id));

    if (uniqueCandidates.length === 0) {
      return NextResponse.json(
        { error: "有効な抽選対象メンバーが選択されていません。" },
        { status: 400 }
      );
    }

    const winnerId =
      uniqueCandidates[crypto.randomInt(0, uniqueCandidates.length)];
    const drawnAt = new Date().toISOString();

    const { error: updErr } = await supabase
      .from("auction_slots")
      .update({
        drawn_candidates: uniqueCandidates,
        drawn_winner_id: winnerId,
        drawn_at: drawnAt,
        updated_by_player_id: player?.playerId ?? null,
      })
      .eq("id", slot.id);

    if (updErr) throw updErr;

    return NextResponse.json({
      ok: true,
      winnerPlayerId: winnerId,
      candidates: uniqueCandidates,
      drawnAt,
    });
  } catch (err) {
    console.error("[POST /api/rooms/[code]/slots/[slotId]/draw]", err);
    return NextResponse.json(
      { error: "COMランダム抽選に失敗しました。" },
      { status: 500 }
    );
  }
}
