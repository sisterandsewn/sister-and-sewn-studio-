-- Orders, memos and "Looking for" (December 2026).
--
-- Orders and memos: shopify-sync copies each website order, its lines and its shipments from Shopify
-- (read only; the app needs the read_orders scope). An order belongs to the designer whose Studio
-- sign-in email (auth.users) matches the order's email. Memos are the sample lines of those orders.
-- Designers can move a line to another project and mark a memo as arrived. Nothing here writes to Shopify.
--
-- Looking for: a sourcing request kind for a designer who cannot wait for a fabric. It can carry a photo,
-- and with keep_watching on it stays open after the Desk answers, so staff can send pieces that come in later.

-- ---------- Orders ----------
create table if not exists public.shop_orders (
  id text primary key,                      -- Shopify order id (legacy number)
  name text not null,                       -- '#1109'
  email text,                               -- lower case; how the order is matched to a designer
  user_id uuid references auth.users on delete set null,
  placed_at timestamptz not null,
  financial_status text,
  fulfillment_status text,                  -- Shopify's display status: UNFULFILLED, PARTIALLY_FULFILLED, FULFILLED ...
  cancelled_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists shop_orders_user on public.shop_orders (user_id);
create index if not exists shop_orders_email on public.shop_orders (email);

create table if not exists public.shop_order_lines (
  id text primary key,                      -- Shopify line item id
  order_id text not null references public.shop_orders on delete cascade,
  variant_id text,                          -- null for custom lines such as a Memo Sampler Box
  item_id text,                             -- the Studio record: 'p…' catalog design or 'e…' Exchange piece
  title text not null,
  variant_title text,
  quantity numeric,
  is_memo boolean not null default false,
  project_id uuid references public.projects on delete set null,
  project_set_by_designer boolean not null default false,
  arrived_at timestamptz,                   -- a memo the designer marked as arrived
  shipped_qty numeric not null default 0
);
create index if not exists shop_order_lines_order on public.shop_order_lines (order_id);
create index if not exists shop_order_lines_project on public.shop_order_lines (project_id);

create table if not exists public.shop_shipments (
  id text primary key,                      -- Shopify fulfillment id
  order_id text not null references public.shop_orders on delete cascade,
  status text,                              -- Shopify's display status: IN_TRANSIT, DELIVERED, FULFILLED ...
  carrier text,
  tracking_number text,
  tracking_url text,
  shipped_at timestamptz,
  in_transit_at timestamptz,
  delivered_at timestamptz,
  estimated_at timestamptz,
  line_ids text[] not null default '{}'
);
create index if not exists shop_shipments_order on public.shop_shipments (order_id);

alter table public.shop_orders enable row level security;
alter table public.shop_order_lines enable row level security;
alter table public.shop_shipments enable row level security;

drop policy if exists "own orders" on public.shop_orders;
create policy "own orders" on public.shop_orders for select using (user_id = auth.uid() or is_staff());
drop policy if exists "staff link orders" on public.shop_orders;
create policy "staff link orders" on public.shop_orders for update using (is_staff()) with check (is_staff());

drop policy if exists "own order lines" on public.shop_order_lines;
create policy "own order lines" on public.shop_order_lines for select using (
  is_staff() or exists (select 1 from public.shop_orders o where o.id = order_id and o.user_id = auth.uid()));

drop policy if exists "own shipments" on public.shop_shipments;
create policy "own shipments" on public.shop_shipments for select using (
  is_staff() or exists (select 1 from public.shop_orders o where o.id = order_id and o.user_id = auth.uid()));

-- Designers change their lines only through these two functions, never by writing the tables.
revoke insert, update, delete on public.shop_order_lines, public.shop_shipments from authenticated;
revoke insert, delete on public.shop_orders from authenticated;

create or replace function public.set_order_line_project(p_line text, p_project uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from shop_order_lines l join shop_orders o on o.id = l.order_id
                 where l.id = p_line and (o.user_id = auth.uid() or is_staff())) then
    raise exception 'This order is not on your account';
  end if;
  if p_project is not null and not exists (select 1 from projects where id = p_project and owner_id = auth.uid()) then
    raise exception 'Choose one of your projects';
  end if;
  update shop_order_lines set project_id = p_project, project_set_by_designer = true where id = p_line;
end $$;

create or replace function public.mark_memo_arrived(p_line text, p_arrived boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from shop_order_lines l join shop_orders o on o.id = l.order_id
                 where l.id = p_line and l.is_memo and (o.user_id = auth.uid() or is_staff())) then
    raise exception 'This memo is not on your account';
  end if;
  update shop_order_lines set arrived_at = case when p_arrived then now() else null end where id = p_line;
end $$;

-- Puts each unassigned line on the designer's project that already holds the same design.
-- Run by shopify-sync after it saves an order, and when a designer saves a design to a project.
create or replace function public.attach_order_lines(p_user uuid) returns void
language sql security definer set search_path = public as $$
  update shop_order_lines l set project_id = (
    select pi.project_id from project_items pi join projects p on p.id = pi.project_id
    where p.owner_id = p_user and pi.item_id = l.item_id order by pi.created_at desc limit 1)
  from shop_orders o
  where o.id = l.order_id and o.user_id = p_user and l.project_id is null
    and not l.project_set_by_designer and l.item_id is not null
$$;
revoke execute on function public.attach_order_lines(uuid) from public, authenticated, anon;
grant execute on function public.attach_order_lines(uuid) to service_role;

create or replace function public.project_items_attach_orders() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Never stop a designer saving a piece because of an order link.
  begin
    perform attach_order_lines((select owner_id from projects where id = new.project_id));
  exception when others then null;
  end;
  return new;
end $$;
drop trigger if exists project_items_attach_orders on public.project_items;
create trigger project_items_attach_orders after insert on public.project_items
  for each row execute function public.project_items_attach_orders();

-- Orders are matched on the sign-in email in auth.users, never on profiles.email, which a designer can edit.
-- Used by shopify-sync (service role only).
create or replace function public.user_for_email(p_email text) returns uuid
language sql stable security definer set search_path = public, auth as $$
  select id from auth.users where lower(email) = lower(p_email) limit 1
$$;
revoke execute on function public.user_for_email(text) from public, authenticated, anon;
grant execute on function public.user_for_email(text) to service_role;

-- A designer whose account is created after they ordered still gets their earlier orders.
create or replace function public.auth_users_link_orders() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Never stop a sign-up or sign-in because of an order link.
  begin
    if new.email is not null then
      update shop_orders set user_id = new.id where user_id is null and email = lower(new.email);
    end if;
  exception when others then null;
  end;
  return new;
end $$;
drop trigger if exists auth_users_link_orders on auth.users;
create trigger auth_users_link_orders after insert or update of email on auth.users
  for each row execute function public.auth_users_link_orders();

-- ---------- Looking for ----------
alter table public.sourcing_requests add column if not exists kind text not null default 'sourcing';
alter table public.sourcing_requests drop constraint if exists sourcing_requests_kind_check;
alter table public.sourcing_requests add constraint sourcing_requests_kind_check check (kind in ('sourcing', 'looking_for'));
alter table public.sourcing_requests add column if not exists colours text;
alter table public.sourcing_requests add column if not exists photo_path text;
alter table public.sourcing_requests add column if not exists keep_watching boolean not null default false;

-- Photos for requests: private. A designer uploads into a folder named for their own user id; staff read all.
insert into storage.buckets (id, name, public) values ('request-photos', 'request-photos', false)
  on conflict (id) do nothing;
drop policy if exists "upload own request photos" on storage.objects;
create policy "upload own request photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'request-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "read request photos" on storage.objects;
create policy "read request photos" on storage.objects for select to authenticated
  using (bucket_id = 'request-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()));

-- Only signed-in designers can call the two order actions; trigger functions are not callable over the API.
revoke execute on function public.set_order_line_project(text, uuid) from public, anon;
revoke execute on function public.mark_memo_arrived(text, boolean) from public, anon;
grant execute on function public.set_order_line_project(text, uuid) to authenticated, service_role;
grant execute on function public.mark_memo_arrived(text, boolean) to authenticated, service_role;
revoke execute on function public.project_items_attach_orders() from public, anon, authenticated;
revoke execute on function public.auth_users_link_orders() from public, anon, authenticated;
