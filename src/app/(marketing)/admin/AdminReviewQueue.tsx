"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";

export type ReviewItem = {
  id: string;
  businessId: string;
  businessName: string;
  ownerEmail: string | null;
  code: string;
  periodLabel: string;
  reference: string | null;
  uploadedAt: string | null;
  proofUrl: string | null;
};

function ReviewRow({ item, reviewerId }: { item: ReviewItem; reviewerId: string }) {
  const router = useRouter();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(status: "verified" | "rejected") {
    if (status === "rejected" && !note.trim()) {
      setError("Add a short reason so the business knows what to fix.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: updateError } = await supabase
      .from("filing_records")
      .update({
        proof_status: status,
        reviewed_at: new Date().toISOString(),
        reviewed_by: reviewerId,
        review_note: status === "rejected" ? note.trim() : null,
      })
      .eq("id", item.id);
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    router.refresh();
  }

  return (
    <li className="review-row">
      <div className="review-row-main">
        <span className="review-code">{item.code}</span>
        <div className="review-text">
          <Link href={`/admin/business/${item.businessId}`} prefetch={false}>
            <strong>{item.businessName}</strong>
          </Link>
          <span>
            {item.periodLabel}
            {item.reference ? ` · Ref: ${item.reference}` : ""}
            {item.ownerEmail ? ` · ${item.ownerEmail}` : ""}
          </span>
          {item.uploadedAt && <small>Uploaded {new Date(item.uploadedAt).toLocaleString("en-NG")}</small>}
        </div>
        <div className="review-actions">
          {item.proofUrl ? (
            <a href={item.proofUrl} target="_blank" rel="noopener noreferrer" className="admin-btn is-ghost">
              View receipt
            </a>
          ) : (
            <span className="admin-muted">Number only, check on the tax portal</span>
          )}
          <button type="button" className="admin-btn is-approve" disabled={busy} onClick={() => decide("verified")}>
            Approve
          </button>
          <button type="button" className="admin-btn is-reject" disabled={busy} onClick={() => setRejecting((r) => !r)}>
            Reject
          </button>
        </div>
      </div>
      {rejecting && (
        <div className="review-reject">
          <input
            className="quick-edit-select"
            placeholder="Reason, e.g. Receipt is for September, not October"
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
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

export default function AdminReviewQueue({ items, reviewerId }: { items: ReviewItem[]; reviewerId: string }) {
  if (items.length === 0) {
    return <p className="admin-muted">No receipts waiting. You&apos;re all caught up.</p>;
  }
  return (
    <ul className="review-list">
      {items.map((item) => (
        <ReviewRow key={item.id} item={item} reviewerId={reviewerId} />
      ))}
    </ul>
  );
}
