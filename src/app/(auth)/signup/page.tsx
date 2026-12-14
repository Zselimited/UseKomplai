import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import SignupForm from "./SignupForm";

export const metadata: Metadata = {
  title: "Sign up | Rulla",
};

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") ? next : "/start";

  return (
    <main className="auth-split">
      <div className="auth-split-visual">
        <Link href="/" className="auth-split-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-rulla.png" alt="Rulla" className="brand-logo" />
        </Link>
        <div className="auth-split-copy">
          <h1>
            Never miss a filing <span className="accent">again.</span>
          </h1>
          <p>
            Keep your CAC, VAT, PAYE and tax dates on one dashboard, with a
            reminder before each one is due.
          </p>
        </div>
        <div className="auth-split-photo">
          <Image src="/images/founder-laptop-win.jpg" alt="A business owner celebrating at her laptop" fill sizes="420px" />
        </div>
      </div>

      <div className="auth-split-form">
        <div className="auth-split-card">
          <h2>Create your account</h2>
          <p className="muted">
            Takes a minute. Next, we&apos;ll ask a few questions about your
            business.
          </p>
          <SignupForm next={safeNext} />
        </div>
      </div>
    </main>
  );
}
