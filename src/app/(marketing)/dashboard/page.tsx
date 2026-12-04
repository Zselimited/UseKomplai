import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getUserBusiness,
  getBusinessProfile,
  getUserProfile,
  getApprovedRules,
  getBusinessObligations,
  getFilingRecords,
  getFinancialYearEndMonth,
} from "@/lib/supabase/queries";
import { businessProfileToEvaluationInput, evaluateCompliance, toEngineRules } from "@/lib/complianceEngine";
import { todayInLagos } from "@/lib/filingSchedule";
import { buildComplianceView, type AreaResult } from "@/lib/complianceView";
import { buildOfficerSupportLink, type OfficerContact } from "@/lib/whatsapp";
import { IconBuilding, IconStar, IconSparkles, IconWhatsApp, IconArrowRight } from "@/components/icons";
import ComplianceOverview from "./ComplianceOverview";
import FeedbackPrompt, { FeedbackButton } from "./FeedbackPrompt";
import AppShell from "./AppShell";
import { BUSINESS_TYPE_LABELS } from "./BusinessDetailsCard";

export const metadata: Metadata = {
  title: "Dashboard | Rulla",
};

const TURNOVER_SHORT: Record<string, string> = {
  none: "No revenue yet",
  under_5m: "Below ₦5m",
  "5m_25m": "₦5m to ₦25m",
  "25m_50m": "₦25m to ₦50m",
  "50m_100m": "₦50m to ₦100m",
  "100m_500m": "₦100m to ₦500m",
  above_500m: "Above ₦500m",
};

