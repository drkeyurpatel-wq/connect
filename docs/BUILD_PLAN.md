# H1 Connect — CRM and patient journey: developer build plan

Dec 17, 2026 · @Keyur

## 1. What we are building

H1 Connect is one app that carries a person from the first ad click to the follow-up visit after discharge, on a single record that every desk in the hospital works from. It is a standalone product with its own database, and it is built so that it becomes the CRM and patient-flow module of the Health1 HMIS when that is ready.

| Stage | Starts when | Ends when | Main users |
| --- | --- | --- | --- |
| 1. Acquire | A person sees an ad, post, camp, referral or calls | A lead exists with a source and an owner | Marketing, call centre |
| 2. Convert | Lead is contacted | OPD visit done, and admission advised or closed | Call centre, front desk, OPD coordinator, counsellor |
| 3. Admit | Admission is advised | Patient is in a bed | Counsellor, admission desk, cashless desk, room coordinator |
| 4. In-stay | Patient is in a bed | Consultant marks fit for discharge | Nursing in-charge, OT/cath lab, diagnostics, patient coordinator, medical director |
| 5. Discharge | Fit for discharge | Patient leaves the gate | Nursing, billing, cashless desk, pharmacy, room coordinator |
| 6. After | Patient leaves | Follow-up visit done, feedback closed, recall set | Follow-up desk, home care, marketing |

What it replaces and absorbs:

- LeadSquared, for all centres.
- H1 Engage (journey automation) and Health1 Rounds (bedside happiness rounds) become parts of H1 Connect.
- The build lives in the existing connect repository (section 21). The earlier prototype code there is reference; the schema and screens are rebuilt to this plan.
- The Health1 patient app stays a separate front end and reads from H1 Connect.

Working basis for this plan:

- H1 Connect owns its data: patient master, leads, appointments, admissions, bed status, OT and cath lab slots, discharge steps, follow-ups. Staff work in it directly.
- Billing amounts, clinical notes, lab and radiology results belong to other Health1 software. H1 Connect holds their status and totals through defined connectors (section 13), and takes manual entry until each connector is live.
- Every table carries the centre, so one build serves Shilaj, Vastral, Modasa, Gandhinagar and each new centre and wellness clinic.

## 2. Build rules

These ten rules decide design arguments. A feature that breaks one goes back for rework.

1. **One person, one record.** A Health1 ID is created at first contact and stays for life. Lead, OPD visit, admission and follow-up are events on that record. Duplicate check on mobile number, name and date of birth at every entry point. A family shares a mobile number, so one number can hold several people.
2. **One screen per patient.** The Patient 360 screen shows the full timeline: every call, message, visit, estimate, admission step, bill status and feedback. Every desk opens the same screen and sees the part its role allows.
3. **Every stage has an owner and a clock.** Each step has one named owner, a target time and an escalation path. A step past its target turns amber, then red, and moves up the chain.
4. **Status is captured by doing the work.** A step is marked done by the action itself (call ended, bed assigned, bill finalised). Separate “update status” data entry is kept to the minimum.
5. **Each desk sees its own queue first.** Login opens a work list for that role: what is waiting on me, oldest first. Dashboards sit one tap away.
6. **Filters are the same everywhere.** Centre, team (Alpha, Bravo at Shilaj), speciality, consultant, payer type, source, date range. Same filter bar on every list and dashboard, and the choice stays as the user moves between screens.
7. **Phone first for floor staff.** Nursing, room coordinators, patient coordinators and consultants use it on a phone. Large buttons, few fields, plain words, English with Gujarati and Hindi labels switchable.
8. **Events in, events out.** Every state change writes an event (section 3). Other Health1 software reads those events and sends its own. Direct table access between apps is avoided.
9. **Money is traceable to source.** Every bill links back through admission, OPD visit and lead to the campaign, referrer or camp that produced it.
10. **Consent and audit by default.** Messaging consent is stored per person per channel. Every view and change of patient data is logged with user, time and device.

## 3. Architecture

H1 Connect is a standalone app on the same stack and login as the rebuilt HRMS and VPMS, organised in five layers so that the HMIS can absorb it layer by layer.

| Layer | What it holds | At HMIS fusion |
| --- | --- | --- |
| Patient master | Health1 ID, demographics, family links, consent, payer details | Becomes the HMIS patient master. One ID across all Health1 software from day one. |
| Journey engine | Stage definitions, checklists, owners, target times, escalation rules, all configurable per centre and speciality | Stays as is |
| Event spine | Append-only log of every state change, with a published event list and webhooks | Becomes the HMIS event bus |
| Work surfaces | Role work lists, boards, Patient 360, dashboards | Become HMIS screens under one menu |
| Connectors | One adapter per outside system: ads, WhatsApp, telephony, billing, OT, lab, radiology, pharmacy, ClaimOne, MedPay, HRMS | Internal connectors switch to direct HMIS calls; outside ones stay |

How the event spine works:

- Every change is an event with a fixed name, for example `lead.created`, `appointment.booked`, `opd.visit.completed`, `admission.advised`, `estimate.shared`, `preadmission.cleared`, `bed.assigned`, `ot.slot.booked`, `ot.case.started`, `ot.case.ended`, `discharge.marked`, `bill.finalised`, `claim.approved`, `bed.released`, `followup.due`, `feedback.received`.
- Each event carries Health1 ID, centre, speciality, consultant, actor, time and a small payload.
- The journey engine listens to events and moves the patient’s stage, starts clocks, creates tasks and sends messages. Staff never move a stage by hand unless they override, and an override needs a reason.
- Until a connector is live, the same event is raised by a staff action inside H1 Connect. When the connector arrives, the manual button is removed and nothing else changes.

Rules for the build:

- Postgres with row-level security by centre and role. All business rules in the database or server layer, none only in the browser.
- Journey definitions, checklists, target times, message templates and scoring rules live in configuration tables with an admin screen. A new speciality pathway is set up without a code release.
- Real-time updates on boards (bed board, OT board, discharge board) within 5 seconds of a change.
- Installable phone app (PWA) with offline capture for rounds and checklists, synced when the network returns.
- Public API with keys per integration, versioned from v1. The dev team publishes the event list and API document before building screens.
- Staff sign in with mobile number and PIN, using the HRMS employee record. Access ends automatically when HRMS marks an exit.

## 4. Roles and home screens

Each role lands on its own work list. Nineteen roles cover every desk named in the brief.

