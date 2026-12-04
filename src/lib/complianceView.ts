import {
  computeComplianceScore,
  isAreaHandled,
  areaVerdict,
  verdictLabel,
  type ObligationStatus,
} from "@/lib/complianceEngine";
import { TRACKED_CODES, computeTracker, formatDate, isTrackedCode, type FilingRecord, type TrackerState } from "@/lib/filingSchedule";
import { COMPLIANCE_AREAS } from "@/lib/complianceAreas";
import { cleanText } from "@/lib/text";
import { isValidCacNumber } from "@/lib/cac";
import type { Business, BusinessProfile } from "@/lib/supabase/queries";
import type { ObligationCardData } from "@/app/(marketing)/dashboard/ObligationsGrid";
import type { UpcomingItem } from "@/app/(marketing)/dashboard/ComplianceOverview";
import type { ShellNotification } from "@/app/(marketing)/dashboard/AppShell";

export type AreaResult = {
  status: string | null;
  reason: string | null;
  sourceAuthority: string | null;
  requiresReview: boolean | null;
};

export type ComplianceView = {
  obligationCards: ObligationCardData[];
  complianceScore: ReturnType<typeof computeComplianceScore>;
  upcoming: UpcomingItem[];
  trackers: Map<string, TrackerState>;
  /** What the business is being asked to do right now (the bell list). */
  notifications: ShellNotification[];
};

/**
 * Everything the user dashboard shows about a business's compliance, built
 * from the engine results, their answers and their filing records. Shared
 * by the user dashboard and the admin pages, so the admin always sees
 * exactly what the user sees.
 */
