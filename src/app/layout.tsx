import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_JP, Shippori_Mincho } from "next/font/google";
import "./globals.css";

const shipporiMincho = Shippori_Mincho({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-serif",
  display: "swap",
});

const notoSansJp = Noto_Sans_JP({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans-jp",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "大富豪 × オークション投資ゲーム",
  description:
    "対面のトランプ大富豪と事前オークション・1位予想を進行するコンパニオンWebアプリ",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "大富豪×競売",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#0D241B",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ja"
      className={`${shipporiMincho.variable} ${notoSansJp.variable} ${inter.variable}`}
    >
      <body className="min-h-dvh bg-[#0D241B] text-[#EFECE6] antialiased selection:bg-[#C5A059]/30 selection:text-[#EFECE6]">
        {children}
      </body>
    </html>
  );
}
