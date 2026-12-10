-- Sister & Sewn Studio: full database setup. Paste all of this into Supabase > SQL Editor and press Run.

-- ===== supabase/migrations/0001_init.sql =====
-- Sister & Sewn Studio: initial schema with row-level security.
-- Run once in the Supabase SQL editor (or `supabase db push`).

create extension if not exists pg_trgm;

-- ---------- people ----------
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text,
  studio_name text,
  role text not null default 'designer' check (role in ('designer','staff','admin')),
  trade_status text not null default 'approved' check (trade_status in ('none','pending','approved')),
  created_at timestamptz not null default now()
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('staff','admin'));
$$;

-- First person to sign in becomes admin; everyone else starts as a designer.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''),
          case when (select count(*) from profiles) = 0 then 'admin' else 'designer' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- catalog (from Shopify) ----------
create table public.products (
  id text primary key,                 -- 'p' + Shopify product id
  shopify_product_id text unique,
  handle text, title text not null, type text, maker text,
  pattern text, scale text, repeat text, repeat_type text, ground text,
  width_in numeric, content text, lead_time text, sold_by_the_yard boolean,
  price numeric, sample_price numeric, sku text,
  image_url text, product_url text, collections text, tags text,
  updated_at timestamptz not null default now()
);

create table public.exchange_lots (
  id text primary key,                 -- 'e' + Shopify product id
  shopify_product_id text unique,
  handle text, title text not null, original_house text, type text,
  pattern text, scale text, yards numeric, piece_size text, repeat text,
  price numeric, quantity_available int, image_url text, product_url text,
  collections text, tags text,
  status text not null default 'available' check (status in ('available','held','sold','check')),
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------- recirculation partners (link out, never our SKUs) ----------
create table public.partners (
  id text primary key, name text not null, kind text, website text,
  feed text, active boolean not null default true
);
insert into public.partners (id, name, kind, website, feed) values
  ('haines', 'Haines Collection', 'recirculation_partner', 'https://hainescollection.co.uk', 'shopify'),
  ('fabricland-folly', 'Fabricland Folly', 'recirculation_partner', 'https://www.fabriclandfolly.com', 'ebay');

create table public.partner_items (
  id text primary key,                 -- partner id + ':' + external id
  partner_id text not null references partners on delete cascade,
  external_id text not null,
  title text not null, maker text, type text, description text,
  yards numeric, price numeric, currency text, price_note text,
  image_url text, listing_url text,
  available boolean not null default true,
  last_checked_at timestamptz not null default now()
);

-- Search helpers (trigram similarity over the text people search by)
create index products_trgm on products using gin ((coalesce(title,'')||' '||coalesce(maker,'')||' '||coalesce(pattern,'')||' '||coalesce(ground,'')||' '||coalesce(tags,'')) gin_trgm_ops);
create index lots_trgm on exchange_lots using gin ((coalesce(title,'')||' '||coalesce(original_house,'')||' '||coalesce(pattern,'')||' '||coalesce(tags,'')) gin_trgm_ops);
create index partner_trgm on partner_items using gin ((coalesce(title,'')||' '||coalesce(maker,'')||' '||coalesce(description,'')) gin_trgm_ops);

-- ---------- designer work ----------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null, install_date date, client_label text,
  created_at timestamptz not null default now()
);
create table public.project_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects on delete cascade,
  item_id text not null,               -- products.id, exchange_lots.id or partner_items.id
  location text, quantity numeric, unit text, client_price numeric, notes text,
  created_at timestamptz not null default now(),
  unique (project_id, item_id)
);
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects on delete cascade,
  owner_id uuid not null references auth.users on delete cascade default auth.uid(),
  body text not null, created_at timestamptz not null default now()
);

-- ---------- holds ----------
create table public.holds (
  lot_id text primary key references exchange_lots on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  reason text not null check (reason in ('standard','swatch')),
  ends_at timestamptz not null,
  extended boolean not null default false,
  created_at timestamptz not null default now()
);

