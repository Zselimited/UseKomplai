/**
 * Server-only: works out, for a set of businesses, which tracked filings
 * apply and where each one stands (next due date, overdue or not). Shared
 * by the daily reminder job and the calendar feed so they always agree.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeTracker, isTrackedCode, type FilingRecord, type TrackedCode, type TrackerState } from "@/lib/filingSchedule";

export type DeadlineItem = {
  code: TrackedCode;
  tracker: TrackerState;
};

export type BusinessDeadlines = {
  businessId: string;
  businessName: string;
  businessType: string | null;
  financialYearEndMonth: number | null;
  items: DeadlineItem[];
};

type ObligationRow = { business_id: string; compliance_rules: { rule_code: string } | { rule_code: string }[] };

/**
 * Pass businessIds to limit the lookup, or omit it for every business with
 * an applicable obligation.
 */
export async function loadBusinessDeadlines(
  admin: SupabaseClient,
  todayIso: string,
  businessIds?: string[]
): Promise<BusinessDeadlines[]> {
  let query = admin
    .from("business_obligations")
    .select("business_id, compliance_rules!inner(rule_code)")
    .in("applicability_status", ["likely_applicable", "needs_review"])
    .eq("is_active", true);
  if (businessIds) query = query.in("business_id", businessIds);
  const { data: obligationRows, error } = await query;
  if (error) throw new Error(error.message);

  const rows = (obligationRows ?? []) as ObligationRow[];
  const ids = [...new Set(rows.map((r) => r.business_id))];
  if (ids.length === 0) return [];

  const [{ data: businesses, error: businessesError }, { data: recordRows }, { data: fyeRows }] = await Promise.all([
    admin.from("businesses").select("id, legal_name, business_type").in("id", ids),
    // Tolerates the filing_records migration not having been run.
    admin.from("filing_records").select("id, business_id, rule_code, period_end, filed_at, reference").in("business_id", ids),
    admin.from("business_profiles").select("business_id, financial_year_end_month").in("business_id", ids),
  ]);
  if (businessesError) throw new Error(businessesError.message);

  const recordsByBusiness = new Map<string, FilingRecord[]>();
  for (const r of (recordRows ?? []) as {
    id: string;
    business_id: string;
    rule_code: string;
    period_end: string;
    filed_at: string;
    reference: string | null;
  }[]) {
    const list = recordsByBusiness.get(r.business_id) ?? [];
    list.push({
      id: r.id,
      ruleCode: r.rule_code,
      periodEnd: r.period_end,
      filedAt: r.filed_at,
      reference: r.reference,
      proofStatus: "none",
      proofPath: null,
      reviewNote: null,
    });
    recordsByBusiness.set(r.business_id, list);
  }
  const fyeByBusiness = new Map(
    ((fyeRows ?? []) as { business_id: string; financial_year_end_month: number | null }[]).map((r) => [
      r.business_id,
      r.financial_year_end_month,
    ])
  );

  const codesByBusiness = new Map<string, Set<TrackedCode>>();
  for (const row of rows) {
    const rel = row.compliance_rules;
    const code = Array.isArray(rel) ? rel[0]?.rule_code : rel?.rule_code;
    if (!code || !isTrackedCode(code)) continue;
    const set = codesByBusiness.get(row.business_id) ?? new Set<TrackedCode>();
    set.add(code);
    codesByBusiness.set(row.business_id, set);
  }

  const result: BusinessDeadlines[] = [];
  for (const b of (businesses ?? []) as { id: string; legal_name: string; business_type: string | null }[]) {
    const fye = fyeByBusiness.get(b.id) ?? null;
    const items: DeadlineItem[] = [];
    for (const code of codesByBusiness.get(b.id) ?? []) {
      // CIT needs the financial year end; without it the date is a guess.
      if (code === "CIT" && fye === null) continue;
      items.push({
        code,
        tracker: computeTracker(code, recordsByBusiness.get(b.id) ?? [], todayIso, {
          businessType: b.business_type,
          financialYearEndMonth: fye,
        }),
      });
    }
    items.sort((x, y) => x.tracker.daysUntilNext - y.tracker.daysUntilNext);
    result.push({
      businessId: b.id,
      businessName: b.legal_name,
      businessType: b.business_type,
      financialYearEndMonth: fye,
      items,
    });
  }
  return result;
}

/**
 * Everyone who should get a business's emails: its members plus any extra
 * addresses the owner added. Tolerates the alert_emails column not existing.
 */
export async function loadRecipients(admin: SupabaseClient, businessIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (businessIds.length === 0) return out;

  const [{ data: members }, extras] = await Promise.all([
    admin.from("business_members").select("business_id, user_id").in("business_id", businessIds),
    admin.from("businesses").select("id, alert_emails").in("id", businessIds),
  ]);
  const userIds = [...new Set((members ?? []).map((m) => m.user_id as string))];
  const { data: profiles } = userIds.length
    ? await admin.from("profiles").select("id, email").in("id", userIds)
    : { data: [] as { id: string; email: string | null }[] };
  const emailByUser = new Map((profiles ?? []).map((p) => [p.id as string, p.email as string | null]));

  const raw = new Map<string, string[]>();
  for (const m of members ?? []) {
    const email = emailByUser.get(m.user_id as string);
    if (!email) continue;
    raw.set(m.business_id as string, [...(raw.get(m.business_id as string) ?? []), email]);
  }
  if (!extras.error) {
    for (const b of (extras.data ?? []) as { id: string; alert_emails: string[] | null }[]) {
      raw.set(b.id, [...(raw.get(b.id) ?? []), ...(b.alert_emails ?? [])]);
    }
  }
  for (const [id, list] of raw) {
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const e of list) {
      const v = e.trim().toLowerCase();
      if (v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && !seen.has(v)) {
        seen.add(v);
        clean.push(v);
      }
    }
    out.set(id, clean);
  }
  return out;
}
