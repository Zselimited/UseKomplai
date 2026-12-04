"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { cacNumberError, isValidCacNumber, normalizeCacNumber, CAC_TAKEN_ERROR } from "@/lib/cac";
import { cacNumberTaken, isCacTakenError, requestCacCheck } from "@/lib/cacLookup";
import { BUSINESS_TYPES, CAC_LAST_RETURN_OPTIONS } from "@/lib/nigeria";
import { IconAlertCircle } from "@/components/icons";

/**
 * Red reminder for a business that says it's registered with CAC but whose
 * CAC details are missing or invalid. Stays on the dashboard until they're
 * filled in, and lets them fill them in right here.
 */
export default function CacDetailsReminder({
  businessId,
  cacNumber,
  businessType,
  cacLastReturn,
  cacStatus,
  cacCheckNote,
}: {
  businessId: string;
  cacNumber: string | null;
  businessType: string | null;
  cacLastReturn: string | null;
  cacStatus: string;
  cacCheckNote: string | null;
}) {
  const router = useRouter();
  const numberRejected = cacStatus === "rejected";
  const numberOk = !!cacNumber && isValidCacNumber(cacNumber, businessType) && !numberRejected;
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState(numberOk ? cacNumber ?? "" : "");
  const [type, setType] = useState(businessType ?? "");
  const [lastReturn, setLastReturn] = useState(cacLastReturn ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const missing: string[] = [];
  if (!cacNumber) missing.push("CAC registration number");
  else if (numberRejected)
    missing.push(`a CAC number we can find on the CAC register (${cacCheckNote ?? `we couldn't find ${cacNumber}`})`);
  else if (!numberOk) missing.push("a valid CAC registration number (the one saved doesn't look right)");
  if (!businessType) missing.push("legal structure");
  if (!cacLastReturn) missing.push("when you last filed your CAC annual return");

  if (missing.length === 0) return null;

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!type || !lastReturn) {
      setError("Please answer every question.");
      return;
    }
    const numberError = cacNumberError(number, type);
    if (numberError) {
      setError(numberError);
      return;
    }
    setSaving(true);
    setError(null);

    if (await cacNumberTaken(supabase, normalizeCacNumber(number), businessId)) {
      setSaving(false);
      setError(CAC_TAKEN_ERROR);
      return;
    }

    const [businessResult, profileResult] = await Promise.all([
      supabase
        .from("businesses")
        .update({ rc_bn_number: normalizeCacNumber(number), business_type: type })
        .eq("id", businessId),
      supabase.from("business_profiles").update({ cac_last_return_status: lastReturn }).eq("business_id", businessId),
    ]);

    const failure = businessResult.error ?? profileResult.error;
    if (failure) {
      setSaving(false);
      setError(isCacTakenError(failure) ? CAC_TAKEN_ERROR : failure.message);
      return;
    }
    // Checks the new number against the CAC register before showing the result.
    await requestCacCheck(businessId);
    setSaving(false);
    router.refresh();
  }

  return (
    <section className="card cac-details-reminder" role="alert">
      <div className="cac-details-reminder-head">
        <span className="cac-details-reminder-icon">
          <IconAlertCircle />
        </span>
        <div>
          <h2>Complete your CAC details</h2>
          <p>Rulla needs your {missing.join(", ")} to check your compliance properly.</p>
        </div>
      </div>

      {!open ? (
        <button type="button" className="btn cac-details-reminder-btn" onClick={() => setOpen(true)}>
          Add CAC details
        </button>
      ) : (
        <form onSubmit={handleSave} className="cac-details-form">
          <div className="field">
            <label htmlFor="cacNumber">CAC registration number</label>
            <input
              id="cacNumber"
              placeholder="e.g. RC1234567 or BN3456789"
              value={number}
              onChange={(e) => setNumber(e.target.value.toUpperCase())}
              aria-invalid={number.trim() !== "" && !!cacNumberError(number, type)}
              required
            />
            {number.trim() !== "" && cacNumberError(number, type) && <p className="error-text">{cacNumberError(number, type)}</p>}
          </div>
          <div className="field">
            <label htmlFor="cacType">Legal structure</label>
            <select id="cacType" value={type} onChange={(e) => setType(e.target.value)} required>
              <option value="" disabled>
                Choose one
              </option>
              {BUSINESS_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cacReturn">When did you last file your CAC annual return?</label>
            <select id="cacReturn" value={lastReturn} onChange={(e) => setLastReturn(e.target.value)} required>
              <option value="" disabled>
                Choose one
              </option>
              {CAC_LAST_RETURN_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          {error && <p className="error-text">{error}</p>}

          <div className="cac-details-form-actions">
            <button type="submit" className="btn cac-details-reminder-btn" disabled={saving}>
              {saving ? "Saving..." : "Save CAC details"}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
              Later
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
