import React from "react";
import { PlayerRoomClient } from "@/components/room/PlayerRoomClient";

export default async function PlayerRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <PlayerRoomClient roomCode={code.toUpperCase()} />;
}
