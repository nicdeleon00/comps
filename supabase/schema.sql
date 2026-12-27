-- Comps accounts — paste this whole file into Supabase → SQL Editor → Run.
-- Safe to run again (it only adds what's missing and refreshes functions/policies).
--
-- Everyone who signs up gets their own collection, card watchlist and
-- settings. Row-level security makes each row visible only to its owner.

-- ---------------------------------------------------------------- helpers
create or replace function public.now_ms() returns bigint
  language sql stable as $$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

-- Server-side change time, so devices can ask "what changed since…" without trusting phone clocks.
create or replace function public.touch_synced_at() returns trigger
  language plpgsql as $$ begin new.synced_at := public.now_ms(); return new; end $$;

-- Per-person caps keep the free database small.
create or replace function public.limit_per_user() returns trigger
  language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  execute format('select count(*) from %I.%I where user_id = $1', tg_table_schema, tg_table_name) into n using new.user_id;
  if n >= tg_argv[0]::int then
    raise exception 'Limit reached: % per account', tg_argv[0] using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- collection
create table if not exists public.holdings (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id text not null,
  name text not null default 'Card',
  set_name text,
  number text,
  image text,
  variant text,
  grader text,
  grade text,
  condition text not null default 'NM',
  quantity integer not null default 1 check (quantity between 1 and 9999),
  cost numeric,
  acquired_at text,
  notes text,
  created_at bigint,
  updated_at bigint not null,
  deleted boolean not null default false,
  synced_at bigint not null default public.now_ms()
);
create index if not exists holdings_user_synced on public.holdings (user_id, synced_at);
drop trigger if exists holdings_synced on public.holdings;
create trigger holdings_synced before insert or update on public.holdings
  for each row execute function public.touch_synced_at();
drop trigger if exists holdings_limit on public.holdings;
create trigger holdings_limit before insert on public.holdings
  for each row execute function public.limit_per_user('20000');
alter table public.holdings enable row level security;
drop policy if exists "own holdings" on public.holdings;
create policy "own holdings" on public.holdings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Chinese cards (no market price) carry their language, and a value you set yourself is used
-- instead of the market price. Added later, so they're added to an existing table here too.
alter table public.holdings add column if not exists language text;
alter table public.holdings add column if not exists custom_value numeric;

-- Sizes a saved card can have, so one account can't fill the free database. Text is cut to a
-- length no real card needs (notes 2,000 characters, a picture link 1,000, the rest 300); money
-- keeps 4 decimals, and amounts from $10 billion up are dropped as nonsense.
create or replace function public.clip_text(v text, n integer) returns text
  language sql immutable as $$ select left(v, n) $$;
create or replace function public.clip_money(v numeric) returns numeric
  language sql immutable as $$
  select case when v is null or abs(v) >= 10000000000 then null when scale(v) > 4 then round(v, 4) else v end $$;

-- Save changes from a device. A row only overwrites the stored one if it's newer
-- (the same "newest change wins" rule the app and website use). Language and your own
-- value only change when the device sends them, so an older app version that doesn't
-- know about them can't erase them. Sizes are capped (see clip_text): nothing is refused.
-- Binders: which binder a card is in (null = Main). Nullable, no default and no foreign key, so it
-- can never block a sync; the binder list itself lives in user_data.settings.binders.
alter table public.holdings add column if not exists binder_id uuid;
-- A binder id from a device, or null when it isn't a well-formed uuid (never fails a sync batch).
create or replace function public.binder_uuid(v text) returns uuid language sql immutable set search_path = public as $$
  select case when v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v::uuid end $$;

create or replace function public.upsert_holdings(items jsonb) returns integer
  language plpgsql security invoker set search_path = public as $$
declare updated integer; inserted integer;
begin
  update public.holdings h set
    card_id = public.clip_text(x.e->>'card_id', 300), name = coalesce(public.clip_text(x.e->>'name', 300), 'Card'), set_name = public.clip_text(x.e->>'set_name', 300), number = public.clip_text(x.e->>'number', 300),
    image = public.clip_text(x.e->>'image', 1000), variant = public.clip_text(x.e->>'variant', 300), grader = public.clip_text(x.e->>'grader', 300), grade = public.clip_text(x.e->>'grade', 300),
    condition = coalesce(nullif(public.clip_text(x.e->>'condition', 300), ''), 'NM'), quantity = greatest(1, coalesce((x.e->>'quantity')::integer, 1)),
    cost = public.clip_money((x.e->>'cost')::numeric), acquired_at = public.clip_text(x.e->>'acquired_at', 300), notes = public.clip_text(x.e->>'notes', 2000),
    created_at = coalesce(h.created_at, (x.e->>'created_at')::bigint), updated_at = (x.e->>'updated_at')::bigint,
    deleted = coalesce((x.e->>'deleted')::boolean, false),
    language = case when x.e ? 'language' then public.clip_text(x.e->>'language', 300) else h.language end,
    custom_value = case when x.e ? 'custom_value' then public.clip_money((x.e->>'custom_value')::numeric) else h.custom_value end,
    -- Binders (docs/design/binders.md): only changed when the device sends the key, so an app
    -- version without binders can't empty them.
    binder_id = case when x.e ? 'binder_id' then public.binder_uuid(x.e->>'binder_id') else h.binder_id end
  from jsonb_array_elements(items) as x(e)
  where h.id = (x.e->>'id')::uuid
    and (h.updated_at < (x.e->>'updated_at')::bigint
         or (h.updated_at = (x.e->>'updated_at')::bigint and coalesce((x.e->>'deleted')::boolean, false) and not h.deleted));
  get diagnostics updated = row_count;

  insert into public.holdings (id, user_id, card_id, name, set_name, number, image, variant, grader, grade,
                               condition, quantity, cost, acquired_at, notes, created_at, updated_at, deleted, language, custom_value, binder_id)
  select (x.e->>'id')::uuid, auth.uid(), public.clip_text(x.e->>'card_id', 300), coalesce(public.clip_text(x.e->>'name', 300), 'Card'), public.clip_text(x.e->>'set_name', 300), public.clip_text(x.e->>'number', 300), public.clip_text(x.e->>'image', 1000),
         public.clip_text(x.e->>'variant', 300), public.clip_text(x.e->>'grader', 300), public.clip_text(x.e->>'grade', 300), coalesce(nullif(public.clip_text(x.e->>'condition', 300), ''), 'NM'),
         greatest(1, coalesce((x.e->>'quantity')::integer, 1)), public.clip_money((x.e->>'cost')::numeric), public.clip_text(x.e->>'acquired_at', 300), public.clip_text(x.e->>'notes', 2000),
         (x.e->>'created_at')::bigint, (x.e->>'updated_at')::bigint, coalesce((x.e->>'deleted')::boolean, false),
         public.clip_text(x.e->>'language', 300), public.clip_money((x.e->>'custom_value')::numeric), public.binder_uuid(x.e->>'binder_id')
  from jsonb_array_elements(items) as x(e)
  where not exists (select 1 from public.holdings h where h.id = (x.e->>'id')::uuid)
  on conflict (id) do nothing;
  get diagnostics inserted = row_count;
  return updated + inserted;
end $$;
revoke execute on function public.upsert_holdings(jsonb) from public, anon;
grant execute on function public.upsert_holdings(jsonb) to authenticated;

-- ---------------------------------------------------------------- sales
-- What someone sold: one row per sale, their own eyes only. Undoing marks it deleted.
create table if not exists public.sales (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id text not null check (length(card_id) <= 40),
  name text not null check (length(name) <= 300),
  set_name text check (length(set_name) <= 300),
  number text check (length(number) <= 40),
  image text check (length(image) <= 1000),
  variant text check (length(variant) <= 80),
  grader text check (length(grader) <= 20),
  grade text check (length(grade) <= 20),
  condition text not null default 'NM' check (length(condition) <= 12),
  language text check (length(language) <= 8),
  quantity integer not null check (quantity between 1 and 999),
  price numeric not null check (price >= 0 and price < 100000000),
  fees numeric not null default 0 check (fees >= 0 and fees < 100000000),
  cost numeric check (cost >= 0 and cost < 100000000),
  sold_at date not null,
  created_at bigint not null default public.now_ms(),
  deleted boolean not null default false
);
create index if not exists sales_user on public.sales (user_id, created_at);
drop trigger if exists sales_limit on public.sales;
create trigger sales_limit before insert on public.sales
  for each row execute function public.limit_per_user('20000');
alter table public.sales enable row level security;
drop policy if exists "own sales" on public.sales;
create policy "own sales" on public.sales for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------- watchlist + settings
create table if not exists public.user_data (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  watchlist jsonb not null default '[]'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  updated_at bigint not null default public.now_ms()
);
alter table public.user_data enable row level security;
drop policy if exists "own data" on public.user_data;
create policy "own data" on public.user_data for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Watchlist + settings together are kept under 256 KB (thousands of cards). A row that is
-- already bigger can still be saved as long as it doesn't grow, so nobody's sync breaks.
-- (The website saves with an upsert, which runs the insert check first: compare with the
-- stored row then too.)
create or replace function public.limit_user_data() returns trigger
  language plpgsql set search_path = public as $$
declare
  size integer := octet_length(new.watchlist::text) + octet_length(new.settings::text);
  before integer;
begin
  if size <= 262144 then return new; end if;
  if tg_op = 'UPDATE' then
    before := octet_length(old.watchlist::text) + octet_length(old.settings::text);
  else
    select octet_length(d.watchlist::text) + octet_length(d.settings::text) into before
      from user_data d where d.user_id = new.user_id;
  end if;
  if before is null or size > before then
    raise exception 'Watchlist and settings are too big to save' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists user_data_limit on public.user_data;
create trigger user_data_limit before insert or update on public.user_data
  for each row execute function public.limit_user_data();

-- ---------------------------------------------------------------- marketplace listings
-- Card listings that people's browsers priced on Facebook Marketplace (with the
-- Comps extension), shared so anyone can see the deals and open the listing to
-- buy. Only listing facts are kept, never who's selling or who reported it.
-- Listings nobody has seen for 30 days are removed.
create table if not exists public.market_listings (
  id text primary key check (id ~ '^fb:[0-9]{5,25}$'),
  card_id text not null check (card_id ~ '^tcg:[0-9]{1,12}$'),
  variant text check (variant is null or length(variant) <= 40),
  grade text check (grade is null or length(grade) <= 12),
  title text not null check (length(title) between 1 and 200),
  price numeric not null check (price > 0 and price < 1000000),
  location text check (location is null or length(location) <= 80),
  confident boolean not null default true,
  status text not null default 'active' check (status in ('active', 'pending', 'sold')),
  first_seen bigint not null default public.now_ms(),
  seen_at bigint not null default public.now_ms()
);
create index if not exists market_listings_seen on public.market_listings (seen_at desc);
create index if not exists market_listings_card on public.market_listings (card_id);
alter table public.market_listings enable row level security;
drop policy if exists "anyone can read" on public.market_listings;
create policy "anyone can read" on public.market_listings for select to anon, authenticated using (true);

