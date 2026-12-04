import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserProfile } from "@/lib/supabase/queries";
import { isValidCacNumber } from "@/lib/cac";
import { loadAdminData, periodLabel, shortDate } from "@/lib/adminData";
import { COMPLIANCE_AREAS } from "@/lib/complianceAreas";
import { todayInLagos } from "@/lib/filingSchedule";
import { BUSINESS_TYPE_LABELS } from "../dashboard/BusinessDetailsCard";
import AdminReviewQueue, { type ReviewItem } from "./AdminReviewQueue";
import AdminCacQueue, { type CacCheckItem } from "./AdminCacQueue";
import AdminBusinessTable, { type AdminBusinessRow } from "./AdminBusinessTable";
import AdminFrame, { AdminDenied } from "./AdminFrame";

export const metadata: Metadata = {
  title: "Admin | Rulla",
};

type ActivityItem = { at: string; code: string; businessId: string; business: string; text: string; tag?: { label: string; tone: string } };

/**
 * Admin dashboard. Access is decided by the database: only profiles with
 * role = 'admin' get rows back for other businesses (see the
 * filing_proofs_and_admin migration), so this page uses the normal
 * signed-in client and never needs the service-role key.
 */
export default async function AdminPage() {
  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims) redirect("/login?next=/admin");

  const me = await getUserProfile(supabase, claimsData.claims.sub);
  if (me?.role !== "admin") return <AdminDenied email={me?.email ?? null} />;

  const { businesses, usersWithoutBusiness, reminders, errors } = await loadAdminData(supabase);
  const nameById = new Map(businesses.map((b) => [b.business.id, b.business.legal_name]));

  // Receipts and receipt numbers waiting for review, oldest first.
  const pending = businesses
    .flatMap((b) => b.records.filter((r) => r.proofStatus === "pending" && (r.proofPath || r.reference)).map((r) => ({ r, b })))
    .sort((x, y) => (x.r.proofUploadedAt ?? x.r.filedAt).localeCompare(y.r.proofUploadedAt ?? y.r.filedAt));
  const withFile = pending.filter((p) => p.r.proofPath);
  const signed = withFile.length
    ? await supabase.storage.from("filing-proofs").createSignedUrls(withFile.map((p) => p.r.proofPath as string), 60 * 60)
    : { data: [] as { path: string | null; signedUrl: string }[] };
  const urlByPath = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));

  const reviewItems: ReviewItem[] = pending.map(({ r, b }) => ({
    id: r.id,
    businessId: b.business.id,
    businessName: b.business.legal_name,
    ownerEmail: b.owner?.email ?? null,
    code: r.ruleCode,
    periodLabel: periodLabel(r.ruleCode, r.periodEnd),
    reference: r.reference,
    uploadedAt: r.proofUploadedAt,
    proofUrl: r.proofPath ? urlByPath.get(r.proofPath) ?? null : null,
  }));

  // CAC numbers waiting for a person: no provider connected yet, or the
  // provider found the number but the name didn't clearly match.
  const cacItems: CacCheckItem[] = businesses
    .filter((b) => b.business.cac_status === "pending" && b.business.rc_bn_number && b.profile?.is_registered !== false)
    .map((b) => ({
      businessId: b.business.id,
      businessName: b.business.legal_name,
      businessType: b.business.business_type ? BUSINESS_TYPE_LABELS[b.business.business_type] ?? b.business.business_type : "Type not set",
      cacNumber: b.business.rc_bn_number as string,
      ownerEmail: b.owner?.email ?? null,
      registeredName: b.business.cac_registered_name,
      registerStatus: b.business.cac_register_status,
      note: b.business.cac_check_note,
    }));

  const weekAgo = new Date(Date.parse(`${todayInLagos()}T00:00:00+01:00`) - 7 * 86400000).toISOString();
  const scores = businesses.map((b) => b.view.complianceScore.percent).filter((p): p is number => p !== null);
  const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const overdueBusinesses = businesses.filter((b) => b.view.upcoming.some((u) => u.daysUntil < 0)).length;
  const allRecords = businesses.flatMap((b) => b.records);

  const stats: { label: string; value: string | number; tone?: "warn" | "good" }[] = [
    { label: "Businesses registered", value: businesses.length },
    { label: "New this week", value: businesses.filter((b) => b.business.created_at >= weekAgo).length },
    { label: "Signed up, no business yet", value: usersWithoutBusiness.length, tone: usersWithoutBusiness.length ? "warn" : undefined },
    { label: "Average compliance", value: avgScore === null ? "N/A" : `${avgScore}%` },
    { label: "Fully compliant", value: businesses.filter((b) => b.view.complianceScore.percent === 100).length, tone: "good" },
    { label: "Need action", value: businesses.filter((b) => b.actionCount > 0).length, tone: "warn" },
    { label: "With overdue filings", value: overdueBusinesses, tone: overdueBusinesses ? "warn" : undefined },
    { label: "Receipts to review", value: reviewItems.length, tone: reviewItems.length ? "warn" : undefined },
    { label: "Filings verified", value: allRecords.filter((r) => r.proofStatus === "verified").length },
    { label: "Filed, no proof yet", value: allRecords.filter((r) => r.proofStatus === "none").length },
    { label: "CAC numbers to confirm", value: cacItems.length, tone: cacItems.length ? "warn" : undefined },
    { label: "CAC confirmed", value: businesses.filter((b) => b.business.cac_status === "verified").length, tone: "good" },
    { label: "Not CAC registered", value: businesses.filter((b) => b.profile?.is_registered === false).length },
    {
      label: "CAC number missing/invalid",
      value: businesses.filter((b) => b.profile?.is_registered !== false && !(b.business.rc_bn_number && isValidCacNumber(b.business.rc_bn_number, b.business.business_type))).length,
    },
  ];

  // How each compliance area looks across all businesses.
  const areaBreakdown = COMPLIANCE_AREAS.map((area) => {
    const counts = { compliant: 0, attention: 0, review: 0, overdue: 0, notApplicable: 0 };
    for (const b of businesses) {
      const card = b.view.obligationCards.find((c) => c.code === area.code);
      if (!card) continue;
      if (card.verdict === "compliant") counts.compliant++;
      else if (card.verdict === "not_applicable" || card.verdict === "unavailable") counts.notApplicable++;
      else {
        counts.attention++;
        if (card.label === "Under review") counts.review++;
        if (card.label === "Overdue") counts.overdue++;
      }
    }
    return { area, counts };
  });

  // Everything users have done, newest first.
  const activity: ActivityItem[] = [];
  for (const b of businesses) {
    activity.push({ at: b.business.created_at, code: "NEW", businessId: b.business.id, business: b.business.legal_name, text: "registered on Rulla" });
    for (const r of b.records) {
      activity.push({ at: r.filedAt, code: r.ruleCode, businessId: b.business.id, business: b.business.legal_name, text: `marked ${periodLabel(r.ruleCode, r.periodEnd)} as filed` });
      if (r.proofUploadedAt) {
        activity.push({
          at: r.proofUploadedAt,
          code: r.ruleCode,
          businessId: b.business.id,
          business: b.business.legal_name,
          text: r.proofPath ? `uploaded a receipt for ${periodLabel(r.ruleCode, r.periodEnd)}` : `sent receipt number ${r.reference ?? ""} for ${periodLabel(r.ruleCode, r.periodEnd)}`,
        });
      }
      if (r.reviewedAt) {
        activity.push({
          at: r.reviewedAt,
          code: r.ruleCode,
          businessId: b.business.id,
          business: b.business.legal_name,
          text: `${periodLabel(r.ruleCode, r.periodEnd)} proof was reviewed`,
          tag: r.proofStatus === "verified" ? { label: "approved", tone: "is-ok" } : r.proofStatus === "rejected" ? { label: "rejected", tone: "is-bad" } : undefined,
        });
      }
    }
  }
  for (const rem of reminders) {
    activity.push({
      at: rem.sent_at,
      code: rem.rule_code,
      businessId: rem.business_id,
      business: nameById.get(rem.business_id) ?? "A business",
      text: `was emailed a reminder (${rem.threshold === "due_today" ? "due today" : rem.threshold === "soon_1d" ? "due tomorrow" : "due in 7 days"})`,
      tag: { label: "email", tone: "is-info" },
    });
  }
  activity.sort((a, b) => b.at.localeCompare(a.at));

  const rows: AdminBusinessRow[] = businesses.map((b) => ({
    id: b.business.id,
    name: b.business.legal_name,
    type: b.business.business_type ? BUSINESS_TYPE_LABELS[b.business.business_type] ?? b.business.business_type : "Type not set",
    ownerName: b.owner?.full_name ?? null,
    ownerEmail: b.owner?.email ?? null,
    ownerPhone: b.owner?.phone ?? null,
    cacNumber: b.business.rc_bn_number,
    cacValid:
      !!b.business.rc_bn_number &&
      isValidCacNumber(b.business.rc_bn_number, b.business.business_type) &&
      b.business.cac_status === "verified",
    registered: b.profile?.is_registered ?? null,
    score: b.view.complianceScore.percent,
    areas: b.view.obligationCards.map((c) => ({ code: c.code, verdict: c.verdict, label: c.label })),
    actionCount: b.actionCount,
    overdue: b.view.upcoming.some((u) => u.daysUntil < 0),
    pendingReview: b.records.some((r) => r.proofStatus === "pending"),
    joined: b.business.created_at,
    lastActivity: b.lastActivity,
  }));

  return (
    <AdminFrame>
      <h1 className="admin-title">Admin dashboard</h1>
      {errors.length > 0 && (
        <p className="error-text">Some data couldn&apos;t load ({errors[0]}). Has the admin database script been run?</p>
      )}

      <section className="admin-stats">
        {stats.map((s) => (
          <div key={s.label} className={`admin-stat ${s.tone === "warn" ? "is-warn" : s.tone === "good" ? "is-good" : ""}`}>
            <strong>{s.value}</strong>
            <span>{s.label}</span>
          </div>
        ))}
      </section>

      <section className="dash-card admin-section" id="cac-queue">
        <h2 className="dash-card-title">CAC numbers to confirm ({cacItems.length})</h2>
        <p className="admin-muted" style={{ marginBottom: "0.75rem" }}>
          A CAC number only counts once it&apos;s confirmed on the CAC register. Search the number on the CAC public
          search and check the name matches the business. Then approve it, record an issue (for example registered but not
          active), or reject it if the number isn&apos;t on the register. The Rulla officer also gets a WhatsApp alert for
          each new number.
        </p>
        <AdminCacQueue items={cacItems} reviewerId={me.id} />
      </section>

      <section className="dash-card admin-section">
        <h2 className="dash-card-title">Receipts to review ({reviewItems.length})</h2>
        <p className="admin-muted" style={{ marginBottom: "0.75rem" }}>
          Check the receipt (or receipt number) matches the business, the tax and the period. Approving turns that area
          green on their dashboard. Rejecting asks them to send it again, with your reason.
        </p>
        <AdminReviewQueue items={reviewItems} reviewerId={me.id} />
      </section>

      <div className="admin-two-col">
        <section className="dash-card admin-section">
          <h2 className="dash-card-title">Compliance by area</h2>
          <table className="admin-area-table">
            <thead>
              <tr>
                <th>Area</th>
                <th>Compliant</th>
                <th>Action needed</th>
                <th>Overdue</th>
                <th>In review</th>
                <th>Doesn&apos;t apply</th>
              </tr>
            </thead>
            <tbody>
              {areaBreakdown.map(({ area, counts }) => (
                <tr key={area.code}>
                  <td>
                    <span className="review-code">{area.code}</span>
                  </td>
                  <td className="is-ok">{counts.compliant}</td>
                  <td className="is-warn">{counts.attention}</td>
                  <td className="is-bad">{counts.overdue}</td>
                  <td className="is-info">{counts.review}</td>
                  <td>{counts.notApplicable}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="dash-card admin-section">
          <h2 className="dash-card-title">Signed up, no business yet ({usersWithoutBusiness.length})</h2>
          {usersWithoutBusiness.length === 0 ? (
            <p className="admin-muted">Everyone who signed up has added their business.</p>
          ) : (
            <ul className="admin-activity">
              {usersWithoutBusiness.slice(0, 8).map((u) => (
                <li key={u.id}>
                  <span className="review-code">USER</span>
                  <span>
                    <strong>{u.full_name || "No name"}</strong> {u.email}
                    {u.phone ? ` · ${u.phone}` : ""}
                  </span>
                  <small>{shortDate(u.signedUpAt)}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="dash-card admin-section">
        <h2 className="dash-card-title">All businesses ({rows.length})</h2>
        <p className="admin-muted" style={{ marginBottom: "0.6rem" }}>
          Tap a business to see exactly what they see: their score, each area, what&apos;s due and everything they&apos;ve filed.
        </p>
        <AdminBusinessTable rows={rows} />
      </section>

      <section className="dash-card admin-section">
        <h2 className="dash-card-title">Recent activity</h2>
        {activity.length === 0 ? (
          <p className="admin-muted">Nothing yet.</p>
        ) : (
          <ul className="admin-activity">
            {activity.slice(0, 25).map((a, i) => (
              <li key={`${a.at}-${i}`}>
                <span className="review-code">{a.code}</span>
                <span>
                  <Link href={`/admin/business/${a.businessId}`} prefetch={false}>
                    <strong>{a.business}</strong>
                  </Link>{" "}
                  {a.text}
                </span>
                {a.tag && <span className={`admin-tag ${a.tag.tone}`}>{a.tag.label}</span>}
                <small>{shortDate(a.at)}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminFrame>
  );
}