-- Place a hold, enforcing the rules: trade only, 3 at most, 48 h or 5 business days.
create or replace function public.place_hold(p_lot text, p_reason text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_end timestamptz; v_count int; d date; n int := 0;
begin
  if auth.uid() is null then raise exception 'Sign in to hold a piece'; end if;
  if (select trade_status from profiles where id = auth.uid()) <> 'approved' then raise exception 'Holds are for trade members'; end if;
  delete from holds where ends_at < now();
  if exists (select 1 from holds where lot_id = p_lot) then raise exception 'This piece is already held'; end if;
  select count(*) into v_count from holds where user_id = auth.uid();
  if v_count >= 3 then raise exception 'You can hold up to 3 pieces at a time'; end if;
  if p_reason = 'swatch' then
    d := current_date;
    while n < 5 loop d := d + 1; if extract(isodow from d) < 6 then n := n + 1; end if; end loop;
    v_end := (d + time '17:00') at time zone 'America/Chicago';
  else
    v_end := now() + interval '48 hours';
  end if;
  insert into holds (lot_id, user_id, reason, ends_at) values (p_lot, auth.uid(), p_reason, v_end);
  return v_end;
end $$;

-- ---------- the Desk ----------
create table public.sourcing_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  project_id uuid references projects on delete set null,
  brief text not null,
  shown_ids text[] not null default '{}',
  status text not null default 'new' check (status in ('new','in_progress','options_sent','ordered','closed')),
  option_ids text[] not null default '{}',
  reply text, replied_at timestamptz, seen_by_designer boolean not null default false,
  staff_notes text,
  created_at timestamptz not null default now()
);

create table public.searches (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users on delete set null default auth.uid(),
  query text not null, had_match boolean, result_ids text[],
  created_at timestamptz not null default now()
);

-- ---------- row-level security ----------
alter table profiles enable row level security;
alter table products enable row level security;
alter table exchange_lots enable row level security;
alter table partners enable row level security;
alter table partner_items enable row level security;
alter table projects enable row level security;
alter table project_items enable row level security;
alter table notes enable row level security;
alter table holds enable row level security;
alter table sourcing_requests enable row level security;
alter table searches enable row level security;

create policy "own profile" on profiles for select using (id = auth.uid() or is_staff());
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$ select role from profiles where id = auth.uid() $$;
create policy "edit own profile" on profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = my_role());
create policy "staff manage profiles" on profiles for update using (is_staff());

create policy "signed in read" on products for select using (auth.uid() is not null);
create policy "staff write" on products for all using (is_staff()) with check (is_staff());
create policy "signed in read" on exchange_lots for select using (auth.uid() is not null);
create policy "staff write" on exchange_lots for all using (is_staff()) with check (is_staff());
create policy "signed in read" on partners for select using (auth.uid() is not null);
create policy "staff write" on partners for all using (is_staff()) with check (is_staff());
create policy "signed in read" on partner_items for select using (auth.uid() is not null);
create policy "staff write" on partner_items for all using (is_staff()) with check (is_staff());

create policy "own projects" on projects for all using (owner_id = auth.uid() or is_staff()) with check (owner_id = auth.uid());
create policy "own project items" on project_items for all
  using (exists (select 1 from projects p where p.id = project_id and (p.owner_id = auth.uid() or is_staff())))
  with check (exists (select 1 from projects p where p.id = project_id and p.owner_id = auth.uid()));
create policy "own notes" on notes for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "see holds" on holds for select using (auth.uid() is not null);
create policy "release own hold" on holds for delete using (user_id = auth.uid() or is_staff());
create policy "staff manage holds" on holds for update using (is_staff());
-- Inserts only through place_hold().

create policy "own requests" on sourcing_requests for select using (user_id = auth.uid() or is_staff());
create policy "create request" on sourcing_requests for insert with check (user_id = auth.uid());
create policy "staff answer" on sourcing_requests for update using (is_staff());
create policy "designer marks seen" on sourcing_requests for update using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "log search" on searches for insert with check (user_id = auth.uid());
create policy "staff read searches" on searches for select using (is_staff());

-- Client view: a security-definer function returning only allow-listed fields.
create table public.client_links (
  token text primary key default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  project_id uuid not null references projects on delete cascade,
  owner_id uuid not null references auth.users on delete cascade default auth.uid(),
  expires_at timestamptz not null default now() + interval '30 days',
  revoked boolean not null default false
);
alter table client_links enable row level security;
create policy "own links" on client_links for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create or replace function public.client_view(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'project', (select jsonb_build_object('name', p.name, 'studio', pr.studio_name)
                from projects p join profiles pr on pr.id = p.owner_id where p.id = l.project_id),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'title', coalesce(pd.title, el.title),
        'maker', pd.maker,
        'image_url', coalesce(pd.image_url, el.image_url),
        'location', pi.location,
        'price', pi.client_price)) -- only the designer's own client price, never trade
      from project_items pi
      left join products pd on pd.id = pi.item_id
      left join exchange_lots el on el.id = pi.item_id
      where pi.project_id = l.project_id and (pd.id is not null or el.id is not null)), '[]'::jsonb))
  from client_links l where l.token = p_token and not l.revoked and l.expires_at > now();