-- Reports per hour, to keep a flood of junk out. Only report_listings touches it.
create table if not exists public.market_report_log (hour bigint primary key, n integer not null default 0);
alter table public.market_report_log enable row level security;

-- The extension sends what it saw (up to 100 listings at a time). Bad rows are skipped.
-- At most 50,000 listings are kept (a few MB), so nobody can fill the free database by sending
-- made-up listings: once full, listings already known still update and new ones wait for room.
create or replace function public.report_listings(items jsonb) returns integer
  language plpgsql security definer set search_path = public as $$
declare
  saved integer := 0;
  it jsonb;
  hr bigint := public.now_ms() / 3600000;
  used integer;
  room integer;
  was_new boolean;
begin
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 100 then
    raise exception 'Send a list of up to 100 listings' using errcode = 'check_violation';
  end if;
  insert into market_report_log as l (hour, n) values (hr, jsonb_array_length(items))
    on conflict (hour) do update set n = l.n + excluded.n returning l.n into used;
  if used > 20000 then raise exception 'Too many reports this hour' using errcode = 'check_violation'; end if;
  delete from market_listings where seen_at < public.now_ms() - 30::bigint * 86400000;  -- allow-destructive: reviewed cleanup
  room := 50000 - (select count(*) from market_listings);
  for it in select * from jsonb_array_elements(items) loop
    if room <= 0 and not exists (select 1 from market_listings where id = it->>'id') then
      continue; -- full: only listings we already have are updated
    end if;
    begin
      insert into market_listings as m (id, card_id, variant, grade, title, price, location, confident, status)
      values (it->>'id', it->>'card_id', it->>'variant', it->>'grade', left(it->>'title', 200), (it->>'price')::numeric,
              left(it->>'location', 80), coalesce((it->>'confident')::boolean, true), coalesce(it->>'status', 'active'))
      on conflict (id) do update set card_id = excluded.card_id, variant = excluded.variant, grade = excluded.grade,
        title = excluded.title, price = excluded.price, location = coalesce(excluded.location, m.location),
        confident = excluded.confident, status = excluded.status, seen_at = public.now_ms()
      returning (xmax = 0) into was_new;
      if was_new then room := room - 1; end if;
      saved := saved + 1;
    exception when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
      null; -- skip a bad row, keep the rest
    end;
  end loop;
  delete from market_report_log where hour < hr - 48;  -- allow-destructive: reviewed cleanup
  return saved;
