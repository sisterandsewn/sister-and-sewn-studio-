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
