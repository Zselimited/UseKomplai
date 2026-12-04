import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import "../globals.css";

// Rulla brand font (brand guidelines): Poppins Bold for headings, Poppins
// Regular for body text.
const poppins = Poppins({
  variable: "--font-brand",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Rulla | Business Compliance Made Simpler",
  description:
    "Understand, assess and organise business compliance with Rulla.",
};

// A separate root layout (no Header/Footer) so the signup/login split-screen
// takes the full viewport, matching a focused auth experience instead of
// sitting awkwardly under the marketing site chrome.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={poppins.variable}>
      <body>{children}</body>
    </html>
  );
}