function greetingFor(now: Date): string {
  // Rulla's users are in Nigeria, so greet by Lagos time rather than the
  // server's clock.
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Africa/Lagos" }).format(now));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function DashboardPage() {
  const supabase = await createSupabaseServerClient();

  // getClaims() verifies the session token locally where possible instead
  // of a round trip to Supabase Auth on every load. Each round trip costs
  // roughly a second from Nigeria, so this page now makes two batches of
  // requests instead of eight in a row.
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;

  if (!claims) {
    redirect("/login?next=/dashboard");
  }

  const business = await getUserBusiness(supabase, claims.sub);

  if (!business) {
    // An admin without a business of their own belongs on the admin dashboard.
    const me = await getUserProfile(supabase, claims.sub);
    redirect(me?.role === "admin" ? "/admin" : "/onboarding");
  }

  const [profile, userProfile, ruleRows, filingRecords, financialYearEndMonth] = await Promise.all([
    getBusinessProfile(supabase, business.id),
    getUserProfile(supabase, claims.sub),
    getApprovedRules(supabase),
    getFilingRecords(supabase, business.id),
    getFinancialYearEndMonth(supabase, business.id),
  ]);

  // Re-run the engine against the currently approved rules on every view,
  // so a rule approved after signup is reflected straight away. The cards
  // are built from these fresh results directly; saving them for the
  // reminder emails happens after the page has been sent.
  const rules = toEngineRules(ruleRows);
  const results = rules.length > 0 ? evaluateCompliance(rules, businessProfileToEvaluationInput(business, profile)) : [];

  if (results.length > 0) {
    after(async () => {
      await supabase.from("business_obligations").upsert(
        results.map((r) => ({
          business_id: business.id,
          rule_id: r.ruleId,
          rule_version_id: r.ruleVersionId,
          applicability_status: r.status,
          reason: r.reason,
          requires_review: r.requiresReview,
          evaluated_at: new Date().toISOString(),
          is_active: true,
        })),
        { onConflict: "business_id,rule_id" }
      );
    });
  }

  // No approved rules at all: fall back to whatever was saved previously.
  const resultByCode = new Map<string, AreaResult>(
    results.length > 0
      ? results.map((r) => [r.code, { status: r.status, reason: r.reason, sourceAuthority: r.sourceAuthority, requiresReview: r.requiresReview }])
      : (await getBusinessObligations(supabase, business.id)).map((o) => [
          o.ruleCode,
          { status: o.applicabilityStatus, reason: o.reason, sourceAuthority: o.sourceAuthority, requiresReview: o.requiresReview },
        ])
  );

  const { obligationCards, complianceScore, upcoming, notifications } = buildComplianceView({
    business,
    profile,
    resultByCode,
    filingRecords,
    financialYearEndMonth,
    today: todayInLagos(),
  });

  const email = userProfile?.email ?? (typeof claims.email === "string" ? claims.email : "");
  const displayName = userProfile?.full_name?.trim() ?? "";
  const firstName = displayName.split(" ")[0] || null;
  const avatarLetter = (displayName[0] ?? email[0] ?? "?").toUpperCase();

  const contact: OfficerContact = {
    contactName: displayName || null,
    businessName: business.legal_name,
    email: email || null,
    cacNumber: business.rc_bn_number,
    isRegistered: profile?.is_registered ?? null,
  };
  const supportLink = buildOfficerSupportLink(contact, "General compliance support");

  const quickActions = (
    <nav className="quick-actions" aria-label="Quick actions">
      <a href="#rio" className="quick-action is-soon">
        <span className="quick-action-icon">
          <IconSparkles />
        </span>
        <span className="quick-action-text">
          <span className="quick-action-title">Ask Rio</span>
          <span className="quick-action-sub">Coming soon</span>
        </span>
      </a>
      <a href={supportLink} target="_blank" rel="noopener noreferrer" className="quick-action">
        <span className="quick-action-icon is-whatsapp">
          <IconWhatsApp />
        </span>
        <span className="quick-action-text">
          <span className="quick-action-title">Support</span>
          <span className="quick-action-sub">Chat with a Rulla officer</span>
        </span>
      </a>
      <Link href="/dashboard/business" prefetch={false} className="quick-action">
        <span className="quick-action-icon">
          <IconBuilding />
        </span>
        <span className="quick-action-text">
          <span className="quick-action-title">Business</span>
          <span className="quick-action-sub">View your profile</span>
        </span>
      </Link>
      <FeedbackButton className="quick-action">
        <span className="quick-action-icon">
          <IconStar />
        </span>
        <span className="quick-action-text">
          <span className="quick-action-title">Feedback</span>
          <span className="quick-action-sub">Help us improve</span>
        </span>
      </FeedbackButton>
    </nav>
  );

  const vatAnswer = profile?.vat_filing_status;
  const businessOverview = (
    <section className="dash-card biz-overview">
      <h2 className="dash-card-title">Business Overview</h2>
      <div className="biz-overview-row">
        <div className="biz-overview-name">
          <span className="biz-overview-icon">
            <IconBuilding />
          </span>
          <span>
            <strong>{business.legal_name}</strong>
            <small>{business.business_type ? BUSINESS_TYPE_LABELS[business.business_type] ?? business.business_type : "Business type not set"}</small>
          </span>
        </div>
        <div className="biz-overview-stat">
          <small>Employees</small>
          <strong>{profile?.number_of_employees ?? (profile?.has_employees === false ? 0 : "Not set")}</strong>
        </div>
        <div className="biz-overview-stat">
          <small>Annual turnover</small>
          <strong>{profile?.estimated_annual_revenue_band ? TURNOVER_SHORT[profile.estimated_annual_revenue_band] ?? "Set" : "Not set"}</strong>
        </div>
        <div className="biz-overview-stat">
          <small>Files VAT</small>
          <strong>{vatAnswer === "regularly" ? "Yes" : vatAnswer === "sometimes" ? "Sometimes" : vatAnswer ? "No" : "Not set"}</strong>
        </div>
        <Link href="/dashboard/business" prefetch={false} className="biz-overview-link">
          View details <IconArrowRight />
        </Link>
      </div>
    </section>
  );

  return (
    <AppShell
      greeting={greetingFor(new Date())}
      name={firstName}
      businessLine={business.legal_name}
      avatarLetter={avatarLetter}
      notifications={notifications}
      supportLink={supportLink}
      isAdmin={userProfile?.role === "admin"}
    >
      <ComplianceOverview
        obligationCards={obligationCards}
        businessId={business.id}
        complianceScore={complianceScore}
        contact={contact}
        cacNumber={business.rc_bn_number}
        cacStatus={business.cac_status}
        cacCheckNote={business.cac_check_note}
        quickActions={quickActions}
        businessOverview={businessOverview}
        upcoming={upcoming}
        profileAnswers={{
          businessType: business.business_type,
          isRegistered: profile?.is_registered ?? null,
          hasEmployees: profile?.has_employees ?? null,
          usesContractors: profile?.uses_contractors ?? null,
          estimatedAnnualRevenueBand: profile?.estimated_annual_revenue_band ?? null,
          cacLastReturnStatus: profile?.cac_last_return_status ?? null,
          vatFilingStatus: profile?.vat_filing_status ?? null,
          payeFilingStatus: profile?.paye_filing_status ?? null,
          whtFilingStatus: profile?.wht_filing_status ?? null,
        }}
      />
      <FeedbackPrompt />
    </AppShell>
  );
}