end $$;
revoke execute on function public.report_listings(jsonb) from public;
grant execute on function public.report_listings(jsonb) to anon, authenticated;

-- ---------------------------------------------------------------- trading
-- Person-to-person trades. Nothing here reads or changes anyone's collection (holdings): a trade
-- list is its own table, and a shared collection is read through trader_collection(), which only
-- returns card facts (never cost, notes or dates) and only when its owner switched sharing on.

-- A trading profile: the name other people see. Readable by anyone signed in.
create table if not exists public.traders (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,20}$'),
  name text check (name is null or length(name) <= 40),
  area text check (area is null or length(area) <= 40),
  bio text check (bio is null or length(bio) <= 200),
  share_collection boolean not null default false,
  created_at bigint not null default public.now_ms(),
  updated_at bigint not null default public.now_ms()
);
alter table public.traders enable row level security;
drop policy if exists "anyone signed in can read" on public.traders;
create policy "anyone signed in can read" on public.traders for select to authenticated using (true);
drop policy if exists "own profile" on public.traders;
create policy "own profile" on public.traders for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "own profile edit" on public.traders;
create policy "own profile edit" on public.traders for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own profile delete" on public.traders;
create policy "own profile delete" on public.traders for delete to authenticated using (user_id = auth.uid());

-- Cards someone has for trade ('have') or is looking for ('want'). Picked from their collection
-- (holding_id says which copy) or straight from the card list.
create table if not exists public.trade_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('have', 'want')),
  card_id text not null check (card_id ~ '^tcg:[0-9]{1,12}$'),
  name text not null check (length(name) between 1 and 120),
  set_name text check (set_name is null or length(set_name) <= 80),
  number text check (number is null or length(number) <= 20),
  image text check (image is null or length(image) <= 300),
  variant text check (variant is null or length(variant) <= 40),
  grader text check (grader is null or length(grader) <= 12),
  grade text check (grade is null or length(grade) <= 12),
  condition text not null default 'NM' check (length(condition) <= 12),
  language text check (language is null or length(language) <= 8),
  quantity integer not null default 1 check (quantity between 1 and 999),
  holding_id uuid,
  note text check (note is null or length(note) <= 140),
  created_at bigint not null default public.now_ms()
);
create index if not exists trade_cards_user on public.trade_cards (user_id, kind);
create index if not exists trade_cards_card on public.trade_cards (card_id, kind);
create unique index if not exists trade_cards_holding on public.trade_cards (user_id, kind, holding_id) where holding_id is not null;
drop trigger if exists trade_cards_limit on public.trade_cards;
create trigger trade_cards_limit before insert on public.trade_cards
  for each row execute function public.limit_per_user('20000');
alter table public.trade_cards enable row level security;
drop policy if exists "anyone signed in can read" on public.trade_cards;
create policy "anyone signed in can read" on public.trade_cards for select to authenticated using (true);
drop policy if exists "own trade cards" on public.trade_cards;
create policy "own trade cards" on public.trade_cards for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.traders t where t.user_id = auth.uid()));
drop policy if exists "own trade cards edit" on public.trade_cards;
create policy "own trade cards edit" on public.trade_cards for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own trade cards delete" on public.trade_cards;
create policy "own trade cards delete" on public.trade_cards for delete to authenticated using (user_id = auth.uid());

-- Offers. `give` is what the sender gives, `get` what they ask for (lists of cards), `cash` is
-- dollars the sender adds (negative: dollars they ask for). A counter is a new offer the other way,
-- and marks the one it answers as 'countered'. Only the functions below write offers.
create table if not exists public.trade_offers (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  parent_id uuid references public.trade_offers (id) on delete set null,
  status text not null default 'open' check (status in ('open', 'accepted', 'declined', 'cancelled', 'countered')),
  give jsonb not null default '[]'::jsonb,
  get jsonb not null default '[]'::jsonb,
  cash numeric not null default 0 check (cash > -100000 and cash < 100000),
  message text check (message is null or length(message) <= 500),
  created_at bigint not null default public.now_ms(),
  updated_at bigint not null default public.now_ms(),
  check (from_user <> to_user)
);
create index if not exists trade_offers_to on public.trade_offers (to_user, updated_at desc);
create index if not exists trade_offers_from on public.trade_offers (from_user, updated_at desc);
alter table public.trade_offers enable row level security;
drop policy if exists "the two people in it" on public.trade_offers;
create policy "the two people in it" on public.trade_offers for select to authenticated
  using (from_user = auth.uid() or to_user = auth.uid());

-- A conversation under each offer, between the two people in it.
create table if not exists public.trade_messages (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.trade_offers (id) on delete cascade,
  from_user uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 1000),
  created_at bigint not null default public.now_ms()
);
create index if not exists trade_messages_offer on public.trade_messages (offer_id, created_at);
alter table public.trade_messages enable row level security;
drop policy if exists "the two people in it" on public.trade_messages;
create policy "the two people in it" on public.trade_messages for select to authenticated
  using (exists (select 1 from public.trade_offers o where o.id = offer_id and auth.uid() in (o.from_user, o.to_user)));
