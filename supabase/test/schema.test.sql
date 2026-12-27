-- Behaviour tests for schema.sql. Each block raises an error on failure.
\set ON_ERROR_STOP on
create function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

-- Person A saves two cards; person B can't see them.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.upsert_holdings('[
  {"id":"11111111-1111-1111-1111-111111111111","card_id":"tcg:1","name":"Charizard","quantity":2,"updated_at":1000},
  {"id":"22222222-2222-2222-2222-222222222222","card_id":"tcg:2","name":"Pikachu","updated_at":1000}
]'::jsonb);
do $$ begin if (select count(*) from public.holdings) <> 2 then raise exception 'A should see 2 cards'; end if; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin if (select count(*) from public.holdings) <> 0 then raise exception 'B must not see A''s cards'; end if; end $$;
-- B can't overwrite A's card through the save function either.
do $$ begin
  begin
    perform public.upsert_holdings('[{"id":"11111111-1111-1111-1111-111111111111","card_id":"tcg:9","name":"Hacked","updated_at":9999}]'::jsonb);
  exception when others then null; end;
end $$;
reset role;
do $$ begin if (select name from public.holdings where id = '11111111-1111-1111-1111-111111111111') <> 'Charizard' then raise exception 'B changed A''s card'; end if; end $$;

-- Newest change wins; an older edit from another device is ignored; deletions travel.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.upsert_holdings('[{"id":"11111111-1111-1111-1111-111111111111","card_id":"tcg:1","name":"Charizard","quantity":5,"updated_at":2000}]'::jsonb);
select public.upsert_holdings('[{"id":"11111111-1111-1111-1111-111111111111","card_id":"tcg:1","name":"Charizard","quantity":1,"updated_at":1500}]'::jsonb);
do $$ begin if (select quantity from public.holdings where id = '11111111-1111-1111-1111-111111111111') <> 5 then raise exception 'older edit should lose'; end if; end $$;
select public.upsert_holdings('[{"id":"22222222-2222-2222-2222-222222222222","card_id":"tcg:2","name":"Pikachu","updated_at":2000,"deleted":true}]'::jsonb);
do $$ begin if not (select deleted from public.holdings where id = '22222222-2222-2222-2222-222222222222') then raise exception 'deletion should apply'; end if; end $$;
-- Chinese cards: language and your own value are saved, and an older app (which doesn't send
-- them) can't erase them; a newer save can clear them.
select public.upsert_holdings('[{"id":"33333333-3333-3333-3333-333333333333","card_id":"tcg:3","name":"Pikachu","updated_at":3000,"language":"zh","custom_value":12.5}]'::jsonb);
do $$ begin if (select language from public.holdings where id = '33333333-3333-3333-3333-333333333333') is distinct from 'zh' then raise exception 'language not saved'; end if; end $$;
select public.upsert_holdings('[{"id":"33333333-3333-3333-3333-333333333333","card_id":"tcg:3","name":"Pikachu","quantity":2,"updated_at":3100}]'::jsonb);
do $$ begin
  if (select quantity from public.holdings where id = '33333333-3333-3333-3333-333333333333') <> 2 then raise exception 'older app edit should apply'; end if;
  if (select language from public.holdings where id = '33333333-3333-3333-3333-333333333333') is distinct from 'zh' then raise exception 'older app erased language'; end if;
  if (select custom_value from public.holdings where id = '33333333-3333-3333-3333-333333333333') is distinct from 12.5 then raise exception 'older app erased value'; end if;
end $$;
select public.upsert_holdings('[{"id":"33333333-3333-3333-3333-333333333333","card_id":"tcg:3","name":"Pikachu","updated_at":3200,"language":null,"custom_value":null}]'::jsonb);
do $$ begin if (select language from public.holdings where id = '33333333-3333-3333-3333-333333333333') is not null then raise exception 'language should clear'; end if; end $$;
-- Server change times move forward so devices can ask for "what changed since…".
do $$ begin if (select min(synced_at) from public.holdings) <= 0 then raise exception 'synced_at not set'; end if; end $$;

-- Watchlist + settings row.
insert into public.user_data (watchlist, settings) values ('[{"cardId":"tcg:1"}]', '{"gradingFee":20}');
do $$ begin if (select settings->>'gradingFee' from public.user_data) <> '20' then raise exception 'user_data'; end if; end $$;

-- Drop alerts were removed: their tables are gone.
reset role;
do $$ begin
  if to_regclass('public.watch_items') is not null or to_regclass('public.monitor_state') is not null then raise exception 'drop tables should be removed'; end if;
end $$;

-- The per-person cap still applies (shown on a small temporary table).
create table public.cap_test (user_id uuid, n int);
create trigger cap_test_limit before insert on public.cap_test for each row execute function public.limit_per_user('2');
insert into public.cap_test values ('00000000-0000-0000-0000-00000000000a', 1), ('00000000-0000-0000-0000-00000000000a', 2);
do $$ begin
  begin insert into public.cap_test values ('00000000-0000-0000-0000-00000000000a', 3); raise exception 'limit not enforced';
  exception when check_violation then null; end;
end $$;
drop table public.cap_test;

