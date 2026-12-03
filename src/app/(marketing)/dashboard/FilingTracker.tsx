"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { formatDate, type TrackerState } from "@/lib/filingSchedule";
import { IconCalendar, IconCheckCircle, IconAlertCircle, IconClock } from "@/components/icons";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif";

export function calendarHref(code: string, dueDate: string, label: string): string {
  return `/api/ics?code=${code}&date=${dueDate}&label=${encodeURIComponent(label)}`;
}

function checkFile(file: File | null): string | null {
  if (!file) return null;
  if (file.size > MAX_BYTES) return "That file is over 10 MB. Please upload a smaller PDF or photo.";
  if (!ACCEPT.split(",").includes(file.type)) return "Please upload a PDF or a photo (JPG, PNG or HEIC).";
  return null;
}

/** Uploads a receipt for one filing record and marks it as waiting for review. */
async function uploadProof(businessId: string, recordId: string, file: File): Promise<string | null> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  const path = `${businessId}/${recordId}/${Date.now()}-${safeName}`;
  const { error: uploadError } = await supabase.storage.from("filing-proofs").upload(path, file, {
    contentType: file.type,
  });
  if (uploadError) return "Couldn't upload the receipt. Please try again.";

  const { error: updateError } = await supabase
    .from("filing_records")
    .update({ proof_path: path, proof_status: "pending", proof_uploaded_at: new Date().toISOString() })
    .eq("id", recordId);
  if (updateError) return "Uploaded, but couldn't link it to the filing. Please try again.";
  return null;
}

/** Sends a receipt number (instead of a file) for review. */
async function submitReference(recordId: string, reference: string): Promise<string | null> {
  const { error } = await supabase
    .from("filing_records")
    .update({ reference, proof_status: "pending", proof_uploaded_at: new Date().toISOString() })
    .eq("id", recordId);
  return error ? "Couldn't send the receipt number. Please try again." : null;
}

type ProofMode = "file" | "number";

