import type { SupabaseClient } from "@supabase/supabase-js";
import { getApprovedRules, type Business, type BusinessProfile, type UserProfile } from "@/lib/supabase/queries";
import { businessProfileToEvaluationInput, evaluateCompliance, toEngineRules, type EngineRule } from "@/lib/complianceEngine";
import { buildComplianceView, type AreaResult, type ComplianceView } from "@/lib/complianceView";
import { todayInLagos, type FilingRecord } from "@/lib/filingSchedule";

const BUSINESS_COLUMNS =
  "id, legal_name, trading_name, rc_bn_number, business_type, date_registered, industry, state_of_operation, description, operates_in_multiple_states, created_at, updated_at, cac_status, cac_registered_name, cac_register_status, cac_checked_at, cac_check_method, cac_check_note";
const PROFILE_COLUMNS =
  "id, business_id, is_registered, number_of_employees, has_employees, uses_contractors, estimated_annual_revenue_band, sells_taxable_goods_or_services, is_vat_registered, has_tin, tin_number, paye_currently_remitted, wht_applies, has_tcc, vat_filing_status, paye_filing_status, wht_filing_status, cac_last_return_status, diagnostic_completed_at, financial_year_end_month, updated_at";
const RECORD_COLUMNS =
  "id, business_id, rule_code, period_end, filed_at, reference, proof_status, proof_path, proof_uploaded_at, reviewed_at, review_note";

export type AdminRecord = FilingRecord & {
  businessId: string;
  proofUploadedAt: string | null;
  reviewedAt: string | null;
};

export type AdminProfile = BusinessProfile & { financial_year_end_month: number | null; updated_at: string | null };

export type AdminBusiness = {
  business: Business;
  profile: AdminProfile | null;
  owner: (UserProfile & { signedUpAt: string | null; lastSignInAt: string | null }) | null;
  records: AdminRecord[];
  view: ComplianceView;
  /** Areas that apply and aren't verified yet. */
  actionCount: number;
  lastActivity: string;
};

export type ReminderRow = { business_id: string; rule_code: string; due_date: string; threshold: string; sent_at: string };

export type AdminData = {
  businesses: AdminBusiness[];
  /** Users with an account but no business yet (didn't finish onboarding). */
  usersWithoutBusiness: (UserProfile & { signedUpAt: string | null; lastSignInAt: string | null })[];
  /** Everyone who signed up, except the Rulla team. */
  users: (UserProfile & { signedUpAt: string | null; lastSignInAt: string | null })[];
  /** Which business each user owns, if any. */
  businessIdByUser: Map<string, string>;
  reminders: ReminderRow[];
  errors: string[];
};

function toRecord(r: Record<string, unknown>): AdminRecord {
  return {
    id: r.id as string,
    businessId: r.business_id as string,
    ruleCode: r.rule_code as string,
    periodEnd: r.period_end as string,
    filedAt: r.filed_at as string,
    reference: (r.reference as string | null) ?? null,
    proofStatus: ((r.proof_status as FilingRecord["proofStatus"]) ?? "none") as FilingRecord["proofStatus"],
    proofPath: (r.proof_path as string | null) ?? null,
    reviewNote: (r.review_note as string | null) ?? null,
    proofUploadedAt: (r.proof_uploaded_at as string | null) ?? null,
    reviewedAt: (r.reviewed_at as string | null) ?? null,
  };
}

function latest(...dates: (string | null | undefined)[]): string {
  return dates.filter((d): d is string => !!d).sort().at(-1) ?? "";
}

/**
 * Loads every business with the exact compliance picture its owner sees on
 * their dashboard. Relies on the admin RLS policies; for a non-admin it
 * would only ever return their own rows. Pass businessId to load just one.
 */
