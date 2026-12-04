"use client";

import { useEffect, useState } from "react";
import { complianceScoreLabel } from "@/lib/complianceEngine";
import { buildOfficerSupportLink, type OfficerContact } from "@/lib/whatsapp";
import { IconArrowRight, IconChevronDown, IconCheckCircle, IconAlertCircle, IconHelpCircle } from "@/components/icons";
import { ObligationDetailModal, type ObligationCardData, type ProfileAnswers } from "./ObligationsGrid";
import CacDetailsReminder from "./CacDetailsReminder";
import RioBanner from "./RioBanner";
import { calendarHref } from "./FilingTracker";
import Modal from "@/components/Modal";
import { OPEN_AREA_EVENT } from "./AppShell";

export type UpcomingItem = {
  code: string;
  periodLabel: string;
  dueDate: string;
  daysUntil: number;
  estimated: boolean;
  overdue: boolean;
};

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dueText(daysUntil: number): string {
  if (daysUntil < 0) return `Overdue by ${Math.abs(daysUntil)} ${Math.abs(daysUntil) === 1 ? "day" : "days"}`;
  if (daysUntil === 0) return "Due today";
  return `Due in ${daysUntil} ${daysUntil === 1 ? "day" : "days"}`;
}

function ScoreCard({
  score,
  attentionCount,
}: {
  score: { percent: number; totalCount: number };
  attentionCount: number;
}) {
  const label = complianceScoreLabel(score);
  const tone = score.totalCount === 0 || score.percent >= 70 ? "good" : score.percent >= 40 ? "fair" : "poor";
  const sub =
    score.totalCount === 0
      ? "Nothing applies yet"
      : attentionCount === 0
        ? "You're all up to date"
        : `${attentionCount} ${attentionCount === 1 ? "item needs" : "items need"} your attention`;

  return (
    <section className={`dash-card area-score score-card is-${tone}`}>
      <h2 className="dash-card-title">Compliance Score</h2>
      <a href="#compliance" className="score-card-main">
        <span className="compliance-score-ring" style={{ "--score": score.totalCount === 0 ? 0 : score.percent } as React.CSSProperties}>
          <span className="compliance-score-number">{score.totalCount === 0 ? "--" : `${score.percent}%`}</span>
        </span>
        <span className="score-card-text">
          <span className="score-card-label">{label}</span>
          <span className="score-card-sub">{sub}</span>
        </span>
        <IconChevronDown className="score-card-chevron" />
      </a>
    </section>
  );
}

const ROW_ICON = { positive: IconCheckCircle, warning: IconAlertCircle, neutral: IconHelpCircle };

// Short names and badges so each row fits on one line, like the mockup.
const SHORT_NAME: Record<string, string> = {
  VAT: "VAT",
  PAYE: "PAYE",
  WHT: "Withholding Tax",
  CIT: "Company Income Tax",
  CAC: "CAC Annual Return",
};

const SHORT_LABEL: Record<string, string> = {
  "Not registered yet": "Not registered",
  "Doesn't apply to you": "Not required",
  "More info needed": "More info",
};

function rowTone(item: ObligationCardData): "positive" | "warning" | "neutral" {
  if (item.verdict === "compliant") return "positive";
  if (item.verdict === "attention" || item.verdict === "unregistered") return "warning";
  return "neutral";
}

function StatusRow({ item, onOpen, showHint }: { item: ObligationCardData; onOpen: () => void; showHint?: boolean }) {
  const tone = rowTone(item);
  const Icon = ROW_ICON[tone];
  const name = item.code === "CAC" && item.verdict === "unregistered" ? "CAC Registration" : SHORT_NAME[item.code] ?? item.name;
  return (
    <li>
      <button type="button" className={`status-row is-${tone} ${item.label === "Overdue" ? "is-overdue" : ""}`} onClick={onOpen}>
        <span className="status-row-icon">
          <Icon />
        </span>
        <span className="status-row-text">
          <span className="status-row-name">{name}</span>
          {showHint && item.hint && <span className="status-row-hint">{item.hint}</span>}
        </span>
        <span className="status-pill-sm">{SHORT_LABEL[item.label] ?? item.label}</span>
        {item.needsAction ? (
          <span className="status-row-action">
            Take action <IconArrowRight />
          </span>
        ) : (
          <IconChevronDown className="status-row-chevron" />
        )}
      </button>
    </li>
  );
}

function StatusCard({ items, onOpen }: { items: ObligationCardData[]; onOpen: (code: string) => void }) {
  const [showAll, setShowAll] = useState(false);
  // Card shows what applies (needing action first); "View all" shows every area.
  const order = { warning: 0, positive: 1, neutral: 2 };
  const sorted = [...items].sort((a, b) => order[rowTone(a)] - order[rowTone(b)]);
  const applies = sorted.filter((i) => rowTone(i) !== "neutral");
  const visible = (applies.length > 0 ? applies : sorted).slice(0, 4);

  return (
    <section className="dash-card area-status" id="compliance">
      <div className="dash-card-head">
        <h2 className="dash-card-title">Compliance Status</h2>
        <button type="button" className="dash-card-more" onClick={() => setShowAll(true)}>
          View all <IconArrowRight />
        </button>
      </div>
      <ul className="status-list">
        {visible.map((item) => (
          <StatusRow key={item.code} item={item} onOpen={() => onOpen(item.code)} />
        ))}
      </ul>
      {sorted.length > visible.length && (
        <button type="button" className="dash-card-foot" onClick={() => setShowAll(true)}>
          {sorted.length - visible.length} more {sorted.length - visible.length === 1 ? "area" : "areas"} that don&apos;t apply to you
        </button>
      )}

      {showAll && (
        <Modal onClose={() => setShowAll(false)}>
          <h3 className="list-modal-title">All compliance areas</h3>
          <ul className="status-list is-full">
            {sorted.map((item) => (
              <StatusRow
                key={item.code}
                item={item}
                showHint
                onOpen={() => {
                  setShowAll(false);
                  onOpen(item.code);
                }}
              />
            ))}
          </ul>
        </Modal>
      )}
    </section>
  );
}