$$;
grant execute on function public.client_view(text) to anon, authenticated;

-- ===== supabase/migrations/0002_makers_stories.sql =====
-- Makers and editorial stories, pulled from the Sister & Sewn Shopify store (collections and the Journal).
-- Run after 0001_init.sql.

create table public.makers (
  id text primary key,                 -- Shopify collection handle
  name text not null,
  people text, place text, story text,
  image_url text, collection_url text,
  collection_title text,               -- matches products.collections, to find each maker's designs
  sort int not null default 100,
  published boolean not null default true
);

create table public.stories (
  id text primary key,
  kind text not null check (kind in ('journal','collection','release')),
  title text not null, summary text, image_url text, url text,
  published_at timestamptz not null default now(),
  featured boolean not null default false
);

alter table makers enable row level security;
alter table stories enable row level security;
create policy "signed in read" on makers for select using (auth.uid() is not null);
create policy "staff write" on makers for all using (is_staff()) with check (is_staff());
create policy "signed in read" on stories for select using (auth.uid() is not null);
create policy "staff write" on stories for all using (is_staff()) with check (is_staff());

-- Desk replies are signed by the person who approved them.
alter table public.sourcing_requests add column replied_by_name text;

insert into public.makers (id, name, people, place, story, collection_url, collection_title, sort) values
('maker-meredith-house', 'Meredith House', 'Celia Haynes and Sophie Porter', 'South West London, United Kingdom',
 'Exclusive U.S. colorways in fabric and wallpaper, printed in the United States.',
 'https://sisterandsewn.com/collections/maker-meredith-house', 'Meredith House', 1),
('maker-decoupe', 'DECOUPE', 'Jessica Russell Flint', 'United Kingdom',
 'Hand-painted British pattern in exclusive U.S. colorways, printed in the United States.',
 'https://sisterandsewn.com/collections/maker-decoupe', 'DECOUPE by Jessica Russell Flint', 2),
('maker-nordic-duck', 'Nordic Duck', 'Ieva Rudzite', 'Based in Norway',
 'Baltic and Nordic folk art in fabric and wallpaper, printed in the United States.',
 'https://sisterandsewn.com/collections/maker-nordic-duck', 'Nordic Duck by Ieva Rudzite', 3),
('maker-a-la-mere', 'À la Mère', 'Meredith West Owens', 'Wilmington, North Carolina',
 'Every pattern is named after a woman in her life.',
 'https://sisterandsewn.com/collections/maker-a-la-mere', 'À la Mère by Meredith West Owens', 4),
('maker-haines-collection', 'Haines Collection', 'Jules Haines', 'London, United Kingdom',
 'The Classic Collection, sold by the yard and ordered by quote. Sister & Sewn is its home in the United States.',
 'https://sisterandsewn.com/collections/maker-haines-collection', 'Haines Collection by Jules Haines', 5),
('maker-ffolle', 'ffolle', 'Natalie Jones', 'England',
 'Collection One, a collaboration between ffolle and Sister & Sewn. Designed in England. Printed in America.',
 'https://sisterandsewn.com/collections/maker-ffolle', 'ffolle × Sister & Sewn: Collection One', 6);

update public.makers set image_url = 'https://cdn.shopify.com/s/files/1/0656/4678/8707/collections/HainesColl_logo_FINAL_fulllogo.jpg?v=1792868313'
  where id = 'maker-haines-collection';

insert into public.stories (id, kind, title, summary, image_url, url, published_at, featured) values
('journal-no-trash-here', 'journal', 'No Trash Here, Only Treasure: Rethinking Textile Waste',
 'Why beautiful remnants, discontinued patterns and surplus materials deserve another chapter, and how thoughtful recirculation can still feel luxurious.',
 'https://cdn.shopify.com/s/files/1/0656/4678/8707/articles/Screenshot_23-7-2026_15046_chatgpt.com_5afdc6c6-73ea-4eae-a2d7-645451e28dbc.jpg?v=1784843808',
 'https://sisterandsewn.com/blogs/journal/no-trash-here-only-treasure-rethinking-textile-waste', '2026-07-23T20:43:39Z', false),
