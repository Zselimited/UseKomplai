"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { IconBell, IconCalendar, IconX } from "@/components/icons";

const MAX_EXTRA = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Business profile: who gets Rulla's emails (the owner plus up to five
 * extra people, e.g. the accountant) and the calendar subscription links.
 * `settings` is null until the notifications migration has been run.
 */
export default function AlertsCalendarCard({
  businessId,
  ownerEmail,
  siteOrigin,
  settings,
}: {
  businessId: string;
  ownerEmail: string;
  /** e.g. https://www.getrulla.com, from the request. */
  siteOrigin: string;
  settings: { alertEmails: string[]; calendarToken: string } | null;
}) {
  const router = useRouter();
  const [emails, setEmails] = useState<string[]>(settings?.alertEmails ?? []);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function save(next: string[]) {
    setSaving(true);
    setError(null);
    const { error: updateError } = await supabase.from("businesses").update({ alert_emails: next }).eq("id", businessId);
    setSaving(false);
    if (updateError) {
      setError("We couldn't save that. Please try again.");
      return false;
    }
    setEmails(next);
    router.refresh();
    return true;
  }

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = draft.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) {
      setError("Enter a full email address, for example accountant@company.com.");
      return;
    }
    if (value === ownerEmail.toLowerCase() || emails.includes(value)) {
      setError("That email already gets the alerts.");
      return;
    }
    if (emails.length >= MAX_EXTRA) {
      setError(`You can add up to ${MAX_EXTRA} people.`);
      return;
    }
    if (await save([...emails, value])) setDraft("");
  }

  const feedUrl = settings ? `${siteOrigin}/api/calendar/${settings.calendarToken}.ics` : "";
  const webcalUrl = feedUrl.replace(/^https?:\/\//, "webcal://");
  const googleUrl = `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl)}`;
  const outlookUrl = `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(feedUrl)}&name=${encodeURIComponent("Rulla deadlines")}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="card dash-section alerts-card">
      <div className="modal-detail-head" style={{ marginBottom: "0.75rem" }}>
        <span className="obligation-icon">
          <IconBell />
        </span>
        <div>
          <h2 className="dash-section-title" style={{ marginBottom: 0 }}>
            Email alerts
          </h2>
          <span className="obligation-code" style={{ textTransform: "none" }}>
            You don&apos;t need to log in to stay on top of things
          </span>
        </div>
      </div>

      <p className="muted alerts-intro">
        We email reminders before each deadline, an alert if one is missed, and a short summary every Monday morning.
        Add your accountant or finance manager so they get them too. They don&apos;t need a Rulla account.
      </p>

      {!settings ? (
        <p className="notice">This is being switched on. Check back shortly.</p>
      ) : (
        <>
          <ul className="alerts-list">
            <li>
              <span>{ownerEmail}</span>
              <span className="alerts-you">You</span>
            </li>
            {emails.map((e) => (
              <li key={e}>
                <span>{e}</span>
                <button
                  type="button"
                  className="alerts-remove"
                  aria-label={`Stop sending alerts to ${e}`}
                  disabled={saving}
                  onClick={() => save(emails.filter((x) => x !== e))}
                >
                  <IconX />
                </button>
              </li>
            ))}
          </ul>

          {emails.length < MAX_EXTRA && (
            <form className="alerts-add" onSubmit={add}>
              <label htmlFor="alertEmail" className="sr-only">
                Email address to add
              </label>
              <input
                id="alertEmail"
                type="email"
                placeholder="e.g. accountant@company.com"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={saving || !draft.trim()}>
                {saving ? "Saving..." : "Add"}
              </button>
            </form>
          )}
          {error && <p className="error-text">{error}</p>}

          <div className="alerts-calendar">
            <div className="alerts-calendar-head">
              <IconCalendar />
              <div>
                <h3>Put your deadlines in your calendar</h3>
                <p className="muted">Every filing date shows up in the calendar you already use, and it updates by itself.</p>
              </div>
            </div>
            <div className="alerts-calendar-buttons">
              <a className="btn btn-outline" href={googleUrl} target="_blank" rel="noopener noreferrer">
                Google Calendar
              </a>
              <a className="btn btn-outline" href={outlookUrl} target="_blank" rel="noopener noreferrer">
                Outlook
              </a>
              <a className="btn btn-outline" href={webcalUrl}>
                Apple Calendar
              </a>
              <button type="button" className="btn btn-ghost" onClick={copyLink}>
                {copied ? "Link copied" : "Copy link"}
              </button>
            </div>
            <p className="muted alerts-private">Keep this link private. Anyone with it can see your filing dates.</p>
          </div>
        </>
      )}
    </section>
  );
}