| Role | Home screen | Main actions |
| --- | --- | --- |
| CMD / Group CEO | Group cockpit: funnel, occupancy, discharge clock, red flags, all centres | Drill to any patient, consultant or campaign |
| Unit CEO / COO | Same cockpit for own centre | Approve discounts, clear escalations |
| Team lead (Alpha, Bravo) | Team cockpit: own specialities only | Track admissions and revenue against target |
| Medical Director | Clinical board: long-stay, ICU, re-admissions, delayed OT starts, complaints | Assign, escalate to consultant |
| Marketing head | Campaigns, spend, cost per lead, cost per admission | Launch landing pages, review ads and social |
| Call centre agent | Lead queue with dialler | Call, WhatsApp, book appointment, set callback |
| Front desk / OPD coordinator | Today’s appointments and walk-ins | Check in, register, mark visit done |
| Consultant | My day: OPD list, in-patients, OT list, advised-to-admit list | Advise admission, mark fit for discharge, see own numbers |
| Counsellor (financial and admission) | Advised-to-admit pipeline | Share estimate, capture decision, run pre-admission checklist |
| Cashless / PMJAY desk | Pre-auth and approval queue | Record approval status (linked to ClaimOne) |
| Admission desk | Expected admissions today | Complete admission, hand over to ward |
| Room coordinator | Live bed board | Assign, transfer, block, release beds; housekeeping status |
| Nursing in-charge | Ward board: patients, pending tasks, discharge steps | Mark nursing steps, raise service requests |
| Patient coordinator (per vertical) | My patients across OPD, ward, OT | Own the journey, do rounds, close complaints |
| OT / cath lab coordinator | OT and cath lab board | Book slots, mark case in, start, end, out |
| Diagnostics desk (lab, radiology) | Pending orders by patient and urgency | Mark sample taken, done, reported |
| Billing | Interim bills, discharge billing queue | Mark bill ready, finalised, settled |
| Pharmacy | Discharge medicine and return queue | Mark cleared |
| Follow-up desk / home care | Due follow-ups and post-discharge calls | Call, book, hand over to home care |

Access rules:

- Permissions are per role, per centre, per field. Financial figures, clinical notes and contact details are separate permission groups.
- A consultant sees own patients and own numbers. A team lead sees own team. Unit heads see own centre. Group roles see all.
- One person can hold several roles and switch from the header.

## 5. Stage 1: Acquire

Every enquiry from every channel lands in one inbox within 60 seconds, with its source, an owner and a response clock.

### 5.1 Lead inbox

- Sources wired in: website forms, landing pages, Meta lead forms, Google lead forms, WhatsApp, inbound calls, missed calls, website chat, Google Business Profile messages and calls, Instagram and Facebook DMs and comments, listing sites (Practo, Justdial), camps, referrer app, corporate desk, walk-in enquiry at front desk, manual entry, bulk upload.
- Captured on every lead: name, mobile, city, speciality or concern, preferred centre, language, source, campaign, ad, keyword, landing page, click ID, device, first-touch and last-touch.
- Duplicate handling: a repeat enquiry attaches to the existing person as a new enquiry, keeps the original source and adds the new touch.
- Assignment rules: by centre, speciality, language, shift and agent load, with round-robin and a cap per agent. Unattended leads reassign after the target time.
- Response target: first call or WhatsApp in 5 minutes during working hours; auto-reply plus callback queue after hours.
- Lead score from 0 to 100 from source quality, concern (surgical, medical, health check), payer type, distance, engagement and past history. High-score leads jump the queue.
- Lead stages: New, Attempted, Contacted, Appointment booked, Visit done, Admission advised, Admitted, Closed. Closed needs a reason from a fixed list (price, went elsewhere, not reachable, not relevant, wrong number, outside service area, deferred with date).
- Views: list, board by stage, calendar of callbacks. Saved filters per user.

### 5.2 Landing pages and forms

- Page builder with Health1 templates: speciality page, doctor page, procedure package, health check, camp registration, second opinion, international patient.
- Blocks: hero, doctor cards, package price, testimonials, FAQs, map, form, click-to-call, click-to-WhatsApp, appointment slot picker.
- Hosted on the Health1 domain, loads in under 2 seconds on mobile, English, Gujarati and Hindi versions of each page.
- Every page carries campaign tags automatically. A/B versions with traffic split and a winner by cost per booked appointment.
- Form builder with conditional fields, consent tick box, spam protection and instant thank-you message on WhatsApp.
- QR codes and short links per hoarding, newspaper ad, camp banner and referrer, so offline spend is tracked the same way.
- Dynamic number insertion: each campaign shows its own phone number, so calls are attributed.

### 5.3 Ads manager

- Connect Meta Ads and Google Ads accounts (YouTube included) through their official APIs. LinkedIn optional for corporate tie-ups.
- Daily sync of campaign, ad set, ad, keyword, spend, impressions, clicks.
- One table joins spend to outcomes: leads, contacted, appointments, visits, admissions, billed revenue, by campaign, ad, keyword, centre, speciality and consultant.
- Measures: cost per lead, cost per appointment, cost per visit, cost per admission, revenue per rupee spent.
- Offline conversions sent back to Meta and Google at three points (appointment booked, visit done, admitted) so the platforms optimise for patients, not form fills. Only the stage name and a hashed identifier are sent. Diagnosis, speciality and amounts stay inside Health1.
- Budget and pacing view per centre and speciality against monthly plan, with alerts on overspend and on campaigns with zero leads in 48 hours.
- Offline spend ledger: hoardings, print, radio, camps, sponsorships, each with cost, dates and its QR or phone number.
- Creative library with approval flow and performance per creative.
- Phase 1 reads and reports. Creating and pausing campaigns from inside H1 Connect comes in a later phase.

### 5.4 Social media manager

- Content calendar across Facebook, Instagram, YouTube, LinkedIn and Google Business Profile, per centre and per consultant.
- Draft, review, approve, schedule, publish. Approval by marketing head; medical claims need Medical Director sign-off.
- Asset library: doctor videos, patient stories with signed consent attached, festival and health-day templates.
- Unified social inbox: comments, DMs and mentions from all pages in one queue. One tap turns a message into a lead with the post as its source.
- Saved replies, sentiment tag, and escalation of complaints to the patient coordinator.
- Google reviews and ratings per centre and per consultant, with reply from inside the app and alerts on any rating of 3 stars or lower.
- Post-level results: reach, engagement, leads and appointments per post, and which consultant’s content brings patients.
- Publishing uses each platform’s official API. If the scheduling tool already in use covers publishing well, connect it and build the inbox, lead conversion and attribution natively.

### 5.5 Call centre

Detailed scope for call ingest, transcripts, quality scores and the follow-up queue: [Call Centre Module](call-centre-module.md).

