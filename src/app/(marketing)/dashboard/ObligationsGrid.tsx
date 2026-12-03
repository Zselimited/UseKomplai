"use client";

import { type AreaVerdict, type ObligationStatus } from "@/lib/complianceEngine";
import type { TrackerState } from "@/lib/filingSchedule";
import FilingTracker from "./FilingTracker";
import { buildOfficerSupportLink, type OfficerContact } from "@/lib/whatsapp";
import { IconCheckCircle, IconAlertCircle, IconHelpCircle, IconArrowRight } from "@/components/icons";
import Modal from "@/components/Modal";
import QuickAnswerForm, { type QuickAnswerValues } from "./QuickAnswerForm";

export type ObligationCardData = {
  code: string;
  name: string;
  status: ObligationStatus | null;
  verdict: AreaVerdict;
  /** Badge text, e.g. "Compliant", "Overdue", "Likely applicable". */
  label: string;
  hint: string | null;
  tracker: TrackerState | null;
  needsFinancialYearEnd: boolean;
  reason: string | null;
  sourceAuthority: string | null;
  requiresReview: boolean | null;
  needsAction: boolean;
};

const THEME: Record<AreaVerdict, { tone: string; Icon: typeof IconCheckCircle }> = {
  compliant: { tone: "positive", Icon: IconCheckCircle },
  attention: { tone: "warning", Icon: IconAlertCircle },
  unregistered: { tone: "warning", Icon: IconAlertCircle },
  not_applicable: { tone: "neutral", Icon: IconHelpCircle },
  unavailable: { tone: "neutral", Icon: IconHelpCircle },
};

export type ProfileAnswers = QuickAnswerValues;

export function ObligationDetailModal({
  data,
  businessId,
  profileAnswers,
  contact,
  onClose,
}: {
  data: ObligationCardData;
  businessId: string;
  profileAnswers: ProfileAnswers;
  contact: OfficerContact;
  onClose: () => void;
}) {
  const theme = THEME[data.verdict];
  const Icon = theme.Icon;
  const isCompliant = data.verdict === "compliant";
  const showCacRegistration = data.verdict === "unregistered";
  const area = showCacRegistration ? "CAC Business Registration" : `${data.code} (${data.name})`;
  const officerLink = buildOfficerSupportLink(contact, area);

  return (
    <Modal onClose={onClose}>
      <div className={`modal-detail-head is-${theme.tone}`}>
        <span className="obligation-icon">
          <Icon />
        </span>
        <div>
          <span className="obligation-code">{data.code}</span>
          <h3>{data.name}</h3>
        </div>
      </div>

      <div className={`modal-verdict is-${theme.tone}`}>
        <span className="obligation-status-badge">{data.label}</span>
      </div>

      <div className="modal-detail-body">
        {showCacRegistration && (
          <div className="cac-register-callout">
            <p>
              <strong>Your business is not registered with CAC yet.</strong> Registering is the first step to
              being compliant. A Rulla officer can register it for you.
            </p>
            <a href={officerLink} target="_blank" rel="noopener noreferrer" className="btn-action btn-action-officer">
              Register my business with Rulla
              <IconArrowRight className="btn-arrow" />
            </a>
          </div>
        )}

        {isCompliant ? (
          <p>
            <strong>You&apos;re up to date.</strong>{" "}
            {data.tracker?.hasRecords
              ? `Your latest ${data.code} receipt has been checked and verified, and nothing is overdue.`
              : `Based on your answers, you're keeping up with your ${data.code} obligation, so Rulla counts it as compliant. Mark each filing below to get reminders for the next one.`}
          </p>
        ) : (
          <p>{data.reason ?? "This compliance area isn't implemented yet."}</p>
        )}

        {data.tracker && (data.verdict === "attention" || data.verdict === "compliant") && (
          <FilingTracker
            businessId={businessId}
            tracker={data.tracker}
            needsFinancialYearEnd={data.needsFinancialYearEnd}
          />
        )}

        <QuickAnswerForm businessId={businessId} code={data.code} values={profileAnswers} />

        {/* A fulfilled obligation needs no call to action. */}
        {!isCompliant && !showCacRegistration && (
          <>
            <p className="modal-action-prompt">
              {data.needsAction ? `Need help getting your ${data.code} sorted?` : "Questions about this area?"}
            </p>
            <div className="modal-action-buttons">
              <a href={officerLink} target="_blank" rel="noopener noreferrer" className="btn-action btn-action-officer">
                Speak to a Rulla Officer
                <IconArrowRight className="btn-arrow" />
              </a>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
