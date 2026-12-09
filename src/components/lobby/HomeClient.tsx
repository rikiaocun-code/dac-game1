"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, KeyRound, PlusCircle, Spade } from "lucide-react";
import { DEFAULT_ROOM_SETTINGS } from "@/lib/game/defaults";
import type { RoomSettings } from "@/lib/game/types";
import { JoinRoomPanel } from "@/components/lobby/JoinRoomPanel";
import { RoomSettingsEditor } from "@/components/admin/RoomSettingsEditor";
import {
  Button,
  Card,
  ErrorBanner,
  SectionHeading,
  TextInput,
} from "@/components/ui/Primitives";

export function HomeClient({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"join" | "create">("join");
  const [adminPassword, setAdminPassword] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [settings, setSettings] = useState<RoomSettings>(() => ({
    ...DEFAULT_ROOM_SETTINGS,
    sharedRoundConfig: {
      ...DEFAULT_ROOM_SETTINGS.sharedRoundConfig,
      rankPrizes: [...DEFAULT_ROOM_SETTINGS.sharedRoundConfig.rankPrizes] as [
        number,
        number,
        number,
        number,
        number,
      ],
    },
    perRoundConfigs: {},
  }));
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPassword.trim().length < 4) {
      setCreateError("管理者パスワード／PINは4文字以上で設定してください。");
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adminPassword: adminPassword.trim(),
          settings,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "ルーム作成に失敗しました。");
      }
      router.push(`/r/${data.code}/admin`);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "ルーム作成に失敗しました。"
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 py-8 sm:py-12">
      {/* タイトルヘッダー */}
      <header className="mb-8 text-center">
        <div className="mx-auto mb-3 inline-flex h-10 w-10 items-center justify-center rounded-[6px] border border-[rgba(197,160,89,0.35)] bg-[#132E23] text-[#C5A059]">
          <Spade className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <h1 className="font-display text-2xl font-semibold tracking-wider text-[#EFECE6]">
          大富豪 × オークション
        </h1>
        <p className="mt-1.5 text-xs tracking-wide text-[#9AAFA4]">
          対面トランプ戦・投資オークション コンパニオン卓
        </p>
      </header>

      {/* モード切替タブ */}
      <div className="mb-5 grid grid-cols-2 rounded-[6px] border border-[rgba(197,160,89,0.22)] bg-[#132E23] p-1">
        <button
          type="button"
          onClick={() => setMode("join")}
          className={`h-10 rounded-[4px] text-sm font-medium transition-colors cursor-pointer ${
            mode === "join"
              ? "bg-[#C5A059] text-[#0D241B]"
              : "text-[#9AAFA4] hover:text-[#EFECE6]"
          }`}
        >
          ルームに参加
        </button>
        <button
          type="button"
          onClick={() => setMode("create")}
          className={`h-10 rounded-[4px] text-sm font-medium transition-colors cursor-pointer ${
            mode === "create"
              ? "bg-[#C5A059] text-[#0D241B]"
              : "text-[#9AAFA4] hover:text-[#EFECE6]"
          }`}
        >
          ルームを作成
        </button>
      </div>

      {mode === "join" ? (
        <JoinRoomPanel initialCode={initialCode} />
      ) : (
        <form onSubmit={handleCreateRoom} className="space-y-4">
          <Card accent>
            <SectionHeading
              title="新規ルーム作成"
              subtitle="4桁のルームコードを発行し、ホスト管理画面へ進みます"
            />

            <div className="mt-4 space-y-4">
              <TextInput
                id="admin-password-input"
                type="password"
                label="管理者パスワード／PIN（4文字以上）"
                placeholder="例: 1234 または任意のパスワード"
                helperText="このPINを使えば別のスマホ・PCからでもホスト管理画面へアクセスできます"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                autoComplete="new-password"
              />

              <div className="border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="flex w-full items-center justify-between text-xs text-[#9AAFA4] hover:text-[#EFECE6] cursor-pointer"
                >
                  <span>
                    詳細ルール設定（初期値: 3R / 3卓 / 30,000 でんたトーくん /
                    フリップボード）
                  </span>
                  {showAdvanced ? (
                    <ChevronUp className="h-4 w-4" strokeWidth={1.5} />
                  ) : (
                    <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
                  )}
                </button>

                {showAdvanced && (
                  <div className="mt-4 border-t border-white/10 pt-4">
                    <RoomSettingsEditor
                      value={settings}
                      onChange={setSettings}
                    />
                  </div>
                )}
              </div>

              <ErrorBanner message={createError} />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={creating || adminPassword.trim().length < 4}
              >
                {creating ? (
                  "ルームを作成中..."
                ) : (
                  <>
                    <PlusCircle className="h-4 w-4" strokeWidth={1.5} />
                    ルームを作成して管理画面へ
                  </>
                )}
              </Button>
            </div>
          </Card>

          <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-[#9AAFA4]">
            <KeyRound className="h-3.5 w-3.5" strokeWidth={1.5} />
            ルール設定はルーム作成後の待機中・ラウンド間にも変更可能です
          </p>
        </form>
      )}
    </main>
  );
}
