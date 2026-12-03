-- ============================================================================
-- Rulla: filing tracker
-- ============================================================================
-- Lets a business record "I filed my VAT for November 2026" (and the same
-- for PAYE, WHT, CIT and CAC annual returns). Each row is one filed period.
-- From these rows the app works out whether the business is up to date,
-- how many periods are overdue, and when the next filing is due, which
-- drives the dashboard, the calendar button and reminder emails.
--
-- `reference` is the optional receipt / acknowledgement number from the
-- filing (e.g. from TaxPro Max), so the Rulla team can see proof of filing.
--
-- Also adds business_profiles.financial_year_end_month, needed to work out
-- when Company Income Tax is due (6 months after the financial year ends).
--
-- Purely additive: no existing table or row is changed.
-- ============================================================================

begin;

create table if not exists public.filing_records (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  rule_code text not null check (rule_code in ('VAT', 'PAYE', 'WHT', 'CIT', 'CAC')),
  -- Last day of the period the filing covers, e.g. 2026-11-30 for
  -- November 2026 VAT, 2025-12-31 for CIT for the year ended Dec 2025.
  period_end date not null,
  filed_at timestamptz not null default now(),
  reference text check (reference is null or char_length(reference) <= 120),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (business_id, rule_code, period_end)
);

create index if not exists filing_records_business_rule_idx
  on public.filing_records (business_id, rule_code, period_end desc);

alter table public.filing_records enable row level security;

-- Same rule as every other business table: members of the business can
-- read, add and remove its filing records; nobody else can see them.
create policy filing_records_select_members
on public.filing_records
for select
to authenticated
using (public.is_business_member(business_id));

create policy filing_records_insert_members
on public.filing_records
for insert
to authenticated
with check (public.is_business_member(business_id));

create policy filing_records_delete_members
on public.filing_records
for delete
to authenticated
using (public.is_business_member(business_id));

alter table public.business_profiles
  add column if not exists financial_year_end_month smallint
  check (financial_year_end_month between 1 and 12);

commit;
