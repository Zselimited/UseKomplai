import type { SupabaseClient } from "@supabase/supabase-js";
import type { FilingRecord } from "@/lib/filingSchedule";

export type Business = {
  id: string;
  legal_name: string;
  trading_name: string | null;
  rc_bn_number: string | null;
  business_type: string | null;
  date_registered: string | null;
  industry: string | null;
  state_of_operation: string | null;
  description: string | null;
  operates_in_multiple_states: boolean | null;
  created_at: string;
  updated_at: string;
  /** unverified | pending | verified | rejected | issue, see cac_verification migration. */
  cac_status: CacStatus;
  cac_registered_name: string | null;
  cac_register_status: string | null;
  cac_checked_at: string | null;
  cac_check_method: string | null;
  cac_check_note: string | null;
};

export type CacStatus = "unverified" | "pending" | "verified" | "rejected" | "issue";

export type BusinessProfile = {
  id: string;
  business_id: string;
  is_registered: boolean | null;
  number_of_employees: number | null;
  has_employees: boolean | null;
  uses_contractors: boolean | null;
  estimated_annual_revenue_band: string | null;
  sells_taxable_goods_or_services: boolean | null;
  is_vat_registered: boolean | null;
  has_tin: boolean | null;
  tin_number: string | null;
  paye_currently_remitted: boolean | null;
  wht_applies: boolean | null;
  has_tcc: boolean | null;
  vat_filing_status: string | null;
  paye_filing_status: string | null;
  wht_filing_status: string | null;
  cac_last_return_status: string | null;
  diagnostic_completed_at: string | null;
};

export type UserProfile = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role?: string | null;
};

/**
 * The current user's own profiles row. No filter is needed beyond RLS -
 * profiles_select_own already restricts this to exactly one row
 * (auth.uid() = id), so an unfiltered select behaves like "my profile".
 */
export async function getUserProfile(supabase: SupabaseClient, userId: string): Promise<UserProfile | null> {
  // Filtered by id explicitly: admins can read every profile, so relying on
  // RLS alone would return more than one row for them.
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, phone, role")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Returns the first business the current user is a member of (via RLS -
 * this can only ever return businesses they legitimately belong to), or
 * null if they have none yet. Rulla only supports one business per user
 * for now, so "first" is effectively "their" business.
 */
export async function getUserBusiness(supabase: SupabaseClient, userId: string): Promise<Business | null> {
  // Joined through business_members on this user explicitly: admins can
  // read every business, so "first visible business" isn't safe anymore.
  const { data, error } = await supabase
    .from("businesses")
    .select(
      "id, legal_name, trading_name, rc_bn_number, business_type, date_registered, industry, state_of_operation, description, operates_in_multiple_states, created_at, updated_at, cac_status, cac_registered_name, cac_register_status, cac_checked_at, cac_check_method, cac_check_note, business_members!inner(user_id)"
    )
    .eq("business_members.user_id", userId)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) return null;

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { business_members: _members, ...business } = data as Business & { business_members: unknown };
  return business;
}