- Dialler embedded in the lead screen (current telephony: DialShree). Click to call, hold, transfer, conference with consultant’s assistant.
- Screen pop on inbound: the caller’s Patient 360 opens before the agent answers.
- IVR menu by centre and need (appointment, emergency, reports, billing). Emergency calls route straight to the centre’s emergency desk.
- Missed calls and abandoned calls create a callback task due in 10 minutes.
- Recording on every call, linked to the lead. Automatic transcript, summary and disposition suggestion.
- Outbound lists: follow-ups, no-shows, advised-not-admitted, health check renewals, camp registrants.
- Agent scorecard: calls, talk time, first response time, appointments booked, show rate, quality score from call audits.

### 5.6 WhatsApp

- Official WhatsApp Business API through the current provider. One number per centre plus a group number.
- Shared team inbox with assignment, internal notes and the 24-hour session rule handled by the app.
- Template library with approval status: appointment confirmation, reminder, location pin, estimate, pre-admission list, discharge summary link, follow-up, feedback.
- Self-service menu: book or change an appointment, doctor timings, directions, package prices, report status, speak to a person.
- Opt-in and opt-out stored per person. Opt-out is honoured across all campaigns at once.

## 6. Stage 2: Convert

This stage turns an enquiry into an OPD visit and an OPD advice into an admission. Both conversions are measured per consultant.

### 6.1 Appointments

- Consultant calendar per centre: OPD days, slot length, capacity per slot, leave and OT blocks pulled from the OT board and HRMS leave.
- Booking from call centre, front desk, WhatsApp menu, website, landing page, patient app and referrer app, all into one calendar.
- Appointment types: new, follow-up, procedure, health check, teleconsult, second opinion.
- Confirmation on booking, reminder 24 hours and 2 hours before with location pin and one-tap reschedule.
- No-show handling: a no-show creates a callback task the same day and drops into a win-back list.
- Waitlist: a cancelled slot is offered to the next person on the list automatically.
- Overbooking rule per consultant based on that consultant’s own no-show rate.

### 6.2 OPD visit

- Check-in at front desk or by QR at a kiosk. Token and live queue on the waiting-area screen and on the patient’s phone.
- Timestamps: arrived, vitals done, called in, consult ended, billing done, left. Waiting time per consultant and per hour of day is reported.
- Walk-ins are registered as leads with source “walk-in” and the reason they chose Health1 (asked once, fixed list).
- Consult outcome is mandatory before the visit closes, picked by the consultant or the OPD coordinator: medicines only, investigations advised, follow-up on date, procedure or surgery advised, admission advised, referred to another speciality, referred out.
- Investigations advised but not done the same day create a task for the OPD coordinator.
- Cross-referral inside Health1 creates an appointment request for the other speciality and is tracked to completion.

### 6.3 OPD to IPD conversion

“Admission advised” opens an admission case. The case is owned by a counsellor and stays open until the patient is admitted or the case is closed with a reason.

| Step | Owner | Target time | Output |
| --- | --- | --- | --- |
| Advice recorded: procedure, urgency, expected stay, room type, implant or special items | Consultant or OPD coordinator | Before the patient leaves the OPD | Admission case created |
| Counselling session | Counsellor | Same visit | Patient’s questions and concerns logged |
| Estimate shared: package or itemised, by room type and payer | Counsellor, from the tariff master | Within 30 minutes | Estimate PDF on WhatsApp, version saved |
| Payer check: cash, insurance, corporate, PMJAY eligibility | Cashless desk | Same day | Payer confirmed, documents list sent |
| Decision captured | Counsellor | At each contact | Date given, thinking, comparing, declined |
| Follow-up calls | Counsellor | Day 1, 3, 7, 15, 30 | Each call logged with outcome |
| Consultant call-back for hesitant patients | Consultant | Within 24 hours of request | Logged |
| Admission date booked | Counsellor | On decision | Pre-admission checklist starts (section 7) |

What the screen shows:

- Pipeline board: Advised, Estimate shared, Deciding, Date booked, Admitted, Lost. Value of each card is the estimate amount.
- Ageing in days on every card, coloured by urgency of the procedure.
- Lost reasons from a fixed list: cost, went to another hospital (name captured), wants second opinion, insurance issue, family decision pending, fear, improved with medicines, not reachable.
- Discount requests go to the unit head for approval inside the app, with the estimate and the reason attached.
- Second-opinion and finance options (EMI partner, staged payment) offered from the same screen.

Numbers tracked per consultant, speciality, counsellor and centre:

- OPD visits, admissions advised, admissions done, conversion %, median days from advice to admission.
- Estimate value advised, converted and lost, in ₹.
- Lost reasons split, and where lost patients went.

## 7. Stage 3: Admit

A planned patient arrives with every clearance done and reaches the bed within 30 minutes of arrival.

### 7.1 Pre-admission checklist

The checklist is generated from a template chosen by procedure, payer type and centre. Each item has an owner, a due time counted back from the admission date, and a status of pending, done, waived (with reason) or blocked.

| Group | Items | Owner |
| --- | --- | --- |
| Identity and documents | Photo ID, address proof, insurance card or policy, PMJAY card, corporate letter, previous reports uploaded | Counsellor |
| Money | Estimate accepted, deposit collected or waived, payer confirmed, pre-authorisation or PMJAY admission approval requested and received | Counsellor, cashless desk |
| Clinical readiness | Pre-operative investigations ordered and reported, physician fitness, cardiac fitness where needed, pre-anaesthesia check-up done, blood arranged, medicines to stop (blood thinners) told with dates | Patient coordinator, consultant’s team |
| Consent and counselling | Procedure consent, anaesthesia consent, high-risk consent, implant choice signed, expected stay and visitor rules explained | Consultant’s team, counsellor |
| Theatre readiness | OT or cath lab slot booked, surgeon and anaesthetist confirmed, implant and special consumables confirmed with stores, special equipment (robot, C-arm, microscope) booked, ICU bed reserved if needed | OT coordinator |
| Room | Room type confirmed, bed reserved, special needs (attendant, diet, wheelchair, interpreter) | Room coordinator |
| Patient instructions | Fasting time, what to bring, arrival time and gate, attendant pass, contact person’s name sent on WhatsApp the evening before | Automatic, checked by counsellor |

- A readiness score (items done out of total) shows on the admission case and on the consultant’s OT list.
- Admissions due in the next 48 hours with any red item appear on the unit head’s and Medical Director’s home screens.
- Emergency and direct admissions use a short checklist that is completed after the patient is in a bed.
- Templates are edited by the Medical Director and Quality Head from an admin screen, with version history.

### 7.2 Bed and room board

