-- 0215: the words of an advertisement, and a budget for the language model.
-- 1. "Words of advertisements" in Settings: what may not be said (a promise of a cure, "the best hospital", a comparison), and what needs a second look (free, discount, "do you have diabetes?"). A first list, to be checked by the Medical Director. Only those who set the app up can change it, not the person who writes the advertisement.
-- 2. The texts of a campaign are kept with it: for which place, in which language, who said it is ready to use. A text with a forbidden word cannot be made ready, a landing page with one cannot go live (nor be changed that way while it is live), and a promotional message template with one is refused. The answer names the word and the reason.
-- 3. The language model gets a budget for each month, in rupees. When it is used up, it is not asked any more and the app works by its own rules, as without it.
-- 4. What is done for all hospitals together can be written to the history: until now connecting a TV for all of them failed.
-- Safe to run twice. Run it again after files that write ai_call_begin (0150) or write_event (0004). Rollback: switch the words off in Settings; revoke execute on crm.campaign_text_save.

create table if not exists crm.ad_word (
  id uuid primary key default gen_random_uuid(),
  word text not null check (char_length(btrim(word)) between 2 and 60), why text not null check (char_length(btrim(why)) between 5 and 200),
  stop boolean not null default false, active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id() references crm.staff (id), updated_at timestamptz not null default now(), deleted_at timestamptz
);
comment on table crm.ad_word is 'Words that an advertisement or a public page may not use (stop), or only after a second look.';
create unique index if not exists ad_word_key on crm.ad_word (word) where deleted_at is null; create index if not exists ad_word_created_by_idx on crm.ad_word (created_by);
create table if not exists crm.campaign_text (
  id uuid primary key default gen_random_uuid(), centre_id uuid references crm.centre (id), campaign_id uuid not null references crm.campaign (id),
  place text not null check (place in ('whatsapp', 'meta_title', 'meta_text', 'google_title', 'google_text')), language text not null check (language in ('en', 'gu', 'hi')),
  body text not null check (char_length(btrim(body)) between 3 and 1200), by_model boolean not null default false, ready_at timestamptz, ready_by uuid references crm.staff (id),
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id() references crm.staff (id), updated_at timestamptz not null default now(), deleted_at timestamptz
);
comment on table crm.campaign_text is 'The texts of a campaign: for which place, in which language, and who said it is ready to use.';
create index if not exists campaign_text_campaign_idx on crm.campaign_text (campaign_id) where deleted_at is null; create index if not exists campaign_text_centre_idx on crm.campaign_text (centre_id); create index if not exists campaign_text_created_by_idx on crm.campaign_text (created_by); create index if not exists campaign_text_ready_by_idx on crm.campaign_text (ready_by);
create table if not exists crm.ai_limit (
  id uuid primary key default gen_random_uuid(), name text not null default 'Language model', month_paise bigint not null check (month_paise between 0 and 100000000), in_paise bigint not null check (in_paise between 0 and 10000000), out_paise bigint not null check (out_paise between 0 and 10000000), active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid default crm_private.current_staff_id() references crm.staff (id), updated_at timestamptz not null default now(), deleted_at timestamptz
);
comment on table crm.ai_limit is 'What the language model may cost in a month, and its price for one million tokens read and written. One line.';
create index if not exists ai_limit_created_by_idx on crm.ai_limit (created_by);
alter table crm.ad_word enable row level security; alter table crm.campaign_text enable row level security; alter table crm.ai_limit enable row level security;
do $do$ begin
  if not exists (select 1 from pg_policies where schemaname = 'crm' and tablename = 'ad_word') then
    create policy ad_word_read on crm.ad_word for select to authenticated using ((select crm_private.current_staff_id()) is not null and deleted_at is null);
    create policy ad_word_add on crm.ad_word for insert to authenticated with check ((select crm_private.can('masters.manage', null)));
    create policy ad_word_change on crm.ad_word for update to authenticated using ((select crm_private.can('masters.manage', null))) with check ((select crm_private.can('masters.manage', null)));
    create policy campaign_text_read on crm.campaign_text for select to authenticated using (deleted_at is null and ((select crm_private.can_any('marketing.view')) or (select crm_private.can_any('marketing.manage'))));
    create policy ai_limit_read on crm.ai_limit for select to authenticated using ((select crm_private.can_any('masters.manage')) and deleted_at is null);
    create policy ai_limit_change on crm.ai_limit for update to authenticated using ((select crm_private.can('masters.manage', null))) with check ((select crm_private.can('masters.manage', null)));
  end if;
