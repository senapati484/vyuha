import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, JetBrains_Mono, Yatra_One } from "next/font/google";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const yatraOne = Yatra_One({
  subsets: ["devanagari", "latin"],
  weight: "400",
  variable: "--font-yatra",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e8e4da" },
    { media: "(prefers-color-scheme: dark)", color: "#090d14" },
  ],
};

export const metadata: Metadata = {
  title: "Vyuha — Chess Engine & Bot Ladder",
  description:
    "Play against Vyuha, a from-scratch Rust chess engine compiled to WebAssembly and native Tauri v2 apps with smooth animations, reasoning traces, adaptive bots, and win-probability game review.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${bricolage.variable} ${jetbrainsMono.variable} ${yatraOne.variable}`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