-- Marketplace listings: anyone can report and read them; junk rows are skipped; nobody writes the table directly.
set role anon;
select public.report_listings('[
  {"id":"fb:1234567890","card_id":"tcg:517045","variant":"holofoil","title":"Charizard ex SIR 151","price":180,"location":"Austin, TX"},
  {"id":"https://evil.example","card_id":"tcg:1","title":"bad link","price":5},
  {"id":"fb:22222222","card_id":"tcg:1","title":"no price"},
  {"id":"fb:33333333","card_id":"tcg:1","title":"silly price","price":"abc"}
]'::jsonb);
do $$ begin if (select count(*) from public.market_listings) <> 1 then raise exception 'only the good listing should be saved'; end if; end $$;
select public.report_listings('[{"id":"fb:1234567890","card_id":"tcg:517045","title":"Charizard ex SIR 151","price":150,"status":"pending"}]'::jsonb);
do $$ begin
  if (select price from public.market_listings where id = 'fb:1234567890') <> 150 then raise exception 'price update'; end if;
  if (select location from public.market_listings where id = 'fb:1234567890') <> 'Austin, TX' then raise exception 'location kept'; end if;
  if (select status from public.market_listings where id = 'fb:1234567890') <> 'pending' then raise exception 'status update'; end if;
end $$;
do $$ begin
  begin insert into public.market_listings (id, card_id, title, price) values ('fb:99999999', 'tcg:1', 'direct', 1); raise exception 'direct writes must fail';
  exception when insufficient_privilege then null; end;
end $$;
do $$ begin if (select count(*) from public.market_report_log) <> 0 then raise exception 'report log must be private'; end if; end $$;
reset role;

-- Signed-out visitors see nothing.
set role anon;
do $$ begin
  begin perform count(*) from public.holdings; exception when insufficient_privilege then return; end;
  if (select count(*) from public.holdings) <> 0 then raise exception 'anon sees holdings'; end if;
end $$;
select public.keepalive() > 0 as keepalive_ok;
reset role;

-- ---------------------------------------------------------------- trading
-- Without a profile you can't list cards or make offers.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  begin
    insert into public.trade_cards (kind, card_id, name) values ('have', 'tcg:1', 'Charizard');
    raise exception 'listed a card without a profile';
  exception when insufficient_privilege or check_violation then null; end;
end $$;
insert into public.traders (handle, name, area) values ('ash_k', 'Ash', 'Springfield');
insert into public.trade_cards (kind, card_id, name, holding_id) values ('have', 'tcg:1', 'Charizard', '11111111-1111-1111-1111-111111111111');
insert into public.trade_cards (kind, card_id, name) values ('want', 'tcg:50', 'Umbreon VMAX');
-- The same copy from the collection can't be listed twice.
do $$ begin
  begin
    insert into public.trade_cards (kind, card_id, name, holding_id) values ('have', 'tcg:1', 'Charizard', '11111111-1111-1111-1111-111111111111');
    raise exception 'listed the same copy twice';
  exception when unique_violation then null; end;
end $$;
-- Handles: lowercase letters, numbers and _ only, and unique.
do $$ begin
  begin update public.traders set handle = 'Bad Name!' where user_id = auth.uid(); raise exception 'bad handle saved'; exception when check_violation then null; end;
end $$;
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  begin insert into public.traders (handle) values ('ash_k'); raise exception 'duplicate handle'; exception when unique_violation then null; end;
end $$;
insert into public.traders (handle, name) values ('misty', 'Misty');
insert into public.trade_cards (kind, card_id, name) values ('have', 'tcg:50', 'Umbreon VMAX'), ('want', 'tcg:1', 'Charizard');
-- B sees A's profile and trade list, but can't change them.
do $$ begin
  if (select count(*) from public.traders) <> 2 then raise exception 'profiles not visible'; end if;
  if (select count(*) from public.trade_cards where user_id = '00000000-0000-0000-0000-00000000000a') <> 2 then raise exception 'trade list not visible'; end if;
end $$;
update public.trade_cards set name = 'Hacked' where user_id = '00000000-0000-0000-0000-00000000000a';
delete from public.trade_cards where user_id = '00000000-0000-0000-0000-00000000000a';
update public.traders set name = 'Hacked' where user_id = '00000000-0000-0000-0000-00000000000a';
reset role;
do $$ begin
  if (select count(*) from public.trade_cards where user_id = '00000000-0000-0000-0000-00000000000a' and name <> 'Hacked') <> 2 then raise exception 'B changed A''s trade list'; end if;
  if (select name from public.traders where handle = 'ash_k') <> 'Ash' then raise exception 'B changed A''s profile'; end if;
end $$;

-- A's collection is private until A shares it, and sharing shows card facts only.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin if (select count(*) from public.trader_collection('00000000-0000-0000-0000-00000000000a')) <> 0 then raise exception 'collection visible without sharing'; end if; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.traders set share_collection = true where user_id = auth.uid();
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  if (select count(*) from public.trader_collection('00000000-0000-0000-0000-00000000000a')) <> 2 then raise exception 'shared collection should show A''s 2 live cards'; end if;
  if exists (select 1 from public.trader_collection('00000000-0000-0000-0000-00000000000a') where name = 'Pikachu' and card_id = 'tcg:2') then raise exception 'deleted card shown'; end if;
  if (select count(*) from public.holdings) <> 0 then raise exception 'sharing opened up the holdings table'; end if;
