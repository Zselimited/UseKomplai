import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserProfile } from "@/lib/supabase/queries";
import { isValidCacNumber, CAC_PUBLIC_SEARCH_URL } from "@/lib/cac";
import { complianceScoreLabel } from "@/lib/complianceEngine";
import { formatDate } from "@/lib/filingSchedule";
import { loadAdminData, ownerWhatsAppLink, periodLabel, shortDate } from "@/lib/adminData";
import { IconWhatsApp } from "@/components/icons";
import BusinessDetailsCard, { BUSINESS_TYPE_LABELS } from "../../../dashboard/BusinessDetailsCard";
import AdminFrame, { AdminDenied } from "../../AdminFrame";
import AdminReviewQueue, { type ReviewItem } from "../../AdminReviewQueue";
import AdminCacQueue from "../../AdminCacQueue";

export const metadata: Metadata = {
  title: "Business | Rulla Admin",
};

const PROOF_TAG: Record<string, { label: string; tone: string }> = {
  verified: { label: "Verified", tone: "is-ok" },
  pending: { label: "To review", tone: "is-info" },
  rejected: { label: "Rejected", tone: "is-bad" },
  none: { label: "No proof yet", tone: "is-warn" },
};

function verdictTone(verdict: string, label: string): string {
  if (verdict === "compliant") return "is-ok";
  if (verdict === "not_applicable" || verdict === "unavailable") return "is-off";
  if (label === "Overdue" || label === "Receipt rejected") return "is-bad";
  if (label === "Under review") return "is-info";
  return "is-warn";
}