export function buildComplianceView({
  business,
  profile,
  resultByCode,
  filingRecords,
  financialYearEndMonth,
  today,
}: {
  business: Pick<Business, "business_type" | "rc_bn_number" | "cac_status" | "cac_check_note">;
  profile: Partial<BusinessProfile> | null;
  resultByCode: Map<string, AreaResult>;
  filingRecords: FilingRecord[];
  financialYearEndMonth: number | null;
  today: string;
}): ComplianceView {
  const scheduleOptions = { businessType: business.business_type, financialYearEndMonth };
  const trackers = new Map<string, TrackerState>(
    TRACKED_CODES.map((code) => [code, computeTracker(code, filingRecords, today, scheduleOptions)] as const)
  );
  const tracked: Partial<Record<string, boolean>> = {};
  for (const [code, t] of trackers) {
    // Green only once an admin has verified the latest receipt. Marking as
    // filed alone keeps deadlines tracked but doesn't make it compliant.
    tracked[code] = t.verified;
  }
  // A registered business's CAC area stays amber until its CAC number has
  // been confirmed on the CAC register, not just typed in.
  const cacConfirmed = business.cac_status === "verified";
  if (profile?.is_registered === true && !cacConfirmed) tracked.CAC = false;

  const filingStatus = {
    vat: profile?.vat_filing_status ?? null,
    paye: profile?.paye_filing_status ?? null,
    wht: profile?.wht_filing_status ?? null,
    cacLastReturn: profile?.cac_last_return_status ?? null,
    isRegistered: profile?.is_registered ?? null,
    tracked,
  };

  function whyItApplies(code: string): string {
    switch (code) {
      case "PAYE":
        return "You have employees, so PAYE applies to you.";
      case "WHT":
        return "You pay contractors or vendors, so WHT applies to you.";
      case "VAT":
        return "Your business makes sales, so VAT applies to you.";
      case "CIT":
        return "Registered companies pay company income tax.";
      case "CAC":
        return "Registered businesses file a CAC annual return every year.";
      default:
        return "This applies to your business.";
    }
  }

  // One short line under each card that explains the badge without a tap.
  function cardHint(code: string, verdict: ReturnType<typeof areaVerdict>): string | null {
    if (verdict === "unregistered") return "Register your business with CAC. Rulla can do it for you.";
    if (code === "CAC" && profile?.is_registered === true && !cacConfirmed && verdict !== "not_applicable") {
      if (business.cac_status === "rejected") return "We couldn't find your CAC number on the CAC register.";
      if (business.cac_status === "issue")
        return business.cac_check_note
          ? `CAC issue: ${business.cac_check_note}. Message the Rulla officer to sort it out.`
          : "There's an issue with your CAC registration. Message the Rulla officer.";
      if (business.cac_status === "pending") return "Waiting for CAC check. A Rulla officer is confirming your number on the CAC register.";
    }
    const t = isTrackedCode(code) ? trackers.get(code) : undefined;
    if ((verdict === "compliant" || verdict === "attention") && t) {
      if (t.hasRecords && !t.upToDate) return `${t.next.label} was due ${formatDate(t.next.dueDate)}.`;
      if (t.hasRecords && !t.verified) {
        if (t.lastProofStatus === "pending") return "We're checking your receipt.";
        if (t.lastProofStatus === "rejected") return t.lastReviewNote ? `Receipt rejected: ${t.lastReviewNote}` : "Receipt rejected. Please upload it again.";
        return "Add your receipt or receipt number to get verified.";
      }
      if (t.hasRecords || verdict === "compliant") return `Next due ${formatDate(t.next.dueDate)}.`;
      return `${whyItApplies(code)} Tap to mark what you've filed.`;
    }
    if (verdict !== "not_applicable") return null;
    switch (code) {
      case "PAYE":
        return "You have no employees.";
      case "WHT":
        return "You don't pay contractors or vendors.";
      case "VAT":
        return "Your business isn't making sales yet.";
      case "CIT":
        return profile?.is_registered === false
          ? "Your business isn't registered yet."
          : "Sole proprietorships don't pay company income tax.";
      default:
        return null;
    }
  }

  const obligationCards: ObligationCardData[] = COMPLIANCE_AREAS.map((area) => {
    const r = resultByCode.get(area.code);
    const status = (r?.status as ObligationStatus | null | undefined) ?? null;
    const verdict = areaVerdict({ code: area.code, status }, filingStatus);
    const tracker = isTrackedCode(area.code) ? trackers.get(area.code) ?? null : null;
    const overdue = !!tracker?.hasRecords && !tracker.upToDate;
    return {
      code: area.code,
      name: area.name,
      status,
      verdict,
      label:
        area.code === "CAC" && verdict === "attention" && profile?.is_registered === true && business.cac_status === "rejected"
          ? "CAC not found"
          : area.code === "CAC" && verdict === "attention" && profile?.is_registered === true && business.cac_status === "issue"
            ? "CAC issue"
            : area.code === "CAC" && verdict === "attention" && profile?.is_registered === true && business.cac_status === "pending"
            ? "Waiting for CAC check"
            : verdict !== "attention" || !tracker?.hasRecords
          ? verdictLabel(verdict, status)
          : overdue
            ? "Overdue"
            : tracker.lastProofStatus === "pending"
              ? "Under review"
              : tracker.lastProofStatus === "rejected"
                ? "Receipt rejected"
                : tracker.lastProofStatus === "none"
                  ? "Awaiting receipt"
                  : verdictLabel(verdict, status),
      hint: cardHint(area.code, verdict),
      tracker,
      needsFinancialYearEnd: area.code === "CIT" && financialYearEndMonth === null,
      reason: cleanText(r?.reason ?? null),
      sourceAuthority: cleanText(r?.sourceAuthority ?? null),
      requiresReview: r?.requiresReview ?? null,
      needsAction: status !== null && !isAreaHandled({ code: area.code, status }, filingStatus),
    };
  });

  const complianceScore = computeComplianceScore(
    obligationCards.map((c) => ({ code: c.code, status: c.status })),
    filingStatus
  );

  const upcoming: UpcomingItem[] = obligationCards
    .filter((c) => c.tracker && (c.verdict === "attention" || c.verdict === "compliant") && !c.needsFinancialYearEnd)
    .map((c) => {
      const t = c.tracker!;
      return {
        code: c.code,
        periodLabel: t.next.label,
        dueDate: t.next.dueDate,
        daysUntil: t.daysUntilNext,
        estimated: t.estimated,
        overdue: t.hasRecords && !t.upToDate,
      };
    })
    .sort((a, b) => a.daysUntil - b.daysUntil);

  const notifications: ShellNotification[] = [];
  if (profile?.is_registered === false) {
    notifications.push({ id: "cac-register", text: "Your business isn't registered with CAC yet.", tone: "warning", code: "CAC" });
  } else if (profile?.is_registered === true && (!business.rc_bn_number || !isValidCacNumber(business.rc_bn_number, business.business_type))) {
    notifications.push({ id: "cac-details", text: "Complete your CAC details.", tone: "danger" });
  } else if (profile?.is_registered === true && business.cac_status === "rejected") {
    notifications.push({
      id: "cac-rejected",
      text: business.cac_check_note
        ? `We couldn't confirm your CAC number: ${business.cac_check_note}`
        : "We couldn't find your CAC number on the CAC register. Please check it.",
      tone: "danger",
      code: "CAC",
    });
  } else if (profile?.is_registered === true && business.cac_status === "issue") {
    notifications.push({
      id: "cac-issue",
      text: business.cac_check_note
        ? `There's an issue with your CAC: ${business.cac_check_note}. Message the Rulla officer to sort it out.`
        : "There's an issue with your CAC registration. Message the Rulla officer.",
      tone: "danger",
      code: "CAC",
    });
  } else if (profile?.is_registered === true && business.cac_status === "pending") {
    notifications.push({ id: "cac-pending", text: "Waiting for CAC check. A Rulla officer is confirming your CAC number.", tone: "info", code: "CAC" });
  }
  for (const card of obligationCards) {
    const t = card.tracker;
    if (!t?.hasRecords || !t.upToDate || card.verdict === "not_applicable") continue;
    if (t.lastProofStatus === "none") {
      notifications.push({ id: `proof-${card.code}`, text: `Add your ${card.code} receipt or receipt number for ${t.lastFiled?.label} to get verified.`, tone: "warning", code: card.code });
    } else if (t.lastProofStatus === "rejected") {
      notifications.push({ id: `rejected-${card.code}`, text: `Your ${card.code} receipt was rejected. Please upload it again.`, tone: "danger", code: card.code });
    }
  }
  for (const item of upcoming) {
    if (item.daysUntil < 0) {
      notifications.push({ id: `late-${item.code}`, text: `${item.code} for ${item.periodLabel} is overdue.`, tone: "danger", code: item.code });
    } else if (item.daysUntil <= 7) {
      notifications.push({
        id: `soon-${item.code}`,
        text: `${item.code} for ${item.periodLabel} is ${item.daysUntil === 0 ? "due today" : `due in ${item.daysUntil} ${item.daysUntil === 1 ? "day" : "days"}`}.`,
        tone: "warning",
        code: item.code,
      });
    }
  }

  return { obligationCards, complianceScore, upcoming, trackers, notifications };
}
