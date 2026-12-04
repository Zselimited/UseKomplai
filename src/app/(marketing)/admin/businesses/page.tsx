import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserProfile } from "@/lib/supabase/queries";
import { loadAdminData } from "@/lib/adminData";
import { isTestAccount } from "@/lib/adminAnalytics";
import { BUSINESS_TYPE_LABELS } from "../../dashboard/BusinessDetailsCard";
import AdminFrame, { AdminDenied } from "../AdminFrame";
import AdminBusinessTable, { type AdminBusinessRow, type BusinessFilter } from "../AdminBusinessTable";

export const metadata: Metadata = {
  title: "Businesses | Rulla Admin",
};

const FILTERS: BusinessFilter[] = ["all", "cac", "action", "unregistered"];

export default async function AdminBusinessesPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims) redirect("/login?next=/admin/businesses");
  const me = await getUserProfile(supabase, claimsData.claims.sub);
  if (me?.role !== "admin") return <AdminDenied email={me?.email ?? null} />;

  const { filter } = await searchParams;
  const { businesses, errors } = await loadAdminData(supabase);

  const rows: AdminBusinessRow[] = businesses.map((b) => ({
    id: b.business.id,
    name: b.business.legal_name,
    type: b.business.business_type ? BUSINESS_TYPE_LABELS[b.business.business_type] ?? b.business.business_type : "Type not set",
    ownerName: b.owner?.full_name ?? null,
    ownerEmail: b.owner?.email ?? null,
    ownerPhone: b.owner?.phone ?? null,
    cacNumber: b.business.rc_bn_number,
    cacStatus: b.business.cac_status,
    registered: b.profile?.is_registered ?? null,
    score: b.view.complianceScore.percent,
    actionCount: b.actionCount,
    joined: b.business.created_at,
    isTest: isTestAccount(b.business.legal_name, b.owner?.email),
  }));
  const realCount = rows.filter((r) => !r.isTest).length;

  return (
    <AdminFrame active="businesses">
      <h1 className="admin-title">Businesses ({realCount})</h1>
      <p className="admin-lead">Every business that has signed up and added its details.</p>
      {errors.length > 0 && <p className="error-text">Some data couldn&apos;t load ({errors[0]}).</p>}
      <section className="dash-card admin-section">
        <AdminBusinessTable rows={rows} initialFilter={FILTERS.includes(filter as BusinessFilter) ? (filter as BusinessFilter) : "all"} />
      </section>
    </AdminFrame>
  );
}
