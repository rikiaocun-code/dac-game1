"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { RoomStatePayload } from "@/lib/game/types";

interface UseRoomRealtimeOptions {
  roomCode: string;
  sessionToken: string | null;
  enabled?: boolean;
}

interface UseRoomRealtimeResult {
  state: RoomStatePayload | null;
  loading: boolean;
  error: string | null;
  connected: boolean;
  refetch: () => Promise<void>;
}

const DEBOUNCE_MS = 200;

export function useRoomRealtime({
  roomCode,
  sessionToken,
  enabled = true,
}: UseRoomRealtimeOptions): UseRoomRealtimeResult {
  const [state, setState] = useState<RoomStatePayload | null>(null);
  const [fetchedKey, setFetchedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  const normalizedCode = roomCode.toUpperCase();
  const currentKey = `${normalizedCode}:${sessionToken ?? ""}`;
  const isStaleKey = !enabled || fetchedKey !== currentKey;
  const safeState = isStaleKey ? null : state;
  const safeLoading = !enabled ? false : isStaleKey ? true : loading;
  const roomId = safeState?.room.id ?? null;

  // 古いレスポンスによる表示巻き戻り防止（単調増加シーケンス番号 + AbortController）
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchState = useCallback(async () => {
    if (!enabled || !normalizedCode) return;

    const mySeq = ++seqRef.current;
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const headers: HeadersInit = {};
      if (sessionToken) {
        headers["x-player-token"] = sessionToken;
      }

      const res = await fetch(`/api/rooms/${normalizedCode}/state`, {
        method: "GET",
        headers,
        cache: "no-store",
        signal: controller.signal,
      });

      // 新しいリクエストが既に開始されていれば破棄
      if (mySeq !== seqRef.current) return;

      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error || `状態の取得に失敗しました (${res.status})`);
      }

      const data = (await res.json()) as RoomStatePayload;
      if (mySeq !== seqRef.current) return;

      setState(data);
      setFetchedKey(currentKey);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (mySeq !== seqRef.current) return;
      setError(err instanceof Error ? err.message : "通信エラーが発生しました");
    } finally {
      if (mySeq === seqRef.current) {
        setLoading(false);
      }
    }
  }, [enabled, normalizedCode, sessionToken, currentKey]);

  const scheduleRefetch = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      void fetchState();
    }, DEBOUNCE_MS);
  }, [fetchState]);

  // enabled=false や sessionToken 切替時は古い state を必ず破棄してレースコンディションを防止
  useEffect(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    seqRef.current += 1;

    if (!enabled) {
      setState(null);
      setFetchedKey(null);
      setError(null);
      setLoading(false);
      return;
    }

    setState(null);
    setFetchedKey(null);
    setError(null);
    setLoading(true);
    void fetchState();

    return () => {
      if (abortRef.current) abortRef.current.abort();
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [enabled, fetchState]);

  // スリープ復帰・タブ復帰時に最新状態を即時再取得
  useEffect(() => {
    if (!enabled) return;
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchState();
      }
    };
    const handleOnline = () => {
      void fetchState();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
    };
  }, [enabled, fetchState]);

  // Supabase Realtime 購読（roomId 確定後にチャネル確立）
  useEffect(() => {
    if (!enabled || !roomId) return;

    let supabase;
    try {
      supabase = getSupabaseBrowserClient();
    } catch {
      return;
    }

    const channel = supabase
      .channel(`room:${roomId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
        scheduleRefetch
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "players",
          filter: `room_id=eq.${roomId}`,
        },
        scheduleRefetch
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "round_assignments",
          filter: `room_id=eq.${roomId}`,
        },
        scheduleRefetch
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "auction_slots",
          filter: `room_id=eq.${roomId}`,
        },
        scheduleRefetch
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "sealed_bid_receipts",
          filter: `room_id=eq.${roomId}`,
        },
        scheduleRefetch
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "prediction_receipts",
          filter: `room_id=eq.${roomId}`,
        },
        scheduleRefetch
      )
      .subscribe((status) => {
        setConnected(status === "SUBSCRIBED");
      });

    return () => {
      setConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [enabled, roomId, scheduleRefetch]);

  return {
    state: safeState,
    loading: safeLoading,
    error,
    connected,
    refetch: fetchState,
  };
}
