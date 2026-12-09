import React from "react";
import { AdminClient } from "@/components/admin/AdminClient";

export default async function AdminPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <AdminClient roomCode={code.toUpperCase()} />;
}
