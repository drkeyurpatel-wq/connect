-- 0168: the family's loyalty card is found in no time, however many cards there are.
--   The list of the OPD (crm.opd_visit_live, also behind the waiting-room screen) looked through every card for every patient of the day. With one card that is
--   nothing; with 3,000 cards and 270 patients the screen never opened. The same look-up is behind the priority in the queue and the token slip.
-- Who may see the tier does not change: only roles with the loyalty right.
-- Rollback: apply the view of 0087 and the function of 0087 again; the index may stay.

create index if not exists loyalty_card_holder_idx on crm.loyalty_card (holder_person_id) where deleted_at is null;

create or replace function crm_private.loyalty_card_of(p_person uuid) returns uuid language sql stable security definer set search_path to '' as $function$
  select c.id from crm.loyalty_card c
  where c.id in (select m.card_id from crm.loyalty_member m where m.person_id = p_person and m.removed_at is null and m.deleted_at is null
                 union all select h.id from crm.loyalty_card h where h.holder_person_id = p_person and h.deleted_at is null)
    and c.status = 'active' and c.deleted_at is null and c.ends_on >= (now() at time zone 'Asia/Kolkata')::date
  order by c.created_at desc limit 1
$function$;

create or replace view crm.opd_visit_live with (security_invoker = true) as
 select v.id, v.centre_id, c.name as centre_name, v.person_id, p.full_name, p.health1_id, p.mobile_masked, v.appointment_id, v.lead_id, v.consultant_id, co.full_name as consultant_name, v.speciality_id, sp.name as speciality_name,
    v.visit_date, v.token_no, v.is_walk_in, v.status, v.arrived_at, v.vitals_at, v.called_at, v.consult_ended_at, v.billing_done_at, v.left_at, o.code as outcome_code, o.name as outcome_name, v.outcome_note, v.followup_on, v.is_training,
    case when v.status = any (array['waiting'::text, 'vitals_done'::text]) then extract(epoch from now() - v.arrived_at)::integer when v.called_at is not null then extract(epoch from v.called_at - v.arrived_at)::integer else null::integer end as waited_seconds,
    crm_private.loyalty_priority(v.person_id) as loyalty_priority,
    case when v.centre_id = any ((select crm_private.centres_with('loyalty.view'))::uuid[]) then crm_private.card_tier(v.person_id) end as loyalty_tier
   from crm.opd_visit v join crm.person p on p.id = v.person_id join crm.centre c on c.id = v.centre_id join crm.consultant co on co.id = v.consultant_id
     left join crm.speciality sp on sp.id = v.speciality_id left join crm.visit_outcome o on o.id = v.outcome_id
  where v.deleted_at is null;
grant execute on function crm_private.card_tier(uuid) to authenticated, service_role;
