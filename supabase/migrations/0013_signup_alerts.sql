-- When Sister & Sewn was told about a new sign-up (trade-access function), so each designer is announced once.
alter table public.profiles add column if not exists signup_alerted_at timestamptz;
