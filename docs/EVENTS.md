# H1 Connect — event list (v1)

Every state change in H1 Connect writes one row to `crm.event`. The journey engine reads those rows to move the stage, start clocks, create tasks and queue messages. Other Health1 software reads the same events through the API and webhooks in `docs/API.md`.

This is the published list for version 1. It is drawn from BUILD_PLAN sections 3 to 13 and 22. An event is added here before any code raises it.

`crm.event` is the system event log. Conferences and camps live in the `programme_*` tables and are unrelated to it.

## 1. Rules

- **Append-only.** A row is never updated or deleted. A mistake is corrected by a new event.
- **One change, one event.** A staff action, a connector message and an engine step each write exactly one event.
- **Names are fixed.** Lower case, dot-separated, `<thing>.<what happened>` in the past tense: `bed.assigned`, `opd.visit.completed`. A name is never reused with a new meaning.
- **Same event, whoever raises it.** Until a connector is live, a staff action raises the event. When the connector arrives it raises the same event with the same payload, and the manual button is removed.
- **Staff screens never move a stage.** They call a server action that writes an event. A stage is moved by hand only through `journey.stage.overridden`, which needs a reason.
- **No personal details in the payload.** A payload carries ids, codes, times and amounts. Names, mobile numbers, addresses and clinical text stay in their own tables under row-level security.
- **Amounts** are integers in paise. **Times** are UTC in ISO 8601.
- **Safe to send twice.** Each event has an `idempotency_key`. A second event with the same key is ignored.
- **Versioned.** A payload may gain optional fields within a version. Removing or renaming a field makes a new `version`.

## 2. Envelope

Every event has these fields. The payload tables below list only what is specific to each event.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | uuid | Event id |
| `name` | text | From this list |
| `version` | int | Payload version, starts at 1 |
| `occurred_at` | timestamptz | When it happened in the real world |
| `recorded_at` | timestamptz | When the row was written |
| `centre_id` | uuid | Centre it belongs to. Every event has one |
| `person_id` | uuid, optional | The person. Empty only for events about no patient (a bed going under maintenance) |
| `health1_id` | text, optional | The person's lifelong Health1 ID |
| `speciality_id` | uuid, optional | Speciality |
| `consultant_id` | uuid, optional | Consultant |
| `subject_type` | text | The record the event is about: `lead`, `appointment`, `opd_visit`, `admission_case`, `admission`, `bed`, `ot_booking`, `discharge_case`, `task`, … |
| `subject_id` | uuid | Id of that record |
| `actor_type` | text | `staff`, `patient`, `connector`, `engine`, `api` |
| `actor_id` | uuid, optional | Staff id, connector id or API key id |
| `source` | text | `screen`, `connector:<name>`, `engine`, `api`, `import` |
| `correlation_id` | uuid | Shared by every event of one journey |
| `causation_id` | uuid, optional | The event that led to this one |
| `idempotency_key` | text | Unique per event |
| `is_override` | boolean | True when staff overrode the engine |
| `override_reason` | text, optional | Required when `is_override` is true |
| `payload` | jsonb | See below |

`crm.event` is partitioned by month on `occurred_at`.

## 3. Person and consent

| Event | Raised when | Payload |
| --- | --- | --- |
| `person.created` | A Health1 ID is issued | `entry_point` (`admission:unknown` for a patient nobody could name), `household_id?` |
| `person.updated` | Demographics change. Also when a manager corrects a death that was written down by mistake (`fields_changed` is `died_on`); what was ended is booked again by hand | `fields_changed[]` |
| `person.duplicate.flagged` | The duplicate check finds a likely match | `matched_person_id`, `match_on[]` (`mobile`, `name`, `dob`), `score` |
| `person.merged` | Two records are merged | `kept_person_id`, `merged_person_id`, `merge_log_id` |
| `person.unmerged` | A merge is reversed | `merge_log_id` |
| `person.died` | A desk writes down that the patient has died, or the ward marks the stay with it. Everything still planned for the patient ends: appointments, operations, enquiries, calls, messages, family links | `died_on` |
| `person.identifier.added` | ABHA, PMJAY or policy number recorded | `identifier_type` |
| `household.linked` | A person joins a household | `household_id`, `relationship` |
| `consent.granted` | Consent recorded | `purpose`, `channel`, `wording_version` |
| `consent.withdrawn` | Consent withdrawn | `purpose`, `channel` |

