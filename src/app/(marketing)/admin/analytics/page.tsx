import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserProfile } from "@/lib/supabase/queries";
import { loadAdminData, shortDate } from "@/lib/adminData";
import { computeUsage, formatDuration, isTestAccount, loadActivity, type DayPoint } from "@/lib/adminAnalytics";
import AdminFrame, { AdminDenied } from "../AdminFrame";

export const metadata: Metadata = {
  title: "Analytics | Rulla Admin",
};

/** Single-series bar chart, one bar per day. Hover a bar to see its number. */
function DayBars({ points, unit }: { points: DayPoint[]; unit: string }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  return (
    <figure style={{ margin: 0 }}>
      <div className="admin-bars" role="img" aria-label={`${unit} per day for the last 14 days`}>
        {points.map((p) => (
          <div
            key={p.day}
            className={`admin-bar ${p.value === 0 ? "is-zero" : ""}`}
            title={`${p.label}: ${p.value} ${unit}`}
            tabIndex={0}
          >
            <span className="admin-bar-value">{p.value}</span>
            <span className="admin-bar-fill" style={{ height: `${(p.value / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="admin-bar-labels" aria-hidden="true">
        {points.map((p) => (
          <span key={p.day}>{p.label}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{unit} per day</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.day}>
              <th scope="row">{p.label}</th>
              <td>{p.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export default async function AdminAnalyticsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims) redirect("/login?next=/admin/analytics");
  const me = await getUserProfile(supabase, claimsData.claims.sub);
  if (me?.role !== "admin") return <AdminDenied email={me?.email ?? null} />;

  const [{ users, businessIdByUser }, { rows: activity, ready }] = await Promise.all([
    loadAdminData(supabase),
    loadActivity(supabase),
  ]);
  const realUsers = users.filter((u) => !isTestAccount(u.full_name, u.email));
  const s = computeUsage(realUsers, activity, new Set(businessIdByUser.keys()));
  const activation = s.totalUsers ? Math.round((s.withBusiness / s.totalUsers) * 100) : null;

  const metrics: { value: React.ReactNode; label: string; hint: string }[] = [
    { value: s.totalUsers, label: "Total users", hint: `${s.newThisWeek} new this week · ${s.newThisMonth} this month` },
    {
      value: (
        <>
          <span className="admin-live-dot" aria-hidden="true" />
          {s.onlineNow}
        </>
      ),
      label: "Online now",
      hint: "Had Rulla open in the last 5 minutes",
    },
    { value: s.daily, label: "Daily users", hint: "Used Rulla today" },
    { value: s.weekly, label: "Weekly users", hint: "Used Rulla in the last 7 days" },
    { value: s.monthly, label: "Monthly users", hint: "Used Rulla in the last 30 days" },
    {
      value: formatDuration(s.avgSecondsPerUserDay),
      label: "Time per user per day",
      hint: "Average time on Rulla on days they visit (last 7 days)",
    },
    { value: formatDuration(s.totalSecondsWeek || (ready ? 0 : null)), label: "Total time this week", hint: "All users together, last 7 days" },
    {
      value: s.churnRate === null ? "Too early" : `${s.churnRate}%`,
      label: "Churn rate",
      hint:
        s.churnBase === 0
          ? "Shows once users have been signed up for over 30 days"
          : `${s.churnedUsers} of ${s.churnBase} people who joined over 30 days ago haven't come back in 30 days`,
    },
    {
      value: activation === null ? "N/A" : `${activation}%`,
      label: "Added their business",
      hint: `${s.withBusiness} of ${s.totalUsers} people finished signing up`,
    },
    {
      value: s.monthly ? `${Math.round((s.daily / s.monthly) * 100)}%` : "N/A",
      label: "Stickiness",
      hint: "Daily users as a share of monthly users. Higher means people come back often",
    },
  ];

  return (
    <AdminFrame active="analytics">
      <h1 className="admin-title">Analytics</h1>
      <p className="admin-lead">How many people use Rulla, how often and for how long. Test accounts are left out.</p>
      {!ready && (
        <p className="error-text">Time tracking isn&apos;t switched on yet. Run the analytics database script to start it.</p>
      )}

      <section className="admin-metric-grid">
        {metrics.map((m) => (
          <div key={m.label} className="admin-metric">
            <strong>{m.value}</strong>
            <span>{m.label}</span>
            <small>{m.hint}</small>
          </div>
        ))}
      </section>

      <div className="admin-two-col">
        <section className="dash-card admin-section">
          <h2 className="dash-card-title">People using Rulla each day</h2>
          <p className="admin-note" style={{ marginBottom: "0.4rem" }}>
            Last 14 days. Hover or tap a bar for the number.
          </p>
          <DayBars points={s.activeByDay} unit="users" />
        </section>
        <section className="dash-card admin-section">
          <h2 className="dash-card-title">New sign-ups each day</h2>
          <p className="admin-note" style={{ marginBottom: "0.4rem" }}>
            Last 14 days. Hover or tap a bar for the number.
          </p>
          <DayBars points={s.signupsByDay} unit="sign-ups" />
        </section>
      </div>

      <p className="admin-note">
        {s.trackingSince
          ? `Time on Rulla has been measured since ${shortDate(`${s.trackingSince}T12:00:00Z`, true)}. Before that, only sign-ins were recorded, so earlier days may look lower.`
          : "Time on Rulla starts being measured from today. Daily, weekly and monthly users already include sign-ins from before."}
      </p>
    </AdminFrame>
  );
}
