import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import AdminSignOut from "./AdminSignOut";

export type AdminTab = "home" | "businesses" | "users" | "analytics";

const TABS: { id: AdminTab; label: string; href: string }[] = [
  { id: "home", label: "Home", href: "/admin" },
  { id: "businesses", label: "Businesses", href: "/admin/businesses" },
  { id: "users", label: "Users", href: "/admin/users" },
  { id: "analytics", label: "Analytics", href: "/admin/analytics" },
];

/** Admin chrome: dark top bar with four tabs, nothing shared with the user dashboard. */
export default async function AdminFrame({
  children,
  active,
  showAlerts = true,
}: {
  children: React.ReactNode;
  active?: AdminTab;
  showAlerts?: boolean;
}) {
  // Live count of CAC numbers waiting for an officer, shown on every admin page.
  let cacWaiting = 0;
  if (showAlerts) {
    const supabase = await createSupabaseServerClient();
    const { count } = await supabase
      .from("businesses")
      .select("id", { count: "exact", head: true })
      .eq("cac_status", "pending")
      .not("rc_bn_number", "is", null);
    cacWaiting = count ?? 0;
  }

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div className="admin-topbar-inner">
          <Link href="/" prefetch={false} className="admin-topbar-home" aria-label="Rulla home page">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-rulla-white.png" alt="Rulla" />
            <span className="admin-badge">Admin</span>
          </Link>
          <div className="admin-topbar-right">
            {cacWaiting > 0 && (
              <Link href="/admin#todo" prefetch={false} className="admin-topbar-alert">
                <span className="admin-topbar-alert-dot" aria-hidden="true" />
                {cacWaiting} CAC to confirm
              </Link>
            )}
            {showAlerts && <AdminSignOut />}
          </div>
        </div>
        {showAlerts && (
          <nav className="admin-tabs" aria-label="Admin sections">
            {TABS.map((t) => (
              <Link
                key={t.id}
                href={t.href}
                prefetch={false}
                className={`admin-tab ${active === t.id ? "is-active" : ""}`}
                aria-current={active === t.id ? "page" : undefined}
              >
                {t.label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main className="admin-main">{children}</main>
    </div>
  );
}

/** Shown to anyone signed in without the admin role. */
export function AdminDenied({ email }: { email: string | null }) {
  return (
    <AdminFrame showAlerts={false}>
      <section className="dash-card admin-denied">
        <h1 className="admin-title">Admin access only</h1>
        <p className="admin-muted">
          This area is for the Rulla team. Your account ({email ?? "this account"}) doesn&apos;t have admin access yet. An
          admin role has to be given to your account in the database before this page opens.
        </p>
        <Link href="/dashboard" prefetch={false} className="admin-btn is-ghost">
          Back to my dashboard
        </Link>
      </section>
    </AdminFrame>
  );
}
