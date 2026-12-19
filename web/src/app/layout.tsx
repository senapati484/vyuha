import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vyuha — Chess Engine & Bot Ladder",
  description:
    "Play against Vyuha, a from-scratch Rust chess engine compiled to WebAssembly with explainable reasoning traces and human-style bots.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