- Live map of every bed by floor and ward: occupied, reserved, cleaning, ready, blocked, under maintenance.
- Each occupied bed shows patient, consultant, speciality, payer type, day of stay, expected discharge date and discharge step.
- Room coordinator assigns, transfers and reserves. A transfer between ward and ICU is two taps and writes the time.
- Expected discharges for today and tomorrow feed tomorrow’s bed availability against expected admissions.
- Housekeeping clock starts when a bed is released and stops when marked ready, with a target of 30 minutes.
- Room upgrade and downgrade requests with the tariff difference shown before confirmation.
- Occupancy now and forecast for 7 days, per ward and per centre.

### 7.3 Admission

- Expected admissions list for the day with arrival time, readiness score and bed reserved.
- Arrival is one tap by security or the admission desk; the patient coordinator is notified.
- Admission desk completes registration from the pre-filled case, prints the wristband and file labels, and hands over to the ward.
- Ward nurse accepts the handover on the phone. The clock from arrival to bed is recorded.
- Welcome message to the patient and family with the coordinator’s name and number, room number, visiting hours and a link to raise a request.
- Direct admissions from emergency or OPD create the lead, the admission case and the bed assignment in one flow.

## 8. Stage 4: In-stay

During the stay, one live board shows every admitted patient and what each department owes that patient right now.

### 8.1 Live patient board

- One row per in-patient: bed, name, age, consultant, speciality, team, payer, day of stay against expected stay, today’s plan, pending items by department, bill so far against estimate or approved amount, happiness score, flags.
- Pending items are chips coloured by age: lab, radiology, pharmacy, OT, cross-consult, physiotherapy, diet, cashless, billing, housekeeping, maintenance.
- Filters: centre, team, speciality, consultant, ward, payer, flags. Tap a row for Patient 360.
- Flags raised automatically: stay beyond expected, bill beyond estimate or approval, ICU stay over a set number of days, return to OT, re-admission within 30 days, VIP, complaint open, deposit shortfall, enhancement pending.
- Wall-screen mode for the nursing station and the command room, with names masked.

### 8.2 OT and cath lab

- Slot board per theatre and cath lab per day: case, surgeon, anaesthetist, procedure, duration, equipment, implant status, readiness score.
- Booking checks clashes for surgeon, anaesthetist, theatre, robot and other shared equipment. OT and cath lab are pooled across teams.
- Case clock in six taps by the OT coordinator: sent for, in OT, anaesthesia start, incision, closure, out to recovery or ICU.
- Family gets WhatsApp updates at in OT, procedure complete and shifted to recovery.
- Delay and cancellation need a reason from a fixed list (patient not ready, surgeon late, previous case overran, implant not available, fitness pending, payer approval pending).
- Reports: first-case on-time start, theatre utilisation, turnaround between cases, cancellations by reason, cases per surgeon.
- Emergency case insertion with automatic notice to the bumped cases’ surgeons and coordinators.

### 8.3 Diagnostics

- Each lab and radiology order shows as ordered, sample taken or patient sent, done, reported, with target time by test type and urgency.
- Diagnostics desk works a queue sorted by urgency and discharge status. Orders for patients marked for discharge go to the top.
- Critical results alert the consultant and nursing in-charge.
- Portering requests (patient to radiology, sample to lab) with assign and done taps.
- Lab1 and the PACS connect here when ready; until then status is marked by the desk.

### 8.4 Nursing and ward

- Shift handover list per ward with pending items for each patient.
- Daily plan per patient entered at the consultant’s round: investigations, procedures, expected discharge date. The expected discharge date is mandatory from day 1 and editable.
- Cross-consult requests to another speciality with a response target of 4 hours.
- Diet, physiotherapy and attendant-pass requests routed to the right desk.

### 8.5 Patient coordinator and happiness rounds

- Every in-patient has one named coordinator from the vertical, shown to the family.
- Daily bedside round on the phone: 5 quick ratings (doctor, nursing, room, food, billing clarity), free comment, photo if needed. This replaces Health1 Rounds.
- Any rating of 3 or lower opens a complaint with an owner and a closing target of 4 hours.
- Service requests from the patient or family by QR code at the bedside or WhatsApp: housekeeping, nursing call, food, maintenance, billing query, doctor query. Each has an owner and a clock.
- Daily WhatsApp update to the family contact with the plan for the day, sent after the consultant’s round.

### 8.6 Money during the stay

- Interim bill total visible daily to the coordinator and counsellor, compared with estimate and with approved amount for cashless patients.
- Deposit top-up request raised automatically when the bill crosses a set share of deposit.
- Enhancement request to the cashless desk when the bill nears the approved amount, tracked in ClaimOne.
- Any change that raises the estimate by more than 10% needs a recorded conversation with the family.

### 8.7 Escalation

- Each step type has three levels: owner, department head, unit head. Clinical items go to the Medical Director.
- Alerts go by app notification and WhatsApp. An escalation closes only with a note.
- Daily 9 am digest to the unit head: red items, long-stay list, complaints open, expected discharges.

## 9. Stage 5: Discharge

Discharge runs as a visible clock from “fit for discharge” to “left the gate”, with each department’s step timed separately. Target times below are starting defaults, set per centre and payer in configuration.

| Step | Owner | Default target | Runs in parallel with |
| --- | --- | --- | --- |
| Discharge planned for tomorrow, marked at evening round | Consultant | By 8 pm the day before |  |
| Fit for discharge marked | Consultant | By 10 am | Starts the clock |
| Discharge summary drafted and signed | Resident, consultant | 45 minutes | Medicines, returns |
| Pending investigations reported | Diagnostics | 30 minutes | Summary |
| Ward returns to pharmacy and stores | Nursing | 30 minutes | Summary |
| Discharge medicines indented and delivered | Pharmacy | 30 minutes | Summary |
| Final bill prepared | Billing | 30 minutes after returns |  |
| Cashless final approval | Cashless desk, tracked in ClaimOne | Insurer dependent, shown as its own clock |  |
| Payment or settlement | Billing | 15 minutes |  |
| Counselling: medicines, diet, wound care, warning signs, follow-up date | Nurse, patient coordinator | 15 minutes | Bill |
| Follow-up appointment booked and home care offered | Patient coordinator | Before exit |  |
| Feedback captured at bedside | Patient coordinator | Before exit |  |
| Gate pass, transport or ambulance | Front desk | 10 minutes |  |
| Bed released, housekeeping starts | Room coordinator | 30 minutes to ready |  |

Screens and rules:

- Discharge board: one row per patient in discharge, a column per step, a running timer and the step that is holding things up.
- Planned discharges are prepared the evening before: summary draft, medicines and interim bill ready, so the morning is sign-off only.
- Cash and cashless patients are timed separately. Overall targets to start: 2 hours for cash, 4 hours for cashless.
- Family sees progress on WhatsApp: summary ready, bill ready, approval received, ready to go.
- Discharge against medical advice, referral out and death follow their own short checklists with mandatory fields and Medical Director notice.
- Reports: median and 90th percentile time per step, per ward, per payer, per consultant; share of discharges before noon; reasons for delay.
- At exit the patient receives summary, bill, reports link, medicine schedule and follow-up date in one WhatsApp message and in the patient app.