end $$;
-- who_owns: in a shop, whether the person you collect with already has this card.
-- It must say nothing that trader_collection() wouldn't, and nothing at all about a non-sharer.
do $$ declare r record; begin
  select * into r from public.who_owns('tcg:1');
  if r.user_id <> '00000000-0000-0000-0000-00000000000a' then raise exception 'A shares and holds tcg:1, so A should be named'; end if;
  if r.quantity <> 5 then raise exception 'should add up A''s copies, got %', r.quantity; end if;
  if r.handle <> 'ash_k' then raise exception 'should carry the handle to link to, got %', r.handle; end if;
  -- tcg:2 is A's deleted card: a card someone got rid of is not a card they own.
  if exists (select 1 from public.who_owns('tcg:2')) then raise exception 'deleted card counted as owned'; end if;
  -- You are not news to yourself.
  if exists (select 1 from public.who_owns('tcg:1') where user_id = auth.uid()) then raise exception 'listed the asker'; end if;
  -- The batch form says the same thing, per card.
  select * into r from public.who_owns_many(array['tcg:1', 'tcg:2', 'tcg:999']);
  if r.card_id <> 'tcg:1' or r.quantity <> 5 or r.handle <> 'ash_k' then raise exception 'who_owns_many wrong: %', row_to_json(r); end if;
  if (select count(*) from public.who_owns_many(array['tcg:1', 'tcg:2'])) <> 1 then raise exception 'who_owns_many counted a deleted card'; end if;
end $$;
reset role;
-- With sharing off again, A disappears from it entirely.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.traders set share_collection = false where user_id = auth.uid();
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  if exists (select 1 from public.who_owns('tcg:1')) then raise exception 'who_owns leaked a collection that is not shared'; end if;
  if exists (select 1 from public.who_owns_many(array['tcg:1'])) then raise exception 'who_owns_many leaked a collection that is not shared'; end if;
end $$;
reset role;
-- Signed out, it says nothing to anyone.
set role anon;
do $$ begin
  begin
    if exists (select 1 from public.who_owns('tcg:1')) then raise exception 'who_owns answered a signed-out caller'; end if;
  exception when insufficient_privilege then null; end;
  begin
    if exists (select 1 from public.who_owns_many(array['tcg:1'])) then raise exception 'who_owns_many answered a signed-out caller'; end if;
  exception when insufficient_privilege then null; end;
end $$;
reset role;
-- Put sharing back for the tests that follow.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.traders set share_collection = true where user_id = auth.uid();
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

-- Shared wishlist: off until the owner turns it on; marks are invisible to the owner.
insert into public.user_data (user_id, watchlist, settings, updated_at)
  values ('00000000-0000-0000-0000-00000000000a', '[{"cardId":"tcg:1","variant":"holofoil","target":5}]', '{}', 1)
  on conflict (user_id) do update set watchlist = excluded.watchlist, settings = excluded.settings;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  if exists (select 1 from public.wishlist_of('00000000-0000-0000-0000-00000000000a')) then raise exception 'wishlist shown without opt-in'; end if;
  begin
    insert into public.wish_marks (owner, card_key) values ('00000000-0000-0000-0000-00000000000a', 'tcg:1|holofoil');
    raise exception 'marked a list that is not shared';
  exception when insufficient_privilege or check_violation then null; end;
end $$;
reset role;
update public.user_data set settings = '{"shareWishlist": true}' where user_id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.wish_marks (owner, card_key) values ('00000000-0000-0000-0000-00000000000a', 'tcg:1|holofoil');
do $$ declare r record; begin
  select * into r from public.wishlist_of('00000000-0000-0000-0000-00000000000a');
  if r.card_id <> 'tcg:1' or not r.handled or not r.mine then raise exception 'wishlist wrong: %', row_to_json(r); end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  if exists (select 1 from public.wish_marks) then raise exception 'the owner saw the marks'; end if;
  if exists (select 1 from public.wishlist_of('00000000-0000-0000-0000-00000000000a')) then raise exception 'owner read own handled marks through wishlist_of'; end if;
end $$;
reset role;
delete from public.wish_marks;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.wish_marks (owner, card_key) select '00000000-0000-0000-0000-00000000000a', 'k' || g from generate_series(1, 2000) g;
do $$ begin
  begin
    insert into public.wish_marks (owner, card_key) values ('00000000-0000-0000-0000-00000000000a', 'one-too-many');
    raise exception 'no limit on marked wishes';
  exception when check_violation then null; end;
end $$;
reset role;
delete from public.wish_marks;
update public.user_data set watchlist = '[]', settings = '{"gradingFee":20}' where user_id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

-- Matches: B has what A wants, and wants what A has.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare m record; begin
  select * into m from public.trade_matches();
  if m.user_id <> '00000000-0000-0000-0000-00000000000b' or m.they_have <> 1 or m.they_want <> 1 then raise exception 'match wrong: %', row_to_json(m); end if;