/** Lets the user give proof as EITHER a receipt file OR a receipt number. */
function ProofInput({
  id,
  mode,
  setMode,
  setFile,
  reference,
  setReference,
  disabled,
}: {
  id: string;
  mode: ProofMode;
  setMode: (m: ProofMode) => void;
  setFile: (f: File | null) => void;
  reference: string;
  setReference: (v: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="proof-choice">
      <div className="proof-toggle" role="radiogroup" aria-label="How do you want to show proof?">
        <button type="button" role="radio" aria-checked={mode === "file"} className={mode === "file" ? "is-active" : ""} onClick={() => setMode("file")} disabled={disabled}>
          Upload receipt
        </button>
        <button type="button" role="radio" aria-checked={mode === "number"} className={mode === "number" ? "is-active" : ""} onClick={() => setMode("number")} disabled={disabled}>
          Enter receipt number
        </button>
      </div>
      {mode === "file" ? (
        <input
          key="file"
          id={id}
          type="file"
          accept={ACCEPT}
          aria-label="Receipt or acknowledgement (PDF or photo)"
          className="filing-file-input"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          disabled={disabled}
        />
      ) : (
        <input
          key="number"
          id={id}
          className="quick-edit-select"
          placeholder="Receipt or acknowledgement number"
          value={reference}
          maxLength={120}
          onChange={(e) => setReference(e.target.value)}
          disabled={disabled}
        />
      )}
      <p className="proof-choice-hint">{mode === "file" ? "PDF or photo of your receipt, up to 10 MB." : "The number on your receipt or filing acknowledgement."}</p>
    </div>
  );
}

/**
 * "Mark as filed" panel inside an obligation popup. Records which period
 * was filed and the receipt as proof. Deadlines move on as soon as it's
 * marked; the area only turns green once an admin verifies the receipt.
 */
export default function FilingTracker({
  businessId,
  tracker,
  needsFinancialYearEnd,
}: {
  businessId: string;
  tracker: TrackerState;
  needsFinancialYearEnd: boolean;
}) {
  const router = useRouter();
  const [period, setPeriod] = useState(tracker.defaultChoice);
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<ProofMode>("file");
  const [reuploadFile, setReuploadFile] = useState<File | null>(null);
  const [reuploadMode, setReuploadMode] = useState<ProofMode>("file");
  const [reuploadRef, setReuploadRef] = useState("");
  const [fyeMonth, setFyeMonth] = useState("12");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const thing = tracker.code === "CAC" ? "annual return" : tracker.code === "CIT" ? "CIT return" : `${tracker.code} return`;
  const nextLabel = `${tracker.code} · ${tracker.next.label}`;
  const proof = tracker.lastProofStatus;
  const needsProofUpload = tracker.hasRecords && (proof === "none" || proof === "rejected");

  async function saveFinancialYearEnd() {
    setSaving(true);
    setError(null);
    const { error: updateError } = await supabase
      .from("business_profiles")
      .update({ financial_year_end_month: Number(fyeMonth) })
      .eq("business_id", businessId);
    setSaving(false);
    if (updateError) {
      setError("Couldn't save that. Please try again.");
      return;
    }
    router.refresh();
  }

  async function markFiled(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!period) return;
    const ref = reference.trim();
    if (mode === "file" && !file) {
      setError("Please upload your receipt, or switch to Enter receipt number.");
      return;
    }
    if (mode === "number" && !ref) {
      setError("Please enter your receipt number, or switch to Upload receipt.");
      return;
    }
    const fileError = mode === "file" ? checkFile(file) : null;
    if (fileError) {
      setError(fileError);
      return;
    }
    setSaving(true);
    setError(null);

    const { data: inserted, error: insertError } = await supabase
      .from("filing_records")
      .insert({ business_id: businessId, rule_code: tracker.code, period_end: period, reference: mode === "number" ? ref : null })
      .select("id")
      .single();

    if (insertError || !inserted) {
      setSaving(false);
      setError(insertError?.code === "23505" ? "That period is already marked as filed." : "Couldn't save that. Please try again.");
      return;
    }

    if (mode === "file" && file) {
      const uploadError = await uploadProof(businessId, inserted.id as string, file);
      if (uploadError) {
        setSaving(false);
        setError(`Marked as filed. ${uploadError}`);
        router.refresh();
        return;
      }
    }

    setSaving(false);
    const chosen = tracker.choices.find((c) => c.periodEnd === period);
    setDone(`Marked ${chosen?.label ?? "that period"} as filed. We'll check your receipt and confirm.`);
    setReference("");
    setFile(null);
    router.refresh();
  }

  async function uploadForLatest() {
    if (!tracker.lastRecordId) return;
    const ref = reuploadRef.trim();
    if (reuploadMode === "file" ? !reuploadFile : !ref) {
      setError(reuploadMode === "file" ? "Please choose your receipt file." : "Please enter your receipt number.");
      return;
    }
    const fileError = reuploadMode === "file" ? checkFile(reuploadFile) : null;
    if (fileError) {
      setError(fileError);
      return;
    }
    setSaving(true);
    setError(null);
    const uploadError =
      reuploadMode === "file" && reuploadFile
        ? await uploadProof(businessId, tracker.lastRecordId, reuploadFile)
        : await submitReference(tracker.lastRecordId, ref);
    setSaving(false);
    if (uploadError) {
      setError(uploadError);
      return;
    }
    setReuploadFile(null);
    setReuploadRef("");
    setDone("Thanks. We'll check it and confirm.");
    router.refresh();
  }

  async function undoLast() {
    if (!tracker.lastRecordId) return;
    setSaving(true);
    setError(null);
    const { error: deleteError } = await supabase.from("filing_records").delete().eq("id", tracker.lastRecordId);
    setSaving(false);
    if (deleteError) {
      setError("Couldn't undo that. Please try again.");
      return;
    }
    setDone(null);
    router.refresh();
  }

  if (needsFinancialYearEnd) {
    return (
      <div className="filing-tracker">
        <h4 className="filing-tracker-title">Track your CIT filing</h4>
        <p className="filing-tracker-text">
          CIT is due 6 months after your financial year ends. When does your financial year end?
        </p>
        <div className="filing-tracker-row">
          <select className="quick-edit-select" value={fyeMonth} onChange={(e) => setFyeMonth(e.target.value)} disabled={saving}>
            {MONTHS.map((m, i) => (
              <option key={m} value={String(i + 1)}>
                {m}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-primary filing-tracker-btn" onClick={saveFinancialYearEnd} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
        {error && <p className="error-text">{error}</p>}
      </div>
    );
  }

  return (
    <div className="filing-tracker">
      <h4 className="filing-tracker-title">Filing tracker</h4>

      {tracker.hasRecords && tracker.lastFiled && !tracker.upToDate && (
        <p className="filing-tracker-status is-bad">
          <IconAlertCircle />
          <span>
            Overdue: {tracker.overdueCount} {tracker.overdueCount === 1 ? "period" : "periods"} not filed since{" "}
            {tracker.lastFiled.label}.
          </span>
        </p>
      )}

      {tracker.hasRecords && tracker.lastFiled && tracker.upToDate && (
        <>
          {proof === "verified" && (
            <p className="filing-tracker-status is-good">
              <IconCheckCircle />
              <span>Verified. {tracker.lastFiled.label} receipt approved.</span>
            </p>
          )}
          {proof === "pending" && (
            <p className="filing-tracker-status is-pending">
              <IconClock />
              <span>Receipt for {tracker.lastFiled.label} is under review. We&apos;ll confirm soon.</span>
            </p>
          )}
          {proof === "none" && (
            <p className="filing-tracker-status is-warn">
              <IconAlertCircle />
              <span>{tracker.lastFiled.label} marked as filed. Add your receipt or receipt number to get verified.</span>
            </p>
          )}
          {proof === "rejected" && (
            <p className="filing-tracker-status is-bad">
              <IconAlertCircle />
              <span>
                Receipt for {tracker.lastFiled.label} was rejected
                {tracker.lastReviewNote ? `: ${tracker.lastReviewNote}` : "."} Please upload it again.
              </span>
            </p>
          )}
        </>
      )}

      {needsProofUpload && (
        <div className="filing-proof-upload">
          <label className="modal-quick-edit-label" htmlFor={`reupload-${tracker.code}`}>
            Proof for {tracker.lastFiled?.label}
          </label>
          <ProofInput
            id={`reupload-${tracker.code}`}
            mode={reuploadMode}
            setMode={setReuploadMode}
            setFile={setReuploadFile}
            reference={reuploadRef}
            setReference={setReuploadRef}
            disabled={saving}
          />
          <button
            type="button"
            className="btn btn-primary filing-tracker-btn"
            onClick={uploadForLatest}
            disabled={saving || (reuploadMode === "file" ? !reuploadFile : !reuploadRef.trim())}
          >
            {saving ? "Sending..." : "Send for checking"}
          </button>
        </div>
      )}

      <div className="filing-tracker-next">
        <span>
          <strong>{tracker.daysUntilNext < 0 ? "Was due" : "Next due"}:</strong> {tracker.next.label}, by{" "}
          {formatDate(tracker.next.dueDate)}
          {tracker.estimated && <span className="filing-tracker-estimated"> (estimated date)</span>}
        </span>
        {tracker.daysUntilNext >= 0 && (
          <a className="upcoming-add" href={calendarHref(tracker.code, tracker.next.dueDate, nextLabel)}>
            <IconCalendar /> Add to calendar
          </a>
        )}
      </div>

      {tracker.choices.length > 0 ? (
        <form onSubmit={markFiled} className="filing-tracker-form">
          <label className="modal-quick-edit-label" htmlFor={`period-${tracker.code}`}>
            Filed your {thing}? Mark it here.
          </label>
          <select
            id={`period-${tracker.code}`}
            className="quick-edit-select"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            disabled={saving}
          >
            {tracker.choices.map((c) => (
              <option key={c.periodEnd} value={c.periodEnd}>
                {c.label}
              </option>
            ))}
          </select>
          <span className="filing-file-label">Proof of filing (choose one)</span>
          <ProofInput
            id={`file-${tracker.code}`}
            mode={mode}
            setMode={setMode}
            setFile={setFile}
            reference={reference}
            setReference={setReference}
            disabled={saving}
          />
          <p className="filing-tracker-text" style={{ marginBottom: 0 }}>
            Your deadline updates straight away. It turns green once we&apos;ve checked your proof.
          </p>
          <button type="submit" className="btn btn-primary filing-tracker-btn" disabled={saving || !period}>
            {saving ? "Saving..." : "Mark as filed"}
          </button>
        </form>
      ) : (
        <p className="filing-tracker-text">Nothing else to mark yet. Rulla will remind you before the next one is due.</p>
      )}

      {done && <p className="quick-edit-saved">{done}</p>}
      {error && <p className="error-text">{error}</p>}

      {tracker.lastRecordId && (
        <button type="button" className="filing-tracker-undo" onClick={undoLast} disabled={saving}>
          Undo last ({tracker.lastFiled?.label})
        </button>
      )}
    </div>
  );
}