end $do$;
grant select, insert, update on crm.ad_word to authenticated; grant select on crm.campaign_text to authenticated; grant select, update on crm.ai_limit to authenticated;
revoke delete on crm.ad_word, crm.ai_limit from authenticated; revoke insert on crm.ai_limit from authenticated; revoke insert, update, delete on crm.campaign_text from authenticated;
create or replace trigger ad_word_touch before update on crm.ad_word for each row execute function crm_private.touch_updated_at();
create or replace trigger campaign_text_touch before update on crm.campaign_text for each row execute function crm_private.touch_updated_at();
create or replace trigger ai_limit_touch before update on crm.ai_limit for each row execute function crm_private.touch_updated_at();
select crm_private.attach_audit();

-- A text with single spaces and small letters. Digits are digits in every language, and # stands where a sentence or a part of a page ends, so that no phrase is read across it.
create or replace function crm_private.ad_norm(p text) returns text language sql immutable set search_path to '' as $$
  select ' ' || btrim(regexp_replace(regexp_replace(regexp_replace(translate(lower(normalize(coalesce(p, ''), nfc)), '૦૧૨૩૪૫૬૭૮૯०१२३४५६७८९', '01234567890123456789'), '[?!।]|[\n\r]+|\.(?=\s*($|[^\s\d]))', ' # ', 'g'), '\s+%', '%', 'g'), U&'[^[:alnum:]\0900-\0963\0966-\0AFF%#]+', ' ', 'g')) || ' ' $$;
