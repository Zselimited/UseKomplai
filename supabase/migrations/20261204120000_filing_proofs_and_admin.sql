-- ============================================================================
-- Rulla: receipt proof for filings + admin access
-- ============================================================================
-- 1. Admins (profiles.role = 'admin') can read every business, profile and
--    filing record, and approve or reject uploaded receipts.
-- 2. Filing records get a proof workflow:
--      none     -> marked as filed, no receipt uploaded yet
--      pending  -> receipt uploaded, waiting for an admin
--      verified -> admin approved it (only now does it count as compliant)
--      rejected -> admin rejected it, with a note; the business re-uploads
--    Business users can only ever move a record to 'pending' (by uploading);
--    only an admin can set 'verified' or 'rejected'. Enforced by triggers,
--    not by trusting the app.
-- 3. A private storage bucket for receipts. A business can upload to and
--    read only its own folder; admins can read all.
-- 4. Role changes are allowed from the Supabase SQL editor (no signed-in
--    user) but still blocked for signed-in users, so you can make someone
--    an admin with:  update public.profiles set role = 'admin' where email = '...';
-- Purely additive apart from relaxing the role-change rule for the SQL editor.
-- ============================================================================

begin;

-- ---- Admin helper ------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create or replace function public.protect_profile_role()
returns trigger
language plpgsql
as $$
begin
  -- auth.uid() is null in the SQL editor / service role: allowed there only.
  if new.role is distinct from old.role and auth.uid() is not null then
    raise exception 'Changing role directly is not allowed.';
  end if;
  return new;
end;
$$;

-- ---- Admins can read everything ----------------------------------------------

create policy profiles_select_admin on public.profiles
  for select to authenticated using (public.is_admin());

create policy businesses_select_admin on public.businesses
  for select to authenticated using (public.is_admin());

create policy business_profiles_select_admin on public.business_profiles
  for select to authenticated using (public.is_admin());

create policy business_members_select_admin on public.business_members
  for select to authenticated using (public.is_admin());

create policy filing_records_select_admin on public.filing_records
  for select to authenticated using (public.is_admin());

-- ---- Proof workflow on filing records ----------------------------------------

alter table public.filing_records
  add column if not exists proof_path text,
  add column if not exists proof_status text not null default 'none'
    check (proof_status in ('none', 'pending', 'verified', 'rejected')),
  add column if not exists proof_uploaded_at timestamptz,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles (id) on delete set null,
  add column if not exists review_note text check (review_note is null or char_length(review_note) <= 500);

create policy filing_records_update_members on public.filing_records
  for update to authenticated
  using (public.is_business_member(business_id))
  with check (public.is_business_member(business_id));

create policy filing_records_update_admin on public.filing_records
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- New records from a business user can never arrive already verified.
create or replace function public.guard_filing_record_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    -- Proof is either a receipt file or a receipt number; either goes to review.
    new.proof_status := case when new.proof_path is not null or nullif(trim(new.reference), '') is not null then 'pending' else 'none' end;
    new.proof_uploaded_at := case when new.proof_status = 'pending' then now() else null end;
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.review_note := null;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_filing_record_insert on public.filing_records;
create trigger guard_filing_record_insert
before insert on public.filing_records
for each row execute function public.guard_filing_record_insert();

-- A business user may attach a receipt (moving the record to 'pending'),
-- but may not change what was filed or any review decision.
create or replace function public.guard_filing_record_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  if new.business_id is distinct from old.business_id
     or new.rule_code is distinct from old.rule_code
     or new.period_end is distinct from old.period_end
     or new.reviewed_at is distinct from old.reviewed_at
     or new.reviewed_by is distinct from old.reviewed_by
     or new.review_note is distinct from old.review_note then
    raise exception 'Only a reviewer can change this filing record.';
  end if;

  if new.proof_status is distinct from old.proof_status
     and not (new.proof_status = 'pending' and (new.proof_path is not null or nullif(trim(new.reference), '') is not null)) then
    raise exception 'Only a reviewer can change the verification status.';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_filing_record_update on public.filing_records;
create trigger guard_filing_record_update
before update on public.filing_records
for each row execute function public.guard_filing_record_update();

-- ---- Private storage for receipts --------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'filing-proofs',
  'filing-proofs',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do nothing;

-- Files live at <business_id>/<filing_record_id>/<file name>.
create or replace function public.can_access_proof_path(object_name text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select case
    when split_part(object_name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
      then public.is_business_member(split_part(object_name, '/', 1)::uuid)
    else false
  end;
$$;

grant execute on function public.can_access_proof_path(text) to authenticated;

create policy filing_proofs_insert_members on storage.objects
  for insert to authenticated
  with check (bucket_id = 'filing-proofs' and public.can_access_proof_path(name));

create policy filing_proofs_select on storage.objects
  for select to authenticated
  using (bucket_id = 'filing-proofs' and (public.is_admin() or public.can_access_proof_path(name)));

-- ---- Admin monitoring extras -------------------------------------------------

create policy business_obligations_select_admin on public.business_obligations
  for select to authenticated using (public.is_admin());

-- Lets admins see which reminder emails went out (the cron job writes these).
-- Only if the reminder_log table exists on this database.
do $$
begin
  if to_regclass('public.reminder_log') is not null then
    create policy reminder_log_select_admin on public.reminder_log
      for select to authenticated using (public.is_admin());
  end if;
end $$;

-- Sign-up and last sign-in times live in auth.users, which the app can't
-- read directly. Admins only; everyone else gets nothing back.
create or replace function public.admin_user_activity()
returns table (id uuid, signed_up_at timestamptz, last_sign_in_at timestamptz)
language sql
security definer
set search_path = public, auth
stable
as $$
  select u.id, u.created_at, u.last_sign_in_at
  from auth.users u
  where public.is_admin();
$$;

revoke all on function public.admin_user_activity() from public;
grant execute on function public.admin_user_activity() to authenticated;

commit;
