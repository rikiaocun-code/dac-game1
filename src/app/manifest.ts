import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "大富豪 × オークション投資ゲーム",
    short_name: "大富豪×競売",
    description:
      "対面トランプ大富豪と事前オークション・1位予想を進行するコンパニオンWebアプリ",
    start_url: "/",
    display: "standalone",
    background_color: "#0D241B",
    theme_color: "#0D241B",
  };
}
