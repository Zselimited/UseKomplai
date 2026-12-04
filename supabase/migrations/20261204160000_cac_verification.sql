-- Real CAC verification. A CAC number only counts once it has been
-- confirmed against the CAC register, either automatically through the
-- verification provider (Dojah) or by a Rulla admin checking the CAC public
-- search. Business users can never set these fields themselves.

alter table public.businesses
  add column if not exists cac_status text not null default 'unverified',
  add column if not exists cac_registered_name text,
  add column if not exists cac_register_status text,
  add column if not exists cac_checked_at timestamptz,
  add column if not exists cac_checked_by uuid references auth.users(id) on delete set null,
  add column if not exists cac_check_method text check (cac_check_method in ('provider', 'manual')),
  add column if not exists cac_check_note text,
  add column if not exists cac_officer_notified_at timestamptz;

-- 'issue': found on the CAC register but something is wrong, e.g.
-- registered but not active. The admin writes what the problem is.
alter table public.businesses drop constraint if exists businesses_cac_status_check;
alter table public.businesses add constraint businesses_cac_status_check
  check (cac_status in ('unverified', 'pending', 'verified', 'rejected', 'issue'));

comment on column public.businesses.cac_status is
  'unverified: no number. pending: number entered, waiting for the CAC register check. verified: confirmed on the CAC register. rejected: not on the CAC register. issue: on the register but with a problem (see cac_check_note).';

-- Every number already saved has never been checked.
update public.businesses
set cac_status = 'pending'
where nullif(trim(coalesce(rc_bn_number, '')), '') is not null
  and cac_status = 'unverified';

-- Admins can record a manual check.
drop policy if exists businesses_update_admin on public.businesses;
create policy businesses_update_admin on public.businesses
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Business users: entering or changing the number always sends it back to
-- 'pending' and clears the old result; touching the result is refused.
-- Server code with the service key (auth.uid() is null) and admins are
-- trusted to record results.
create or replace function public.guard_business_cac()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  has_number boolean := nullif(trim(coalesce(new.rc_bn_number, '')), '') is not null;
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT'
     or upper(regexp_replace(coalesce(new.rc_bn_number, ''), '[\s.\-/]', '', 'g'))
        is distinct from upper(regexp_replace(coalesce(old.rc_bn_number, ''), '[\s.\-/]', '', 'g')) then
    new.cac_status := case when has_number then 'pending' else 'unverified' end;
    new.cac_registered_name := null;
    new.cac_register_status := null;
    new.cac_checked_at := null;
    new.cac_checked_by := null;
    new.cac_check_method := null;
    new.cac_check_note := null;
    new.cac_officer_notified_at := null;
    return new;
  end if;

  if new.cac_status is distinct from old.cac_status
     or new.cac_registered_name is distinct from old.cac_registered_name
     or new.cac_register_status is distinct from old.cac_register_status
     or new.cac_checked_at is distinct from old.cac_checked_at
     or new.cac_checked_by is distinct from old.cac_checked_by
     or new.cac_check_method is distinct from old.cac_check_method
     or new.cac_check_note is distinct from old.cac_check_note
     or new.cac_officer_notified_at is distinct from old.cac_officer_notified_at then
    raise exception 'Only Rulla can confirm a CAC number.';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_business_cac on public.businesses;
create trigger guard_business_cac
  before insert or update on public.businesses
  for each row execute function public.guard_business_cac();
