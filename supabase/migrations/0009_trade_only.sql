-- The Studio is for the trade. New accounts wait for staff approval, and catalog data
-- is only readable by approved trade members and staff.

alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists website text;
alter table public.profiles alter column trade_status set default 'pending';
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, email, role, trade_status)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), new.email,
          case when (select count(*) from profiles) = 0 then 'admin' else 'designer' end,
          case when (select count(*) from profiles) = 0 then 'approved' else 'pending' end);
  return new;
end $$;

create or replace function public.is_trade() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and (trade_status = 'approved' or role in ('staff','admin')));
$$;
create or replace function public.my_trade_status() returns text
language sql stable security definer set search_path = public as $$ select trade_status from profiles where id = auth.uid() $$;

-- Designers may edit their name, studio and website, never their own role or approval.
drop policy if exists "edit own profile" on profiles;
create policy "edit own profile" on profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = my_role() and trade_status = my_trade_status());

-- Catalog, Exchange, partners and editorial: trade members and staff only.
drop policy if exists "signed in read" on products;       create policy "trade read" on products for select using (is_trade());
drop policy if exists "signed in read" on exchange_lots;  create policy "trade read" on exchange_lots for select using (is_trade());
drop policy if exists "signed in read" on partners;       create policy "trade read" on partners for select using (is_trade());
drop policy if exists "signed in read" on partner_items;  create policy "trade read" on partner_items for select using (is_trade());
drop policy if exists "signed in read" on makers;         create policy "trade read" on makers for select using (is_trade());
drop policy if exists "signed in read" on stories;        create policy "trade read" on stories for select using (is_trade());
drop policy if exists "see holds" on holds;               create policy "see holds" on holds for select using (is_trade());

-- Projects, requests, searches and client links: trade members only.
drop policy if exists "own projects" on projects;
create policy "own projects" on projects for all using ((owner_id = auth.uid() and is_trade()) or is_staff()) with check (owner_id = auth.uid() and is_trade());
drop policy if exists "create request" on sourcing_requests;
create policy "create request" on sourcing_requests for insert with check (user_id = auth.uid() and is_trade());
drop policy if exists "log search" on searches;
create policy "log search" on searches for insert with check (user_id = auth.uid() and is_trade());
drop policy if exists "own links" on client_links;
create policy "own links" on client_links for all using (owner_id = auth.uid() and is_trade()) with check (owner_id = auth.uid() and is_trade());

-- Holds: the function already checks approval; staff stay allowed too.
grant execute on function public.is_trade() to authenticated;
grant execute on function public.my_trade_status() to authenticated;