create or replace function crm_private.ad_word_tidy() returns trigger language plpgsql set search_path to '' as $$ begin new.word := btrim(crm_private.ad_norm(new.word)); return new; end $$;
create or replace trigger ad_word_tidy before insert or update on crm.ad_word for each row execute function crm_private.ad_word_tidy();
insert into crm.ad_word (word, why, stop, created_by) select v.w, v.why, v.stop, null from (values
  ('guarantee','No result may be promised. Say what we do, not what will happen.',true), ('guaranteed','No result may be promised. Say what we do, not what will happen.',true), ('guarantees','No result may be promised. Say what we do, not what will happen.',true), ('100%','No result may be promised. Say what we do, not what will happen.',true),
  ('100 percent','No result may be promised. Say what we do, not what will happen.',true), ('100 per cent','No result may be promised. Say what we do, not what will happen.',true), ('cure','No result may be promised. Say what we do, not what will happen.',true), ('cures','No result may be promised. Say what we do, not what will happen.',true),
  ('cured','No result may be promised. Say what we do, not what will happen.',true), ('sure cure','No result may be promised. Say what we do, not what will happen.',true), ('permanent cure','No result may be promised. Say what we do, not what will happen.',true), ('permanent solution','No result may be promised. Say what we do, not what will happen.',true),
  ('permanent relief','No result may be promised. Say what we do, not what will happen.',true), ('no side effect','No result may be promised. Say what we do, not what will happen.',true), ('no side effects','No result may be promised. Say what we do, not what will happen.',true), ('without side effects','No result may be promised. Say what we do, not what will happen.',true),
  ('no risk','No result may be promised. Say what we do, not what will happen.',true), ('risk free','No result may be promised. Say what we do, not what will happen.',true), ('zero risk','No result may be promised. Say what we do, not what will happen.',true), ('completely safe','No result may be promised. Say what we do, not what will happen.',true),
  ('miracle','No result may be promised. Say what we do, not what will happen.',true), ('miraculous','No result may be promised. Say what we do, not what will happen.',true), ('magic','No result may be promised. Say what we do, not what will happen.',true), ('ગેરંટી','No result may be promised. Say what we do, not what will happen.',true),
  ('ગેરંટેડ','No result may be promised. Say what we do, not what will happen.',true), ('100 ટકા','No result may be promised. Say what we do, not what will happen.',true), ('ચમત્કાર','No result may be promised. Say what we do, not what will happen.',true), ('ચમત્કારિક','No result may be promised. Say what we do, not what will happen.',true),
  ('કાયમી ઇલાજ','No result may be promised. Say what we do, not what will happen.',true), ('કાયમી ઈલાજ','No result may be promised. Say what we do, not what will happen.',true), ('કાયમી ઉપાય','No result may be promised. Say what we do, not what will happen.',true), ('જડમૂળથી','No result may be promised. Say what we do, not what will happen.',true),
  ('આડઅસર વગર','No result may be promised. Say what we do, not what will happen.',true), ('કોઈ આડઅસર નથી','No result may be promised. Say what we do, not what will happen.',true), ('गारंटी','No result may be promised. Say what we do, not what will happen.',true), ('गारंटीड','No result may be promised. Say what we do, not what will happen.',true),
  ('100 प्रतिशत','No result may be promised. Say what we do, not what will happen.',true), ('चमत्कार','No result may be promised. Say what we do, not what will happen.',true), ('चमत्कारी','No result may be promised. Say what we do, not what will happen.',true), ('शर्तिया इलाज','No result may be promised. Say what we do, not what will happen.',true),
  ('पक्का इलाज','No result may be promised. Say what we do, not what will happen.',true), ('स्थायी इलाज','No result may be promised. Say what we do, not what will happen.',true), ('जड़ से खत्म','No result may be promised. Say what we do, not what will happen.',true), ('कोई साइड इफेक्ट नहीं','No result may be promised. Say what we do, not what will happen.',true),
  ('बिना साइड इफेक्ट','No result may be promised. Say what we do, not what will happen.',true), ('best hospital','A claim to be the best needs proof. Say what is special instead.',true), ('best hospitals','A claim to be the best needs proof. Say what is special instead.',true), ('best doctor','A claim to be the best needs proof. Say what is special instead.',true),
  ('best doctors','A claim to be the best needs proof. Say what is special instead.',true), ('best surgeon','A claim to be the best needs proof. Say what is special instead.',true), ('best surgeons','A claim to be the best needs proof. Say what is special instead.',true), ('best treatment','A claim to be the best needs proof. Say what is special instead.',true),
  ('best care','A claim to be the best needs proof. Say what is special instead.',true), ('number one','A claim to be the best needs proof. Say what is special instead.',true), ('no 1','A claim to be the best needs proof. Say what is special instead.',true), ('no1','A claim to be the best needs proof. Say what is special instead.',true),
  ('#1','A claim to be the best needs proof. Say what is special instead.',true), ('top hospital','A claim to be the best needs proof. Say what is special instead.',true), ('top doctor','A claim to be the best needs proof. Say what is special instead.',true), ('top doctors','A claim to be the best needs proof. Say what is special instead.',true),
  ('શ્રેષ્ઠ હોસ્પિટલ','A claim to be the best needs proof. Say what is special instead.',true), ('શ્રેષ્ઠ ડોક્ટર','A claim to be the best needs proof. Say what is special instead.',true), ('શ્રેષ્ઠ ડૉક્ટર','A claim to be the best needs proof. Say what is special instead.',true), ('શ્રેષ્ઠ સારવાર','A claim to be the best needs proof. Say what is special instead.',true),
  ('નંબર વન','A claim to be the best needs proof. Say what is special instead.',true), ('सबसे अच्छा अस्पताल','A claim to be the best needs proof. Say what is special instead.',true), ('सबसे अच्छे डॉक्टर','A claim to be the best needs proof. Say what is special instead.',true), ('सर्वश्रेष्ठ','A claim to be the best needs proof. Say what is special instead.',true),
  ('नंबर वन','A claim to be the best needs proof. Say what is special instead.',true), ('better than','No comparison with other hospitals or doctors.',true), ('other hospitals','No comparison with other hospitals or doctors.',true), ('unlike others','No comparison with other hospitals or doctors.',true),
  ('cheapest','No comparison with other hospitals or doctors.',true), ('lowest price','No comparison with other hospitals or doctors.',true), ('lowest cost','No comparison with other hospitals or doctors.',true), ('સૌથી સસ્તું','No comparison with other hospitals or doctors.',true),
  ('સૌથી સસ્તી','No comparison with other hospitals or doctors.',true), ('સૌથી સસ્તો','No comparison with other hospitals or doctors.',true), ('सबसे सस्ता','No comparison with other hospitals or doctors.',true), ('सबसे सस्ती','No comparison with other hospitals or doctors.',true),
  ('before it is too late','Fear must not bring patients.',true), ('last chance','Fear must not bring patients.',true), ('fda approved','Say exactly who approved what, or leave it out.',true), ('government approved','Say exactly who approved what, or leave it out.',true),
  ('painless','No result may be promised. Say what we do, not what will happen.',false), ('pain free','No result may be promised. Say what we do, not what will happen.',false), ('પીડારહિત','No result may be promised. Say what we do, not what will happen.',false), ('दर्द रहित','No result may be promised. Say what we do, not what will happen.',false),
  ('world class','A claim to be the best needs proof. Say what is special instead.',false), ('leading hospital','A claim to be the best needs proof. Say what is special instead.',false), ('અગ્રણી હોસ્પિટલ','A claim to be the best needs proof. Say what is special instead.',false), ('अग्रणी अस्पताल','A claim to be the best needs proof. Say what is special instead.',false),
  ('die','Fear must not bring patients.',false), ('dying','Fear must not bring patients.',false), ('death','Fear must not bring patients.',false), ('મૃત્યુ','Fear must not bring patients.',false),
  ('મોત','Fear must not bring patients.',false), ('मौत','Fear must not bring patients.',false), ('मृत्यु','Fear must not bring patients.',false), ('do you have','Meta refuses texts that tell the reader what illness they have. Speak about the treatment.',false),
  ('are you suffering','Meta refuses texts that tell the reader what illness they have. Speak about the treatment.',false), ('you suffer','Meta refuses texts that tell the reader what illness they have. Speak about the treatment.',false), ('suffering from','Meta refuses texts that tell the reader what illness they have. Speak about the treatment.',false), ('your diabetes','Meta refuses texts that tell the reader what illness they have. Speak about the treatment.',false),
  ('your cancer','Meta refuses texts that tell the reader what illness they have. Speak about the treatment.',false), ('your weight','Meta refuses texts that tell the reader what illness they have. Speak about the treatment.',false), ('are you overweight','Meta refuses texts that tell the reader what illness they have. Speak about the treatment.',false), ('શું તમને','Meta refuses texts that tell the reader what illness they have. Speak about the treatment.',false),
  ('क्या आपको','Meta refuses texts that tell the reader what illness they have. Speak about the treatment.',false), ('free','Only if it is true for everybody who reads it. Name the condition.',false), ('free of cost','Only if it is true for everybody who reads it. Name the condition.',false), ('discount','Only if it is true for everybody who reads it. Name the condition.',false),
  ('offer','Only if it is true for everybody who reads it. Name the condition.',false), ('limited time','Only if it is true for everybody who reads it. Name the condition.',false), ('limited seats','Only if it is true for everybody who reads it. Name the condition.',false), ('cashback','Only if it is true for everybody who reads it. Name the condition.',false),
  ('મફત','Only if it is true for everybody who reads it. Name the condition.',false), ('ફ્રી','Only if it is true for everybody who reads it. Name the condition.',false), ('ડિસ્કાઉન્ટ','Only if it is true for everybody who reads it. Name the condition.',false), ('ઓફર','Only if it is true for everybody who reads it. Name the condition.',false),
  ('मुफ्त','Only if it is true for everybody who reads it. Name the condition.',false), ('फ्री','Only if it is true for everybody who reads it. Name the condition.',false), ('डिस्काउंट','Only if it is true for everybody who reads it. Name the condition.',false), ('ऑफर','Only if it is true for everybody who reads it. Name the condition.',false),
  ('nabh','Only while the certificate is valid, and for this hospital.',false), ('jci','Only while the certificate is valid, and for this hospital.',false), ('iso certified','Only while the certificate is valid, and for this hospital.',false)
) v(w, why, stop) where not exists (select 1 from crm.ad_word x where x.word = btrim(crm_private.ad_norm(v.w)) and x.deleted_at is null);

