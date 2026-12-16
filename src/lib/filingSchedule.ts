/**
 * Filing tracker schedule.
 *
 * Every obligation is filed for a period (a month, or a year), and each
 * period has a due date. Given the periods a business has marked as filed,
 * this works out whether they are up to date, how many periods are
 * overdue, and which period is due next and when.
 *
 * Deadlines marked `estimated` follow standard practice but have not yet
 * been confirmed in Rulla's rule research; the dashboard labels them so.
 *   VAT   monthly, 21st of the following month (NTAA 2025 s.22(1), confirmed)
 *   PAYE  monthly remittance, 10th of the following month (estimated)
 *   WHT   monthly remittance, 21st of the following month (estimated)
 *   CIT   annual, 6 months after the financial year ends (estimated)
 *   CAC   annual return: business names by 30 June (CAMA s.822, confirmed),
 *         incorporated trustees by 31 December (CAMA s.848, confirmed),
 *         companies by 31 December (AGM-dependent, estimated)
 *
 * All dates are plain calendar dates ("YYYY-MM-DD") worked out in UTC so a
 * server clock and a phone in Lagos agree.
 */

export const TRACKED_CODES = ["VAT", "PAYE", "WHT", "CIT", "CAC"] as const;
export type TrackedCode = (typeof TRACKED_CODES)[number];

export function isTrackedCode(code: string): code is TrackedCode {
  return (TRACKED_CODES as readonly string[]).includes(code);
}

export type ProofStatus = "none" | "pending" | "verified" | "rejected";

export type FilingRecord = {
  id: string;
  ruleCode: string;
  periodEnd: string;
  filedAt: string;
  reference: string | null;
  proofStatus: ProofStatus;
  proofPath: string | null;
  reviewNote: string | null;
};

export type ScheduleOptions = {
  businessType: string | null;
  /** 1-12. Defaults to December when unknown. */
  financialYearEndMonth: number | null;
};

export type Period = {
  periodEnd: string;
  label: string;
  dueDate: string;
};

export type TrackerState = {
  code: TrackedCode;
  hasRecords: boolean;
  lastFiled: Period | null;
  lastReference: string | null;
  lastRecordId: string | null;
  /** Receipt status of the most recent filing. */
  lastProofStatus: ProofStatus | null;
  lastReviewNote: string | null;
  /** No deadline missed, by what the business has marked as filed. */
  upToDate: boolean;
  /** Up to date AND the latest filing's receipt was approved by an admin. Only this counts as compliant. */
  verified: boolean;
  overdueCount: number;
  /** The first period not yet filed (or, with no records, the next one coming up). */
  next: Period;
  daysUntilNext: number;
  estimated: boolean;
  cadence: "monthly" | "annual";
  /** Periods offered in the "Mark as filed" picker, newest first. */
  choices: Period[];
  defaultChoice: string;
};

// ---- date helpers (UTC calendar dates) ---------------------------------------

function iso(y: number, m: number, d: number): string {
  // m is 0-based; Date.UTC rolls over overflowing months/days correctly.
  return new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
}

function lastDayOfMonth(y: number, m: number): string {
  return iso(y, m + 1, 0);
}

function parts(date: string): { y: number; m: number; d: number } {
  const [y, m, d] = date.split("-").map(Number);
  return { y, m: m - 1, d };
}

export function daysBetween(fromIso: string, toIso: string): number {
  const a = parts(fromIso);
  const b = parts(toIso);
  return Math.round((Date.UTC(b.y, b.m, b.d) - Date.UTC(a.y, a.m, a.d)) / 86_400_000);
}