end $$;

-- Giving a card: nothing moves until the other person accepts.
reset role;
update public.traders set share_collection = true where user_id = '00000000-0000-0000-0000-00000000000b';
insert into public.holdings (id, user_id, card_id, name, quantity, cost, notes, image, custom_value, created_at, updated_at)
  values ('77777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-00000000000a', 'tcg:77', 'Gift', 3, 4, 'private', 'https://tracker.example/x.png', 99999, 1, 1);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.give_card('77777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-00000000000b', 2);
do $$ declare g uuid; begin
  select id into g from public.gifts;
  begin perform public.answer_gift(g, 'accepted'); raise exception 'the giver accepted their own gift';
  exception when others then if sqlerrm <> 'Not allowed' then raise; end if; end;
  begin perform public.give_card('77777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-00000000000b', 2); raise exception 'promised more than they have';
  exception when others then if sqlerrm not like 'You don%' then raise; end if; end;
  begin insert into public.gifts (from_user, to_user, holding_id, card_id, name, quantity) values (auth.uid(), auth.uid(), gen_random_uuid(), 'x', 'x', 1); raise exception 'wrote a gift directly';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.answer_gift((select id from public.gifts), 'accepted');
reset role;
do $$ declare r record; begin
  if (select quantity from public.holdings where id = '77777777-7777-7777-7777-777777777777') <> 1 then raise exception 'giver should keep one'; end if;
  select * into r from public.holdings where user_id = '00000000-0000-0000-0000-00000000000b' and card_id = 'tcg:77';
  if r.image is not null or r.custom_value is not null then raise exception 'the giver''s picture link or value carried over: %', row_to_json(r); end if;
  if r.quantity <> 2 or r.cost <> 4 or r.notes is not null then raise exception 'gift copied wrong: %', row_to_json(r); end if;
end $$;
delete from public.holdings where card_id = 'tcg:77';
delete from public.gifts;
update public.traders set share_collection = false where user_id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

-- A offers Charizard + $10 for B's Umbreon. Cards are cleaned (extra fields dropped).
do $$ declare new_id uuid; o record; begin
  new_id := public.make_offer('00000000-0000-0000-0000-00000000000b',
    '[{"card_id":"tcg:1","name":"Charizard","quantity":1,"value":120.5,"secret":"x"}]'::jsonb,
    '[{"card_id":"tcg:50","name":"Umbreon VMAX","value":"130"}]'::jsonb, 10, '  Hi! ');
  select * into o from public.trade_offers where trade_offers.id = new_id;
  if o.status <> 'open' or o.cash <> 10 or o.message <> 'Hi!' then raise exception 'offer saved wrong'; end if;
  if o.give->0 ? 'secret' or (o.give->0->>'value')::numeric <> 120.5 or (o.get->0->>'value')::numeric <> 130 then raise exception 'cards not cleaned: %', o.give; end if;
  perform set_config('test.offer1', new_id::text, false);
end $$;
-- Bad offers are refused: to yourself, empty, a broken card.
do $$ begin
  begin perform public.make_offer('00000000-0000-0000-0000-00000000000a', '[{"card_id":"tcg:1","name":"x"}]'::jsonb, '[]'::jsonb); raise exception 'offer to self'; exception when check_violation then null; end;
  begin perform public.make_offer('00000000-0000-0000-0000-00000000000b', '[]'::jsonb, '[]'::jsonb, 5); raise exception 'empty offer'; exception when check_violation then null; end;
  begin perform public.make_offer('00000000-0000-0000-0000-00000000000b', '[{"card_id":"nope","name":"x"}]'::jsonb, '[]'::jsonb); raise exception 'bad card'; exception when check_violation then null; end;
  begin perform public.make_offer('00000000-0000-0000-0000-00000000000c', '[{"card_id":"tcg:1","name":"x"}]'::jsonb, '[]'::jsonb); raise exception 'offer to someone without a profile'; exception when check_violation then null; end;
end $$;
-- A can't accept their own offer, and can't write offers directly.
do $$ begin
  begin perform public.respond_offer(current_setting('test.offer1')::uuid, 'accept'); raise exception 'sender accepted'; exception when check_violation then null; end;
  begin insert into public.trade_offers (from_user, to_user) values (auth.uid(), '00000000-0000-0000-0000-00000000000b'); raise exception 'direct insert'; exception when insufficient_privilege then null; end;
end $$;
insert into public.trade_messages (offer_id, body) values (current_setting('test.offer1')::uuid, 'Can meet Saturday');
reset role;