drop policy if exists "write in your own offers" on public.trade_messages;
create policy "write in your own offers" on public.trade_messages for insert to authenticated
  with check (from_user = auth.uid() and exists (select 1 from public.trade_offers o where o.id = offer_id and auth.uid() in (o.from_user, o.to_user)));

-- Limits on messages, so one account can't flood the free database or someone's inbox:
-- 100 messages an hour per person, and 1,000 messages under one offer. The send time is always
-- the server's, so a message can't be backdated (or slip past the hourly limit).
create index if not exists trade_messages_from on public.trade_messages (from_user, created_at);
create or replace function public.limit_trade_messages() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from trade_messages where from_user = new.from_user and created_at > public.now_ms() - 3600000) >= 100 then
    raise exception 'Too many messages this hour' using errcode = 'check_violation';
  end if;
  if (select count(*) from trade_messages where offer_id = new.offer_id) >= 1000 then
    raise exception 'This conversation is full' using errcode = 'check_violation';
  end if;
  new.created_at := public.now_ms();
  return new;
end $$;
drop trigger if exists trade_messages_limit on public.trade_messages;
create trigger trade_messages_limit before insert on public.trade_messages
  for each row execute function public.limit_trade_messages();

-- One card in an offer, cleaned: only these fields, with sane lengths.
create or replace function public.trade_item(it jsonb) returns jsonb
  language plpgsql immutable as $$
begin
  if jsonb_typeof(it) <> 'object' or coalesce(it->>'card_id', '') !~ '^tcg:[0-9]{1,12}$' or coalesce(btrim(it->>'name'), '') = '' then
    raise exception 'Each card needs a card and a name' using errcode = 'check_violation';
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'card_id', it->>'card_id', 'name', left(it->>'name', 120), 'set_name', left(it->>'set_name', 80),
    'number', left(it->>'number', 20), 'image', left(it->>'image', 300), 'variant', left(it->>'variant', 40),
    'grader', left(it->>'grader', 12), 'grade', left(it->>'grade', 12), 'condition', left(coalesce(it->>'condition', 'NM'), 12),
    'language', left(it->>'language', 8),
    'quantity', least(greatest(coalesce((it->>'quantity')::int, 1), 1), 999),
    'value', case when (it->>'value') ~ '^[0-9]+(\.[0-9]+)?$' then round((it->>'value')::numeric, 2) end));
end $$;

-- Send an offer (or a counter to an offer you received). Returns the new offer's id.
create or replace function public.make_offer(recipient uuid, give jsonb, get jsonb, cash numeric default 0,
                                             message text default null, counter_of uuid default null) returns uuid
  language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  parent public.trade_offers;
  new_id uuid;
  clean_give jsonb := '[]'::jsonb;
  clean_get jsonb := '[]'::jsonb;
  it jsonb;
begin
  if me is null then raise exception 'Sign in first' using errcode = 'insufficient_privilege'; end if;
  if not exists (select 1 from traders where user_id = me) then raise exception 'Set up your trading profile first' using errcode = 'check_violation'; end if;
  if recipient is null or recipient = me or not exists (select 1 from traders where user_id = recipient) then
    raise exception 'That trader isn''t available' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(coalesce(give, '[]')) <> 'array' or jsonb_typeof(coalesce(get, '[]')) <> 'array'
     or jsonb_array_length(coalesce(give, '[]')) > 40 or jsonb_array_length(coalesce(get, '[]')) > 40 then
    raise exception 'Up to 40 cards on each side' using errcode = 'check_violation';
  end if;
  for it in select * from jsonb_array_elements(coalesce(give, '[]')) loop clean_give := clean_give || jsonb_build_array(trade_item(it)); end loop;
  for it in select * from jsonb_array_elements(coalesce(get, '[]')) loop clean_get := clean_get || jsonb_build_array(trade_item(it)); end loop;
  cash := round(coalesce(cash, 0), 2);
  if jsonb_array_length(clean_give) = 0 and jsonb_array_length(clean_get) = 0 then
    raise exception 'Add at least one card' using errcode = 'check_violation';
  end if;
  if (select count(*) from trade_offers where from_user = me and created_at > public.now_ms() - 3600000) >= 60 then
    raise exception 'Too many offers this hour' using errcode = 'check_violation';
  end if;
  if counter_of is not null then
    select * into parent from trade_offers where id = counter_of for update;
    if parent.id is null or parent.status <> 'open' or parent.to_user <> me or parent.from_user <> recipient then
      raise exception 'That offer can''t be countered any more' using errcode = 'check_violation';
    end if;
    update trade_offers set status = 'countered', updated_at = public.now_ms() where id = counter_of;
  end if;
  insert into trade_offers (from_user, to_user, parent_id, give, get, cash, message)
    values (me, recipient, counter_of, clean_give, clean_get, cash, nullif(left(btrim(coalesce(message, '')), 500), ''))
    returning id into new_id;
  return new_id;
end $$;
revoke execute on function public.make_offer(uuid, jsonb, jsonb, numeric, text, uuid) from public;
grant execute on function public.make_offer(uuid, jsonb, jsonb, numeric, text, uuid) to authenticated;

-- Accept or decline an offer sent to you, or cancel one you sent. Returns the new status.
create or replace function public.respond_offer(offer uuid, action text) returns text
  language plpgsql security definer set search_path = public as $$
declare o public.trade_offers; result text;
begin
  select * into o from trade_offers where id = offer for update;
  if o.id is null or auth.uid() not in (o.from_user, o.to_user) then raise exception 'Offer not found' using errcode = 'check_violation'; end if;
  if o.status <> 'open' then raise exception 'This offer is already %', o.status using errcode = 'check_violation'; end if;
  result := case
    when action = 'accept' and auth.uid() = o.to_user then 'accepted'
    when action = 'decline' and auth.uid() = o.to_user then 'declined'
    when action = 'cancel' and auth.uid() = o.from_user then 'cancelled'
  end;
  if result is null then raise exception 'You can''t % this offer', action using errcode = 'check_violation'; end if;
  update trade_offers set status = result, updated_at = public.now_ms() where id = offer;
  return result;
