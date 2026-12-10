-- Ready-to-ship pillows: a trade member may ask to reserve one. Staff approve in the Desk,
-- and the reserve then lasts 2 business days, ending 5 pm Central. A request that staff
-- have not answered lapses at 5 pm Central on the next business day. Requests and
-- reserves count toward the same limit of 3 as Exchange holds.
alter table public.holds drop constraint if exists holds_reason_check;
alter table public.holds add constraint holds_reason_check
  check (reason in ('standard', 'swatch', 'pillow_requested', 'pillow'));

-- 5 pm Central, n business days from today.
create or replace function public.business_days_5pm(n int) returns timestamptz
language plpgsql stable set search_path = public as $$
declare d date := (now() at time zone 'America/Chicago')::date; k int := 0;
begin
  while k < n loop d := d + 1; if extract(isodow from d) < 6 then k := k + 1; end if; end loop;
  return (d + time '17:00') at time zone 'America/Chicago';
end $$;

create or replace function public.request_pillow_reserve(p_lot text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_end timestamptz;
begin
  if auth.uid() is null then raise exception 'Sign in to reserve a pillow'; end if;
  if (select trade_status from profiles where id = auth.uid()) <> 'approved' then raise exception 'Reserves are for trade members'; end if;
  if coalesce((select category from exchange_lots where id = p_lot), '') <> 'pillow' then raise exception 'Only ready-to-ship pillows can be reserved this way'; end if;
  delete from holds where ends_at < now();
  if exists (select 1 from holds where lot_id = p_lot) then raise exception 'This pillow is already reserved'; end if;
  if (select count(*) from holds where user_id = auth.uid()) >= 3 then raise exception 'You can hold or reserve up to 3 pieces at a time'; end if;
  v_end := business_days_5pm(1);
  insert into holds (lot_id, user_id, reason, ends_at) values (p_lot, auth.uid(), 'pillow_requested', v_end);
  return v_end;
end $$;

create or replace function public.approve_pillow_reserve(p_lot text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_end timestamptz;
begin
  if not is_staff() then raise exception 'Staff only'; end if;
  v_end := business_days_5pm(2);
  update holds set reason = 'pillow', ends_at = v_end where lot_id = p_lot and reason = 'pillow_requested';
  if not found then raise exception 'No request to approve for this pillow'; end if;
  return v_end;
end $$;

grant execute on function public.request_pillow_reserve(text) to authenticated;
grant execute on function public.approve_pillow_reserve(text) to authenticated;
