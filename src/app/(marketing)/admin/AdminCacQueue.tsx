"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import { CAC_PUBLIC_SEARCH_URL } from "@/lib/cac";

export type CacCheckItem = {
  businessId: string;
  businessName: string;
  businessType: string;
  cacNumber: string;
  ownerEmail: string | null;
  /** Current status, so an "issue" can be approved later once it's fixed. */
  status?: string;
  /** Name the CAC register returned, when known. */
  registeredName: string | null;
  registerStatus: string | null;
  note: string | null;
  /** Looks like a test account (e.g. "QA Test Business"). */
  isTest?: boolean;
};

/** Common problems an officer finds on the CAC search, one tap each. */
const ISSUE_REASONS = [
  "Registered but not active",
  "Name on CAC doesn't match the business",
  "Legal structure doesn't match (e.g. RC vs BN)",
  "Annual returns not up to date on CAC",
  "Other",
];

type Mode = "idle" | "approve" | "issue" | "reject";

function CacRow({ item, reviewerId }: { item: CacCheckItem; reviewerId: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("idle");
  const [registeredName, setRegisteredName] = useState(item.registeredName ?? "");
  const [issueReason, setIssueReason] = useState(ISSUE_REASONS[0]);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(next: Mode) {
    setError(null);
    setMode(mode === next ? "idle" : next);
  }

  async function decide(status: "verified" | "issue" | "rejected") {
    let note: string | null = null;
    if (status === "verified" && !registeredName.trim()) {
      setError("Type the business name exactly as the CAC search shows it.");
      return;
    }
    if (status === "issue") {
      if (issueReason === "Other" && !details.trim()) {
        setError("Write what the problem is.");
        return;
      }
      note = issueReason === "Other" ? details.trim() : details.trim() ? `${issueReason} (${details.trim()})` : issueReason;
    }
    if (status === "rejected") {
      if (!details.trim()) {
        setError("Add a short reason so the business knows what to fix.");
        return;
      }
      note = details.trim();
    }
    setBusy(true);
    setError(null);
    const { error: updateError } = await supabase
      .from("businesses")
      .update({
        cac_status: status,
        cac_registered_name: status === "verified" ? registeredName.trim() : registeredName.trim() || item.registeredName,
        cac_checked_at: new Date().toISOString(),
        cac_checked_by: reviewerId,
        cac_check_method: "manual",
        cac_check_note: note,
      })
      .eq("id", item.businessId);
    if (updateError) {
      setBusy(false);
      setError(updateError.message);
      return;
    }
    // Email the business about the decision. A failed email never blocks
    // the decision itself.
    await fetch("/api/admin/cac-notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessId: item.businessId }),
    }).catch(() => null);
    setBusy(false);
    router.refresh();
  }

  return (
    <li className="review-row">
      <div className="review-row-main">
        <span className="review-code">CAC</span>
        <div className="review-text">
          <Link href={`/admin/business/${item.businessId}`} prefetch={false}>
            <strong>{item.businessName}</strong>
          </Link>
          {item.isTest && <span className="admin-tag is-test">Test account</span>}
          <span>
            {item.cacNumber} · {item.businessType}
            {item.ownerEmail ? ` · ${item.ownerEmail}` : ""}
          </span>
          {item.status === "issue" && item.note && <small>Issue recorded: {item.note}</small>}
          {item.status !== "issue" && item.registeredName && (
            <small>
              CAC register says: {item.registeredName}
              {item.registerStatus ? ` (${item.registerStatus})` : ""}
            </small>
          )}
        </div>
        <div className="review-actions">
          <a href={CAC_PUBLIC_SEARCH_URL} target="_blank" rel="noopener noreferrer" className="admin-btn is-ghost">
            Search CAC ↗
          </a>
          <button type="button" className="admin-btn is-approve" disabled={busy} onClick={() => toggle("approve")}>
            Approve
          </button>
          <button type="button" className="admin-btn is-issue" disabled={busy} onClick={() => toggle("issue")}>
            Issue
          </button>
          <button type="button" className="admin-btn is-reject" disabled={busy} onClick={() => toggle("reject")}>
            Reject
          </button>
        </div>
      </div>

      {mode === "approve" && (
        <div className="review-reject">
          <input
            className="quick-edit-select"
            placeholder="Name exactly as shown on the CAC search"
            value={registeredName}
            maxLength={300}
            onChange={(e) => setRegisteredName(e.target.value)}
          />
          <button type="button" className="admin-btn is-approve" disabled={busy} onClick={() => decide("verified")}>
            CAC approved
          </button>
        </div>
      )}

      {mode === "issue" && (
        <div className="review-reject">
          <select className="quick-edit-select" value={issueReason} onChange={(e) => setIssueReason(e.target.value)}>
            {ISSUE_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <input
            className="quick-edit-select"
            placeholder={issueReason === "Other" ? "Write the problem" : "More details (optional)"}
            value={details}
            maxLength={500}
            onChange={(e) => setDetails(e.target.value)}
          />
          <button type="button" className="admin-btn is-issue" disabled={busy} onClick={() => decide("issue")}>
            Save issue
          </button>
        </div>
      )}

      {mode === "reject" && (
        <div className="review-reject">
          <input
            className="quick-edit-select"
            placeholder="Reason, e.g. No business with this number on the CAC search"
            value={details}
            maxLength={500}
            onChange={(e) => setDetails(e.target.value)}
          />
          <button type="button" className="admin-btn is-reject" disabled={busy} onClick={() => decide("rejected")}>
            Confirm reject
          </button>
        </div>
      )}
      {error && <p className="error-text">{error}</p>}
    </li>
  );
}

export default function AdminCacQueue({ items, reviewerId }: { items: CacCheckItem[]; reviewerId: string }) {
  if (items.length === 0) {
    return <p className="admin-muted">No CAC numbers waiting. You&apos;re all caught up.</p>;
  }
  return (
    <ul className="review-list">
      {items.map((item) => (
        <CacRow key={item.businessId} item={item} reviewerId={reviewerId} />
      ))}
    </ul>
  );
}
