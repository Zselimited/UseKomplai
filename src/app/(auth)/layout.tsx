import type { Metadata } from "next";
import { Roboto } from "next/font/google";
import "../globals.css";

// Rulla font: Roboto for headings and body text.
const roboto = Roboto({
  variable: "--font-brand",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Rulla | Know what your business owes, and when",
  description:
    "Rulla shows Nigerian businesses which filings apply to them, when each one is due, and reminds them before the deadline.",
};

// A separate root layout (no Header/Footer) so the signup/login split-screen
// takes the full viewport, matching a focused auth experience instead of
// sitting awkwardly under the marketing site chrome.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={roboto.variable}>
      <body>{children}</body>
    </html>
  );
}
