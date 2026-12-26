-- 0218: a loyalty card knows the family as it is today.
-- A fault: a card kept the family of the day it was issued. Whoever got a card alone, and whose wife or children were registered later with the same mobile number, could never put them on it ("Only family on the same record can join"), the relatives were not told that the family has a card, and a second card could be sold to the same family.
-- Now the family is always that of the holder's own record. crm.loyalty_card.household_id stays as it was on the day of issue; only the rule "one card for one family" uses it still.
-- Safe to run twice. Run it again after 0087 and every file that writes loyalty_card_live, loyalty_card_issue, loyalty_member_change or loyalty_for_person. Rollback: run those files again.

do $$ declare v text := pg_get_viewdef('crm.loyalty_card_live'::regclass, true); begin
  if position('p.household_id' in v) = 0 then
    if (length(v) - length(replace(v, '    c.household_id,', ''))) <> length('    c.household_id,') then raise exception 'loyalty_card_live is not what this migration expects'; end if;
    execute 'create or replace view crm.loyalty_card_live with (security_invoker = true) as ' || replace(v, '    c.household_id,', '    p.household_id,');
  end if;
end $$;

select crm_private.put_in('crm_private.loyalty_member_change(uuid,uuid,text)', 'v_family', array[
  $a$pe crm.person; v_n int;$a$, $b$pe crm.person; v_n int; v_family uuid;$b$,
  $a$    if c.household_id is null or pe.household_id is distinct from c.household_id then$a$, $b$    select h.household_id into v_family from crm.person h where h.id = c.holder_person_id;
    if v_family is null or pe.household_id is distinct from v_family then$b$]);

select crm_private.put_in('crm_private.loyalty_for_person(uuid)', 'ho.household_id', array[
  $a$     where coalesce(c2.household_id, c2.holder_person_id) = coalesce(pe.household_id, pe.id) and c2.status$a$, $b$     join crm.person ho on ho.id = c2.holder_person_id and (ho.id = pe.id or ho.household_id = pe.household_id) where c2.status$b$]);

select crm_private.put_in('crm_private.loyalty_card_issue(jsonb)', 'ho.household_id', array[
  $a$exists (select 1 from crm.loyalty_card c where coalesce(c.household_id, c.holder_person_id) = coalesce(pe.household_id, pe.id) and c.status$a$, $b$exists (select 1 from crm.loyalty_card c join crm.person ho on ho.id = c.holder_person_id where (ho.id = pe.id or ho.household_id = pe.household_id) and c.status$b$]);
notify pgrst, 'reload schema';
