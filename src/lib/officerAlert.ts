/**
 * Server-only: emails the Rulla officers the moment a business enters a
 * CAC number that needs checking, so they can look it up on the CAC public
 * search and approve it on the admin dashboard. The business never sees
 * this message.
 *
 * Uses the same Resend setup as the reminder emails (RESEND_API_KEY and
 * REMINDER_FROM_EMAIL). OFFICER_ALERT_EMAIL on Vercel overrides the
 * default address; several addresses can be separated by commas.
 *
 * Never import this from a Client Component, it reads secret keys.
 */

const DEFAULT_OFFICER_EMAIL = "hellorulla@gmail.com";

export type CacAlertDetails = {
  businessName: string;
  cacNumber: string;
  businessType: string;
  state: string | null;
  industry: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  adminUrl: string;
};

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function alertHtml(d: CacAlertDetails): string {
  const rows: [string, string | null][] = [
    ["Business", d.businessName],
    ["CAC number", d.cacNumber],
    ["Legal structure", d.businessType],
    ["State", d.state],
    ["Industry", d.industry],
    ["Owner", d.ownerName || "Not given"],
    ["Phone", d.ownerPhone],
    ["Email", d.ownerEmail],
  ];
  const tableRows = rows
    .filter((r): r is [string, string] => !!r[1])
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#6b6884">${label}</td><td style="padding:6px 0;font-weight:600;color:#1e1e1e">${escapeHtml(value)}</td></tr>`
    )
    .join("");
  return `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;color:#1e1e1e">
    <h2 style="color:#322a72;margin:0 0 4px">New CAC number to confirm</h2>
    <p style="margin:0 0 16px;color:#6b6884">A business just entered its CAC number on Rulla.</p>
    <table style="border-collapse:collapse;font-size:14px;margin-bottom:20px">${tableRows}</table>
    <p style="margin:0 0 10px">1. Search the number on the CAC public search:</p>
    <p style="margin:0 0 18px"><a href="https://search.cac.gov.ng/home" style="color:#322a72;font-weight:700">Open CAC search</a></p>
    <p style="margin:0 0 10px">2. Approve it, record an issue, or reject it:</p>
    <p style="margin:0 0 24px"><a href="${escapeHtml(d.adminUrl)}" style="display:inline-block;background:#322a72;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700">Open on admin dashboard</a></p>
    <p style="font-size:12px;color:#6b6884">Sent automatically by Rulla.</p>
  </div>`;
}

function alertText(d: CacAlertDetails): string {
  return [
    "New CAC number to confirm on Rulla",
    "",
    `Business: ${d.businessName}`,
    `CAC number: ${d.cacNumber}`,
    `Legal structure: ${d.businessType}`,
    d.state ? `State: ${d.state}` : null,
    d.industry ? `Industry: ${d.industry}` : null,
    `Owner: ${d.ownerName || "Not given"}`,
    d.ownerPhone ? `Phone: ${d.ownerPhone}` : null,
    d.ownerEmail ? `Email: ${d.ownerEmail}` : null,
    "",
    "1. Search the number on the CAC public search: https://search.cac.gov.ng/home",
    `2. Approve it, record an issue, or reject it: ${d.adminUrl}`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

/** Emails the officers. True if the email was accepted for delivery. */
export async function sendCacOfficerAlert(details: CacAlertDetails): Promise<boolean> {
  const resendKey = process.env.RESEND_API_KEY;
  const emails = (process.env.OFFICER_ALERT_EMAIL || DEFAULT_OFFICER_EMAIL)
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  if (!resendKey || emails.length === 0) return false;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.REMINDER_FROM_EMAIL || "Rulla <onboarding@resend.dev>",
        to: emails,
        subject: `CAC to confirm: ${details.businessName} (${details.cacNumber})`,
        html: alertHtml(details),
        // A plain-text copy alongside the HTML helps the email land in the inbox.
        text: alertText(details),
      }),
      signal: AbortSignal.timeout(15000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
