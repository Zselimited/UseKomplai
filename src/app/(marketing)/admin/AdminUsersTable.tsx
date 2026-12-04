"use client";

import { useState } from "react";
import Link from "next/link";

export type AdminUserRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  businessId: string | null;
  businessName: string | null;
  signedUpAt: string | null;
  lastActiveAt: string | null;
  isTest: boolean;
};

type Filter = "all" | "nobusiness" | "active";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "nobusiness", label: "No business yet" },
  { id: "active", label: "Active this week" },
];

const fmt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" })
    : "Never";

function whatsapp(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  const intl = digits.startsWith("234") ? digits : digits.startsWith("0") ? `234${digits.slice(1)}` : null;
  return intl ? `https://wa.me/${intl}` : null;
}

export default function AdminUsersTable({ rows, weekAgo }: { rows: AdminUserRow[]; weekAgo: string }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [showTests, setShowTests] = useState(false);
  const q = query.trim().toLowerCase();
  const testCount = rows.filter((r) => r.isTest).length;

  const shown = rows.filter((r) => {
    if (!showTests && r.isTest) return false;
    if (filter === "nobusiness" && r.businessId) return false;
    if (filter === "active" && !(r.lastActiveAt && r.lastActiveAt >= weekAgo)) return false;
    if (!q) return true;
    return [r.name, r.email, r.phone, r.businessName].some((v) => v?.toLowerCase().includes(q));
  });

  return (
    <>
      <div className="admin-table-tools">
        <input
          className="quick-edit-select admin-search"
          placeholder="Search a name, email, phone or business"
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
        Showing {shown.length} {shown.length === 1 ? "person" : "people"}.
      </p>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Business</th>
              <th>Signed up</th>
              <th>Last active</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const wa = whatsapp(r.phone);
              return (
                <tr key={r.id}>
                  <td>
                    <strong>{r.name || "No name"}</strong>
                    {r.email && (
                      <small>
                        <a href={`mailto:${r.email}`}>{r.email}</a>
                      </small>
                    )}
                    {r.phone && <small>{wa ? <a href={wa} target="_blank" rel="noopener noreferrer">{r.phone}</a> : r.phone}</small>}
                    {r.isTest && <span className="admin-tag is-test">Test account</span>}
                  </td>
                  <td>
                    {r.businessId ? (
                      <Link href={`/admin/business/${r.businessId}`} prefetch={false}>
                        <strong>{r.businessName}</strong>
                      </Link>
                    ) : (
                      <span className="admin-tag is-warn">No business yet</span>
                    )}
                  </td>
                  <td>
                    <small>{fmt(r.signedUpAt)}</small>
                  </td>
                  <td>
                    <small>{fmt(r.lastActiveAt)}</small>
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={4} className="admin-muted">
                  No one matches.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
