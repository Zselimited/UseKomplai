import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserProfile } from "@/lib/supabase/queries";
import { loadAdminData } from "@/lib/adminData";
import { computeUsage, isTestAccount, loadActivity } from "@/lib/adminAnalytics";
import AdminFrame, { AdminDenied } from "../AdminFrame";
import AdminUsersTable, { type AdminUserRow } from "../AdminUsersTable";

export const metadata: Metadata = {
  title: "People | Rulla Admin",
};

export default async function AdminUsersPage() {
  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims) redirect("/login?next=/admin/users");
  const me = await getUserProfile(supabase, claimsData.claims.sub);
  if (me?.role !== "admin") return <AdminDenied email={me?.email ?? null} />;

  const [{ businesses, users, businessIdByUser, errors }, { rows: activity }] = await Promise.all([
    loadAdminData(supabase),
    loadActivity(supabase),
  ]);
  const nameByBusiness = new Map(businesses.map((b) => [b.business.id, b.business.legal_name]));
  const lastSeen = new Map<string, string>();
  for (const a of activity) {
    if ((lastSeen.get(a.user_id) ?? "") < a.last_seen_at) lastSeen.set(a.user_id, a.last_seen_at);
  }

  const rows: AdminUserRow[] = users
    .map((u) => {
      const businessId = businessIdByUser.get(u.id) ?? null;
      const businessName = businessId ? nameByBusiness.get(businessId) ?? null : null;
      const candidates = [lastSeen.get(u.id), u.lastSignInAt].filter((d): d is string => !!d).sort();
      return {
        id: u.id,
        name: u.full_name,
        email: u.email,
        phone: u.phone,
        businessId,
        businessName,
        signedUpAt: u.signedUpAt,
        lastActiveAt: candidates.at(-1) ?? null,
        isTest: isTestAccount(u.full_name, u.email, businessName),
      };
    })
    .sort((a, b) => (b.signedUpAt ?? "").localeCompare(a.signedUpAt ?? ""));

  const real = rows.filter((r) => !r.isTest);
  const usage = computeUsage(
    users.filter((u) => !isTestAccount(u.full_name, u.email)),
    activity,
    new Set(businessIdByUser.keys())
  );

  return (
    <AdminFrame active="users">
      <h1 className="admin-title">People ({real.length})</h1>
      <p className="admin-lead">
        Everyone who created an account. {real.filter((r) => !r.businessId).length} of them haven&apos;t added their
        business yet. Tap a phone number to message them on WhatsApp.
      </p>
      {errors.length > 0 && <p className="error-text">Some data couldn&apos;t load ({errors[0]}).</p>}
      <section className="dash-card admin-section">
        <AdminUsersTable rows={rows} weekAgo={new Date(`${usage.weekFrom}T00:00:00+01:00`).toISOString()} />
      </section>
    </AdminFrame>
  );
}