create or replace function crm_private.ad_check(p text) returns table (word text, why text, stop boolean) language sql stable security definer set search_path to '' as $$
  select w.word, w.why, w.stop from (select crm_private.ad_norm(p) as s) t join crm.ad_word w on w.active and w.deleted_at is null and position(' ' || w.word || ' ' in t.s) > 0 order by w.stop desc, position(' ' || w.word || ' ' in t.s), char_length(w.word) desc $$;

create or replace function crm_private.campaign_text_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare k crm.campaign; x crm.campaign_text; v_id uuid := nullif(p ->> 'id', '')::uuid; v_body text := btrim(regexp_replace(coalesce(p ->> 'body', ''), '[ \t]+', ' ', 'g')); v_ready boolean := coalesce((p ->> 'ready')::boolean, false); v_word text; v_why text; v_most int; v_me uuid := crm_private.current_staff_id();
begin
  if v_id is not null then select * into x from crm.campaign_text where id = v_id and deleted_at is null for update; if x.id is null then raise exception 'This text is not here any more' using errcode = 'check_violation'; end if; end if;
  select * into k from crm.campaign where id = coalesce(x.campaign_id, nullif(p ->> 'campaign', '')::uuid) and deleted_at is null;
  if k.id is null or not crm_private.can('marketing.manage', k.centre_id) then raise exception 'You are not allowed to write for this campaign' using errcode = 'insufficient_privilege'; end if;
  if (p ->> 'remove')::boolean then update crm.campaign_text set deleted_at = now() where id = v_id; return v_id; end if;
  if v_id is not null and not (p ? 'body') then v_body := x.body; end if;
  if char_length(v_body) < 3 then raise exception 'Write the text first' using errcode = 'check_violation'; end if; if char_length(v_body) > 1200 then raise exception 'The text is too long' using errcode = 'check_violation'; end if;
  if v_ready then
    select c.word, c.why into v_word, v_why from crm_private.ad_check(v_body) c where c.stop limit 1;
    if v_word is not null then raise exception 'It says “%”. %', v_word, v_why using errcode = 'check_violation'; end if;
    v_most := case coalesce(x.place, p ->> 'place') when 'google_title' then 30 when 'google_text' then 90 when 'whatsapp' then 1024 else 1200 end;
    if char_length(v_body) > v_most then raise exception 'It has % letters. There is room for %.', char_length(v_body), v_most using errcode = 'check_violation'; end if;
  end if;
  if v_id is null then
    insert into crm.campaign_text (centre_id, campaign_id, place, language, body, by_model, ready_at, ready_by) values (k.centre_id, k.id, p ->> 'place', p ->> 'language', v_body, coalesce((p ->> 'by_model')::boolean, false), case when v_ready then now() end, case when v_ready then v_me end) returning * into x;
  else
    update crm.campaign_text set body = v_body, ready_at = case when v_ready then now() end, ready_by = case when v_ready then v_me end where id = v_id returning * into x;
  end if;
  if v_ready then perform crm_private.write_event('campaign.text.ready', k.centre_id, 'campaign', k.id, jsonb_build_object('campaign_id', k.id, 'text_id', x.id, 'place', x.place, 'language', x.language, 'by_model', x.by_model)); end if;
  return x.id;