('collection-fabric', 'collection', 'Storied textiles. Each one considered.',
 'Curated remnants and surplus yardage from the finest trade houses, sourced for character, craftsmanship, and the ability to transform a space.',
 'https://cdn.shopify.com/s/files/1/0656/4678/8707/collections/5P1B0380_6750a315-e669-4820-a194-a36ba560c52d.jpg?v=1779286529',
 'https://sisterandsewn.com/collections/fabric-by-the-yard', '2026-12-01T00:00:00Z', true),
('collection-exchange', 'collection', 'Wrong size. Right fabric. Nowhere to go.',
 'The Trade Exchange: rare yardage, designer remnants, trims and wallpaper, thoughtfully recirculated.',
 'https://cdn.shopify.com/s/files/1/0656/4678/8707/collections/Copy_of_Wrong_size._Right_fabric._Nowhere_to_go..png?v=1779323628',
 'https://sisterandsewn.com/pages/trade-exchange', '2026-11-15T00:00:00Z', false),
('release-elliston-house', 'release', 'Studio Release No. 01: Elliston House',
 'A new kind of sample sale: remnants, archives and studio yardage from Elliston House, offered by the yard, with the Sister & Sewn Trade Exchange.',
 'https://cdn.shopify.com/s/files/1/0656/4678/8707/collections/FA5C439E-1F94-4F66-AE7E-8C18805B4EC8.jpg?v=1790789935',
 'https://sisterandsewn.com/pages/studio-release-elliston-house', '2026-10-26T23:00:00Z', false),
('collection-pillows', 'collection', 'Each piece sewn by sisters, with intention and care.',
 'One-of-a-kind pillow covers sewn in our studio from curated to-the-trade remnants. No two are the same.',
 'https://cdn.shopify.com/s/files/1/0656/4678/8707/collections/B63366D0-3AB5-4E4D-82FC-F91DB5D13CBA.jpg?v=1779323359',
 'https://sisterandsewn.com/collections/pillows', '2026-11-01T00:00:00Z', false);

-- ===== supabase/migrations/0003_request_details.sql =====
-- Typed request card: needed-by date, quantity, budget and what the designer is open to.
alter table public.sourcing_requests
  add column needed_by date,
  add column quantity text,
  add column budget text,
  add column open_to text[] not null default '{}';

-- 0004_grants
-- Table access for signed-in users. Row-level security still decides which rows they see.
-- Newer Supabase projects no longer grant these by default.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
grant execute on function public.client_view(text) to anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;

-- The server role used by Edge Functions (shopify-sync, partner-sync) also needs table access.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- 0005_hold_three_days
-- Holds: 3 business days (ending 5 pm Central on the third business day).
-- No swatch holds and no renewals. Samples are an inquiry to the Desk.
create or replace function public.place_hold(p_lot text, p_reason text default 'standard') returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_end timestamptz; v_count int; d date := (now() at time zone 'America/Chicago')::date; n int := 0;
begin
  if auth.uid() is null then raise exception 'Sign in to hold a piece'; end if;
  if (select trade_status from profiles where id = auth.uid()) <> 'approved' then raise exception 'Holds are for trade members'; end if;
  delete from holds where ends_at < now();
  if exists (select 1 from holds where lot_id = p_lot) then raise exception 'This piece is already held'; end if;
  select count(*) into v_count from holds where user_id = auth.uid();
  if v_count >= 3 then raise exception 'You can hold up to 3 pieces at a time'; end if;
  while n < 3 loop d := d + 1; if extract(isodow from d) < 6 then n := n + 1; end if; end loop;
  v_end := (d + time '17:00') at time zone 'America/Chicago';
  insert into holds (lot_id, user_id, reason, ends_at) values (p_lot, auth.uid(), 'standard', v_end);
  return v_end;
end $$;
grant execute on function public.place_hold(text, text) to authenticated;

-- 0006_width_text
-- Width as shown to designers ("54 in", "132 to 140 cm"). width_in stays numeric for calculators.
alter table public.products add column if not exists width_text text;

