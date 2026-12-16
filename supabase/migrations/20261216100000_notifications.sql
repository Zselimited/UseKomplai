-- Notifications: overdue alerts, the Monday summary, extra people who get
-- the emails (accountant, finance manager), and a private calendar feed.

-- Extra addresses that receive the same emails as the owner. No account
-- needed. At most 5.
alter table public.businesses
  add column if not exists alert_emails text[] not null default '{}';

alter table public.businesses drop constraint if exists businesses_alert_emails_max;
alter table public.businesses add constraint businesses_alert_emails_max
  check (coalesce(array_length(alert_emails, 1), 0) <= 5);

-- Secret part of the calendar feed link. Anyone with the link can see the
-- deadlines (not the business's data), so it's long and random.
alter table public.businesses
  add column if not exists calendar_token uuid not null default gen_random_uuid();

create unique index if not exists businesses_calendar_token_key on public.businesses (calendar_token);

-- Reminder log: new kinds of email, and one row per person so that every
-- recipient is logged (before, only the first person could be).
alter table public.reminder_log drop constraint if exists reminder_log_threshold_check;
alter table public.reminder_log add constraint reminder_log_threshold_check
  check (threshold ~ '^(soon_7d|soon_1d|due_today|overdue_w[0-9]+|weekly_summary)$');

alter table public.reminder_log drop constraint if exists reminder_log_unique_send;
alter table public.reminder_log add constraint reminder_log_unique_send
  unique (business_id, rule_code, due_date, threshold, sent_to);