-- C (no part in it) sees nothing of the offer or its messages.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  if (select count(*) from public.trade_offers) <> 0 or (select count(*) from public.trade_messages) <> 0 then raise exception 'outsider sees the offer'; end if;
  begin perform public.respond_offer(current_setting('test.offer1')::uuid, 'decline'); raise exception 'outsider declined'; exception when check_violation then null; end;
  begin insert into public.trade_messages (offer_id, body) values (current_setting('test.offer1')::uuid, 'spam'); raise exception 'outsider wrote'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- B counters: asks for $25 instead. The first offer becomes 'countered'; A then accepts the counter.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ declare c uuid; begin
  if (select count(*) from public.trade_messages) <> 1 then raise exception 'B should see the message'; end if;
  c := public.make_offer('00000000-0000-0000-0000-00000000000a', '[{"card_id":"tcg:50","name":"Umbreon VMAX"}]'::jsonb,
                         '[{"card_id":"tcg:1","name":"Charizard"}]'::jsonb, -25, null, current_setting('test.offer1')::uuid);
  perform set_config('test.offer2', c::text, false);
  if (select status from public.trade_offers where id = current_setting('test.offer1')::uuid) <> 'countered' then raise exception 'first offer not countered'; end if;
  begin perform public.respond_offer(current_setting('test.offer1')::uuid, 'accept'); raise exception 'accepted a countered offer'; exception when check_violation then null; end;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  if public.respond_offer(current_setting('test.offer2')::uuid, 'accept') <> 'accepted' then raise exception 'accept failed'; end if;
  begin perform public.respond_offer(current_setting('test.offer2')::uuid, 'decline'); raise exception 'changed an accepted offer'; exception when check_violation then null; end;
end $$;
reset role;
-- Trading never touched the collection.
do $$ begin
  if (select count(*) from public.holdings) <> 3 or (select name from public.holdings where id = '11111111-1111-1111-1111-111111111111') <> 'Charizard' then raise exception 'trading changed holdings'; end if;
end $$;
-- Nobody signed out can see trading data.
set role anon;
do $$ begin
  begin
    if (select count(*) from public.traders) + (select count(*) from public.trade_cards) + (select count(*) from public.trade_offers) <> 0 then raise exception 'anon sees trading'; end if;
  exception when insufficient_privilege then null; end;
end $$;
reset role;


-- ---------------------------------------------------------------- share links
-- A makes a link; asking again gives the same link.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare t text; begin
  t := public.share_collection();
  if t !~ '^[a-f0-9]{32}$' then raise exception 'bad code %', t; end if;
  if public.share_collection() <> t then raise exception 'second call made another link'; end if;
  perform set_config('test.share1', t, false);
end $$;
-- A hides one card and gives their own value to another.
update public.collection_shares set hidden = array['33333333-3333-3333-3333-333333333333'::uuid] where user_id = auth.uid();
reset role;

-- Signed out: the link shows A's cards (facts only), not the hidden one, not deleted ones.
set role anon;
do $$ declare p jsonb; n int; begin
  p := public.shared_profile(current_setting('test.share1'));
  if p is null or p->>'handle' <> 'ash_k' or (p->>'trader')::boolean is not true then raise exception 'profile wrong: %', p; end if;
  if (p->>'cards')::int <> 5 or (p->>'unique')::int <> 1 then raise exception 'counts wrong: %', p; end if;
  select count(*) into n from public.shared_cards(current_setting('test.share1'));
  if n <> 1 then raise exception 'expected 1 visible card, got %', n; end if;
  if exists (select 1 from public.shared_cards(current_setting('test.share1')) where name = 'Pikachu') then raise exception 'hidden or deleted card shown'; end if;
  if (select count(*) from public.shared_trade(current_setting('test.share1'))) <> 2 then raise exception 'trade list not shown'; end if;
  -- No way to read the links table itself, or anyone's holdings.
  begin
    if (select count(*) from public.collection_shares) <> 0 then raise exception 'anon reads links'; end if;
  exception when insufficient_privilege then null; end;
  -- A made-up code shows nothing.
  if public.shared_profile('0123456789abcdef0123456789abcdef') is not null then raise exception 'made-up code worked'; end if;
  if (select count(*) from public.shared_cards('0123456789abcdef0123456789abcdef')) <> 0 then raise exception 'made-up code shows cards'; end if;