export async function loadAdminData(supabase: SupabaseClient, businessId?: string): Promise<AdminData> {
  const businessQuery = supabase.from("businesses").select(BUSINESS_COLUMNS).order("created_at", { ascending: false });
  const profileQuery = supabase.from("business_profiles").select(PROFILE_COLUMNS);
  const recordQuery = supabase.from("filing_records").select(RECORD_COLUMNS).order("period_end", { ascending: false });
  const reminderQuery = supabase.from("reminder_log").select("business_id, rule_code, due_date, threshold, sent_at").order("sent_at", { ascending: false }).limit(200);
  if (businessId) {
    businessQuery.eq("id", businessId);
    profileQuery.eq("business_id", businessId);
    recordQuery.eq("business_id", businessId);
    reminderQuery.eq("business_id", businessId);
  }

  const [businessesRes, usersRes, membersRes, bizProfilesRes, recordsRes, remindersRes, activityRes, ruleRows] =
    await Promise.all([
      businessQuery,
      supabase.from("profiles").select("id, full_name, email, phone, role"),
      supabase.from("business_members").select("business_id, user_id"),
      profileQuery,
      recordQuery,
      reminderQuery,
      supabase.rpc("admin_user_activity"),
      getApprovedRules(supabase).catch(() => []),
    ]);

  const errors = [businessesRes, usersRes, membersRes, bizProfilesRes, recordsRes]
    .map((r) => r.error?.message)
    .filter((m): m is string => !!m);

  const activity = new Map(
    ((activityRes.data ?? []) as { id: string; signed_up_at: string; last_sign_in_at: string | null }[]).map((a) => [a.id, a])
  );
  const users = ((usersRes.data ?? []) as UserProfile[]).map((u) => ({
    ...u,
    signedUpAt: activity.get(u.id)?.signed_up_at ?? null,
    lastSignInAt: activity.get(u.id)?.last_sign_in_at ?? null,
  }));
  const userById = new Map(users.map((u) => [u.id, u]));
  const members = (membersRes.data ?? []) as { business_id: string; user_id: string }[];
  const ownerIdByBusiness = new Map(members.map((m) => [m.business_id, m.user_id]));
  const profileByBusiness = new Map(((bizProfilesRes.data ?? []) as AdminProfile[]).map((p) => [p.business_id, p]));
  const recordsByBusiness = new Map<string, AdminRecord[]>();
  for (const row of (recordsRes.data ?? []) as Record<string, unknown>[]) {
    const rec = toRecord(row);
    const list = recordsByBusiness.get(rec.businessId) ?? [];
    list.push(rec);
    recordsByBusiness.set(rec.businessId, list);
  }

  const rules: EngineRule[] = toEngineRules(ruleRows);
  const today = todayInLagos();

  const businesses: AdminBusiness[] = ((businessesRes.data ?? []) as Business[]).map((business) => {
    const profile = profileByBusiness.get(business.id) ?? null;
    const records = recordsByBusiness.get(business.id) ?? [];
    const results = rules.length > 0 ? evaluateCompliance(rules, businessProfileToEvaluationInput(business, profile)) : [];
    const resultByCode = new Map<string, AreaResult>(
      results.map((r) => [r.code, { status: r.status, reason: r.reason, sourceAuthority: r.sourceAuthority, requiresReview: r.requiresReview }])
    );
    const view = buildComplianceView({
      business,
      profile,
      resultByCode,
      filingRecords: records,
      financialYearEndMonth: profile?.financial_year_end_month ?? null,
      today,
    });
    const ownerId = ownerIdByBusiness.get(business.id);
    const owner = ownerId ? userById.get(ownerId) ?? null : null;
    return {
      business,
      profile,
      owner,
      records,
      view,
      actionCount: view.obligationCards.filter((c) => c.verdict === "attention" || c.verdict === "unregistered").length,
      lastActivity: latest(
        business.created_at,
        profile?.updated_at,
        owner?.lastSignInAt,
        ...records.map((r) => r.filedAt),
        ...records.map((r) => r.proofUploadedAt)
      ),
    };
  });

  const ownerIds = new Set(members.map((m) => m.user_id));
  const customers = users.filter((u) => u.role !== "admin");
  const usersWithoutBusiness = businessId ? [] : customers.filter((u) => !ownerIds.has(u.id));

  return {
    businesses,
    usersWithoutBusiness,
    users: customers,
    businessIdByUser: new Map(members.map((m) => [m.user_id, m.business_id])),
    reminders: (remindersRes.data ?? []) as ReminderRow[],
    errors,
  };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function periodLabel(code: string, periodEnd: string): string {
  const [y, m] = periodEnd.split("-").map(Number);
  if (code === "CAC") return `${y} annual return`;
  if (code === "CIT") return `Year ended ${MONTHS[m - 1].slice(0, 3)} ${y}`;
  return `${MONTHS[m - 1]} ${y}`;
}

export function shortDate(iso: string | null | undefined, withYear = false): string {
  if (!iso) return "Never";
  return new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "Africa/Lagos" });
}

/** wa.me link to message a business owner directly (Nigerian numbers). */
export function ownerWhatsAppLink(phone: string | null | undefined, message: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  const intl = digits.startsWith("234") ? digits : digits.startsWith("0") ? `234${digits.slice(1)}` : null;
  return intl ? `https://wa.me/${intl}?text=${encodeURIComponent(message)}` : null;
}
