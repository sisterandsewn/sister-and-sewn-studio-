-- Recirculation partners can be paused (partners.active = false) until they give permission.
-- A paused partner's listings stay stored but are not shown to anyone in the Studio.
drop policy if exists "trade read" on public.partner_items;
create policy "trade read" on public.partner_items for select
  using (is_trade() and exists (select 1 from public.partners p where p.id = partner_items.partner_id and p.active));

-- Paused until Haines Collection and Fabricland Folly give permission.
update public.partners set active = false where id in ('haines', 'fabricland-folly');