end $$;
revoke execute on function public.respond_offer(uuid, text) from public;
grant execute on function public.respond_offer(uuid, text) to authenticated;

-- Someone's collection, for trading: card facts only, and only if they chose to share it.
create or replace function public.trader_collection(trader uuid) returns table (
  id uuid, card_id text, name text, set_name text, number text, image text, variant text,
  grader text, grade text, condition text, language text, quantity integer)
  language sql stable security definer set search_path = public as $$
  select h.id, h.card_id, h.name, h.set_name, h.number, h.image, h.variant, h.grader, h.grade, h.condition, h.language, h.quantity
  from holdings h join traders t on t.user_id = h.user_id
  where h.user_id = trader and t.share_collection and not h.deleted and auth.uid() is not null
  order by h.name
  limit 20000
$$;
revoke execute on function public.trader_collection(uuid) from public;
grant execute on function public.trader_collection(uuid) to authenticated;

-- ---------------------------------------------------------------- shared wishlist
-- Off unless the owner turns it on (settings.shareWishlist). Never shows target prices or alerts.
-- Someone else can mark a wish as handled; the owner can't see the marks, so a present stays a surprise.
create or replace function public.shares_wishlist(owner uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_data d join traders t on t.user_id = d.user_id
                  where d.user_id = owner and d.settings->>'shareWishlist' = 'true')
$$;
revoke execute on function public.shares_wishlist(uuid) from public, anon;
grant execute on function public.shares_wishlist(uuid) to authenticated;

create table if not exists public.wish_marks (
  owner uuid not null references auth.users (id) on delete cascade,
  card_key text not null check (length(card_key) <= 120),
  by_user uuid not null default auth.uid() references auth.users (id) on delete cascade,
  primary key (owner, card_key, by_user)
);
-- limit_per_user() counts `user_id`; here the person adding rows is `by_user`.
create or replace function public.limit_wish_marks() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from wish_marks where by_user = new.by_user) >= 2000 then
    raise exception 'Limit reached: 2000 marked wishes' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists wish_marks_limit on public.wish_marks;
create trigger wish_marks_limit before insert on public.wish_marks
  for each row execute function public.limit_wish_marks();
alter table public.wish_marks enable row level security;
drop policy if exists "own marks" on public.wish_marks;
create policy "own marks" on public.wish_marks for all to authenticated
  using (by_user = auth.uid())
  with check (by_user = auth.uid() and owner <> auth.uid() and public.shares_wishlist(owner));

create or replace function public.wishlists() returns table (user_id uuid, handle text, name text)
  language sql stable security definer set search_path = public as $$
  select t.user_id, t.handle, t.name from traders t
  where t.user_id <> auth.uid() and auth.uid() is not null and public.shares_wishlist(t.user_id)
  order by t.handle limit 100
$$;
revoke execute on function public.wishlists() from public, anon;
grant execute on function public.wishlists() to authenticated;

create or replace function public.wishlist_of(owner uuid) returns table (card_id text, variant text, handled boolean, mine boolean)
  language sql stable security definer set search_path = public as $$
  select left(w->>'cardId', 40), left(w->>'variant', 80),
         exists (select 1 from wish_marks m where m.owner = $1 and m.card_key = left(w->>'cardId', 40) || '|' || coalesce(left(w->>'variant', 80), '')),
         exists (select 1 from wish_marks m where m.owner = $1 and m.card_key = left(w->>'cardId', 40) || '|' || coalesce(left(w->>'variant', 80), '') and m.by_user = auth.uid())
  from user_data d, jsonb_array_elements(case when jsonb_typeof(d.watchlist) = 'array' then d.watchlist else '[]'::jsonb end) w
  where d.user_id = $1 and $1 <> auth.uid() and auth.uid() is not null and public.shares_wishlist($1)
    and w->>'cardId' is not null
  limit 500
$$;
revoke execute on function public.wishlist_of(uuid) from public, anon;
grant execute on function public.wishlist_of(uuid) to authenticated;

-- Who else already owns this card.
--
-- The point is the shop: you are holding a card, and you want to know whether the person you
-- collect with already has it before you buy it. Same contract as trader_collection() — only
-- people who turned sharing on, only for someone signed in — and it tells you strictly less than
-- that function already would, since anyone who can read their whole collection can see this too.
create or replace function public.who_owns(card text) returns table (
  user_id uuid, handle text, name text, quantity integer)
  language sql stable security definer set search_path = public as $$
  select h.user_id, t.handle, t.name, sum(h.quantity)::int
  from holdings h join traders t on t.user_id = h.user_id
  where h.card_id = card
    and t.share_collection
    and not h.deleted
    and h.user_id <> auth.uid()
    and auth.uid() is not null
  group by h.user_id, t.handle, t.name
  having sum(h.quantity) > 0
  order by t.handle
  limit 50
$$;
revoke execute on function public.who_owns(text) from public;
grant execute on function public.who_owns(text) to authenticated;

-- who_owns() for a whole scanned stack in one go. Same rules: sharers only, signed in only, never
-- yourself. At most 500 cards a call.
create or replace function public.who_owns_many(cards text[]) returns table (
  card_id text, user_id uuid, handle text, name text, quantity integer)
  language sql stable security definer set search_path = public as $$
  select h.card_id, h.user_id, t.handle, t.name, sum(h.quantity)::int
  from holdings h join traders t on t.user_id = h.user_id
  where h.card_id = any (cards[1:500])
    and t.share_collection
    and not h.deleted
    and h.user_id <> auth.uid()
    and auth.uid() is not null
  group by h.card_id, h.user_id, t.handle, t.name
  having sum(h.quantity) > 0
  order by h.card_id, t.handle
  limit 2000
$$;
revoke execute on function public.who_owns_many(text[]) from public, anon;
grant execute on function public.who_owns_many(text[]) to authenticated;

