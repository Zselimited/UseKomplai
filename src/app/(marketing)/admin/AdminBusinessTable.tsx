"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CacStatusTag } from "./CacStatusTag";

export type AdminBusinessRow = {
  id: string;
  name: string;
  type: string;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  cacNumber: string | null;
  cacStatus: string;
  registered: boolean | null;
  score: number;
  actionCount: number;
  joined: string;
  isTest: boolean;
};

export type BusinessFilter = "all" | "cac" | "action" | "unregistered";

const FILTERS: { id: BusinessFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "cac", label: "CAC to confirm" },
  { id: "action", label: "Need action" },
  { id: "unregistered", label: "Not registered with CAC" },
];

function scoreTone(score: number): string {
  if (score >= 100) return "is-ok";
  if (score >= 70) return "is-info";
  if (score >= 40) return "is-warn";
  return "is-bad";
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });

export default function AdminBusinessTable({
  rows,
  initialFilter = "all",
}: {
  rows: AdminBusinessRow[];
  initialFilter?: BusinessFilter;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BusinessFilter>(initialFilter);
  const [showTests, setShowTests] = useState(false);
  const q = query.trim().toLowerCase();
  const testCount = rows.filter((r) => r.isTest).length;

  const shown = rows.filter((r) => {
    if (!showTests && r.isTest) return false;
    if (filter === "cac" && !(r.registered !== false && r.cacNumber && r.cacStatus === "pending")) return false;
    if (filter === "action" && r.actionCount === 0) return false;
    if (filter === "unregistered" && r.registered !== false) return false;
    if (!q) return true;
    return [r.name, r.ownerName, r.ownerEmail, r.ownerPhone, r.cacNumber].some((v) => v?.toLowerCase().includes(q));
  });

  return (
    <>
      <div className="admin-table-tools">
        <input
          className="quick-edit-select admin-search"
          placeholder="Search a business, owner, email, phone or CAC number"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="admin-filters" role="tablist">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={`admin-filter ${filter === f.id ? "is-active" : ""}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        {testCount > 0 && (
          <label className="admin-toggle">
            <input type="checkbox" checked={showTests} onChange={(e) => setShowTests(e.target.checked)} />
            Show {testCount} test {testCount === 1 ? "account" : "accounts"}
          </label>
        )}
      </div>
      <p className="admin-note">
        Showing {shown.length} {shown.length === 1 ? "business" : "businesses"}. Tap one to see everything about it.
      </p>
      <div className="admin-table-wrap">
        <table className="admin-table is-clickable">
          <thead>
            <tr>
              <th>Business</th>
              <th>Owner</th>
              <th>CAC</th>
              <th>Compliance</th>
              <th>Joined</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} onClick={() => router.push(`/admin/business/${r.id}`)}>
                <td>
                  <Link href={`/admin/business/${r.id}`} prefetch={false} onClick={(e) => e.stopPropagation()}>
                    <strong>{r.name}</strong>
                  </Link>
                  <small>{r.type}</small>
                  {r.isTest && <span className="admin-tag is-test">Test account</span>}
                </td>
                <td>
                  <span>{r.ownerName ?? "No name"}</span>
                  <small>{r.ownerEmail ?? ""}</small>
                  {r.ownerPhone && <small>{r.ownerPhone}</small>}
                </td>
                <td>
                  <CacStatusTag registered={r.registered} number={r.cacNumber} status={r.cacStatus} />
                  {r.cacNumber && <small>{r.cacNumber}</small>}
                </td>
                <td>
                  <span className={`admin-score ${scoreTone(r.score)}`}>{r.score}%</span>
                  {r.actionCount > 0 && (
                    <small className="admin-todo">
                      {r.actionCount} {r.actionCount === 1 ? "area needs" : "areas need"} action
                    </small>
                  )}
                </td>
                <td>
                  <small>{fmt(r.joined)}</small>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={5} className="admin-muted">
                  No businesses match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
