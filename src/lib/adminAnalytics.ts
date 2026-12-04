import type { SupabaseClient } from "@supabase/supabase-js";

/** A signed-up person as the admin pages see them. */
export type AdminUser = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  role?: string | null;
  signedUpAt: string | null;
  lastSignInAt: string | null;
};

export type ActivityRow = { user_id: string; day: string; seconds: number; last_seen_at: string };

const TEST_PATTERN = /(^|[^a-z])(qa|test|testing|demo|dummy|sample)([^a-z]|$)/i;

/**
 * Accounts the team made to try the app ("QA Test Business Limited",
 * "test@...") so they can be kept out of the real numbers.
 */
export function isTestAccount(...values: (string | null | undefined)[]): boolean {
  return values.some((v) => !!v && TEST_PATTERN.test(v));
}

/** YYYY-MM-DD in Lagos time. */
export function lagosDay(date: Date | string): string {
  return new Date(date).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
}

function addDays(day: string, delta: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export async function loadActivity(supabase: SupabaseClient): Promise<{ rows: ActivityRow[]; ready: boolean }> {
  const since = addDays(lagosDay(new Date()), -60);
  const { data, error } = await supabase
    .from("user_daily_activity")
    .select("user_id, day, seconds, last_seen_at")
    .gte("day", since)
    .limit(20000);
  return { rows: (data ?? []) as ActivityRow[], ready: !error };
}

export type DayPoint = { day: string; label: string; value: number };

export type UsageStats = {
  totalUsers: number;
  newThisWeek: number;
  newThisMonth: number;
  onlineNow: number;
  daily: number;
  weekly: number;
  monthly: number;
  /** Average seconds on Rulla per active user per day, last 7 days. */
  avgSecondsPerUserDay: number | null;
  /** Total seconds on Rulla, last 7 days. */
  totalSecondsWeek: number;
  /** Joined over 30 days ago and not back in the last 30 days. */
  churnRate: number | null;
  churnedUsers: number;
  churnBase: number;
  /** Signed up and added their business. */
  withBusiness: number;
  activeByDay: DayPoint[];
  signupsByDay: DayPoint[];
  trackingSince: string | null;
  /** First day (Lagos) of the last-7-days window. */
  weekFrom: string;
};

/**
 * Turns signups, last sign-ins and the activity pings into the numbers on
 * the analytics page. A user counts as active on a day if they had Rulla
 * open that day or signed in that day.
 */
export function computeUsage(users: AdminUser[], rows: ActivityRow[], ownerIds: Set<string>): UsageStats {
  const now = Date.now();
  const today = lagosDay(new Date(now));
  const ids = new Set(users.map((u) => u.id));
  const activity = rows.filter((r) => ids.has(r.user_id));

  const activeDays = new Map<string, Set<string>>();
  const mark = (userId: string, day: string) => {
    const set = activeDays.get(userId) ?? new Set<string>();
    set.add(day);
    activeDays.set(userId, set);
  };
  for (const r of activity) mark(r.user_id, r.day);
  for (const u of users) {
    if (u.lastSignInAt) mark(u.id, lagosDay(u.lastSignInAt));
  }

  const activeWithin = (days: number) => {
    const from = addDays(today, -(days - 1));
    let n = 0;
    for (const set of activeDays.values()) {
      if ([...set].some((d) => d >= from && d <= today)) n++;
    }
    return n;
  };

  const weekFrom = addDays(today, -6);
  const weekRows = activity.filter((r) => r.day >= weekFrom && r.seconds > 0);
  const totalSecondsWeek = weekRows.reduce((sum, r) => sum + r.seconds, 0);

  const thirtyDaysAgo = addDays(today, -30);
  const churnBase = users.filter((u) => u.signedUpAt && lagosDay(u.signedUpAt) < thirtyDaysAgo);
  const churned = churnBase.filter((u) => {
    const set = activeDays.get(u.id);
    return !set || ![...set].some((d) => d >= thirtyDaysAgo);
  });

  const short = (day: string) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString("en-NG", { day: "numeric", month: "short", timeZone: "UTC" });
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const activeByDay = last14.map((day) => ({
    day,
    label: short(day),
    value: [...activeDays.values()].filter((set) => set.has(day)).length,
  }));
  const signupsByDay = last14.map((day) => ({
    day,
    label: short(day),
    value: users.filter((u) => u.signedUpAt && lagosDay(u.signedUpAt) === day).length,
  }));

  const firstPing = activity.map((r) => r.day).sort()[0] ?? null;

  return {
    totalUsers: users.length,
    newThisWeek: users.filter((u) => u.signedUpAt && lagosDay(u.signedUpAt) >= weekFrom).length,
    newThisMonth: users.filter((u) => u.signedUpAt && lagosDay(u.signedUpAt) >= addDays(today, -29)).length,
    onlineNow: new Set(activity.filter((r) => now - Date.parse(r.last_seen_at) < 5 * 60 * 1000).map((r) => r.user_id)).size,
    daily: activeWithin(1),
    weekly: activeWithin(7),
    monthly: activeWithin(30),
    avgSecondsPerUserDay: weekRows.length ? Math.round(totalSecondsWeek / weekRows.length) : null,
    totalSecondsWeek,
    churnRate: churnBase.length ? Math.round((churned.length / churnBase.length) * 100) : null,
    churnedUsers: churned.length,
    churnBase: churnBase.length,
    withBusiness: users.filter((u) => ownerIds.has(u.id)).length,
    activeByDay,
    signupsByDay,
    trackingSince: firstPing,
    weekFrom,
  };
}

/** 95 -> "1m 35s", 4000 -> "1h 6m". */
export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "No data yet";
  if (seconds < 60) return `${seconds}s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m ${s}s`;
}
