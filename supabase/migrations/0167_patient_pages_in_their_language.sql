-- 0167: what a patient, a family or a visitor opens on the phone speaks their language down to the last word.
--   * The names of the hospital, the help a patient can ask for at the bedside, the subjects of the feedback form and the ward on a visitor's pass came in
--     English on Gujarati and Hindi pages. They now come from the same word list the staff screens use, so a new kind of request only needs its row there.
--   * A visitor's pass is written in the language of the patient's family (it was always English).
-- Nothing changes for pages in English, nor for who may open what.
-- Rollback: apply the function texts of 0066, 0085, 0087, 0090, 0094, 0097, 0098 and 0101 again; the index and the two helpers may stay.

create index if not exists translation_en_idx on crm.translation (lower(en));

-- The name of a hospital in the reader's language ("Health1 શીલજ"); English when no other is written in Settings.
create or replace function crm_private.centre_in(p_centre uuid, p_lang text) returns text language sql stable set search_path to '' as $function$
  select case p_lang when 'gu' then coalesce('Health1 ' || nullif(c.name_gu, ''), c.name) when 'hi' then coalesce('Health1 ' || nullif(c.name_hi, ''), c.name) else c.name end from crm.centre c where c.id = p_centre $function$;

-- One word or short label in the reader's language, from the word list of the app; English when it is not there.
create or replace function crm_private.word_in(p_en text, p_lang text) returns text language sql stable set search_path to '' as $function$
  select coalesce((select case p_lang when 'gu' then nullif(t.gu, '') when 'hi' then nullif(t.hi, '') end from crm.translation t where p_lang in ('gu', 'hi') and lower(t.en) = lower(p_en) limit 1), p_en) $function$;
revoke execute on function crm_private.centre_in(uuid, text), crm_private.word_in(text, text) from public, anon;

select crm_private.put_in('crm_private.api_patient_bedside(text)', 'centre_in', array[
  '(select name from crm.centre where id = a.centre_id)', 'crm_private.centre_in(a.centre_id, v_lang)',
  '''name'', t.name) order by t.display_order)', '''name'', crm_private.word_in(t.name, v_lang)) order by t.display_order)',
  'jsonb_build_object(''name'', t.name, ''at'', r.created_at)', 'jsonb_build_object(''name'', crm_private.word_in(t.name, v_lang), ''at'', r.created_at)']);
select crm_private.put_in('crm_private.api_patient_survey_open(text)', 'centre_in', array[
  '(select name from crm.centre where id = l.centre_id)', 'crm_private.centre_in(l.centre_id, (select preferred_language from crm.person where id = l.person_id))',
  '''name'', t.name) order by', '''name'', crm_private.word_in(t.name, (select preferred_language from crm.person where id = l.person_id))) order by']);
select crm_private.put_in('crm_private.api_document_list(text)', 'centre_in', array['(select name from crm.centre where id = l.centre_id)', 'crm_private.centre_in(l.centre_id, pe.preferred_language)']);
select crm_private.put_in('crm_private.api_education_page(text)', 'centre_in', array['(select name from crm.centre where id = l.centre_id)', 'crm_private.centre_in(l.centre_id, l.language)']);
select crm_private.put_in('crm_private.api_family_page(text)', 'centre_in', array['(select name from crm.centre where id = d.centre_id)', 'crm_private.centre_in(d.centre_id, l.language)']);
select crm_private.put_in('crm_private.api_loyalty_card(text)', 'centre_in', array['(select name from crm.centre where id = c.centre_id)', 'crm_private.centre_in(c.centre_id, (select preferred_language from crm.person where id = c.holder_person_id))']);
select crm_private.put_in('crm_private.api_outcome_page(text)', 'centre_in', array['(select name from crm.centre where id = f.centre_id)', 'crm_private.centre_in(f.centre_id, pe.preferred_language)']);
select crm_private.put_in('crm_private.api_teleconsult_page(text)', 'centre_in', array['(select name from crm.centre where id = a.centre_id)', 'crm_private.centre_in(a.centre_id, (select preferred_language from crm.person where id = t.person_id))']);
select crm_private.put_in('crm_private.visit_pass_page(text)', 'centre_in', array[
  'v_centre text;', 'v_centre text; v_lang text;',
  'select name into v_centre from crm.centre where id = v.centre_id;', 'select preferred_language into v_lang from crm.person where id = v.person_id; v_centre := crm_private.centre_in(v.centre_id, v_lang);',
  '''ward'', v_ward,', '''language'', v_lang, ''ward'', crm_private.word_in(v_ward, v_lang),']);