/** Today's calendar date in Lagos. */
export function todayInLagos(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(now);
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function formatDate(date: string): string {
  const { y, m, d } = parts(date);
  return `${d} ${MONTH_NAMES[m].slice(0, 3)} ${y}`;
}

// ---- per-obligation rules -----------------------------------------------------

function cadenceOf(code: TrackedCode): "monthly" | "annual" {
  return code === "CIT" || code === "CAC" ? "annual" : "monthly";
}

function isEstimated(code: TrackedCode, opts: ScheduleOptions): boolean {
  if (code === "VAT") return false;
  if (code === "CAC") return !(opts.businessType === "sole_proprietorship" || opts.businessType === "incorporated_trustee");
  return true;
}

function periodFor(code: TrackedCode, periodEnd: string, opts: ScheduleOptions): Period {
  const { y, m } = parts(periodEnd);
  switch (code) {
    case "VAT":
    case "WHT":
      return { periodEnd, label: `${MONTH_NAMES[m]} ${y}`, dueDate: iso(y, m + 1, 21) };
    case "PAYE":
      return { periodEnd, label: `${MONTH_NAMES[m]} ${y}`, dueDate: iso(y, m + 1, 10) };
    case "CIT":
      return {
        periodEnd,
        label: `Year ended ${MONTH_NAMES[m].slice(0, 3)} ${y}`,
        dueDate: lastDayOfMonth(y, m + 6),
      };
    case "CAC":
      return {
        periodEnd,
        label: `${y} annual return`,
        dueDate: opts.businessType === "sole_proprietorship" ? iso(y, 5, 30) : iso(y, 11, 31),
      };
  }
}

/** Every period end from ~3 years ago up to and including the next upcoming one. */
function periodEndsAround(code: TrackedCode, today: string, opts: ScheduleOptions): string[] {
  const { y, m } = parts(today);
  const ends: string[] = [];
  if (cadenceOf(code) === "monthly") {
    for (let i = -36; i <= 1; i++) ends.push(lastDayOfMonth(y, m + i));
  } else if (code === "CIT") {
    const fye = (opts.financialYearEndMonth ?? 12) - 1;
    for (let yr = y - 4; yr <= y + 1; yr++) ends.push(lastDayOfMonth(yr, fye));
  } else {
    for (let yr = y - 3; yr <= y + 1; yr++) ends.push(iso(yr, 11, 31));
  }
  return ends;
}

export function computeTracker(
  code: TrackedCode,
  records: FilingRecord[],
  today: string,
  opts: ScheduleOptions
): TrackerState {
  const periods = periodEndsAround(code, today, opts).map((end) => periodFor(code, end, opts));
  const mine = records.filter((r) => r.ruleCode === code).sort((a, b) => (a.periodEnd < b.periodEnd ? 1 : -1));
  const latest = mine[0] ?? null;
  const lastFiled = latest ? periodFor(code, latest.periodEnd, opts) : null;

  // A period is overdue once its due date has passed (due today is not
  // overdue yet). Only periods after the last one filed count.
  const overdue = lastFiled
    ? periods.filter((p) => p.periodEnd > lastFiled.periodEnd && daysBetween(p.dueDate, today) > 0)
    : [];

  let next: Period;
  if (lastFiled) {
    next = periods.find((p) => p.periodEnd > lastFiled.periodEnd) ?? periodFor(code, periods[periods.length - 1].periodEnd, opts);
  } else {
    // Nothing recorded yet: point at the nearest deadline still to come.
    next = periods.find((p) => daysBetween(today, p.dueDate) >= 0) ?? periods[periods.length - 1];
  }

  // Offer only periods that have finished (a CAC return can be filed during
  // its own year), come after the last one filed, and aren't ancient.
  const { y: thisYear } = parts(today);
  const filedEnds = new Set(mine.map((r) => r.periodEnd));
  const choices = periods
    .filter((p) => {
      const finished = code === "CAC" ? parts(p.periodEnd).y <= thisYear : p.periodEnd <= today;
      const afterLast = !lastFiled || p.periodEnd > lastFiled.periodEnd;
      return finished && afterLast && !filedEnds.has(p.periodEnd) && daysBetween(p.dueDate, today) < 400;
    })
    .reverse();

  // Default: the period they most likely just filed. With records that's
  // the first unfiled one; without, it's the latest whose deadline passed
  // (or, for CAC, the current year).
  const latestPassed = [...periods].reverse().find((p) => daysBetween(p.dueDate, today) > 0);
  const preferred = lastFiled ? next.periodEnd : code === "CAC" ? iso(thisYear, 11, 31) : latestPassed?.periodEnd;
  const defaultChoice = choices.some((c) => c.periodEnd === preferred) ? (preferred as string) : choices[0]?.periodEnd ?? "";

  return {
    code,
    hasRecords: mine.length > 0,
    lastFiled,
    lastReference: latest?.reference ?? null,
    lastRecordId: latest?.id ?? null,
    lastProofStatus: latest?.proofStatus ?? null,
    lastReviewNote: latest?.reviewNote ?? null,
    verified: !!lastFiled && overdue.length === 0 && latest?.proofStatus === "verified",
    upToDate: !!lastFiled && overdue.length === 0,
    overdueCount: overdue.length,
    next,
    daysUntilNext: daysBetween(today, next.dueDate),
    estimated: isEstimated(code, opts),
    cadence: cadenceOf(code),
    choices,
    defaultChoice,
  };
}

/**
 * Deadlines from `today` onwards for roughly the next year, soonest first.
 * Used by the calendar feed. Includes the tracker's next period even if
 * its date has passed, so an overdue filing still shows in the calendar.
 */
export function upcomingPeriods(code: TrackedCode, today: string, opts: ScheduleOptions, next?: Period): Period[] {
  const { y, m } = parts(today);
  const ends: string[] = [];
  if (cadenceOf(code) === "monthly") {
    for (let i = -2; i <= 12; i++) ends.push(lastDayOfMonth(y, m + i));
  } else if (code === "CIT") {
    const fye = (opts.financialYearEndMonth ?? 12) - 1;
    for (let yr = y - 1; yr <= y + 1; yr++) ends.push(lastDayOfMonth(yr, fye));
  } else {
    for (let yr = y - 1; yr <= y + 1; yr++) ends.push(iso(yr, 11, 31));
  }
  const horizon = iso(y + 1, m, parts(today).d);
  const list = ends
    .map((end) => periodFor(code, end, opts))
    .filter((p) => p.dueDate >= today && p.dueDate <= horizon);
  if (next && !list.some((p) => p.periodEnd === next.periodEnd)) list.unshift(next);
  return list.sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
}