## 10. Stage 6: After

Every discharged patient gets a follow-up plan that runs by itself and comes to a person only when something needs a human.

### 10.1 Follow-up plan

The plan is picked by procedure and speciality from a template and can be edited per patient.

| When | What happens | Owner |
| --- | --- | --- |
| Day 1 | Call: pain, fever, wound, medicines understood. Red-flag answers alert the consultant’s team. | Follow-up desk nurse |
| Day 3 | WhatsApp check-in with 3 questions; a reply of concern creates a call task | Automatic |
| Day 7 to 10 | Follow-up OPD visit, suture removal or review; reminder and reschedule link | Automatic, desk for no-shows |
| Day 30 | Outcome check and feedback survey | Automatic |
| Day 90, 180, 365 | Outcome questionnaire by procedure (joint replacement, spine, cardiac, cancer cycles, transplant) | Automatic |
| Ongoing | Next cycle or sitting for chemotherapy, radiation, physiotherapy, dressing, cath follow-up | Patient coordinator |

- OPD-only patients get their own plans: review date, investigation reminder, repeat prescription date.
- Missed follow-up creates a call task and shows on the consultant’s list.
- Re-admission within 30 days links to the earlier stay and alerts the Medical Director.

### 10.2 Feedback, complaints and reviews

- Short survey at discharge and at day 30, scored 0 to 10 with reason tags by department.
- A score of 6 or lower opens a service-recovery case owned by the unit head, with a call inside 24 hours and a closing note.
- Every patient receives the Google review link for their centre and consultant after the survey.
- Scores per consultant, ward, department and coordinator feed the cockpit and the team scorecards.

### 10.3 Recall and lifelong care

- Rule-based recall lists: annual health check, diabetes and cardiac reviews, post-stent and post-surgery anniversaries, cancer surveillance, vaccination, pending advised procedures.
- Family graph: members linked to one household, so one person’s visit can invite the family for checks.
- Segments built from any field (age, area, speciality, procedure, last visit, payer) for campaigns, with consent respected.
- Health-day and festival greetings, birthday wishes, camp invitations by area.
- Home care handover to h1cares in one tap: nursing, physiotherapy, sample collection, medicine delivery, equipment. Status comes back to the timeline.
- Wellness clinics are centres in the same system, so a clinic visit and a hospital stay sit on one record.
- Patient lifetime value and visits per household, by first source.

## 11. Consultant and speciality cockpit

One screen shows where every consultant stands today and this month, and every number on it opens the patient list behind it.

### 11.1 Consultant status grid

One row per consultant, sortable on any column, with the common filter bar (centre, team, speciality, payer, date range).

| Block | Columns |
| --- | --- |
| Today | Status now (in OPD, in OT, in cath lab, on rounds, on leave, off-site), OPD booked / seen / waiting, in-patients, cases on the OT and cath lab list, discharges planned and done |
| Pipeline | Leads this month, appointments, show rate, admissions advised, admitted, conversion %, estimate value open in ₹, advised-not-admitted older than 7 days |
| In-stay | Average stay against expected, long-stay patients, pending items, open complaints, happiness score |
| Discharge | Fit-for-discharge marked before 10 am %, median discharge time, summaries pending signature |
| After | Follow-up show rate, 30-day re-admissions, feedback score, Google rating |
| Revenue | Billed this month against target, by OPD, IPD, procedures; payer mix; new against repeat patients; source mix (campaign, referrer, walk-in, camp) |

### 11.2 Views

- Consultant page: the same blocks for one doctor with 12-month trends, own patient lists and own calendar. The consultant sees this page for self on the phone.
- Speciality page: all consultants of a speciality added up, with the funnel from lead to follow-up and each consultant’s share.
- Team page (Alpha, Bravo): the specialities of the team added up against the team target, so the two teams sum to Shilaj.
- Centre and group pages: same layout, one level up.
- Compare mode: any two consultants, specialities, centres or periods side by side.
- Each consultant’s status now comes from the OT clock, the OPD queue and the calendar, with no manual status update.
- Visiting consultants are included with their sessions and their cases.
- Daily summary on WhatsApp to each consultant at 8 pm: today’s numbers, tomorrow’s OPD and OT list, patients waiting on a decision from them.
- Export of any grid to Excel and a scheduled email of saved views.

## 12. Referrer, corporate and camp network

Referring doctors, corporates and camps are tracked as sources with the same rigour as paid campaigns.

- **Referring doctors and clinics:** directory with speciality, area, clinic timings and relationship owner. Each referred patient is tagged at registration. The referrer gets a thank-you and status updates (seen, admitted, discharged, summary shared) with the patient’s consent.
- **Field visits:** visit plan and check-in for the field team on the phone with location stamp, visit notes and next visit date. Coverage report by area and by referrer tier.
- **Referrer link:** a simple page or WhatsApp flow for a referring doctor to send a patient with a short note, and to see the status of patients sent.
- **Engagement only:** the module tracks relationship, activity and patient outcomes. It holds no fee, commission or payout fields for referrals.
- **Corporates and insurers:** account list with contact people, contract and tariff validity, employee count, health-check packages, credit terms and renewal dates. Leads and admissions per account. Tasks for the corporate connections person.
- **Camps and events:** camp plan, cost, location, team, registrations by QR, on-site screening capture, and follow-through to appointments and admissions per camp.
- **Ambulance and emergency partners:** source tag on emergency arrivals for volume tracking.
- **International and out-of-state patients:** enquiry desk with document collection, opinion turnaround clock, estimate, travel and stay help, and a named case manager.
- **Reports:** patients, admissions and billed revenue by referrer, area, corporate and camp; referrers who stopped sending in the last 90 days; new referrers this month.

## 13. Integration map

Each connector is a separate adapter with the same shape: events in, events out, a health check and a retry queue. Manual entry covers each one until it is live.

### 13.1 Inside Health1