end $$;
create or replace function crm.campaign_text_save(p jsonb) returns uuid language sql set search_path to '' as $$ select crm_private.campaign_text_save(p) $$;

-- A public page with a forbidden word cannot go live, nor be changed that way while it is live.
create or replace function crm_private.landing_page_words() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_word text; v_why text;
begin
  if new.status = 'published' and new.deleted_at is null and (tg_op = 'INSERT' or (old.status, old.blocks, old.title) is distinct from (new.status, new.blocks, new.title)) then
    select c.word, c.why into v_word, v_why from crm_private.ad_check(concat_ws(' # ', new.title, (select string_agg(b #>> '{}', ' # ') from jsonb_path_query(new.blocks, 'strict $.**') b where jsonb_typeof(b) = 'string'))) c where c.stop limit 1;
    if v_word is not null then raise exception 'The page says “%”. % Change the words, then put it live.', v_word, v_why using errcode = 'check_violation'; end if;
  end if;
  return new;
end $$;
create or replace trigger landing_page_words before insert or update on crm.landing_page for each row execute function crm_private.landing_page_words();
-- The same for a message template that advertises.
create or replace function crm_private.message_template_words() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_word text; v_why text;
begin
  if new.is_promotional and new.active and new.deleted_at is null then
    select c.word, c.why into v_word, v_why from crm_private.ad_check(new.body) c where c.stop limit 1;
    if v_word is not null then raise exception 'The message says “%”. %', v_word, v_why using errcode = 'check_violation'; end if;
  end if;
  return new;
end $$;
create or replace trigger message_template_words before insert or update on crm.message_template for each row execute function crm_private.message_template_words();

-- Something done for all hospitals together (a campaign, a screen on the wall) belongs to no single one, but the history needs one: the first hospital of the list. Never for a patient, whose hospital must be known.
select crm_private.put_in('crm_private.write_event(text,uuid,text,uuid,jsonb,uuid,text,text,uuid,uuid,text,text,uuid,uuid,uuid,text,timestamptz)', 'all hospitals', array[
  $a$values (v_id, p_name, p_occurred_at, p_centre_id, p_person_id,$a$,
  $b$values (v_id, p_name, p_occurred_at, coalesce(p_centre_id, case when p_person_id is null then (select c.id from crm.centre c where c.active and c.deleted_at is null order by c.display_order, c.name limit 1) end) /* all hospitals */, p_person_id,$b$]);

-- What the language model has cost since a moment, in paise.
insert into crm.ai_limit (month_paise, in_paise, out_paise, created_by) select 500000, 40000, 200000, null where not exists (select 1 from crm.ai_limit where deleted_at is null);
create or replace function crm_private.ai_cost(p_from timestamptz) returns numeric language sql stable security definer set search_path to '' as $$
  select coalesce(sum(coalesce(k.tokens_in, 0)::numeric * l.in_paise + coalesce(k.tokens_out, 0)::numeric * l.out_paise), 0) / 1000000 from crm.ai_call k cross join (select * from crm.ai_limit where deleted_at is null order by created_at limit 1) l where k.created_at >= p_from $$;
create or replace function crm_private.ai_month() returns timestamptz language sql stable set search_path to '' as $$ select date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' $$;
select crm_private.put_in('crm_private.ai_call_begin(text,text,text,uuid,integer)', 'ai_cost', array[
  $a$  insert into crm.ai_call (centre_id, staff_id, use, how, sent)$a$,
  $b$  if exists (select 1 from crm.ai_limit l where l.deleted_at is null and l.active and crm_private.ai_cost(crm_private.ai_month()) >= l.month_paise) then return jsonb_build_object('refuse', 'The language model has used up its budget for this month. The CMD can raise it in Settings.'); end if;
  insert into crm.ai_call (centre_id, staff_id, use, how, sent)$b$]);
create or replace function crm_private.ai_use() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not crm_private.can_any('masters.manage') then raise exception 'You are not allowed to see this' using errcode = 'insufficient_privilege'; end if;
  return (select jsonb_build_object('calls', count(*), 'people', count(distinct k.staff_id), 'failed', count(*) filter (where k.outcome = 'failed'), 'thrown_away', count(*) filter (where k.outcome = 'thrown_away'), 'paise', round(crm_private.ai_cost(crm_private.ai_month()))::bigint,
    'limit', (select l.month_paise from crm.ai_limit l where l.deleted_at is null and l.active limit 1)) from crm.ai_call k where k.created_at >= crm_private.ai_month());
end $$;
create or replace function crm.ai_use() returns jsonb language sql stable set search_path to '' as $$ select crm_private.ai_use() $$;
create index if not exists ai_call_created_idx on crm.ai_call (created_at);

revoke execute on function crm_private.ad_norm(text), crm_private.ad_word_tidy(), crm_private.ad_check(text), crm_private.campaign_text_save(jsonb), crm.campaign_text_save(jsonb), crm_private.landing_page_words(), crm_private.message_template_words(), crm_private.ai_cost(timestamptz), crm_private.ai_month(), crm_private.ai_use(), crm.ai_use() from public, anon;
revoke execute on function crm_private.ai_cost(timestamptz) from authenticated;
grant execute on function crm_private.ad_norm(text), crm_private.ad_check(text), crm_private.campaign_text_save(jsonb), crm.campaign_text_save(jsonb), crm_private.ai_month(), crm_private.ai_use(), crm.ai_use() to authenticated;
notify pgrst, 'reload schema';
