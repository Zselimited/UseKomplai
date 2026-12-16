/**
 * Server-only: sends email through Resend (RESEND_API_KEY) from
 * REMINDER_FROM_EMAIL, with Rulla's email layout. Never import this from a
 * Client Component, it reads secret keys.
 */

export type EmailResult = { ok: true } | { ok: false; error: string };

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://www.getrulla.com").replace(/\/$/, "");
}

/** Wraps body HTML in the Rulla email frame: logo bar, content, footer. */
export function emailLayout(bodyHtml: string, footerNote?: string): string {
  return `
  <div style="background:#f4f2fa;padding:24px 12px;font-family:Arial,Helvetica,sans-serif">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">
      <div style="background:#322a72;padding:16px 24px">
        <span style="color:#ffffff;font-size:20px;font-weight:700;letter-spacing:-0.01em">Rulla</span>
      </div>
      <div style="padding:24px;color:#1e1e1e;font-size:15px;line-height:1.6">
        ${bodyHtml}
      </div>
      <div style="padding:16px 24px;border-top:1px solid #eeecf5;color:#6b6884;font-size:12px;line-height:1.5">
        ${footerNote ? `${footerNote}<br/><br/>` : ""}
        Rulla gives general compliance information, not legal, tax or accounting advice.
      </div>
    </div>
  </div>`;
}

/** A solid indigo button for emails. */
export function emailButton(label: string, href: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:#322a72;color:#ffffff;padding:11px 20px;border-radius:999px;text-decoration:none;font-weight:700;font-size:14px">${escapeHtml(label)}</a>`;
}

export async function sendEmail(args: { to: string | string[]; subject: string; html: string; text: string }): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, error: "Missing RESEND_API_KEY" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.REMINDER_FROM_EMAIL || "Rulla <onboarding@resend.dev>",
        to: args.to,
        subject: args.subject,
        html: args.html,
        text: args.text,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, error: `Resend ${res.status}: ${body.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Lower-cased, de-duplicated, valid-looking addresses. */
export function cleanEmails(list: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  for (const raw of list) {
    const e = (raw ?? "").trim().toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) seen.add(e);
  }
  return [...seen];
}
