-- One CAC number, one business. Stops people copying another company's
-- real CAC number (or each other's made-up one) into Rulla.

create or replace function public.normalize_cac_number(p text)
returns text
language sql
immutable
as $$
  select nullif(upper(regexp_replace(coalesce(p, ''), '[\s.\-/]', '', 'g')), '');
$$;

-- Lets the app ask "is this number already used by another business?"
-- without being able to read other businesses (RLS hides them).
create or replace function public.cac_number_in_use(p_number text, p_business_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.businesses b
    where public.normalize_cac_number(b.rc_bn_number) = public.normalize_cac_number(p_number)
      and (p_business_id is null or b.id <> p_business_id)
  );
$$;

revoke all on function public.cac_number_in_use(text, uuid) from public;
grant execute on function public.cac_number_in_use(text, uuid) to authenticated;

-- Backstop in the database itself, whatever screen the number comes from.
-- Only runs when the number is set or changed, so existing rows are left
-- alone and can still be edited.
create or replace function public.businesses_block_duplicate_cac()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.normalize_cac_number(new.rc_bn_number) is not null
     and (tg_op = 'INSERT'
          or public.normalize_cac_number(new.rc_bn_number) is distinct from public.normalize_cac_number(old.rc_bn_number))
     and exists (
       select 1 from public.businesses b
       where b.id <> new.id
         and public.normalize_cac_number(b.rc_bn_number) = public.normalize_cac_number(new.rc_bn_number)
     ) then
    raise exception 'cac_number_taken' using errcode = '23505';
  end if;
  return new;
end;
$$;

drop trigger if exists businesses_block_duplicate_cac on public.businesses;
create trigger businesses_block_duplicate_cac
  before insert or update of rc_bn_number on public.businesses
  for each row execute function public.businesses_block_duplicate_cac();