-- 0007_colourways
-- Colour descriptors per colourway, from Shopify's custom.colourways ("Tequila: raspberry red and saffron on butter yellow", one line each).
alter table public.products add column if not exists colourways text;

-- Ready-to-ship pieces live in exchange_lots with a category:
--   pillow (Ready-to-Ship Pillows), fabric, wallpaper, trim, other (Trade Exchange remnants).
-- The Shopify sync sets it; this backfills rows already there.
alter table public.exchange_lots add column if not exists category text;
update public.exchange_lots set category = case
  when type = 'Pillow' or type ~* '^\d+\s*x\s*\d+' or collections ilike '%Ready-to-Ship Pillows%' then 'pillow'
  when type = 'Wallpaper' then 'wallpaper'
  when type = 'Trim' or tags ilike '%Trim%' then 'trim'
  when type in ('Fabric', '') or type is null then 'fabric'
  else 'other' end
where category is null;

-- Holds stay with Trade Exchange remnants. Ready-to-ship pillows are bought directly.
create or replace function public.place_hold(p_lot text, p_reason text default 'standard') returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_end timestamptz; v_count int; d date := (now() at time zone 'America/Chicago')::date; n int := 0;
begin
  if auth.uid() is null then raise exception 'Sign in to hold a piece'; end if;
  if (select trade_status from profiles where id = auth.uid()) <> 'approved' then raise exception 'Holds are for trade members'; end if;
  if (select category from exchange_lots where id = p_lot) = 'pillow' then raise exception 'Pillows ship ready to use and cannot be held'; end if;
  delete from holds where ends_at < now();
  if exists (select 1 from holds where lot_id = p_lot) then raise exception 'This piece is already held'; end if;
  select count(*) into v_count from holds where user_id = auth.uid();
  if v_count >= 3 then raise exception 'You can hold up to 3 pieces at a time'; end if;
  while n < 3 loop d := d + 1; if extract(isodow from d) < 6 then n := n + 1; end if; end loop;
  v_end := (d + time '17:00') at time zone 'America/Chicago';
  insert into holds (lot_id, user_id, reason, ends_at) values (p_lot, auth.uid(), 'standard', v_end);
  return v_end;
end $$;
grant execute on function public.place_hold(text, text) to authenticated;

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

-- Signed-out visitors never read tables directly. Row-level security already returns nothing to them;
-- this removes the table permissions too. Client links keep working through client_view(), which runs as definer.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
grant execute on function public.client_view(text) to anon;

-- 0011_cart_variants.sql
-- Add to cart: the Shopify variants a designer can send to the sisterandsewn.com cart.
-- products.variants: [{ "id": "44532733476963", "colourway": "Tequila", "kind": "yard" | "sample", "price": 165, "available": true }]
alter table public.products add column if not exists variants jsonb;
alter table public.exchange_lots add column if not exists variant_id text;

-- 0012_pause_partners.sql
-- Recirculation partners can be paused (partners.active = false) until they give permission.
-- A paused partner's listings stay stored but are not shown to anyone in the Studio.
drop policy if exists "trade read" on public.partner_items;
create policy "trade read" on public.partner_items for select
  using (is_trade() and exists (select 1 from public.partners p where p.id = partner_items.partner_id and p.active));

-- Paused until Haines Collection and Fabricland Folly give permission.
update public.partners set active = false where id in ('haines', 'fabricland-folly');

-- 0013_signup_alerts.sql
-- When Sister & Sewn was told about a new sign-up (trade-access function), so each designer is announced once.
alter table public.profiles add column if not exists signup_alerted_at timestamptz;

-- 0014_pillow_reserves.sql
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

-- 0015_exchange_review.sql
-- Stock check: staff mark each listed Trade Exchange piece or pillow as sold elsewhere or still here.
-- Answers only; nothing here changes Shopify. Sold pieces are taken off the store separately.
create table if not exists public.exchange_review (
  lot_id text primary key references public.exchange_lots on delete cascade,
  answer text not null check (answer in ('sold', 'available')),
  answered_by uuid references auth.users default auth.uid(),
  answered_at timestamptz not null default now()
);
alter table public.exchange_review enable row level security;
drop policy if exists "staff review" on public.exchange_review;
create policy "staff review" on public.exchange_review for all using (is_staff()) with check (is_staff());
grant select, insert, update, delete on public.exchange_review to authenticated;
