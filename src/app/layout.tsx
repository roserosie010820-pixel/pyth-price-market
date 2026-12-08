import "./polyfills";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pyth Price Market — binary prediction market on Solana devnet",
  description:
    "Binary prediction market settled by Pyth price. Built on pm-AMM: create a market, trade YES/NO in one click, settle and claim. Devnet only.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, background: "#0b0e14", color: "#e6e9ef" }}>
        {children}
      </body>
    </html>
  );
}
