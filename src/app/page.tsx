import React from "react";
import { HomeClient } from "@/components/lobby/HomeClient";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const params = await searchParams;
  const initialCode =
    typeof params.code === "string" ? params.code.toUpperCase() : "";

  return <HomeClient initialCode={initialCode} />;
}