| System | H1 Connect receives | H1 Connect sends |
| --- | --- | --- |
| HMIS (when ready): registration, OP, IP, billing | Becomes the source for registration, visit, admission, bill events | Lead, appointment, admission case, checklist, journey status |
| Billing (until HMIS) | Bill started, interim total, final bill, settled, by upload or entry | Estimate, deposit request, discount approval |
| ClaimOne | Pre-auth sent, approved, query, enhancement, final approval, amounts | Admission case with payer, expected amount, documents list |
| OT and cath lab scheduling (when separate) | Slot and case-clock events | Booking request, readiness score |
| Lab1 and PACS | Order status, reported, critical flag | Urgency flag for discharge patients |
| Pharmacy / VPMS | Discharge medicines cleared, returns done, implant availability | Implant and special-item request from the checklist |
| HRMS | Staff list, roles, shifts, leave, exits | Tasks closed and target-time performance per staff member |
| MedPay |  | Consultant-wise patient and procedure tags needed for payout |
| h1cares home care | Service status and visit notes | Handover with care plan |
| Health1 patient app | Bookings, requests, feedback, documents uploaded | Appointments, journey status, summary, bills, reminders |
| Website | Forms, chat, bookings | Doctor calendar and slot availability |
| MIS dashboard / second brain |  | Read-only reporting views and a daily export |

### 13.2 Outside Health1

| Platform | Use |
| --- | --- |
| Meta (Facebook, Instagram) | Lead forms, spend, offline conversions, page inbox, publishing |
| Google Ads and YouTube | Lead forms, click IDs, spend, offline conversions |
| Google Business Profile | Reviews, messages, calls, posts, per centre |
| WhatsApp Business API | Templates, inbox, self-service menu, journey messages |
| Telephony (DialShree) | Click to call, screen pop, IVR, recordings, campaign dialling |
| SMS and email | Fallback messages and corporate mailers |
| Payment gateway | Deposit and bill payment links, EMI partner |
| Listing sites (Practo, Justdial) | Lead intake |
| ABDM / ABHA | Link ABHA number to Health1 ID; health-record sharing later |
| Maps | Distance, area tagging, directions link |

Rules for every connector:

- Secrets stay in server environment settings, never in the repository or the browser.
- Each connector has a status tile on the admin screen: last success, last failure, items waiting.
- Incoming webhooks are verified by signature, stored raw, then processed, so nothing is lost during an outage.
- A failed message retries with back-off and lands in a review queue after 5 attempts.

## 14. Data model

The core is ten groups of tables around `person`. Every table has `id`, `centre_id`, `created_at`, `created_by`, `updated_at`, and soft delete.

| Group | Tables | Notes |
| --- | --- | --- |
| Masters | `centre`, `ward`, `bed`, `theatre`, `speciality`, `team`, `consultant`, `consultant_centre`, `staff`, `role`, `permission`, `payer`, `tariff_package`, `procedure` | `team` maps specialities to Alpha and Bravo at Shilaj. Staff sync from HRMS. |
| Person | `person`, `household`, `person_contact`, `person_identifier`, `consent`, `person_merge_log` | `person.health1_id` is the lifelong key. Identifiers hold ABHA, PMJAY, policy numbers. |
| Acquire | `source`, `campaign`, `ad`, `landing_page`, `form`, `ad_spend_daily`, `offline_spend`, `touch`, `lead`, `lead_stage_history`, `social_post`, `social_message`, `review` | `touch` stores every click and contact with campaign tags and click IDs. |
| Conversations | `call`, `call_recording`, `whatsapp_message`, `message_template`, `sms`, `email`, `conversation_assignment` | All linked to `person` and optionally to `lead`. |
| OPD | `calendar_slot`, `appointment`, `opd_visit`, `visit_outcome`, `cross_referral` | Visit timestamps for waiting-time reports. |
| Admission | `admission_case`, `estimate`, `estimate_version`, `discount_request`, `checklist_template`, `checklist_item_template`, `checklist_instance`, `checklist_item`, `admission`, `bed_assignment`, `bed_status_log` | `admission_case` joins OPD advice to the stay. |
| In-stay | `daily_plan`, `order_status`, `ot_booking`, `ot_case_clock`, `cross_consult`, `service_request`, `round_entry`, `complaint`, `interim_bill_snapshot`, `flag` | `order_status` covers lab, radiology, pharmacy. |
| Discharge and after | `discharge_case`, `discharge_step`, `followup_plan_template`, `followup_task`, `survey`, `survey_response`, `outcome_score`, `recall_rule`, `recall_item` |  |
| Network | `referrer`, `referrer_visit`, `referral`, `corporate_account`, `corporate_contract`, `camp`, `camp_registration` | No payout fields. |
| Engine | `event`, `journey_definition`, `stage`, `stage_rule`, `task`, `sla_policy`, `escalation`, `notification`, `automation_rule`, `audit_log`, `connector_status`, `webhook_inbox` | `event` is append-only and partitioned by month. |

Key relationships:

- `person` 1→many `lead` 1→many `appointment` 1→1 `opd_visit` 0→1 `admission_case` 0→1 `admission` 1→1 `discharge_case` 1→many `followup_task`.
- Attribution: `admission` → `admission_case` → `opd_visit` → `appointment` → `lead` → first and last `touch` → `campaign` or `referrer` or `camp`. Billed amounts attach to `admission` and `opd_visit`.
- `task` is the single work-item table behind every queue. Each has type, owner role, owner person, due time, status, linked record and escalation level.
- Reporting reads from views and nightly summary tables (`fact_funnel_daily`, `fact_consultant_daily`, `fact_discharge_step`, `fact_campaign_daily`), never from live screens’ queries.

Data standards:

- Mobile numbers stored in one format with country code. Names stored as entered plus a normalised form for matching.
- All times in UTC in the database, shown in IST.
- Amounts stored as integers in paise. Display in Indian format (₹3,45,000; ₹3.9 L).
- Fixed lists (stages, lost reasons, delay reasons, outcomes) are tables with a display order, editable by admin, never hard-coded.

## 15. Dashboards and KPIs

Every dashboard uses the common filter bar, shows the period against the previous period and against target, and opens the patient list behind any number.

| Dashboard | Measures |
| --- | --- |
| Funnel | Leads, contacted %, appointment %, show %, admission-advised %, admitted %, by source, campaign, centre, speciality, consultant, agent |
| Marketing return | Spend, cost per lead, per appointment, per visit, per admission; billed revenue per rupee spent; best and worst campaigns, ads, keywords, landing pages, posts |
| Call centre | First response time, calls per lead, connect rate, missed-call callback time, appointments per agent, quality score |
| OPD | Footfall, new against repeat, waiting time, no-show %, outcome mix, investigations advised against done |
| Conversion | Advised, converted, lost, value in ₹, median days to admit, lost reasons, by consultant and counsellor |
| Admission readiness | Readiness score at T-24 hours, items late by owner, arrival-to-bed time, same-day cancellations and reasons |
| Beds | Occupancy now and 7-day forecast, average stay against expected, bed turnaround, long-stay list |
| OT and cath lab | Utilisation, first-case on-time start, turnaround, cancellations, cases per surgeon |
| Discharge | Median and 90th percentile time, by step, payer, ward, consultant; before-noon % |
| Experience | Daily round scores, complaints opened and closed in time, discharge and day-30 scores, Google rating |
| Follow-up | Day-1 call completion, follow-up show %, 30-day re-admission %, recall conversions |
| Network | Patients and revenue by referrer, corporate, camp; active and lapsed referrers |
| Staff performance | Tasks closed in time by person and desk; feeds HRMS appraisal |
| Data quality | Leads without source, visits without outcome, stays without expected discharge date |