end $$;
reset role;
-- The function never returns cost or notes (they aren't columns of its result).
do $$ begin
  if exists (select 1 from information_schema.routines r join information_schema.parameters p on p.specific_name = r.specific_name
             where r.routine_name = 'shared_cards' and p.parameter_name in ('cost', 'notes', 'acquired_at', 'user_id')) then
    raise exception 'shared_cards exposes private fields';
  end if;
end $$;

-- B can't see or change A's link settings.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update public.collection_shares set show_values = false where user_id = '00000000-0000-0000-0000-00000000000a';
do $$ begin if (select count(*) from public.collection_shares) <> 0 then raise exception 'B sees A''s link'; end if; end $$;
reset role;
do $$ begin if not (select show_values from public.collection_shares where token = current_setting('test.share1')) then raise exception 'B changed A''s link'; end if; end $$;

-- Values and trade list off: own values hidden, trade list empty.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.collection_shares set show_values = false, show_trade = false, hidden = '{}' where user_id = auth.uid();
reset role;
set role anon;
do $$ begin
  if exists (select 1 from public.shared_cards(current_setting('test.share1')) where custom_value is not null) then raise exception 'own value shown with values off'; end if;
  if (select count(*) from public.shared_trade(current_setting('test.share1'))) <> 0 then raise exception 'trade list shown when off'; end if;
  if (select count(*) from public.shared_cards(current_setting('test.share1'))) <> 2 then raise exception 'unhidden card should show'; end if;
end $$;
reset role;

-- Collectors: signed out, the directory is not readable at all.
set role anon;
do $$ begin
  begin
    perform public.find_collectors();
    raise exception 'anon can list collectors';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Collectors: nobody is listed until they choose to be.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin if (select count(*) from public.find_collectors()) <> 0 then raise exception 'listed without choosing'; end if; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.collection_shares set listed = true where user_id = auth.uid();
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ declare r record; begin
  select * into r from public.find_collectors();
  if r.token <> current_setting('test.share1') or r.handle <> 'ash_k' or r.cards <> 6 or r.uniq <> 2 then raise exception 'listing wrong: %', row_to_json(r); end if;
  if r.preview is null then raise exception 'preview missing'; end if;
  if (select count(*) from public.find_collectors('ASH')) <> 1 then raise exception 'search by name failed'; end if;
  if (select count(*) from public.find_collectors('nobody here')) <> 0 then raise exception 'search matched wrongly'; end if;
  if (select count(*) from public.find_collectors('%')) <> 0 then raise exception '%% treated as a wildcard'; end if;
  if (select count(*) from public.find_collectors('', 1000, 0)) <> 1 or (select count(*) from public.find_collectors('', 30, 1)) <> 0 then raise exception 'paging wrong'; end if;
end $$;
reset role;
-- The result never carries the owner's account id.
do $$ begin
  if exists (select 1 from information_schema.routines r join information_schema.parameters p on p.specific_name = r.specific_name
             where r.routine_name = 'find_collectors' and p.parameter_name in ('user_id', 'cost', 'notes')) then
    raise exception 'find_collectors exposes private fields';
  end if;
end $$;

-- A new link ends the old one at once and keeps the settings; stopping ends it.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare t text; begin
  t := public.stop_sharing(true);
  if t = current_setting('test.share1') or t !~ '^[a-f0-9]{32}$' then raise exception 'renew failed'; end if;
  if public.shared_profile(current_setting('test.share1')) is not null then raise exception 'old link still works'; end if;
  if public.shared_profile(t) is null or (select show_values from public.collection_shares where token = t) then raise exception 'new link wrong'; end if;
  if (select token from public.find_collectors()) <> t then raise exception 'new link not listed in place of the old'; end if;
  perform public.stop_sharing(false);
  if public.shared_profile(t) is not null then raise exception 'stopped link still works'; end if;
  if (select count(*) from public.find_collectors()) <> 0 then raise exception 'stopped link still listed'; end if;
  if public.share_collection() = t then raise exception 'a stopped link came back'; end if;
end $$;
reset role;
-- Sharing never touched the collection.
do $$ begin if (select count(*) from public.holdings) <> 3 then raise exception 'sharing changed holdings'; end if; end $$;

-- Listings are capped at 50,000: once full, new ones are skipped and known ones still update.
reset role;
insert into public.market_listings (id, card_id, title, price)
  select 'fb:' || (700000000 + g), 'tcg:1', 'filler', 1 from generate_series(1, 50000 - (select count(*) from public.market_listings)::int - 1) g;
set role anon;
do $$ begin
  if public.report_listings('[{"id":"fb:880000001","card_id":"tcg:1","title":"a","price":1},{"id":"fb:880000002","card_id":"tcg:1","title":"b","price":1}]'::jsonb) <> 1
    then raise exception 'only one new listing fits'; end if;
  if (select count(*) from public.market_listings) <> 50000 then raise exception 'listing cap broken'; end if;
  perform public.report_listings('[{"id":"fb:1234567890","card_id":"tcg:517045","title":"Charizard ex SIR 151","price":140}]'::jsonb);
  if (select price from public.market_listings where id = 'fb:1234567890') <> 140 then raise exception 'known listing should still update when full'; end if;
end $$;
reset role;
delete from public.market_listings where title in ('filler', 'a', 'b');

-- Messages: the send time is the server's, and one person can send 100 an hour.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.trade_messages (offer_id, body, created_at) values (current_setting('test.offer1')::uuid, 'backdated?', 0);
do $$ begin
  if (select created_at from public.trade_messages where body = 'backdated?') < public.now_ms() - 60000 then raise exception 'message was backdated'; end if;
  for i in 1 .. 101 loop
    begin
      insert into public.trade_messages (offer_id, body) values (current_setting('test.offer1')::uuid, 'msg ' || i);
    exception when check_violation then exit;
    end;
  end loop;
  if (select count(*) from public.trade_messages where from_user = auth.uid()) <> 100 then raise exception 'message limit should be 100 an hour'; end if;
end $$;
reset role;
delete from public.trade_messages where body = 'backdated?' or body like 'msg %';

-- Share links: owners can change the settings, but not the code, the views or whether it's stopped.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare t text := public.share_collection(); begin
  update public.collection_shares set title = 'My binder', show_values = false, hidden = '{}', listed = false, updated_at = 1 where token = t;
  if (select title from public.collection_shares where token = t) <> 'My binder' then raise exception 'owner could not change settings'; end if;
  begin update public.collection_shares set token = repeat('0', 32) where token = t; raise exception 'owner changed the code';
  exception when insufficient_privilege then null; end;
  begin update public.collection_shares set views = 0 where token = t; raise exception 'owner changed views';
  exception when insufficient_privilege then null; end;
  begin update public.collection_shares set revoked = false where user_id = auth.uid(); raise exception 'owner un-stopped a link';
  exception when insufficient_privilege then null; end;
  begin insert into public.collection_shares (token) values (repeat('1', 32)); raise exception 'owner inserted a link';
  exception when insufficient_privilege then null; end;
  perform public.stop_sharing(false);
end $$;
reset role;

-- Size caps: long text is cut, silly amounts dropped, nothing refused; older rows keep syncing.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.upsert_holdings(jsonb_build_array(jsonb_build_object(
  'id', '44444444-4444-4444-4444-444444444444', 'card_id', 'tcg:4', 'name', repeat('n', 5000), 'notes', repeat('x', 50000),
  'image', repeat('i', 5000), 'cost', 1e15, 'custom_value', 1.234567, 'updated_at', 4000)));
do $$ begin
  if (select length(notes) from public.holdings where id = '44444444-4444-4444-4444-444444444444') <> 2000 then raise exception 'notes not capped'; end if;
  if (select length(name) from public.holdings where id = '44444444-4444-4444-4444-444444444444') <> 300 then raise exception 'name not capped'; end if;
  if (select length(image) from public.holdings where id = '44444444-4444-4444-4444-444444444444') <> 1000 then raise exception 'image not capped'; end if;
  if (select cost from public.holdings where id = '44444444-4444-4444-4444-444444444444') is not null then raise exception 'silly cost kept'; end if;
  if (select custom_value from public.holdings where id = '44444444-4444-4444-4444-444444444444') <> 1.2346 then raise exception 'value not rounded'; end if;
end $$;
reset role;
-- A card saved before the caps (longer than them) still takes a newer edit.
update public.holdings set notes = repeat('y', 3000) where id = '44444444-4444-4444-4444-444444444444';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.upsert_holdings('[{"id":"44444444-4444-4444-4444-444444444444","card_id":"tcg:4","name":"Mew","quantity":3,"cost":12.5,"notes":"ok","updated_at":4100}]'::jsonb);
do $$ begin
  if (select (quantity, cost, notes) from public.holdings where id = '44444444-4444-4444-4444-444444444444') is distinct from (3, 12.5::numeric, 'ok'::text) then raise exception 'edit after caps failed'; end if;
end $$;
-- Watchlist + settings over 256 KB are refused; an already-big row can still shrink or stay the same.
do $$ begin
  begin update public.user_data set watchlist = jsonb_build_array(repeat('w', 300000)); raise exception 'big user_data allowed';
  exception when check_violation then null; end;
end $$;
reset role;
-- (a row from before the cap: written with triggers off)
set session_replication_role = replica;
update public.user_data set watchlist = jsonb_build_array(repeat('w', 300000));
set session_replication_role = origin;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.user_data set settings = '{"gradingFee":21}';
insert into public.user_data (watchlist, settings) values (jsonb_build_array(repeat('w', 300000)), '{"gradingFee":22}')
  on conflict (user_id) do update set watchlist = excluded.watchlist, settings = excluded.settings;
update public.user_data set watchlist = '[]';
do $$ begin if (select settings->>'gradingFee' from public.user_data) <> '22' then raise exception 'big row could not be saved unchanged'; end if; end $$;
reset role;
delete from public.holdings where id = '44444444-4444-4444-4444-444444444444';

-- Price alerts: only the service role can call the two functions; they return topics and card
-- lines (no user ids), once per crossing.
delete from public.user_data;
insert into public.user_data (user_id, watchlist, settings) values
  ('00000000-0000-0000-0000-00000000000a', '[{"cardId":"tcg:1","variant":"holofoil","target":100,"alert":true},{"cardId":"tcg:2","variant":"normal","target":5,"alert":false},{"cardId":"tcg:3","variant":"normal","target":"x","alert":"abc"},{"cardId":"tcg:4","variant":"normal","target":{"a":1},"alert":true},"not an object",{"cardId":null}]', '{"alertTopic":"comps-abcdefgh12345678"}'),
  ('00000000-0000-0000-0000-00000000000b', '[{"cardId":"tcg:1","variant":"holofoil","target":100,"alert":true}]', '{"alertTopic":"bad topic!","alerts":true}'),
  ('00000000-0000-0000-0000-00000000000c', '[{"cardId":"tcg:1","variant":"holofoil","target":100,"alert":true}]', '{"alertTopic":"comps-offoffoffoff0000","alerts":false}');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  begin perform public.due_price_alerts('{}'::jsonb); raise exception 'signed-in users must not call due_price_alerts';
  exception when insufficient_privilege then null; end;
  begin perform public.mark_price_alerts('comps-abcdefgh12345678', array['tcg:1|holofoil']); raise exception 'signed-in users must not call mark_price_alerts';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.price_alert_state; raise exception 'signed-in users must not read alert state';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set role service_role;
-- Above target: nothing. At or under: one line, for the valid topic with alerts on only.
do $$ begin if (select count(*) from public.due_price_alerts('{"tcg:1|holofoil":120,"tcg:2|normal":1,"tcg:3|normal":1,"tcg:4|normal":1}')) <> 0 then raise exception 'above target should not alert (and bad items must not raise)'; end if; end $$;
do $$ declare r record; n int; begin
  -- Bad items ("alert":"abc", "target":"x", a non-object) sit next to the good one: it still alerts.
  select count(*) into n from public.due_price_alerts('{"tcg:1|holofoil":95,"tcg:2|normal":1,"tcg:3|normal":1,"tcg:4|normal":1}');
  if n <> 1 then raise exception 'expected 1 due alert, got %', n; end if;
  select * into r from public.due_price_alerts('{"tcg:1|holofoil":95}');
  if r.topic <> 'comps-abcdefgh12345678' or r.card_key <> 'tcg:1|holofoil' or r.price <> 95 or r.target <> 100 then raise exception 'wrong alert row'; end if;
end $$;
-- Once sent, not again until it goes back above target.
do $$ begin if public.mark_price_alerts('comps-abcdefgh12345678', array['tcg:1|holofoil']) <> 1 then raise exception 'mark should record 1'; end if; end $$;
do $$ begin if (select count(*) from public.due_price_alerts('{"tcg:1|holofoil":90}')) <> 0 then raise exception 'should not alert twice'; end if; end $$;
do $$ begin if (select count(*) from public.due_price_alerts('{"tcg:1|holofoil":130}')) <> 0 then raise exception 'above target again: no alert'; end if; end $$;
do $$ begin if (select count(*) from public.due_price_alerts('{"tcg:1|holofoil":99}')) <> 1 then raise exception 'crossing again should alert'; end if; end $$;
do $$ begin if public.mark_price_alerts('not valid!', array['tcg:1|holofoil']) <> 0 then raise exception 'bad topic must mark nothing'; end if; end $$;
reset role;
delete from public.price_alert_state;
delete from public.user_data;
-- Binders: existing cards have no binder (Main); an older app that doesn't send binder_id can't
-- empty it; a newer save can move or clear it; a malformed id is ignored, never a failed batch.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.upsert_holdings('[{"id":"55555555-5555-5555-5555-555555555555","card_id":"tcg:5","name":"Mew","updated_at":5000}]'::jsonb);
do $$ begin if (select binder_id from public.holdings where id = '55555555-5555-5555-5555-555555555555') is not null then raise exception 'new card without a binder should be in Main (null)'; end if; end $$;
select public.upsert_holdings('[{"id":"55555555-5555-5555-5555-555555555555","card_id":"tcg:5","name":"Mew","updated_at":5100,"binder_id":"aaaaaaaa-0000-4000-8000-000000000001"}]'::jsonb);
do $$ begin if (select binder_id from public.holdings where id = '55555555-5555-5555-5555-555555555555') <> 'aaaaaaaa-0000-4000-8000-000000000001' then raise exception 'binder not saved'; end if; end $$;
select public.upsert_holdings('[{"id":"55555555-5555-5555-5555-555555555555","card_id":"tcg:5","name":"Mew","quantity":3,"updated_at":5200}]'::jsonb);
do $$ begin
  if (select binder_id from public.holdings where id = '55555555-5555-5555-5555-555555555555') is distinct from 'aaaaaaaa-0000-4000-8000-000000000001' then raise exception 'an older app emptied the binder'; end if;
  if (select quantity from public.holdings where id = '55555555-5555-5555-5555-555555555555') <> 3 then raise exception 'the older save should still apply'; end if;
end $$;
select public.upsert_holdings('[{"id":"55555555-5555-5555-5555-555555555555","card_id":"tcg:5","name":"Mew","updated_at":5300,"binder_id":"not-a-uuid; drop table holdings"},{"id":"66666666-6666-6666-6666-666666666666","card_id":"tcg:6","name":"Eevee","updated_at":5300,"binder_id":"nope"}]'::jsonb);
do $$ begin
  if (select binder_id from public.holdings where id = '55555555-5555-5555-5555-555555555555') is not null then raise exception 'a malformed binder id should clear to Main'; end if;
  if not exists (select 1 from public.holdings where id = '66666666-6666-6666-6666-666666666666') then raise exception 'a malformed binder id must not fail the batch'; end if;
end $$;
reset role;
delete from public.holdings where id in ('55555555-5555-5555-5555-555555555555', '66666666-6666-6666-6666-666666666666');

-- Sales: yours alone.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.sales (id, card_id, name, quantity, price, sold_at) values ('99999999-0000-4000-8000-000000000001', 'tcg:1', 'Pikachu', 1, 5, '2026-12-27');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  if exists (select 1 from public.sales) then raise exception 'saw someone else''s sales'; end if;
  update public.sales set price = 0;
  if found then raise exception 'changed someone else''s sale'; end if;
end $$;
reset role;
delete from public.sales;

select 'all schema tests passed' as result;