export async function getBusinessProfile(
  supabase: SupabaseClient,
  businessId: string
): Promise<BusinessProfile | null> {
  const { data, error } = await supabase
    .from("business_profiles")
    .select(
      "id, business_id, is_registered, number_of_employees, has_employees, uses_contractors, estimated_annual_revenue_band, sells_taxable_goods_or_services, is_vat_registered, has_tin, tin_number, paye_currently_remitted, wht_applies, has_tcc, vat_filing_status, paye_filing_status, wht_filing_status, cac_last_return_status, diagnostic_completed_at"
    )
    .eq("business_id", businessId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

// ---- Rule engine support ----------------------------------------------------

export type EngineRuleRow = {
  ruleId: string;
  ruleVersionId: string;
  code: string;
  name: string;
  conditions: unknown;
  explanation: string | null;
  sourceAuthority: string | null;
  sourceUrl: string | null;
  requiresReviewDefault: boolean;
};

/**
 * Fetches every approved rule_version, joined with its stable rule
 * identity. Works both for anonymous visitors (the public assessment) and
 * signed-in users, RLS filters to status = 'approved' either way, so
 * there is exactly one code path for "what rules exist" regardless of who
 * is asking. Returns raw joined rows; callers reshape into EngineRule[]
 * (see complianceEngine.ts) themselves, since the exact `rule_versions`
 * <-> `compliance_rules` join shape PostgREST returns isn't itself the
 * engine's public type.
 */
export async function getApprovedRules(supabase: SupabaseClient): Promise<EngineRuleRow[]> {
  const { data, error } = await supabase
    .from("rule_versions")
    .select(
      "id, rule_id, conditions, explanation, source_authority, source_url, requires_review, effective_date, compliance_rules!inner(rule_code, obligation_name)"
    )
    .eq("status", "approved")
    .order("effective_date", { ascending: false });

  if (error) {
    throw error;
  }

  // If a rule somehow has more than one approved version, keep only the
  // most recently effective one per rule_id (the query above is already
  // ordered newest-first, so the first occurrence wins).
  const seenRuleIds = new Set<string>();
  const rows: EngineRuleRow[] = [];

  for (const row of data ?? []) {
    if (seenRuleIds.has(row.rule_id)) continue;
    seenRuleIds.add(row.rule_id);

    // Supabase's generic client types this embedded relation loosely;
    // narrow it defensively rather than trusting a generated type we
    // don't have (no codegen is set up for this project).
    const relation = row.compliance_rules as unknown as
      | { rule_code: string; obligation_name: string }
      | { rule_code: string; obligation_name: string }[]
      | null;
    const rule = Array.isArray(relation) ? relation[0] : relation;
    if (!rule) continue;

    rows.push({
      ruleId: row.rule_id,
      ruleVersionId: row.id,
      code: rule.rule_code,
      name: rule.obligation_name,
      conditions: row.conditions,
      explanation: row.explanation,
      sourceAuthority: row.source_authority,
      sourceUrl: row.source_url,
      requiresReviewDefault: row.requires_review,
    });
  }

  return rows;
}

export type BusinessObligationRow = {
  ruleCode: string;
  ruleName: string;
  applicabilityStatus: string | null;
  reason: string | null;
  requiresReview: boolean | null;
  evaluatedAt: string | null;
  sourceAuthority: string | null;
  sourceUrl: string | null;
  effectiveDate: string | null;
};

/**
 * The saved compliance results for one business. This only reads
 * business_obligations rows, it never runs the engine itself. Callers
 * that need results to reflect the currently approved rules (e.g. the
 * dashboard) must re-run and save them first; see dashboard/page.tsx.
 */
export async function getBusinessObligations(
  supabase: SupabaseClient,
  businessId: string
): Promise<BusinessObligationRow[]> {
  const { data, error } = await supabase
    .from("business_obligations")
    .select(
      "applicability_status, reason, requires_review, evaluated_at, compliance_rules!inner(rule_code, obligation_name), rule_versions(source_authority, source_url, effective_date)"
    )
    .eq("business_id", businessId);

  if (error) {
    throw error;
  }

  return (data ?? []).flatMap((row) => {
    const ruleRelation = row.compliance_rules as unknown as
      | { rule_code: string; obligation_name: string }
      | { rule_code: string; obligation_name: string }[]
      | null;
    const rule = Array.isArray(ruleRelation) ? ruleRelation[0] : ruleRelation;
    if (!rule) return [];

    const versionRelation = row.rule_versions as unknown as
      | { source_authority: string | null; source_url: string | null; effective_date: string | null }
      | { source_authority: string | null; source_url: string | null; effective_date: string | null }[]
      | null;
    const version = Array.isArray(versionRelation) ? versionRelation[0] : versionRelation;

    return [
      {
        ruleCode: rule.rule_code,
        ruleName: rule.obligation_name,
        applicabilityStatus: row.applicability_status,
        reason: row.reason,
        requiresReview: row.requires_review,
        evaluatedAt: row.evaluated_at,
        sourceAuthority: version?.source_authority ?? null,
        sourceUrl: version?.source_url ?? null,
        effectiveDate: version?.effective_date ?? null,
      },
    ];
  });
}

// ---- Filing tracker -----------------------------------------------------------

/**
 * Filed periods for one business (see the filing_records migration). If
 * that migration hasn't been run on this database yet, this returns an
 * empty list instead of failing, so the dashboard keeps working on the
 * self-reported answers alone.
 */
export async function getFilingRecords(supabase: SupabaseClient, businessId: string): Promise<FilingRecord[]> {
  // Try with the receipt-proof columns first; fall back to the original
  // columns if that migration hasn't been run yet.
  const full = await supabase
    .from("filing_records")
    .select("id, rule_code, period_end, filed_at, reference, proof_status, proof_path, review_note")
    .eq("business_id", businessId)
    .order("period_end", { ascending: false });

  type Row = {
    id: string;
    rule_code: string;
    period_end: string;
    filed_at: string;
    reference: string | null;
    proof_status?: string | null;
    proof_path?: string | null;
    review_note?: string | null;
  };

  let rows: Row[] | null = full.error ? null : (full.data as Row[]);
  if (!rows) {
    const basic = await supabase
      .from("filing_records")
      .select("id, rule_code, period_end, filed_at, reference")
      .eq("business_id", businessId)
      .order("period_end", { ascending: false });
    if (basic.error) return [];
    rows = basic.data as Row[];
  }

  return rows.map((row) => ({
    id: row.id,
    ruleCode: row.rule_code,
    periodEnd: row.period_end,
    filedAt: row.filed_at,
    reference: row.reference,
    proofStatus: (row.proof_status as FilingRecord["proofStatus"]) ?? "none",
    proofPath: row.proof_path ?? null,
    reviewNote: row.review_note ?? null,
  }));
}

/** 1-12, or null when unknown or the column doesn't exist yet. */
export async function getFinancialYearEndMonth(supabase: SupabaseClient, businessId: string): Promise<number | null> {
  const { data, error } = await supabase
    .from("business_profiles")
    .select("financial_year_end_month")
    .eq("business_id", businessId)
    .maybeSingle();

  if (error || !data) return null;
  return (data as { financial_year_end_month: number | null }).financial_year_end_month ?? null;
}
