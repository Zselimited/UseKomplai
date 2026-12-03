"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { AreaVerdict } from "@/lib/complianceEngine";

export type AdminBusinessRow = {
  id: string;
  name: string;
  type: string;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  cacNumber: string | null;
  cacValid: boolean;
  registered: boolean | null;
  score: number;
  areas: { code: string; verdict: AreaVerdict; label: string }[];
  actionCount: number;
  overdue: boolean;
  pendingReview: boolean;
  joined: string;
  lastActivity: string;
};

type Filter = "all" | "action" | "overdue" | "review" | "compliant" | "unregistered";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "action", label: "Need action" },
  { id: "overdue", label: "Overdue" },
  { id: "review", label: "To review" },
  { id: "compliant", label: "Fully compliant" },
  { id: "unregistered", label: "Not registered" },
];

function areaTone(verdict: AreaVerdict, label: string): string {
  if (verdict === "compliant") return "is-ok";
  if (verdict === "not_applicable" || verdict === "unavailable") return "is-off";
  if (label === "Overdue" || label === "Receipt rejected") return "is-bad";
  if (label === "Under review") return "is-info";
  return "is-warn";
}

function scoreTone(score: number): string {
  if (score >= 100) return "is-ok";
  if (score >= 70) return "is-info";
  if (score >= 40) return "is-warn";
  return "is-bad";
}

const fmt = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "short", timeZone: "Africa/Lagos" }) : "-";

export default function AdminBusinessTable({ rows }: { rows: AdminBusinessRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const q = query.trim().toLowerCase();

  const shown = rows.filter((r) => {
    if (filter === "action" && r.actionCount === 0) return false;
    if (filter === "overdue" && !r.overdue) return false;
    if (filter === "review" && !r.pendingReview) return false;
    if (filter === "compliant" && r.score < 100) return false;
    if (filter === "unregistered" && r.registered !== false) return false;
    if (!q) return true;
    return [r.name, r.ownerName, r.ownerEmail, r.ownerPhone, r.cacNumber].some((v) => v?.toLowerCase().includes(q));
  });

  return (
    <>
      <div className="admin-table-tools">
        <input
          className="quick-edit-select admin-search"
          placeholder="Search by business, owner, email, phone or CAC number"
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
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table is-clickable">
          <thead>
            <tr>
              <th>Business</th>
              <th>Owner</th>
              <th>Score</th>
              <th>Areas</th>
              <th>CAC</th>
              <th>Last active</th>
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
                  {r.actionCount > 0 && (
                    <small className="admin-todo">
                      {r.actionCount} {r.actionCount === 1 ? "area needs" : "areas need"} action
                    </small>
                  )}
                </td>
                <td>
                  <span>{r.ownerName ?? "No name"}</span>
                  <small>{r.ownerEmail ?? ""}</small>
                  {r.ownerPhone && <small>{r.ownerPhone}</small>}
                </td>
                <td>
                  <span className={`admin-score ${scoreTone(r.score)}`}>{r.score}%</span>
                </td>
                <td>
                  <span className="admin-area-pills">
                    {r.areas.map((a) => (
                      <span key={a.code} className={`admin-area-pill ${areaTone(a.verdict, a.label)}`} title={`${a.code}: ${a.label}`}>
                        {a.code}
                      </span>
                    ))}
                  </span>
                </td>
                <td>
                  {r.registered === false ? (
                    <span className="admin-tag is-warn">Not registered</span>
                  ) : r.cacNumber ? (
                    <span className={`admin-tag ${r.cacValid ? "is-ok" : "is-bad"}`}>{r.cacNumber}</span>
                  ) : (
                    <span className="admin-tag is-bad">Missing</span>
                  )}
                </td>
                <td>
                  <small>{fmt(r.lastActivity)}</small>
                  <small>Joined {fmt(r.joined)}</small>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="admin-muted">
                  No businesses match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="admin-legend">
        <span className="admin-area-pill is-ok">OK</span> compliant
        <span className="admin-area-pill is-warn">!</span> action needed
        <span className="admin-area-pill is-info">?</span> in review
        <span className="admin-area-pill is-bad">!</span> overdue or rejected
        <span className="admin-area-pill is-off">-</span> doesn&apos;t apply
      </p>
    </>
  );
}
