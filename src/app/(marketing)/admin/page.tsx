import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserProfile } from "@/lib/supabase/queries";
import { loadAdminData, periodLabel, shortDate } from "@/lib/adminData";
import { computeUsage, isTestAccount, lagosDay, loadActivity } from "@/lib/adminAnalytics";
import { BUSINESS_TYPE_LABELS } from "../dashboard/BusinessDetailsCard";
import AdminReviewQueue, { type ReviewItem } from "./AdminReviewQueue";
import AdminCacQueue, { type CacCheckItem } from "./AdminCacQueue";
import AdminFrame, { AdminDenied } from "./AdminFrame";
import { CacStatusTag } from "./CacStatusTag";

export const metadata: Metadata = {
  title: "Admin | Rulla",
};

/**
 * Admin home: four numbers you can tap, then the things waiting for the
 * team (CAC numbers and receipts), then the newest businesses. Test
 * accounts are left out of the numbers.
 */
export default async function AdminPage() {
  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims) redirect("/login?next=/admin");

  const me = await getUserProfile(supabase, claimsData.claims.sub);
  if (me?.role !== "admin") return <AdminDenied email={me?.email ?? null} />;

  const [{ businesses, users, businessIdByUser, errors }, { rows: activity }] = await Promise.all([
    loadAdminData(supabase),
    loadActivity(supabase),
  ]);

  const isTestBusiness = (b: (typeof businesses)[number]) => isTestAccount(b.business.legal_name, b.owner?.email);
  const realBusinesses = businesses.filter((b) => !isTestBusiness(b));
  const realUsers = users.filter((u) => !isTestAccount(u.full_name, u.email));
  const usage = computeUsage(realUsers, activity, new Set(businessIdByUser.keys()));
  const newBusinessesThisWeek = realBusinesses.filter((b) => lagosDay(b.business.created_at) >= usage.weekFrom).length;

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

  // Real businesses first, test accounts at the end of the queue.
  const cacItems: CacCheckItem[] = businesses
    .filter((b) => b.business.cac_status === "pending" && b.business.rc_bn_number && b.profile?.is_registered !== false)
    .sort((a, b) => Number(isTestBusiness(a)) - Number(isTestBusiness(b)))
    .map((b) => ({
      businessId: b.business.id,
      businessName: b.business.legal_name,
      businessType: b.business.business_type ? BUSINESS_TYPE_LABELS[b.business.business_type] ?? b.business.business_type : "Type not set",
      cacNumber: b.business.rc_bn_number as string,
      ownerEmail: b.owner?.email ?? null,
      registeredName: b.business.cac_registered_name,
      registerStatus: b.business.cac_register_status,
      note: b.business.cac_check_note,
      isTest: isTestBusiness(b),
    }));

  const todoCount = cacItems.length + reviewItems.length;
  const newest = realBusinesses.slice(0, 6);

  return (
    <AdminFrame active="home">
      <h1 className="admin-title">Hello{me.full_name ? `, ${me.full_name.split(" ")[0]}` : ""} 👋</h1>
      <p className="admin-lead">
        {todoCount > 0
          ? `You have ${todoCount} ${todoCount === 1 ? "thing" : "things"} to check today.`
          : "Nothing waiting for you right now."}
      </p>
      {errors.length > 0 && <p className="error-text">Some data couldn&apos;t load ({errors[0]}).</p>}

      <section className="admin-cards">
        <Link href="/admin/businesses" prefetch={false} className="admin-card">
          <strong>{realBusinesses.length}</strong>
          <span>Businesses registered</span>
          <small>{newBusinessesThisWeek} new this week</small>
          <span className="admin-card-go">See businesses →</span>
        </Link>
        <Link href="/admin/users" prefetch={false} className="admin-card">
          <strong>{realUsers.length}</strong>
          <span>People signed up</span>
          <small>{realUsers.length - usage.withBusiness} haven&apos;t added a business</small>
          <span className="admin-card-go">See people →</span>
        </Link>
        <Link href="/admin/analytics" prefetch={false} className="admin-card">
          <strong>
            <span className="admin-live-dot" aria-hidden="true" />
            {usage.onlineNow}
          </strong>
          <span>Online now</span>
          <small>{usage.daily} used Rulla today</small>
          <span className="admin-card-go">See analytics →</span>
        </Link>
        <a href="#todo" className={`admin-card ${todoCount > 0 ? "is-warn" : ""}`}>
          <strong>{todoCount}</strong>
          <span>To do</span>
          <small>
            {cacItems.length} CAC · {reviewItems.length} receipts
          </small>
          <span className="admin-card-go">Go to list ↓</span>
        </a>
      </section>

      <section className="dash-card admin-section" id="todo">
        <div className="admin-section-head">
          <h2 className="dash-card-title">CAC numbers to confirm ({cacItems.length})</h2>
        </div>
        <p className="admin-note" style={{ marginBottom: "0.75rem" }}>
          Tap Search CAC, look up the number, then Approve, Issue (for example registered but not active) or Reject.
        </p>
        <AdminCacQueue items={cacItems} reviewerId={me.id} />
      </section>

      <section className="dash-card admin-section">
        <div className="admin-section-head">
          <h2 className="dash-card-title">Receipts to review ({reviewItems.length})</h2>
        </div>
        <p className="admin-note" style={{ marginBottom: "0.75rem" }}>
          Check the receipt matches the business, the tax and the month, then Approve or Reject.
        </p>
        <AdminReviewQueue items={reviewItems} reviewerId={me.id} />
      </section>

      <section className="dash-card admin-section">
        <div className="admin-section-head">
          <h2 className="dash-card-title">Newest businesses</h2>
          <Link href="/admin/businesses" prefetch={false}>
            See all {realBusinesses.length} →
          </Link>
        </div>
        {newest.length === 0 ? (
          <p className="admin-muted">No businesses yet.</p>
        ) : (
          <ul className="admin-list">
            {newest.map((b) => (
              <li key={b.business.id}>
                <Link href={`/admin/business/${b.business.id}`} prefetch={false}>
                  <span className="admin-list-main">
                    <strong>{b.business.legal_name}</strong>
                    <small>
                      {b.owner?.full_name || "No name"}
                      {b.owner?.email ? ` · ${b.owner.email}` : ""}
                    </small>
                  </span>
                  <span className="admin-list-side">
                    <CacStatusTag
                      registered={b.profile?.is_registered ?? null}
                      number={b.business.rc_bn_number}
                      status={b.business.cac_status}
                    />
                    {shortDate(b.business.created_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminFrame>
  );
}