- Morning brief at 8 am on WhatsApp to CMD, unit heads and team leads: yesterday’s funnel, occupancy, discharges, red items, today’s OT list and expected admissions.
- Targets are entered per centre, team, speciality and consultant per month and show as a line on every chart.
- Charts export as image, tables export to Excel.

## 16. AI layer

AI features sit on top of working workflows and each one can be switched off per centre.

- **Call intelligence:** transcript in Gujarati, Hindi and English, summary, patient concern, objection, next step, and an audit score against the call script.
- **Reply drafting:** suggested WhatsApp and social replies in the patient’s language, sent only after the agent approves.
- **Lead scoring:** model trained on Health1’s own converted and lost leads, refreshed monthly.
- **Conversion risk:** admission cases likely to be lost, with the reason pattern, so the counsellor calls those first.
- **No-show prediction:** drives reminder intensity and overbooking.
- **Length-of-stay and discharge-date prediction:** by procedure, consultant and payer, feeding the bed forecast.
- **Voice of patient:** themes from round comments, surveys, reviews and call transcripts, by department and consultant, weekly.
- **Ask the data:** plain-language questions over the reporting views (“ortho admissions from Google Ads in November, by consultant”).
- **Assistant on WhatsApp and website:** books appointments, answers timings, packages and directions from an approved knowledge base, hands over to a person on any medical question.
- **Content help:** drafts of posts, landing-page copy and ad variations for marketing review.
- Guardrails: no diagnosis or treatment advice to patients, every AI message logged, a person approves anything clinical or financial.

## 17. Security, consent and compliance

Patient data is protected by role, logged on every touch and used for messaging only with recorded consent.

- **Consent:** purpose-wise consent (care communication, reminders, marketing, testimonial use, sharing status with referrer) captured with time, channel and wording version, in line with the Digital Personal Data Protection Act, 2023. Withdrawal takes effect across all channels at once.
- **Access:** row-level security by centre and role; field-level masking of mobile numbers and financials for roles that do not need them; session timeout on shared desktops; device list per user.
- **Audit:** every view, export, edit and message is logged. Bulk export needs a named permission and is reported weekly to the unit head.
- **Data minimisation to ad platforms:** only hashed identifiers and stage names leave Health1. No diagnosis, speciality, procedure or amount is sent to Meta or Google.
- **Messaging rules:** WhatsApp templates approved before use, opt-out in every promotional message, quiet hours from 9 pm to 8 am except care messages, DND handling for SMS and calls.
- **Call recording:** announced in the IVR; recordings stored encrypted with access limited to quality and supervisors.
- **Medical advertising:** claims, testimonials and before-after content go through Medical Director approval, with the signed patient consent attached to the asset.
- **Referrals:** the system records relationships and outcomes only, with no referral payments.
- **Retention:** lead data without a visit is purged or anonymised after a set period; patient journey data follows the medical-records retention policy.
- **Hosting:** data stored in an India region, encrypted at rest and in transit, daily backups with a tested restore every quarter.
- **Wall screens and shared views** mask names and show initials and bed numbers.
- **Environments:** separate development, staging and production. Production data is never copied to development without masking.

## 18. Additions beyond the brief

These fifteen items were outside the original list and are part of the build.

| Addition | What it gives |
| --- | --- |
| Estimate engine | Package and itemised estimates from the tariff master by room type and payer, versioned, compared with the final bill |
| Emergency fast path | Arrival, triage, bed and admission in one short flow; paperwork after stabilisation; source tagged (ambulance, referrer, self) |
| Day-care pathway | Chemotherapy, infusions, cath day cases and minor procedures with chair or bed scheduling and cycle tracking |
| Teleconsult and second opinion | Video visit and document review as appointment types, with their own conversion tracking |
| Family updates | WhatsApp updates at OT in, OT out, daily plan and discharge steps to one named family contact |
| Bedside QR requests | Patient and attendant raise requests and complaints from the phone with no app install |
| Patient education library | Procedure videos, pre-op and post-op instructions, diet sheets in three languages, sent automatically by pathway |
| New consultant launch kit | Checklist to launch a joining doctor: profile page, calendar, landing page, campaign, referrer introductions, first-90-day scorecard |
| Command room view | Wall screen per centre: beds, OT, discharges, red items, expected admissions |
| Knowledge base and call scripts | Approved answers on doctors, packages, insurance and directions for agents and the assistant |
| Competitor loss tracking | Where lost patients went and at what quoted price, by procedure |
| Staff scoreboard | Desk-wise and person-wise target-time performance, usable for the team bonus checkpoints |
| Health-check and membership plans | Package sales, family plans, renewal reminders, report-ready alerts, abnormal-result follow-through to OPD |
| Visitor and attendant passes | Digital pass issued at admission, visiting-hours rules, ICU visit slots |
| Migration and training mode | LeadSquared data import with source history, plus a practice mode with dummy patients for staff training |

## 19. Build phases and acceptance tests

The build runs in eight phases, each ending with a real desk at Shilaj doing its daily work in the app. Later centres switch on by configuration.

| Phase | Scope | Done when |
| --- | --- | --- |
| 0. Foundation | Repo structure, environments, login with roles, masters, person and household, duplicate check, event spine, task engine, target-time and escalation engine, common filter bar, audit log, admin screens | A test person can be created, merged, and moved through a dummy journey with tasks and escalations firing |
| 1. Lead to appointment | Lead inbox, assignment, scoring v1, telephony, WhatsApp inbox and templates, website and form intake, Meta and Google lead-form intake, appointments, reminders, LeadSquared import | Call centre works one full week with LeadSquared switched off; every lead has a source and first response time |
| 2. OPD to admission | OPD check-in and queue, visit outcome, admission case, estimate engine, counsellor pipeline, discount approval, pre-admission checklist | Every OPD visit for one week has an outcome; every advised admission has an estimate and a checklist |
| 3. Admission and stay | Bed board, admission flow, live patient board, daily plan, OT and cath lab board with case clock, diagnostics status, service requests, happiness rounds, in-stay flags | Room coordinator, OT coordinator and nursing in-charges run one week with paper boards removed |
| 4. Discharge and after | Discharge board and step clocks, family updates, follow-up plans, surveys, service recovery, review requests, recall rules, home care handover | Discharge time per step reported for 100 consecutive discharges; day-1 calls above 90% completion |
| 5. Marketing suite | Landing-page and form builder, QR and call tracking, ads manager with spend sync and offline conversions, social calendar, social inbox, reviews | Cost per admission visible per campaign; one landing page launched by marketing without developer help |
| 6. Cockpits, network and AI | Consultant grid, speciality, team, centre and group pages, morning brief, referrer and corporate module, camps, AI features | CMD reviews the month from the cockpit alone; each consultant receives the 8 pm summary |
| 7. Connectors and HMIS fusion | ClaimOne, HRMS, VPMS and pharmacy, Lab1, PACS, MedPay, h1cares, patient app; then HMIS as the source for registration, billing and clinical events | Manual buttons replaced by events one connector at a time, with no screen change for staff |