/** One business, seen exactly the way its owner sees it, plus everything they've done. */
export default async function AdminBusinessPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims) redirect(`/login?next=/admin/business/${id}`);

  const me = await getUserProfile(supabase, claimsData.claims.sub);
  if (me?.role !== "admin") return <AdminDenied email={me?.email ?? null} />;

  const { businesses, reminders } = await loadAdminData(supabase, id);
  const item = businesses[0];
  if (!item) notFound();

  const { business, profile, owner, records, view } = item;
  const score = view.complianceScore;

  const withFile = records.filter((r) => r.proofPath);
  const signed = withFile.length
    ? await supabase.storage.from("filing-proofs").createSignedUrls(withFile.map((r) => r.proofPath as string), 60 * 60)
    : { data: [] as { path: string | null; signedUrl: string }[] };
  const urlByPath = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));

  const reviewItems: ReviewItem[] = records
    .filter((r) => r.proofStatus === "pending" && (r.proofPath || r.reference))
    .map((r) => ({
      id: r.id,
      businessId: business.id,
      businessName: business.legal_name,
      ownerEmail: owner?.email ?? null,
      code: r.ruleCode,
      periodLabel: periodLabel(r.ruleCode, r.periodEnd),
      reference: r.reference,
      uploadedAt: r.proofUploadedAt,
      proofUrl: r.proofPath ? urlByPath.get(r.proofPath) ?? null : null,
    }));

  const firstName = owner?.full_name?.split(" ")[0] || "there";
  const whatsapp = ownerWhatsAppLink(
    owner?.phone,
    `Hello ${firstName}, this is the Rulla team reaching out about ${business.legal_name}'s compliance.`
  );
  const cacOk = !!business.rc_bn_number && isValidCacNumber(business.rc_bn_number, business.business_type);

  return (
    <AdminFrame active="businesses">
      <Link href="/admin/businesses" prefetch={false} className="admin-back">
        ← All businesses
      </Link>

      <section className="dash-card admin-biz-head">
        <div>
          <h1 className="admin-title">{business.legal_name}</h1>
          <p className="admin-muted">
            {business.business_type ? BUSINESS_TYPE_LABELS[business.business_type] ?? business.business_type : "Type not set"}
            {" · "}Joined {shortDate(business.created_at, true)}
          </p>
          <div className="admin-biz-tags">
            {profile?.is_registered === false ? (
              <span className="admin-tag is-warn">Not CAC registered</span>
            ) : business.rc_bn_number ? (
              <span
                className={`admin-tag ${
                  !cacOk || business.cac_status === "rejected" || business.cac_status === "issue"
                    ? "is-bad"
                    : business.cac_status === "verified"
                      ? "is-ok"
                      : "is-warn"
                }`}
              >
                {business.rc_bn_number}
                {!cacOk
                  ? " (invalid)"
                  : business.cac_status === "verified"
                    ? ` · confirmed on CAC${business.cac_registered_name ? ` as ${business.cac_registered_name}` : ""}`
                    : business.cac_status === "rejected"
                      ? " · not found on CAC"
                      : business.cac_status === "issue"
                        ? ` · issue: ${business.cac_check_note ?? "see notes"}`
                      : " · waiting for CAC check"}
              </span>
            ) : (
              <span className="admin-tag is-bad">CAC number missing</span>
            )}
            {business.rc_bn_number && (
              <a className="admin-tag" href={CAC_PUBLIC_SEARCH_URL} target="_blank" rel="noopener noreferrer">
                Check on CAC register ↗
              </a>
            )}
            {item.actionCount > 0 && <span className="admin-tag is-warn">{item.actionCount} need action</span>}
          </div>
        </div>
        <div className="admin-biz-score">
          <strong>{score.percent}%</strong>
          <span>{complianceScoreLabel(score)}</span>
          <small>
            {score.handledCount} of {score.totalCount} areas handled
          </small>
        </div>
      </section>

      <div className="admin-two-col">
        <section className="dash-card admin-section">
          <h2 className="dash-card-title">Owner</h2>
          <dl className="admin-dl">
            <dt>Name</dt>
            <dd>{owner?.full_name || "Not provided"}</dd>
            <dt>Email</dt>
            <dd>{owner?.email ? <a href={`mailto:${owner.email}`}>{owner.email}</a> : "Not provided"}</dd>
            <dt>Phone</dt>
            <dd>{owner?.phone ?? "Not provided"}</dd>
            <dt>Signed up</dt>
            <dd>{shortDate(owner?.signedUpAt, true)}</dd>
            <dt>Last signed in</dt>
            <dd>{shortDate(owner?.lastSignInAt, true)}</dd>
          </dl>
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="admin-btn is-whatsapp">
              <IconWhatsApp /> Message on WhatsApp
            </a>
          )}
        </section>

        <section className="dash-card admin-section">
          {(business.cac_status === "pending" || business.cac_status === "issue") && business.rc_bn_number && profile?.is_registered !== false && (
            <>
              <h2 className="dash-card-title">Confirm CAC number</h2>
              <AdminCacQueue
                reviewerId={me.id}
                items={[
                  {
                    businessId: business.id,
                    businessName: business.legal_name,
                    businessType: business.business_type
                      ? BUSINESS_TYPE_LABELS[business.business_type] ?? business.business_type
                      : "Type not set",
                    cacNumber: business.rc_bn_number,
                    ownerEmail: owner?.email ?? null,
                    status: business.cac_status,
                    registeredName: business.cac_registered_name,
                    registerStatus: business.cac_register_status,
                    note: business.cac_check_note,
                  },
                ]}
              />
            </>
          )}
          <h2 className="dash-card-title">What they need to do ({view.notifications.length})</h2>
          {view.notifications.length === 0 ? (
            <p className="admin-muted">Nothing outstanding right now.</p>
          ) : (
            <ul className="admin-todo-list">
              {view.notifications.map((n) => (
                <li key={n.id} className={`is-${n.tone}`}>
                  {n.code && <span className="review-code">{n.code}</span>}
                  <span>{n.text}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {reviewItems.length > 0 && (
        <section className="dash-card admin-section">
          <h2 className="dash-card-title">Waiting for your review ({reviewItems.length})</h2>
          <AdminReviewQueue items={reviewItems} reviewerId={me.id} />
        </section>
      )}

      <section className="dash-card admin-section">
        <h2 className="dash-card-title">Compliance areas (what they see)</h2>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Area</th>
                <th>Status</th>
                <th>Details</th>
                <th>Next due</th>
              </tr>
            </thead>
            <tbody>
              {view.obligationCards.map((c) => (
                <tr key={c.code}>
                  <td>
                    <strong>{c.code}</strong>
                    <small>{c.name}</small>
                  </td>
                  <td>
                    <span className={`admin-area-pill is-wide ${verdictTone(c.verdict, c.label)}`}>{c.label}</span>
                  </td>
                  <td>
                    <small>{c.hint ?? c.reason ?? ""}</small>
                  </td>
                  <td>
                    {c.tracker && (c.verdict === "attention" || c.verdict === "compliant") ? (
                      c.needsFinancialYearEnd ? (
                        <small>Year end not set</small>
                      ) : (
                        <small>
                          {c.tracker.next.label}, {formatDate(c.tracker.next.dueDate)}
                          {c.tracker.daysUntilNext < 0 ? " (overdue)" : ""}
                        </small>
                      )
                    ) : (
                      <small>-</small>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="dash-card admin-section">
        <h2 className="dash-card-title">Filing history ({records.length})</h2>
        {records.length === 0 ? (
          <p className="admin-muted">They haven&apos;t marked anything as filed yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Area</th>
                  <th>Period</th>
                  <th>Marked on</th>
                  <th>Proof</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => {
                  const tag = PROOF_TAG[r.proofStatus] ?? PROOF_TAG.none;
                  const url = r.proofPath ? urlByPath.get(r.proofPath) : null;
                  return (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.ruleCode}</strong>
                      </td>
                      <td>{periodLabel(r.ruleCode, r.periodEnd)}</td>
                      <td>
                        <small>{shortDate(r.filedAt, true)}</small>
                      </td>
                      <td>
                        {url ? (
                          <a href={url} target="_blank" rel="noopener noreferrer">
                            View receipt
                          </a>
                        ) : null}
                        {r.reference ? <small>Ref: {r.reference}</small> : null}
                        {!url && !r.reference ? <small>None</small> : null}
                      </td>
                      <td>
                        <span className={`admin-tag ${tag.tone}`}>{tag.label}</span>
                        {r.reviewNote && <small>{r.reviewNote}</small>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="admin-two-col">
        <BusinessDetailsCard business={business} profile={profile} />

        <section className="dash-card admin-section">
          <h2 className="dash-card-title">Reminder emails sent ({reminders.length})</h2>
          {reminders.length === 0 ? (
            <p className="admin-muted">No reminder emails sent yet.</p>
          ) : (
            <ul className="admin-activity">
              {reminders.slice(0, 15).map((rem) => (
                <li key={`${rem.rule_code}-${rem.due_date}-${rem.threshold}`}>
                  <span className="review-code">{rem.rule_code}</span>
                  <span>
                    Due {formatDate(rem.due_date)} ({rem.threshold === "due_today" ? "due today" : rem.threshold === "soon_1d" ? "1 day before" : "7 days before"})
                  </span>
                  <small>{shortDate(rem.sent_at)}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AdminFrame>
  );
}