## 4. Acquire

| Event | Raised when | Payload |
| --- | --- | --- |
| `touch.recorded` | Any click, form, call or message arrives | `touch_id`, `source_code`, `campaign_id?`, `ad_id?`, `landing_page_id?`, `click_id_type?` |
| `lead.created` | A new enquiry exists | `lead_id`, `source_code`, `campaign_id?`, `referrer_id?`, `camp_id?`, `preferred_centre_id?`, `concern_code?`, `language?` |
| `lead.enquiry.repeated` | A known person enquires again | `lead_id`, `touch_id`, `source_code` |
| `lead.assigned` | An owner is set or changed | `lead_id`, `owner_staff_id`, `rule` (`round_robin`, `manual`, `reassigned_late`, `took_the_call` for whoever answered the patient's call) |
| `lead.scored` | The score is set or changes | `lead_id`, `score`, `rule_version` |
| `lead.contact.attempted` | A call or message was tried and not answered | `lead_id`, `channel`, `attempt_no` |
| `lead.contacted` | First real contact is made | `lead_id`, `channel`, `response_seconds` |
| `lead.callback.set` | A callback time is fixed | `lead_id`, `due_at` |
| `lead.closed` | The lead is closed | `lead_id`, `reason_code`, `deferred_until?` |
| `lead.reopened` | A closed lead is opened again | `lead_id`, `reason` |
| `campaign.text.ready` | Somebody says that the text of an advertisement is ready to use | `campaign_id`, `text_id`, `place`, `language`, `by_model` |
| `landing_page.created` | A landing page is made | `landing_page_id`, `campaign_id`, `slug` |
| `landing_page.published` | A page is put live | `landing_page_id`, `slug` |
| `landing_page.unpublished` | A page is taken down | `landing_page_id`, `slug` |

## 5. Conversations

| Event | Raised when | Payload |
| --- | --- | --- |
| `call.started` | A call begins | `call_id`, `direction`, `lead_id?` |
| `call.ended` | A call ends | `call_id`, `duration_seconds`, `disposition_code`, `recording_id?` |
| `call.missed` | An inbound call is missed or abandoned | `call_id`, `number_dialled` |
| `call.recording.attached` | A recording is tied to a call | `call_id` |
| `call.scored` | A call is scored against the scorecard in use | `call_id`, `score_id`, `scorecard_version`, `total`, `critical_fail`, `source` |
| `call.score.overridden` | A supervisor changes a score, with a reason | `call_id`, `score_id`, `from_total`, `to_total` |
| `whatsapp.message.received` | A WhatsApp message arrives | `message_id`, `conversation_id` |
| `whatsapp.message.sent` | A WhatsApp message leaves | `message_id`, `template_code?` |
| `whatsapp.message.failed` | Delivery fails | `message_id`, `error_code` |
| `sms.sent`, `email.sent` | A fallback message leaves | `message_id`, `template_code?` |
| `conversation.assigned` | A chat gets an owner | `conversation_id`, `owner_staff_id` |
| `social.message.received` | A DM, comment or mention arrives | `social_message_id`, `platform`, `post_id?` |
| `review.received` | A public review arrives or is added by hand | `review_id`, `rating`, `consultant_id?` |
| `review.replied` | The reply posted on the platform is recorded | `review_id`, `rating` |

## 6. Convert: appointments and OPD

| Event | Raised when | Payload |
| --- | --- | --- |
| `appointment.booked` | A slot is booked | `appointment_id`, `lead_id?`, `slot_start`, `type_code`, `booked_via` |
| `appointment.rescheduled` | The slot changes. `came` when the patient came on another day than the booked one | `appointment_id`, `from_slot_start`, `to_slot_start`, `came?`, `from_consultant_id?` |
| `appointment.cancelled` | Cancelled | `appointment_id`, `reason_code`, `cancelled_by` |
| `appointment.reminder.sent` | A reminder leaves | `appointment_id`, `hours_before` |
| `appointment.no_show` | The patient did not come | `appointment_id` |
| `appointment.waitlist.offered` | A freed slot is offered | `appointment_id`, `slot_start` |
| `opd.visit.arrived` | Check-in at the desk or kiosk | `visit_id`, `appointment_id?`, `token_no`, `walk_in` |
| `opd.visit.vitals_done` | Vitals recorded | `visit_id` |
| `opd.visit.called_in` | Patient enters the consult room, or the doctor starts the video call | `visit_id`, `appointment_id?`, `video?` |
| `opd.visit.called_again` | The token shows and sounds once more in the waiting room | `visit_id` |
| `opd.visit.not_here` | Called to the doctor and not there: back to waiting, behind those who are here. By video: nobody in the call, the booking stands again | `visit_id`, `video?`, `appointment_id?` |
| `opd.visit.here_again` | A patient who was not there when called is back | `visit_id` |
| `opd.visit.left_unseen` | The patient gave up waiting and went home. A return visit is opened and the call centre calls the same day | `visit_id`, `waited_minutes?`, `followup_task_id`, `video?` (the doctor was not in the call) |
| `opd.visit.consult_ended` | Consult ends | `visit_id` |
| `opd.visit.outcome.recorded` | The outcome is picked | `visit_id`, `outcome_code`, `followup_on?` |
| `opd.visit.completed` | The visit closes | `visit_id`, `outcome_code`, `waited_seconds` |
| `investigation.advised` | Tests advised at OPD | `visit_id`, `order_count` |
| `cross_referral.created` | Referred to another speciality | `cross_referral_id`, `to_speciality_id` |
| `cross_referral.completed` | The other speciality saw the patient | `cross_referral_id`, `visit_id` |

## 7. Convert: OPD to admission

| Event | Raised when | Payload |
| --- | --- | --- |
| `admission.advised` | The consultant advises admission | `admission_case_id`, `visit_id`, `procedure_id?`, `urgency_code`, `expected_stay_days`, `room_type_code` |
| `counselling.done` | A counselling session is logged | `admission_case_id`, `concern_codes[]` |
| `estimate.shared` | An estimate goes to the patient | `admission_case_id`, `estimate_id`, `version_no`, `amount_paise`, `payer_type` |
| `estimate.revised` | A new version is made | `admission_case_id`, `estimate_id`, `version_no`, `amount_paise`, `change_percent` |
| `estimate.accepted` | The patient accepts | `admission_case_id`, `estimate_id`, `version_no` |
| `payer.confirmed` | The payer is checked | `admission_case_id`, `payer_id`, `payer_type` |
| `decision.captured` | The patient's position is logged | `admission_case_id`, `decision_code` (`date_given`, `thinking`, `comparing`, `declined`) |
| `discount.requested` | A discount is asked for | `discount_request_id`, `admission_case_id`, `amount_paise`, `reason_code` |
| `discount.approved` | The unit head approves | `discount_request_id`, `approved_amount_paise` |
| `discount.rejected` | The unit head declines | `discount_request_id`, `reason` |
| `consultant.callback.requested` | A hesitant patient asks to speak to the doctor | `admission_case_id` |
| `consultant.callback.done` | The call is made | `admission_case_id` |
| `admission.date.booked` | An admission date is fixed | `admission_case_id`, `admit_on`, `checklist_instance_id` |
| `admission.case.lost` | The case is closed without admission | `admission_case_id`, `reason_code`, `went_to?`, `quoted_amount_paise?` |

## 8. Admit

| Event | Raised when | Payload |
| --- | --- | --- |
| `checklist.started` | A checklist is generated | `checklist_instance_id`, `template_id`, `template_version`, `item_count` |
| `checklist.item.done` | An item is completed | `checklist_instance_id`, `item_id`, `group_code` |
| `checklist.item.waived` | An item is waived | `checklist_instance_id`, `item_id`, `reason` |
| `checklist.item.blocked` | An item cannot proceed | `checklist_instance_id`, `item_id`, `reason` |
| `preadmission.cleared` | Every item is done or waived | `admission_case_id`, `checklist_instance_id`, `readiness_score` |
| `deposit.collected` | A deposit is taken | `admission_case_id`, `amount_paise` |
| `preauth.requested` | Cashless or PMJAY approval is asked for | `admission_case_id`, `payer_id`, `amount_paise` |
| `preauth.approved` | Approval arrives | `admission_case_id`, `approved_amount_paise` |
| `preauth.queried` | The payer asks a question | `admission_case_id`, `query_code` |
| `preauth.rejected` | Approval is refused | `admission_case_id`, `reason_code` |
| `bed.reserved` | A bed is held | `bed_id`, `admission_case_id` |
| `patient.arrived` | The patient reaches the gate or desk | `admission_id`, `admission_case_id` |
| `admission.completed` | Registration is done | `admission_id`, `admission_case_id`, `admission_type` (`planned`, `emergency`, `direct`, `day_care`) |
| `bed.assigned` | The patient is given a bed | `bed_id`, `admission_id`, `ward_id` |
| `ward.handover.accepted` | The ward nurse accepts | `admission_id`, `arrival_to_bed_seconds` |

## 9. In-stay

| Event | Raised when | Payload |
| --- | --- | --- |
| `bed.transferred` | The patient moves bed | `admission_id`, `from_bed_id`, `to_bed_id` |
| `bed.blocked` | A bed is taken out of use | `bed_id`, `status` |
| `bed.unblocked` | A bed returns to use | `bed_id` |
| `room.change.requested` | Upgrade or downgrade asked for | `admission_id`, `to_room_type_code`, `tariff_difference_paise` |
| `daily_plan.recorded` | The plan is entered at rounds | `admission_id`, `plan_date`, `expected_discharge_on` |
| `expected_discharge.changed` | The expected date moves | `admission_id`, `from_date`, `to_date` |
| `flag.raised` | Staff raise a flag on a stay | `admission_id`, `flag_code` |
| `flag.cleared` | Staff clear a flag | `admission_id`, `flag_code` |
| `ot.slot.booked` | A theatre or cath lab slot is booked | `ot_booking_id`, `theatre_id`, `slot_start`, `duration_minutes`, `procedure_id` |
| `ot.slot.changed` | The slot moves | `ot_booking_id`, `from_slot_start`, `to_slot_start`, `reason_code` |
| `ot.slot.cancelled` | The case is cancelled | `ot_booking_id`, `reason_code` |
| `ot.case.sent_for` | The patient is called to theatre | `ot_booking_id` |
| `ot.case.in` | The patient is in theatre | `ot_booking_id` |
| `ot.case.anaesthesia_started` | Anaesthesia begins | `ot_booking_id` |
| `ot.case.started` | Incision | `ot_booking_id` |
| `ot.case.ended` | Closure | `ot_booking_id` |
| `ot.case.out` | Out to recovery or ICU | `ot_booking_id`, `to` (`recovery`, `icu`, `ward`) |
| `ot.case.delayed` | A case starts late | `ot_booking_id`, `reason_code`, `delay_minutes` |
| `order.placed` | A lab, radiology or pharmacy order is placed | `order_id`, `order_type`, `urgency_code` |
| `order.sample_taken` | Sample taken or patient sent | `order_id` |
| `order.done` | The test is done | `order_id` |
| `order.reported` | The result is ready | `order_id`, `turnaround_seconds` |
| `order.critical` | A critical result | `order_id` |
| `cross_consult.requested` | Another speciality is asked to see the patient | `cross_consult_id`, `to_speciality_id` |
| `cross_consult.responded` | They respond | `cross_consult_id`, `response_seconds` |
| `service_request.raised` | Patient, family or nurse raises a request | `service_request_id`, `type_code`, `raised_via` (`bedside_qr`, `whatsapp`, `staff`) |
| `service_request.closed` | The request is done | `service_request_id`, `closed_seconds` |
| `round.recorded` | A happiness round is done | `round_entry_id`, `ratings` (`doctor`, `nursing`, `room`, `food`, `billing`), `has_comment` |
| `complaint.opened` | A low rating or a complaint | `complaint_id`, `origin`, `department_code` |
| `complaint.closed` | The complaint is closed with a note | `complaint_id`, `closed_seconds` |
| `interim_bill.updated` | A new running total | `admission_id`, `total_paise`, `source` (`upload`, `entry`, `connector`) |
| `deposit.topup.requested` | The bill crosses the set share of deposit | `admission_id`, `amount_paise` |
| `enhancement.requested` | More approval is asked for | `admission_id`, `amount_paise` |
| `enhancement.approved` | It is approved | `admission_id`, `approved_amount_paise` |
| `flag.raised` | An automatic flag goes up | `flag_id`, `flag_code` |
| `flag.cleared` | The flag comes down | `flag_id` |

## 10. Discharge

| Event | Raised when | Payload |
| --- | --- | --- |
| `discharge.planned` | Marked for tomorrow at the evening round | `admission_id`, `planned_on` |
| `discharge.marked` | The consultant marks fit for discharge. Starts the clock | `discharge_case_id`, `admission_id`, `discharge_type` (`routine`, `against_advice`, `referred_out`, `death`) |
| `discharge.step.started` | A step's clock starts | `discharge_case_id`, `step_code` |
| `discharge.step.completed` | A step is done or marked not needed | `discharge_case_id`, `step_code`, `skipped`, `seconds_taken` |
| `discharge.step.delayed` | A step passes its target | `discharge_case_id`, `step_code`, `reason_code` |
| `discharge.summary.signed` | The summary is signed | `discharge_case_id` |
| `pharmacy.cleared` | Medicines and returns are cleared | `discharge_case_id` |
| `bill.finalised` | The final bill is ready | `admission_id`, `amount_paise` |
| `claim.approved` | Final cashless approval | `admission_id`, `approved_amount_paise` |
| `claim.queried` | The payer asks a question at final approval | `admission_id`, `query_code` |
| `bill.settled` | Payment or settlement is done | `admission_id`, `paid_paise`, `payer_paid_paise` |
| `discharge.counselling.done` | Medicines, diet and warning signs explained | `discharge_case_id` |
| `gate_pass.issued` | Gate pass given | `discharge_case_id` |
| `patient.left` | The patient leaves the gate. Stops the clock | `discharge_case_id`, `total_seconds` |
| `bed.released` | The bed is vacated. Starts housekeeping | `bed_id`, `admission_id` |
| `bed.cleaning.started` | Housekeeping begins | `bed_id` |
| `bed.ready` | The bed is ready | `bed_id`, `turnaround_seconds` |

## 11. After

| Event | Raised when | Payload |
| --- | --- | --- |
| `followup.plan.created` | A plan is set at discharge or after OPD | `plan_id`, `template_id`, `task_count` |
| `followup.due` | A follow-up step falls due | `followup_task_id`, `step_code`, `due_at` |
| `followup.done` | The call or visit happens | `followup_task_id`, `outcome_code` |
| `followup.missed` | The patient did not come or answer | `followup_task_id` |
| `followup.red_flag` | A worrying answer | `followup_task_id`, `flag_code` |
| `survey.sent` | A survey leaves | `survey_id`, `response_id` |
| `feedback.received` | A score arrives | `response_id`, `score`, `tag_codes[]` |
| `service_recovery.opened` | A score of 6 or lower | `case_id`, `response_id` |
| `service_recovery.closed` | An unhappy patient was called and it is settled, or the matter goes into the grievance register | `case_id`, `outcome` (`settled`, `grievance`, `declined`, `not_reached`), `grievance_id` when it went there |
| `review.requested` | The Google review link is sent | `centre_id`, `consultant_id?` |
| `outcome.recorded` | A day 90, 180 or 365 outcome score | `outcome_score_id`, `instrument_code` |
| `recall.due` | A recall rule picks the person | `recall_item_id`, `rule_id` |
| `recall.converted` | The recall leads to a booking | `recall_item_id`, `appointment_id` |
| `readmission.detected` | Admitted again within 30 days | `admission_id`, `previous_admission_id`, `days_between` |
| `homecare.handover.sent` | Handed to h1cares | `handover_id`, `service_codes[]` |
| `homecare.status.updated` | h1cares reports back | `handover_id`, `status_code` |

## 12. Network

| Event | Raised when | Payload |
| --- | --- | --- |
| `referral.received` | A referrer sends a patient (staff screen, or the doctor's own link) | `referral_id`, `referrer_id`, `raised_via` (`referrer_link` when sent from the link) |
| `referral.status.shared` | The referrer is told the status, with consent | `referral_id`, `status_code` |
| `insurance.request.created` | The cashless desk starts a pre-authorisation, more approval or final approval request | `insurance_request_id`, `kind`, `payer_id`, `requested_paise` |
| `insurance.request.sent` | The request is sent to the insurer | `insurance_request_id`, `kind`, `status`, `payer_id`, `requested_paise`, `approved_paise` |
| `insurance.request.query` | The insurer asks a question | same |
| `insurance.request.answered` | The question is answered | same |
| `insurance.request.decided` | The insurer approves, approves part or refuses | same |
| `insurance.request.withdrawn` | The request is withdrawn | same |
| `document.added` | Staff add a report, summary, bill or other paper to a patient's record | `document_id`, `kind`, `shared` |
| `document.shared` / `document.unshared` | Staff show a document to the patient on their link, or hide it | `document_id`, `kind` |
| `document.removed` | Staff take a document off the record (kept, marked removed) | `document_id`, `kind` |
| `document.viewed` | The patient opens a document from their link (actor `patient`, source `patient_link`) | `document_id`, `by` |
| `document.link.issued` | Staff make the patient's documents link (the old one stops) | `document_link_id` |
| `document.link.revoked` | Staff stop the patient's documents link | (none) |
| `corporate.contract.ending` | A corporate contract ends within 60 days and a renewal task is made (nightly) | `corporate_account_id`, `contract_id`, `ends_on`, `task_id` |
| `outcome.link.issued` | The follow-up desk makes a patient's link for outcome questions | `outcome_link_id`, `followup_task_id` |
| `teleconsult.link.issued`, `teleconsult.patient_joined` | Video-call link made for the patient; the patient tapped Join (again after the doctor had found nobody there) | `teleconsult_id`, `appointment_id` |
| `second_opinion.received`, `.assigned`, `.given`, `.shared`, `.cancelled` | A second-opinion request moves on | `second_opinion_id`, `ref`, `consultant_id`, `advice`, `how`, `note` |
| `health_check.booked`, `health_check.confirmed`, `health_check.arrived`, `health_check.tests_done`, `health_check.reviewed`, `health_check.done`, `health_check.no_show`, `health_check.cancelled` | A health check moves on | `health_check_id`, `plan`, `booked_for`, `note`, `by_system` |
| `health_check.moved` | A health check gets another day or time | `health_check_id`, `from`, `to` |
| `consultant.launch.started`, `consultant.launch.step_done`, `consultant.launch.step_reopened`, `consultant.launch.done`, `consultant.launch.stopped` | New consultant launch | `consultant_launch_id`, `consultant_id`, `joining_on`, `step`, `note` |
| `home_care.requested`, `.accepted`, `.cancelled`, `.visit.done`, `.visit.missed`, `.done`, `.call.done` | Home care after going home | `home_care_request_id`, `services`, `visit_no`, `note` |
| `visitor.pass.issued`, `visitor.pass.stopped` | A visitor or attendant pass is given or stopped | `visitor_pass_id`, `kind` |
| `education.sent` | Leaflets or videos sent to a patient | `education_link_id`, `items`, `language` |
| `family.update.posted`, `family.contact.added`, `family.contact.stopped`, `family.link.issued` | Family updates during a stay | `family_update_id`, `kind`, `source`, `family_contact_id`, `relation`, `family_link_id` |
| `appointment.confirm_call` | The day-before call for an appointment | `appointment_id`, `outcome` (confirmed, not_reached, wants_change), `note` |
| `admission_case.preop_call` | The day-before-admission call | `admission_case_id`, `outcome` (ready, needs_change, not_reached), `note` |
| `daycare.booked` | A day-care session or course is booked | `series_id`, `chair`, `sessions`, `first_at`, `purpose` |
| `daycare.arrived`, `daycare.in_chair`, `daycare.done`, `daycare.no_show`, `daycare.cancelled`, `daycare.booked` (undo) | A day-care session moves on | `session_id`, `series_id`, `cycle_no`, `note`, `later_cancelled`, `by_system` |
| `daycare.moved` | A session gets another day, time or chair, alone or with the rest of its course | `session_id`, `series_id`, `cycle_no`, `from`, `to`, `chair`, `sessions` (how many were moved) |
| `camp.screened` | A person is screened at a health camp | `camp_screening_id`, `campaign_id`, `flags`, `needs_doctor`, `lead_id` |
| `grievance.received` | A grievance is recorded, or a ward complaint enters the register | `grievance_id`, `ref_no`, `channel`, `category`, `severity` (`complaint_id` for ward complaints) |
| `grievance.acknowledged` / `assigned` / `investigated` / `resolved` / `closed` / `reopened` | A step on a grievance | `grievance_id`, `ref_no`, `severity` |
| `loyalty.card.issued` | A loyalty card is issued | `loyalty_card_id`, `tier`, `fee_paise`, `members` |
| `loyalty.card.renewed` | A card is renewed for a year | `loyalty_card_id`, `tier`, `fee_paise`, `ends_on` |
| `loyalty.card.tier_changed` | A card moves tier, by staff or by spend | `loyalty_card_id`, `from`, `to`, `by` (`staff` or `spend`), `fee_paise` or `spend_12m_paise` |
| `loyalty.card.cancelled` / `loyalty.card.expired` | A card is cancelled, or ends without renewal (nightly) | `loyalty_card_id` |
| `loyalty.member.added` / `loyalty.member.removed` | A family member joins or leaves the card | `loyalty_card_id` |
| `loyalty.bill.recorded` | A bill is saved on the card | `loyalty_card_id`, `ledger_id`, `area`, `amount_paise`, `discount_paise`, `free_used`, `points_redeemed`, `points_earned` |
| `loyalty.points.adjusted` | Points are corrected | `loyalty_card_id`, `points` |
| `loyalty.link.issued` | The family's card link is made | `loyalty_link_id` |
| `package.prices.loaded` | An admin loads package prices from a sheet | `rows`, `procedures_added`, `prices_added`, `prices_updated`, `rows_skipped` |
| `huddle.action.added` | An action agreed in the daily huddle is recorded; it becomes a task for its owner | `task_id`, `owner_staff_id`, `due_at`, `about` (the warning it answers) |
| `referrer.link.issued` | Staff make a referring doctor's own link (the old one stops) | `referrer_id`, `referrer_link_id` |
| `referrer.link.revoked` | Staff stop a referring doctor's link | `referrer_id` |
| `referrer.visit.logged` | A field visit is checked in | `referrer_visit_id`, `referrer_id` |
| `camp.registration.created` | Someone registers at a camp | `camp_registration_id`, `camp_id` |
| `corporate.contract.expiring` | A contract nears its end date | `corporate_account_id`, `expires_on` |

No event in this group carries a fee, commission or payout.

## 13. Programmes (conferences, CMEs, camps)

| Event | Raised when | Payload |
| --- | --- | --- |
| `programme.registration.created` | A delegate registers | `registration_id`, `programme_id`, `category_id` |
| `programme.registration.status.changed` | Approved, rejected, cancelled or transferred | `registration_id`, `from_status`, `to_status` |
| `programme.payment.received` | A fee is paid | `payment_id`, `registration_id`, `amount_paise` |
| `programme.checkin.recorded` | A badge is scanned | `checkin_id`, `registration_id`, `session_id?`, `scan_type` |
| `programme.certificate.issued` | A certificate is sent | `certificate_id`, `registration_id` |
| `programme.message.sent` | A broadcast leaves | `programme_message_id`, `segment`, `recipient_count` |

## 14. Engine

| Event | Raised when | Payload |
| --- | --- | --- |
| `journey.started` | A person enters a journey | `journey_definition_id`, `stage_code` |
| `journey.stage.changed` | The engine moves the stage | `from_stage_code`, `to_stage_code`, `rule_id` |
| `journey.stage.overridden` | Staff move the stage by hand | `from_stage_code`, `to_stage_code` (reason is in the envelope) |
| `journey.ended` | The journey closes | `end_code` |
| `task.created` | A work item is made | `task_id`, `task_type`, `owner_role`, `owner_staff_id?`, `due_at` |
| `task.assigned` | The owner changes | `task_id`, `owner_staff_id` |
| `task.completed` | The work is done | `task_id`, `in_time`, `seconds_taken` |
| `task.cancelled` | No longer needed | `task_id`, `reason` |
| `target.warned` | A step turns amber | `task_id`, `sla_policy_id` |
| `target.missed` | A step turns red | `task_id`, `sla_policy_id`, `late_seconds` |
| `escalation.raised` | It moves up a level | `escalation_id`, `task_id`, `level`, `to_role` |
| `escalation.closed` | Closed with a note | `escalation_id` |
| `notification.queued` | A message is queued | `notification_id`, `channel`, `template_code` |
| `notification.sent` | It leaves | `notification_id` |
| `notification.failed` | It fails after retries | `notification_id`, `attempts` |
| `connector.health.changed` | A connector goes up or down | `connector`, `status` |
| `webhook.failed` | An inbound webhook lands in the review queue | `webhook_inbox_id`, `connector`, `attempts` |
| `staff.synced` | HRMS sends a staff change | `staff_id`, `change` (`joined`, `role_changed`, `exited`) |
| `staff.signed_in` | A staff member signs in | `device_id` |

## 14a. Added with the patient line (25 Dec 2026)

| Event | Raised when | Payload |
| --- | --- | --- |
| `opd.visit.step_undone` | A step of a visit is taken back at the desk | `visit_id`, `from`, `to` |
| `opd.visit.check_in_undone` | A check-in is taken back on the same day: wrong patient or wrong doctor | `visit_id`, `appointment_id?`, `token_no` |
| `visit.due.created` | A visit is due: the doctor said "come back", or a referral to another Health1 doctor | `followup_task_id`, `kind` (`review`, `referral`), `due_on`, `visit_id` |
| `visit.due.planned` | The patient names a day for it | `followup_task_id`, `due_on` |
| `visit.due.booked` | An appointment is made for it | `followup_task_id`, `appointment_id` |
| `visit.due.arrived` | The patient came for it | `followup_task_id`, `visit_id` |
| `visit.due.declined` | The patient does not want to come | `followup_task_id`, `reason_code` |
| `ot.details.changed` | Implant, team or equipment of a booked operation changes | `ot_booking_id`, `implant_ready` |
| `expected_discharge.changed` | The day for going home changes, also when a prepared step is approved | `admission_id`, `from`, `to` |
| `task.tried` | A call did not reach the patient and will be tried again | `task_id`, `task_code`, `answer`, `attempt_no` |
| `desk.asked` | A desk asks another desk something about a patient | `desk_ask_id`, `to_role_id` |
| `desk.answered` | The answer is given | `desk_ask_id` |
| `ai.step.approved` | A person approves a step the AI desk prepared | `ai_action_id`, `rule`, `kind` (`message`, `doctor`, `bed`, `day`, `person`) |
| `emergency.announced` | A patient is told on the phone to come to the emergency, or rings again with a new time | `emergency_id`, `came_by` (`own`, `ambulance`, `108`, `sent`), `expected_at` |
| `emergency.closed` | The patient is here, needed no bed, or never came | `emergency_id`, `how` (`arrived`, `seen`, `no_show`), `admission_id` or `opd_visit_id` when they came |
| `second_opinion.assigned` / `second_opinion.given` / `second_opinion.cancelled` | A doctor is asked, gives the opinion, or it is called off | `second_opinion_id`, and `consultant_id`, `advice` or `note` |
| `second_opinion.shared` | The patient is told what the doctor thinks | `second_opinion_id`, `how` (`person`, `phone`), `answer` |
| `second_opinion.decided` | What the patient wants after hearing it | `second_opinion_id`, `decision` (`comes`, `thinking`, `no`), `on`, `appointment_id`, `admission_case_id`, `reason_code` |
| `home_care.visit.moved` / `home_care.visit.again` | A visit at home gets another day, or a missed one a new day | `home_care_request_id`, `visit_no`, `to` (`from` and `note` when moved) |
| `home_care.visit.done` / `home_care.visit.missed` / `home_care.accepted` / `home_care.cancelled` | A visit at home, or the request itself, moves on | `home_care_request_id`, `visit_no`, `note` |
| `home_care.done` / `home_care.call.done` | All visits are over, and then the call that asks how it went | `home_care_request_id`, `note` |
| `wall.screen.connected` / `wall.screen.changed` / `wall.screen.stopped` | A TV is connected with its number, shows something else, or is disconnected | `wall_screen_id`, `kind` (`opd`, `beds`, `stays`, `command`, `event`) |

Tests have one path for in-patients and OPD patients. Beside the names above there are `order.advised` (the doctor asks for a test at an OPD visit), `order.planned` (`planned_on`, or `outside`: true), `order.declined` (`reason_code`), `order.seen` (`next_step`: `fine`, `come_back`, `surgery`, `call_now`), `order.patient_told` and `order.cancelled`. `subject_type` is `order`, `subject_id` the row in `crm.care_order`.

The language model writes no events. Its log is `crm.ai_call`.

## 15. What leaves Health1

- **Meta and Google** receive three stage names only (`appointment_booked`, `visit_done`, `admitted`) with a hashed identifier. Diagnosis, speciality, procedure and amount are never sent.
- **Referrers** receive a status only (`seen`, `admitted`, `discharged`, `summary_shared`), and only with the patient's recorded consent.
- **Other Health1 software** receives the events its API key is scoped to (see `docs/API.md`, section 6).
- **The language model** (only when a key is set, and only when a person presses a button) receives text in which every name, number, date, hospital and doctor is replaced by a mark. Every text is kept in `crm.ai_call` before it is sent.

## 16. Phase 0 scope

Phase 0 builds the engine events (section 14) and the person and consent events (section 3), plus a dummy journey that uses `journey.*`, `task.*`, `target.*` and `escalation.*`. The rest of the list is raised from the phase that builds its screen. The table and its partitions leave room for all of them from day one.