Build discipline for every phase:

- The consultant grid gains its block for a stage in the same phase that stage ships (Pipeline in phases 1 and 2, In-stay in 3, Discharge and After in 4).
- Each feature ships with seed data, role permissions, an automated test of its main path and a one-page staff guide with screenshots.
- A phase is tested on a phone on a slow connection before sign-off.
- Screens use plain labels and one primary action. A new staff member completes the main task of a screen without training.
- Weekly demo to the CMD on staging with real scenarios; the phase goes live only after its “done when” test passes.

## 20. Decisions needed from the CMD

The plan proceeds on the defaults below; each can be changed in configuration or early in phase 0.

- [ ] Telephony stays DialShree, and its API and webhook documents are requested from the vendor.
- [ ] WhatsApp Business API provider and the numbers per centre.
- [ ] Operating owner of H1 Connect per centre, and the group owner for marketing modules.
- [ ] Target times in sections 6, 7 and 9 accepted as starting values.
- [ ] Pilot order: Shilaj first, then Vastral, Modasa, Gandhinagar, wellness clinics.
- [ ] Consultant access: own cockpit on the phone from phase 2.
- [ ] Patient-facing login method for the Health1 app and bedside QR (no OTP): signed link on WhatsApp is the default.
- [ ] Source of interim and final bill totals until the HMIS is live: daily upload by billing is the default.
- [ ] Ad campaign control from inside H1 Connect in a later phase, or reporting only.
- [ ] Lead retention period for enquiries that never visited: 24 months is the default.

## 21. Repository and working method

The codebase is the GitHub repository `drkeyurpatel-wq/connect`, default branch `main`, deployed on Vercel at connect-two-gamma.vercel.app.

| Item | Current state |
| --- | --- |
| Stack | Next.js 14 (App Router), TypeScript, Tailwind, Supabase (Postgres, Auth, Realtime, Storage), Vercel |
| Package name | `h1connect`, scripts: `dev`, `build`, `lint`, `typecheck` |
| Code present | `src/app` with `leads`, `login`, `auth`, `api`; `h1connect_schema_p1.sql`; `docs/phase1-spec.md`; `DEPLOY.md` |
| Branches | `main` plus three older prototype branches: `claude/setup-h1-connect-phase1-5Kg9v`, `claude/post-discharge-engagement-nps-4TBU5`, `claude/ai-intelligence-layer-Vg0fs` |
| Database | Supabase project `yqyfmnemvedpqnkfraro` (Mumbai). It also serves the website forms and chatbot and holds the RoboLapCon 2026 delegate data. |
| Visibility | The repository is public |

Setup before the first build session:

1. Make the repository private.
2. This plan is saved in the repo as `docs/BUILD_PLAN.md` and the build brief as `CLAUDE.md` at the root, so every Claude Code session reads them first.
3. Tag the current `main` as `prototype-v0` so the old code stays retrievable.
4. New tables go in a separate Postgres schema named `crm` in the same Supabase project. The existing `public` tables for the website stay untouched. RoboLapCon tables move into the Events module (section 22).
5. All schema changes go through numbered migration files in `supabase/migrations`, never by hand in the dashboard.
6. Work phase by phase from section 19 on a branch per phase (`phase-0-foundation`, `phase-1-leads`), merged to `main` only after `npm run build` passes and the phase test is met.

## 22. Events module

RoboLapCon and every other Health1 event run from an Events tab inside H1 Connect, on the same person record and messaging tools as the rest of the app.

Event types covered: conferences and CMEs (RoboLapCon), workshops and training days, public health talks, the Growth Partner Enclave, staff events, and camps (camps keep their screening flow from section 12 and use the same registration and check-in).

| Function | What it does |
| --- | --- |
| Event setup | Name, type, dates, venue, centre, organising team, budget, registration categories and fees, capacity, registration open and close dates |
| Registration page | Built with the landing-page builder (section 5.2); category selection, payment link, confirmation on WhatsApp and email with a QR code |
| Delegate list | Search, filter by category, payment and attendance; edit, cancel, transfer; bulk upload; export |
| Check-in | QR scan on a phone at the gate and per session; spot registration; live count on a wall screen |
| Badges and certificates | Print badges from the delegate list; attendance-based certificates sent on WhatsApp and email |
| Programme | Sessions, halls, faculty, chairpersons, timings; faculty invitations and confirmations |
| Sponsors and exhibitors | Packages, deliverables, payments received, stall allocation |
| Communication | WhatsApp and email to all or to a segment: reminders, venue pin, schedule changes, thank-you, feedback form |
| Money | Registration collections, sponsorship, expenses against budget, per-event surplus or cost |
| After the event | Feedback scores, attendance report, photos and videos into the asset library |

How it joins the rest of H1 Connect:

- Every delegate is a `person` with a Health1 ID. A doctor delegate also becomes a referrer record (section 12) with the event on the timeline.
- A patient or family member who registers for a public event becomes a lead with the event as source.
- Event spend and registrations appear in the marketing return dashboard like any campaign.

Tables (in the `crm` schema): `programme`, `programme_category`, `programme_registration`, `programme_payment`, `programme_session`, `programme_faculty`, `programme_checkin`, `programme_sponsor`, `programme_message`, `programme_certificate`. The name `programme` keeps these apart from `event`, which is the system event log.

RoboLapCon 2026 data:

- The existing RoboLapCon tables (registrations, attendance, check-ins, WhatsApp messages, badge and certificate records) are copied into the `programme_*` tables as the first event, with every delegate matched or created as a `person`.
- Row counts are compared before and after. The old tables are dropped only after the counts match and the CMD confirms.
- The data move happens in phase 0, straight after the `person` tables exist. The Events screens are built in phase 5 with the landing-page builder.
