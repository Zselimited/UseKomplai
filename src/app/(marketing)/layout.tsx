import type { Metadata } from "next";
import { Roboto } from "next/font/google";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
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

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={roboto.variable}>
      <body>
        <Header />
        {children}
        <Footer />
      </body>
    </html>
  );
}
