-- Signed-out visitors never read tables directly. Row-level security already returns nothing to them;
-- this removes the table permissions too. Client links keep working through client_view(), which runs as definer.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
grant execute on function public.client_view(text) to anon;
