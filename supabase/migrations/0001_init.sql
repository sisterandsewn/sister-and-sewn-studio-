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