-- Traders worth a look: who has cards you want, and who wants cards you have (on trade lists).
create or replace function public.trade_matches() returns table (user_id uuid, they_have integer, they_want integer)
  language sql stable security definer set search_path = public as $$
  with mine as (select kind, card_id from trade_cards where user_id = auth.uid()),
  theirs as (select c.user_id, c.kind, c.card_id from trade_cards c where c.user_id <> auth.uid())
  select t.user_id,
         count(distinct t.card_id) filter (where t.kind = 'have' and exists (select 1 from mine m where m.kind = 'want' and m.card_id = t.card_id))::int,
         count(distinct t.card_id) filter (where t.kind = 'want' and exists (select 1 from mine m where m.kind = 'have' and m.card_id = t.card_id))::int
  from theirs t
  group by t.user_id
  having count(*) filter (where exists (select 1 from mine m where m.card_id = t.card_id and m.kind <> t.kind)) > 0
$$;
revoke execute on function public.trade_matches() from public;
grant execute on function public.trade_matches() to authenticated;

-- ---------------------------------------------------------------- giving a card
-- "Give this to them": the card moves only when the other person accepts, in one transaction, keeping
-- what it cost. The row stays as the line in both histories. Notes and binder stay behind.
create table if not exists public.gifts (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  holding_id uuid not null,
  card_id text not null,
  name text not null,
  set_name text,
  number text,
  variant text,
  grader text,
  grade text,
  quantity integer not null check (quantity between 1 and 999),
  status text not null default 'open' check (status in ('open', 'accepted', 'declined', 'cancelled')),
  created_at bigint not null default public.now_ms(),
  updated_at bigint not null default public.now_ms()
);
create index if not exists gifts_to on public.gifts (to_user, status);
create index if not exists gifts_from on public.gifts (from_user, status);
alter table public.gifts enable row level security;
-- Read your own; only the functions below write.
drop policy if exists "gifts of mine" on public.gifts;
create policy "gifts of mine" on public.gifts for select to authenticated using (auth.uid() in (from_user, to_user));
revoke insert, update, delete on public.gifts from anon, authenticated;

create or replace function public.give_card(holding uuid, recipient uuid, copies integer) returns uuid
  language plpgsql security definer set search_path = public as $$
declare h holdings; new_id uuid;
begin
  if auth.uid() is null or recipient = auth.uid() then raise exception 'Not allowed'; end if;
  if not exists (select 1 from traders t where t.user_id = recipient and t.share_collection) then raise exception 'They need to be sharing their collection'; end if;
  select * into h from holdings where id = holding and user_id = auth.uid() and not deleted for update;
  if not found then raise exception 'That card is not saved to your account yet'; end if;
  if copies < 1 or copies > h.quantity - coalesce((select sum(quantity) from gifts where holding_id = holding and status = 'open'), 0) then
    raise exception 'You don''t have that many to give';
  end if;
  if (select count(*) from gifts where from_user = auth.uid() and status = 'open') >= 200 then raise exception 'Limit reached: 200 gifts waiting'; end if;
  insert into gifts (from_user, to_user, holding_id, card_id, name, set_name, number, variant, grader, grade, quantity)
    values (auth.uid(), recipient, h.id, h.card_id, h.name, h.set_name, h.number, h.variant, h.grader, h.grade, copies)
    returning id into new_id;
  return new_id;
end $$;
revoke execute on function public.give_card(uuid, uuid, integer) from public, anon;
grant execute on function public.give_card(uuid, uuid, integer) to authenticated;

