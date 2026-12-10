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