function UpcomingRow({ item, onOpen, withCalendar }: { item: UpcomingItem; onOpen: () => void; withCalendar?: boolean }) {
  const [, m, d] = item.dueDate.split("-").map(Number);
  const late = item.daysUntil < 0;
  return (
    <li className="upcoming-row">
      <button type="button" className="upcoming-open" onClick={onOpen}>
        <span className={`date-chip ${late ? "is-late" : ""}`}>
          <span className="date-chip-month">{MONTHS_SHORT[m - 1]}</span>
          <span className="date-chip-day">{d}</span>
        </span>
        <span className="upcoming-text">
          <span className="upcoming-title">
            {item.code} · {item.periodLabel}
          </span>
          <span className={`upcoming-sub is-${late ? "overdue" : item.daysUntil <= 7 ? "urgent" : "later"}`}>
            {dueText(item.daysUntil)}
            {item.estimated ? " · est." : ""}
          </span>
        </span>
      </button>
      {withCalendar && !late && (
        <a
          href={calendarHref(item.code, item.dueDate, `${item.code} · ${item.periodLabel}`)}
          className="upcoming-add"
          aria-label={`Add ${item.code} deadline to calendar`}
        >
          + Calendar
        </a>
      )}
    </li>
  );
}

function UpcomingCard({ items, onOpen }: { items: UpcomingItem[]; onOpen: (code: string) => void }) {
  const [showAll, setShowAll] = useState(false);
  const visible = items.slice(0, 3);

  return (
    <section className="dash-card area-upcoming" id="deadlines">
      <h2 className="dash-card-title">Upcoming Obligations</h2>
      {items.length === 0 ? (
        <p className="dash-card-empty">No deadlines yet. They appear here once an area applies to your business.</p>
      ) : (
        <>
          <ul className="upcoming-list">
            {visible.map((item) => (
              <UpcomingRow key={item.code} item={item} onOpen={() => onOpen(item.code)} />
            ))}
          </ul>
          <button type="button" className="dash-card-link" onClick={() => setShowAll(true)}>
            View compliance calendar <IconArrowRight />
          </button>
        </>
      )}

      {showAll && (
        <Modal onClose={() => setShowAll(false)}>
          <h3 className="list-modal-title">Compliance calendar</h3>
          <p className="list-modal-sub">Every upcoming filing. Add any of them to your phone or email calendar.</p>
          <ul className="upcoming-list is-full">
            {items.map((item) => (
              <UpcomingRow
                key={item.code}
                item={item}
                withCalendar
                onOpen={() => {
                  setShowAll(false);
                  onOpen(item.code);
                }}
              />
            ))}
          </ul>
        </Modal>
      )}
    </section>
  );
}

export default function ComplianceOverview({
  obligationCards,
  businessId,
  profileAnswers,
  contact,
  cacNumber,
  cacStatus,
  cacCheckNote,
  complianceScore,
  quickActions,
  businessOverview,
  upcoming,
}: {
  obligationCards: ObligationCardData[];
  businessId: string;
  profileAnswers: ProfileAnswers;
  contact: OfficerContact;
  cacNumber: string | null;
  cacStatus: string;
  cacCheckNote: string | null;
  complianceScore: { percent: number; handledCount: number; totalCount: number };
  quickActions: React.ReactNode;
  businessOverview: React.ReactNode;
  upcoming: UpcomingItem[];
}) {
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const activeItem = obligationCards.find((item) => item.code === activeCode) ?? null;
  const attentionCount = obligationCards.filter((c) => c.needsAction).length;

  // Notifications in the top bar open the matching area.
  useEffect(() => {
    function onOpen(event: Event) {
      const code = (event as CustomEvent<string>).detail;
      if (code) setActiveCode(code);
    }
    window.addEventListener(OPEN_AREA_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_AREA_EVENT, onOpen);
  }, []);

  return (
    <div className="dash-board">
      <div className="area-alerts">
        {profileAnswers.isRegistered === true && (
          <CacDetailsReminder
            businessId={businessId}
            cacNumber={cacNumber}
            cacStatus={cacStatus}
            cacCheckNote={cacCheckNote}
            businessType={profileAnswers.businessType}
            cacLastReturn={profileAnswers.cacLastReturnStatus}
          />
        )}
        {profileAnswers.isRegistered === false && (
          <section className="dash-card cac-register-banner">
            <div>
              <h2>Your business is not registered with CAC</h2>
              <p>Registration is the first step to staying compliant. Rulla can register your business for you.</p>
            </div>
            <a
              href={buildOfficerSupportLink(contact, "CAC Business Registration")}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-action btn-action-officer"
            >
              Register with Rulla
              <IconArrowRight className="btn-arrow" />
            </a>
          </section>
        )}
      </div>

      <div className="area-rio">
        <RioBanner />
      </div>

      <ScoreCard score={complianceScore} attentionCount={attentionCount} />
      <StatusCard items={obligationCards} onOpen={setActiveCode} />
      <UpcomingCard items={upcoming} onOpen={setActiveCode} />

      <div className="area-quick">{quickActions}</div>
      <div className="area-biz">{businessOverview}</div>

      {activeItem && (
        <ObligationDetailModal
          data={activeItem}
          businessId={businessId}
          profileAnswers={profileAnswers}
          contact={contact}
          onClose={() => setActiveCode(null)}
        />
      )}
    </div>
  );
}
