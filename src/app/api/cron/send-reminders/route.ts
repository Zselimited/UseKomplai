import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { formatDate, todayInLagos } from "@/lib/filingSchedule";
import { COMPLIANCE_AREAS } from "@/lib/complianceAreas";
import { loadBusinessDeadlines, loadRecipients, type BusinessDeadlines, type DeadlineItem } from "@/lib/businessDeadlines";
import { emailButton, emailLayout, escapeHtml, sendEmail, siteUrl } from "@/lib/email";

// Runs daily at 8am Lagos time (see vercel.json). For every business and
// every person who gets its emails (members plus extra addresses):
//  - deadline reminders 7 days before, the day before and on the day
//  - an overdue alert the day after a missed deadline, then once a week
//    for up to 9 weeks
//  - on Mondays, one summary of the week ahead
// Each email is written to reminder_log BEFORE it is sent; the unique
// constraint there means a person can never get the same email twice,
// even if the job runs twice or fails halfway.

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_OVERDUE_WEEKS = 8;

const ruleNameByCode = new Map<string, string>(COMPLIANCE_AREAS.map((a) => [a.code, a.name]));
const nameOf = (code: string) => ruleNameByCode.get(code) ?? code;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function whenPhrase(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

const FOOTER = "You're getting this because this email is set to receive alerts for this business on Rulla.";

function reminderEmail(businessName: string, item: DeadlineItem) {
  const { tracker, code } = item;
  const days = tracker.daysUntilNext;
  const due = `${formatDate(tracker.next.dueDate)}${tracker.estimated ? ", estimated date" : ""}`;
  const subject =
    days === 0 ? `Due today: ${code} for ${businessName}` : `${code} due ${whenPhrase(days)} | ${businessName}`;
  const html = emailLayout(
    `<p style="margin:0 0 14px">Hello,</p>
     <p style="margin:0 0 14px">The <strong>${escapeHtml(nameOf(code))}</strong> filing for
     <strong>${escapeHtml(tracker.next.label)}</strong> is due <strong>${whenPhrase(days)}</strong> (${escapeHtml(due)})
     for <strong>${escapeHtml(businessName)}</strong>.</p>
     <p style="margin:0 0 20px">Once it's filed, mark it as filed on Rulla and we'll remind you about the next one.</p>
     ${emailButton("Open my dashboard", `${siteUrl()}/dashboard`)}`,
    FOOTER
  );
  const text = [
    `The ${nameOf(code)} filing for ${tracker.next.label} is due ${whenPhrase(days)} (${due}) for ${businessName}.`,
    "Once it's filed, mark it as filed on Rulla and we'll remind you about the next one.",
    `${siteUrl()}/dashboard`,
  ].join("\n\n");
  return { subject, html, text };
}

function overdueEmail(businessName: string, item: DeadlineItem) {
  const { tracker, code } = item;
  const late = -tracker.daysUntilNext;
  const more = tracker.overdueCount > 1 ? ` It's the oldest of ${tracker.overdueCount} ${code} filings not marked as filed yet.` : "";
  const subject = `Overdue: ${code} for ${tracker.next.label} | ${businessName}`;
  const html = emailLayout(
    `<p style="margin:0 0 14px">Hello,</p>
     <p style="margin:0 0 14px">The <strong>${escapeHtml(nameOf(code))}</strong> filing for
     <strong>${escapeHtml(tracker.next.label)}</strong> was due on <strong>${escapeHtml(formatDate(tracker.next.dueDate))}</strong>,
     ${late} day${late === 1 ? "" : "s"} ago, and it isn't marked as filed on Rulla.${escapeHtml(more)}</p>
     <p style="margin:0 0 14px">Late filings can attract penalties, so it's worth sorting out soon.</p>
     <p style="margin:0 0 20px">Already filed it? Mark it as filed on your dashboard and these alerts stop.</p>
     ${emailButton("Open my dashboard", `${siteUrl()}/dashboard`)}`,
    FOOTER
  );
  const text = [
    `The ${nameOf(code)} filing for ${tracker.next.label} was due on ${formatDate(tracker.next.dueDate)}, ${late} day${late === 1 ? "" : "s"} ago, and it isn't marked as filed on Rulla.${more}`,
    "Late filings can attract penalties, so it's worth sorting out soon.",
    "Already filed it? Mark it as filed on your dashboard and these alerts stop.",
    `${siteUrl()}/dashboard`,
  ].join("\n\n");
  return { subject, html, text };
}

function summaryEmail(b: BusinessDeadlines) {
  const overdue = b.items.filter((i) => i.tracker.daysUntilNext < 0);
  const soon = b.items.filter((i) => i.tracker.daysUntilNext >= 0 && i.tracker.daysUntilNext <= 14);
  const later = b.items.filter((i) => i.tracker.daysUntilNext > 14);

  const parts: string[] = [];
  if (overdue.length) parts.push(`${overdue.length} overdue`);
  if (soon.length) parts.push(`${soon.length} due in the next 2 weeks`);
  const subject = parts.length ? `Your week: ${parts.join(", ")} | ${b.businessName}` : `All clear this week | ${b.businessName}`;

  const line = (i: DeadlineItem, note: string) =>
    `<li style="margin:0 0 6px"><strong>${escapeHtml(nameOf(i.code))}</strong> (${escapeHtml(i.tracker.next.label)}): ${escapeHtml(note)}</li>`;
  const section = (title: string, color: string, items: string[]) =>
    items.length
      ? `<p style="margin:18px 0 6px;font-weight:700;color:${color}">${title}</p><ul style="margin:0;padding-left:18px">${items.join("")}</ul>`
      : "";

  const html = emailLayout(
    `<p style="margin:0 0 6px">Good morning,</p>
     <p style="margin:0">Here's where <strong>${escapeHtml(b.businessName)}</strong> stands this week.</p>
     ${section("Overdue", "#b42318", overdue.map((i) => line(i, `was due ${formatDate(i.tracker.next.dueDate)}`)))}
     ${section("Due in the next 2 weeks", "#cc4e00", soon.map((i) => line(i, `due ${formatDate(i.tracker.next.dueDate)}${i.tracker.estimated ? " (estimated)" : ""}`)))}
     ${section("Coming up later", "#322a72", later.map((i) => line(i, `due ${formatDate(i.tracker.next.dueDate)}`)))}
     ${!overdue.length && !soon.length ? `<p style="margin:18px 0 0">Nothing needs your attention this week.</p>` : ""}
     <p style="margin:22px 0 0">${emailButton("Open my dashboard", `${siteUrl()}/dashboard`)}</p>`,
    "You get this summary every Monday. " + FOOTER
  );
  const textLine = (i: DeadlineItem, note: string) => `- ${nameOf(i.code)} (${i.tracker.next.label}): ${note}`;
  const text = [
    `Here's where ${b.businessName} stands this week.`,
    overdue.length ? "Overdue:\n" + overdue.map((i) => textLine(i, `was due ${formatDate(i.tracker.next.dueDate)}`)).join("\n") : "",
    soon.length ? "Due in the next 2 weeks:\n" + soon.map((i) => textLine(i, `due ${formatDate(i.tracker.next.dueDate)}`)).join("\n") : "",
    later.length ? "Coming up later:\n" + later.map((i) => textLine(i, `due ${formatDate(i.tracker.next.dueDate)}`)).join("\n") : "",
    !overdue.length && !soon.length ? "Nothing needs your attention this week." : "",
    `${siteUrl()}/dashboard`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject, html, text };
}

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const admin = createSupabaseAdminClient();
  const todayIso = todayInLagos(new Date());
  const isMonday = new Date(`${todayIso}T00:00:00Z`).getUTCDay() === 1;

  let businesses: BusinessDeadlines[];
  try {
    businesses = await loadBusinessDeadlines(admin, todayIso);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
  const recipients = await loadRecipients(
    admin,
    businesses.map((b) => b.businessId)
  );

  let sent = 0;
  let skipped = 0;
  const errors: string[] = [];

  /** Claims the log row, sends, and frees the claim if sending fails. */
  async function deliver(
    businessId: string,
    ruleCode: string,
    dueDate: string,
    threshold: string,
    to: string,
    email: { subject: string; html: string; text: string }
  ) {
    const { data: claimed, error: claimError } = await admin
      .from("reminder_log")
      .insert({ business_id: businessId, rule_code: ruleCode, due_date: dueDate, threshold, sent_to: to })
      .select("id")
      .maybeSingle();
    if (claimError || !claimed) {
      skipped++; // already sent, or this kind of email isn't enabled in the database yet
      return;
    }
    const result = await sendEmail({ to, ...email });
    if (result.ok) {
      sent++;
    } else {
      await admin.from("reminder_log").delete().eq("id", claimed.id);
      errors.push(`${ruleCode} ${threshold} to ${to}: ${result.error}`);
    }
    await sleep(600); // stay under Resend's rate limit
  }

  for (const b of businesses) {
    const people = recipients.get(b.businessId) ?? [];
    if (people.length === 0 || b.items.length === 0) continue;

    for (const item of b.items) {
      const days = item.tracker.daysUntilNext;
      const dueDate = item.tracker.next.dueDate;

      let threshold: string | null = null;
      let email: { subject: string; html: string; text: string } | null = null;
      if (days >= 0 && days <= 7) {
        threshold = days === 0 ? "due_today" : days <= 1 ? "soon_1d" : "soon_7d";
        email = reminderEmail(b.businessName, item);
      } else if (days < 0) {
        const week = Math.floor((-days - 1) / 7);
        if (week <= MAX_OVERDUE_WEEKS) {
          threshold = `overdue_w${week}`;
          email = overdueEmail(b.businessName, item);
        }
      }
      if (!threshold || !email) continue;
      for (const to of people) await deliver(b.businessId, item.code, dueDate, threshold, to, email);
    }

    if (isMonday) {
      const email = summaryEmail(b);
      for (const to of people) await deliver(b.businessId, "SUMMARY", todayIso, "weekly_summary", to, email);
    }
  }

  return NextResponse.json({ businesses: businesses.length, sent, skipped, errors });
}
