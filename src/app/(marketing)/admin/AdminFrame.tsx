import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Admin chrome: dark top bar, nothing shared with the user dashboard. */
export default async function AdminFrame({ children, showAlerts = true }: { children: React.ReactNode; showAlerts?: boolean }) {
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
          <Link href="/admin" prefetch={false} className="admin-topbar-home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-rulla-white.png" alt="Rulla" />
            <span className="admin-badge">Admin</span>
          </Link>
          <nav className="admin-topbar-nav">
            {cacWaiting > 0 && (
              <Link href="/admin#cac-queue" prefetch={false} className="admin-topbar-alert">
                <span className="admin-topbar-alert-dot" aria-hidden="true" />
                {cacWaiting} CAC to confirm
              </Link>
            )}
            <Link href="/admin" prefetch={false} className="admin-topbar-link">
              Overview
            </Link>
            <Link href="/dashboard" prefetch={false} className="admin-topbar-link is-muted">
              My dashboard
            </Link>
          </nav>
        </div>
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
