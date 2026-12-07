-- Typed request card: needed-by date, quantity, budget and what the designer is open to.
alter table public.sourcing_requests
  add column needed_by date,
  add column quantity text,
  add column budget text,
  add column open_to text[] not null default '{}';
