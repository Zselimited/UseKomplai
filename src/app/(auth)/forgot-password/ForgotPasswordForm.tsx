"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import { IconMail, IconArrowRight } from "@/components/icons";

function friendlyError(message: string): string {
  if (/rate limit|too many|seconds/i.test(message)) {
    return "Too many reset emails were requested. Please wait a few minutes and try again.";
  }
  return "We couldn't send the reset email just now. Please try again in a minute.";
}

export default function ForgotPasswordForm({ linkFailed = false }: { linkFailed?: boolean }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });

    setSubmitting(false);

    if (resetError) {
      setError(friendlyError(resetError.message));
      return;
    }

    setSent(true);
  }

  if (sent) {
    return (
      <div className="notice">
        If there&apos;s a Rulla account for <strong>{email}</strong>, we&apos;ve sent it a link to
        choose a new password. It can take a couple of minutes to arrive, so check your spam
        folder too. The link works for one hour.
      </div>
    );
  }

  return (
    <>
      {linkFailed && (
        <p className="error-text" style={{ marginBottom: "1rem" }}>
          That reset link didn&apos;t work. It may have expired or already been used. Enter your email
          below and we&apos;ll send a new one.
        </p>
      )}
      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <div className="field-input-group">
            <IconMail />
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
        </div>

        {error && <p className="error-text">{error}</p>}

        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={submitting}>
          {submitting ? "Sending..." : "Send reset link"}
          <IconArrowRight className="btn-arrow" />
        </button>
      </form>

      <p className="muted" style={{ marginTop: "1.5rem" }}>
        Remembered it? <Link href="/login">Log in</Link>
      </p>
    </>
  );
}
