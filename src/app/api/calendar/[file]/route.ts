import { type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { todayInLagos, upcomingPeriods, type TrackedCode } from "@/lib/filingSchedule";
import { COMPLIANCE_AREAS } from "@/lib/complianceAreas";
import { loadBusinessDeadlines } from "@/lib/businessDeadlines";
import { siteUrl } from "@/lib/email";

// Private calendar feed: /api/calendar/<calendar_token>.ics
// Google Calendar, Outlook and Apple Calendar subscribe to this link and
// re-read it on their own, so the deadlines stay up to date. It only
// shows deadlines, never business data, and the token is a random UUID.

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ruleNameByCode = new Map<string, string>(COMPLIANCE_AREAS.map((a) => [a.code, a.name]));

function icsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Folds lines longer than 75 bytes, as the calendar format requires. */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest, "utf8") > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut), "utf8") > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = " " + rest.slice(cut);
  }
  out.push(rest);
  return out.join("\r\n");
}

function compact(date: string): string {
  return date.replace(/-/g, "");
}

function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function notFound() {
  return new Response("Calendar not found", { status: 404, headers: { "Content-Type": "text/plain" } });
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const token = file.replace(/\.ics$/i, "");
  if (!UUID.test(token)) return notFound();

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return new Response("Calendar is not available yet", { status: 503 });
  }

  const { data: business, error } = await admin
    .from("businesses")
    .select("id, legal_name")
    .eq("calendar_token", token)
    .maybeSingle();
  if (error || !business) return notFound();

  const today = todayInLagos(new Date());
  const [deadlines] = await loadBusinessDeadlines(admin, today, [business.id]);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const dashboard = `${siteUrl()}/dashboard`;

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Rulla//Compliance deadlines//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsText(`Rulla: ${business.legal_name}`)}`,
    "X-WR-TIMEZONE:Africa/Lagos",
    "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
    "X-PUBLISHED-TTL:PT12H",
  ];

  for (const item of deadlines?.items ?? []) {
    const code = item.code as TrackedCode;
    const name = ruleNameByCode.get(code) ?? code;
    const periods = upcomingPeriods(
      code,
      today,
      { businessType: deadlines.businessType, financialYearEndMonth: deadlines.financialYearEndMonth },
      item.tracker.next
    );
    for (const p of periods) {
      const estimated = item.tracker.estimated ? " Estimated date, confirm with the authority." : "";
      lines.push(
        "BEGIN:VEVENT",
        `UID:${code}-${p.periodEnd}-${business.id}@getrulla.com`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${compact(p.dueDate)}`,
        `DTEND;VALUE=DATE:${compact(nextDay(p.dueDate))}`,
        `SUMMARY:${icsText(`${code} due: ${p.label}`)}`,
        `DESCRIPTION:${icsText(`${name} for ${p.label} is due today for ${business.legal_name}.${estimated} Mark it as filed on Rulla: ${dashboard}`)}`,
        `URL:${dashboard}`,
        "TRANSP:TRANSPARENT",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${icsText(`${code} due in 3 days`)}`,
        "TRIGGER:-P3D",
        "END:VALARM",
        "END:VEVENT"
      );
    }
  }
  lines.push("END:VCALENDAR");

  return new Response(lines.map(fold).join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="rulla-deadlines.ics"',
      "Cache-Control": "private, max-age=3600",
    },
  });
}