-- answer: 'accepted' or 'declined' (the person it's for), 'cancelled' (the giver).
create or replace function public.answer_gift(gift uuid, answer text) returns void
  language plpgsql security definer set search_path = public as $$
declare g gifts; h holdings;
begin
  select * into g from gifts where id = gift and status = 'open' for update;
  if not found or auth.uid() is null
     or not ((answer in ('accepted', 'declined') and auth.uid() = g.to_user) or (answer = 'cancelled' and auth.uid() = g.from_user)) then
    raise exception 'Not allowed';
  end if;
  if answer = 'accepted' then
    select * into h from holdings where id = g.holding_id and user_id = g.from_user and not deleted for update;
    if not found or h.quantity < g.quantity or h.card_id <> g.card_id then raise exception 'They no longer have that card'; end if;
    insert into holdings (id, user_id, card_id, name, set_name, number, image, variant, grader, grade, condition, quantity, cost,
                          acquired_at, created_at, updated_at, language, custom_value)
      -- The recipient's browser loads stored picture links as they are, so only our card-image hosts carry
      -- over; and the giver's own value only where there is no market price to override (Chinese cards).
      values (gen_random_uuid(), g.to_user, h.card_id, h.name, h.set_name, h.number,
              case when h.image like 'https://tcgplayer-cdn.tcgplayer.com/%' or h.image like 'https://assets.tcgdex.net/%' then h.image end,
              h.variant, h.grader, h.grade, h.condition,
              g.quantity, h.cost, to_char(now(), 'YYYY-MM-DD'), now_ms(), now_ms(), h.language,
              case when h.language = 'zh' then h.custom_value end);
    update holdings set
      quantity = case when h.quantity > g.quantity then h.quantity - g.quantity else h.quantity end,
      deleted = h.quantity <= g.quantity,
      updated_at = greatest(h.updated_at + 1, now_ms())
     where id = h.id;
  end if;
  update gifts set status = answer, updated_at = now_ms() where id = g.id;
end $$;
revoke execute on function public.answer_gift(uuid, text) from public, anon;
grant execute on function public.answer_gift(uuid, text) to authenticated;

-- ---------------------------------------------------------------- share links
-- A private link to your collection that anyone can open without an account
-- (…/comps/s/<code>). The code is 32 random characters, so links can't be guessed. What a
-- link shows: card facts and quantities, and (when you allow it) values and your trade list.
-- Never what you paid, your notes, dates you set or your email. Stopping a link or making a new
-- one ends the old link at once.
create table if not exists public.collection_shares (
  token text primary key check (token ~ '^[a-f0-9]{32}$'),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text check (title is null or length(title) <= 60),
  show_values boolean not null default true,
  show_trade boolean not null default true,
  hidden uuid[] not null default '{}' check (cardinality(hidden) <= 20000),
  revoked boolean not null default false,
  views bigint not null default 0,
  created_at bigint not null default public.now_ms(),
  updated_at bigint not null default public.now_ms()
);
-- Listed: shown in Collectors, where anyone can find the link. Off unless the owner turns it on.
alter table public.collection_shares add column if not exists listed boolean not null default false;
create unique index if not exists collection_shares_live on public.collection_shares (user_id) where not revoked;
alter table public.collection_shares enable row level security;
-- Owners see and change their own links (settings, hidden cards); nobody else reads this table.
drop policy if exists "own links" on public.collection_shares;
create policy "own links" on public.collection_shares for select to authenticated using (user_id = auth.uid());
drop policy if exists "own links edit" on public.collection_shares;
create policy "own links edit" on public.collection_shares for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Owners change only their link's settings. The code, owner, views and stopped state are set by
-- the functions below, so nobody can pick an easy-to-guess code or bring a stopped link back.
revoke insert, update, delete on public.collection_shares from anon, authenticated;
grant update (title, show_values, show_trade, hidden, listed, updated_at) on public.collection_shares to authenticated;

-- Your live link, made if there isn't one. Returns its code.
create or replace function public.share_collection() returns text
  language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = 'insufficient_privilege'; end if;
  select token into t from collection_shares where user_id = auth.uid() and not revoked;
  if t is null then
    t := replace(gen_random_uuid()::text, '-', '') ;
    insert into collection_shares (token, user_id) values (t, auth.uid());
  end if;
  return t;
end $$;
revoke execute on function public.share_collection() from public;
grant execute on function public.share_collection() to authenticated;

-- End your link (and, with renew, make a new one with the same settings). Returns the new code or null.
create or replace function public.stop_sharing(renew boolean default false) returns text
  language plpgsql security definer set search_path = public as $$
declare old collection_shares; t text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = 'insufficient_privilege'; end if;
  select * into old from collection_shares where user_id = auth.uid() and not revoked for update;
  update collection_shares set revoked = true, updated_at = public.now_ms() where user_id = auth.uid() and not revoked;
  if not renew then return null; end if;
  t := replace(gen_random_uuid()::text, '-', '');
  insert into collection_shares (token, user_id, title, show_values, show_trade, hidden, listed)
    values (t, auth.uid(), old.title, coalesce(old.show_values, true), coalesce(old.show_trade, true), coalesce(old.hidden, '{}'),
            coalesce(old.listed, false));
  return t;
end $$;
revoke execute on function public.stop_sharing(boolean) from public;
grant execute on function public.stop_sharing(boolean) to authenticated;

-- What a link shows at the top: who, how many cards, and what the owner allows. Null for a link
-- that doesn't exist or was stopped. Anyone can call it, signed in or not.
create or replace function public.shared_profile(code text) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare s collection_shares; t traders; n record;
begin
  select * into s from collection_shares where token = code and not revoked;
  if s.token is null then return null; end if;
  update collection_shares set views = views + 1 where token = code;
  select * into t from traders where user_id = s.user_id;
  select coalesce(sum(h.quantity), 0)::int as cards, count(*)::int as uniq,
         coalesce(sum(h.quantity) filter (where h.grader is not null), 0)::int as graded,
         max(h.updated_at) as changed
    into n from holdings h where h.user_id = s.user_id and not h.deleted and not (h.id = any (s.hidden));
  return jsonb_build_object(
    'title', s.title, 'name', t.name, 'handle', t.handle, 'area', t.area, 'trader', t.user_id is not null,
    'cards', n.cards, 'unique', n.uniq, 'graded', n.graded, 'updated_at', n.changed,
    'show_values', s.show_values, 'show_trade', s.show_trade and t.user_id is not null, 'since', s.created_at);
end $$;
revoke execute on function public.shared_profile(text) from public;
grant execute on function public.shared_profile(text) to anon, authenticated;

-- The cards behind a link: card facts only (your own value only when values are shown).
-- Read in pages with limit/offset; ordered by name.
create or replace function public.shared_cards(code text) returns table (
  id uuid, card_id text, name text, set_name text, number text, image text, variant text, grader text, grade text,
  condition text, language text, quantity integer, custom_value numeric, added_at bigint)
  language sql stable security definer set search_path = public as $$
  select h.id, h.card_id, h.name, h.set_name, h.number, h.image, h.variant, h.grader, h.grade, h.condition, h.language, h.quantity,
         case when s.show_values then h.custom_value end, h.created_at
  from collection_shares s join holdings h on h.user_id = s.user_id
  where s.token = code and not s.revoked and not h.deleted and not (h.id = any (s.hidden))
  order by h.name, h.id
$$;
revoke execute on function public.shared_cards(text) from public;
grant execute on function public.shared_cards(text) to anon, authenticated;

-- The owner's trade list (have and want), when they allow it.
create or replace function public.shared_trade(code text) returns table (
  kind text, card_id text, name text, set_name text, number text, image text, variant text, grader text, grade text,
  condition text, language text, quantity integer)
  language sql stable security definer set search_path = public as $$
  select c.kind, c.card_id, c.name, c.set_name, c.number, c.image, c.variant, c.grader, c.grade, c.condition, c.language, c.quantity
  from collection_shares s join trade_cards c on c.user_id = s.user_id
  where s.token = code and not s.revoked and s.show_trade
  order by c.kind, c.name, c.id
$$;
revoke execute on function public.shared_trade(text) from public;
grant execute on function public.shared_trade(text) to anon, authenticated;

-- Collectors: everyone who listed their link, newest activity first, with a few of their cards
-- to look at. Search matches the page name, name, @handle or area. Only what the link itself
-- shows: a listed link with no name, or no cards, doesn't appear.
--
-- Signed-in callers only. Listing yourself means other collectors can find you, not that your card
-- count is on the open web; someone who was given a share link still opens it signed out, through
-- shared_profile / shared_cards, which stay open to anon.
drop function if exists public.find_collectors(text, integer, integer);
create or replace function public.find_collectors(q text default '', lim integer default 30, off integer default 0) returns table (
  token text, title text, name text, handle text, area text, trader boolean,
  cards integer, uniq integer, graded integer, preview text[], updated_at bigint)
  language sql stable security definer set search_path = public as $$
  with s as (
    select s.*, t.name as t_name, t.handle as t_handle, t.area as t_area, t.user_id is not null as is_trader
    from collection_shares s left join traders t on t.user_id = s.user_id
    where s.listed and not s.revoked
      and coalesce(nullif(btrim(s.title), ''), nullif(btrim(t.name), ''), t.handle) is not null
      and (coalesce(btrim(q), '') = '' or concat_ws(' ', s.title, t.name, t.handle, t.area) ilike
           '%' || replace(replace(replace(left(btrim(q), 60), '\', '\\'), '%', '\%'), '_', '\_') || '%')
  )
  select s.token, s.title, s.t_name, s.t_handle, s.t_area, s.is_trader, n.cards, n.uniq, n.graded, p.preview, n.changed
  from s
  cross join lateral (
    select coalesce(sum(h.quantity), 0)::int as cards, count(*)::int as uniq,
           coalesce(sum(h.quantity) filter (where h.grader is not null), 0)::int as graded, max(h.updated_at) as changed
    from holdings h where h.user_id = s.user_id and not h.deleted and not (h.id = any (s.hidden))
  ) n
  cross join lateral (
    select coalesce(array_agg(x.image), '{}') as preview from (
      select h.image from holdings h
      where h.user_id = s.user_id and not h.deleted and not (h.id = any (s.hidden)) and coalesce(h.image, '') <> ''
      order by (h.grader is not null) desc, coalesce(h.custom_value, 0) desc, h.created_at desc, h.id
      limit 4
    ) x
  ) p
  where n.cards > 0
  order by n.changed desc nulls last, s.token
  limit least(greatest(coalesce(lim, 30), 1), 100) offset greatest(coalesce(off, 0), 0)
$$;
revoke execute on function public.find_collectors(text, integer, integer) from public, anon;
grant execute on function public.find_collectors(text, integer, integer) to authenticated;

-- ---------------------------------------------------------------- removed features
-- Drop alerts were taken out; running this file again clears what they stored.
drop table if exists public.drop_events, public.drop_status, public.push_devices, public.watch_items, public.monitor_state;  -- allow-destructive: reviewed cleanup

-- Lets the price-refresh job show the project is in use (free projects pause after a week idle).
create or replace function public.keepalive() returns bigint language sql stable as $$ select public.now_ms() $$;
grant execute on function public.keepalive() to anon, authenticated;

-- ---------------------------------------------------------------- price alerts (docs/design/wishlist.md)
-- After each price refresh, a job tells people (through their own ntfy topic) when a watched card
-- gets to or under its target. It sees only what these two functions return: topics and card lines,
-- never user ids or whole user_data rows. "Already alerted" lives here, never in user_data (which
-- syncs newest-wins and must only be written by its owner).
create table if not exists public.price_alert_state (
  user_id uuid not null references auth.users (id) on delete cascade,
  card_key text not null,          -- "tcg:123|holofoil"
  alerted boolean not null default false,
  updated_at bigint not null default public.now_ms(),
  primary key (user_id, card_key)
);
alter table public.price_alert_state enable row level security;
-- No policies: nobody signed in or anonymous can read or write it.
revoke all on public.price_alert_state from anon, authenticated;

-- A JSON number as numeric, else null. Watchlists are user-written: a bad value must never raise
-- (that would stop alerts for everyone), so nothing here casts text.
create or replace function public.json_number(v jsonb) returns numeric language sql immutable set search_path = public as $$
  select case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric end $$;

-- p_prices: { "tcg:123|holofoil": 12.5, ... } (raw Near Mint market prices from this refresh).
-- Returns the cards that are now at or under target and weren't alerted yet, per valid topic,
-- for people with alerts on. Cards back above their target are re-armed.
create or replace function public.due_price_alerts(p_prices jsonb)
  returns table (topic text, card_key text, price numeric, target numeric)
  language plpgsql security definer set search_path = public as $$
begin
  -- Re-arm cards whose price is back above target (or no longer watched with an alert).
  update price_alert_state s set alerted = false, updated_at = now_ms()
   where s.alerted and not exists (
     select 1 from user_data d, jsonb_array_elements(case when jsonb_typeof(d.watchlist) = 'array' then d.watchlist else '[]'::jsonb end) w
      where d.user_id = s.user_id
        and (w->>'cardId') || '|' || coalesce(w->>'variant', '') = s.card_key
        and w->'alert' = 'true'::jsonb
        and jsonb_typeof(p_prices -> s.card_key) = 'number'
        and (p_prices ->> s.card_key)::numeric <= public.json_number(w->'target'));
  return query
    select d.settings->>'alertTopic', k.card_key, (p_prices ->> k.card_key)::numeric, public.json_number(w->'target')
      from user_data d
      cross join lateral jsonb_array_elements(case when jsonb_typeof(d.watchlist) = 'array' then d.watchlist else '[]'::jsonb end) w
      cross join lateral (select (w->>'cardId') || '|' || coalesce(w->>'variant', '') as card_key) k
     where (d.settings->>'alerts') is distinct from 'false'
       and coalesce(d.settings->>'alertTopic', '') ~ '^[A-Za-z0-9_-]{8,64}$'
       and w->'alert' = 'true'::jsonb
       and public.json_number(w->'target') is not null
       and jsonb_typeof(p_prices -> k.card_key) = 'number'
       and (p_prices ->> k.card_key)::numeric <= public.json_number(w->'target')
       and not exists (select 1 from price_alert_state s where s.user_id = d.user_id and s.card_key = k.card_key and s.alerted);
end $$;

-- After a message to p_topic was sent: those cards won't alert again until they go back above target.
create or replace function public.mark_price_alerts(p_topic text, p_keys text[])
  returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if p_topic !~ '^[A-Za-z0-9_-]{8,64}$' then return 0; end if;
  insert into price_alert_state (user_id, card_key, alerted)
    select d.user_id, k, true from user_data d, unnest(p_keys) k
     where d.settings->>'alertTopic' = p_topic
  on conflict (user_id, card_key) do update set alerted = true, updated_at = now_ms();
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.due_price_alerts(jsonb) from public, anon, authenticated;
revoke all on function public.mark_price_alerts(text, text[]) from public, anon, authenticated;
grant execute on function public.due_price_alerts(jsonb) to service_role;
grant execute on function public.mark_price_alerts(text, text[]) to service_role;
