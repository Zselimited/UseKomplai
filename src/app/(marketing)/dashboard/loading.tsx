// Shown instantly when someone taps into the dashboard, so the tap feels
// answered straight away on slow mobile connections instead of frozen.
export default function DashboardLoading() {
  return (
    <main className="page-wide dash" aria-busy="true" aria-label="Loading your dashboard">
      <div className="dash-skeleton dash-skeleton-title" />
      <div className="dash-skeleton dash-skeleton-sub" />
      <div className="dash-skeleton dash-skeleton-card" />
      <div className="dash-skeleton dash-skeleton-row" />
      <div className="dash-skeleton dash-skeleton-card" />
    </main>
  );
}
