# H1 Connect — decisions

Choices made where the plan was silent or two parts pulled apart. Newest first.

## 17 Dec 2026

- **Centres are Shilaj, Vastral, Modasa, Gandhinagar, Himmatnagar and Palanpur** (owner). Udaipur is not carried over.
- **RoboLapCon polls and audience questions are not copied** (owner). They are deleted with the old tables.
- **`crm` migrations run on the live Supabase project** (owner). There is no separate staging database yet.
- **A twentieth role, App admin, sits beside the nineteen in the plan.** Someone has to set up centres, wards and staff without being given the CMD's view of patients and money.
- **Group-wide lists leave `centre_id` empty.** The plan says every table carries the centre; specialities, roles, permissions and payers apply to all centres, and an empty centre says so. Only a group-wide role can change those rows.
- **A speciality belongs to one team per centre**, so Alpha and Bravo add up to Shilaj with no double counting.
- **Access helper functions live in a second schema, `crm_private`**, which is never exposed through the API. This keeps the security advisor clean.
- **Rows are never deleted from `crm`.** Signed-in users have no delete right; a row is retired with `deleted_at`.
- **Starting lists are migrations, not seed scripts.** Centres, roles and permissions are needed in production, so they ship in `supabase/migrations`. `supabase/seed` is kept for training and demo data only.
- **Wards, beds, theatres and consultants are not seeded.** Real ones come from the admin screen or HRMS; made-up ones would sit in the live database.

- **`public.appointments` is treated as a website table.** The brief lists it with the prototype CRM tables, but it was created by the website-forms migration, takes anonymous inserts from the site and relays to LeadSquared. It is left untouched.
- **Old form addresses stay as they are for now.** `/api/public/leads` and `/api/webhooks/website-form` keep writing to `public.leads` until the Phase 1 intake replaces them, so "website API routes stay working" holds through Phase 0.
- **Event payloads carry ids, never names or mobile numbers.** The plan says events carry "a small payload"; keeping personal details out lets other Health1 software read events without a second layer of masking.
- **Retry gaps for webhooks are 1, 5, 15, 60 and 240 minutes.** The plan fixes 5 attempts and back-off but no timings.
- **API keys carry scopes and an optional centre limit.** The plan says "keys per integration"; scopes keep a billing key from reading leads.

Open points waiting for the owner are in `docs/AUDIT.md`, section 7.
- **Website tables are kept** (owner, 17 Dec 2026). Nothing in the website's part of `public` is dropped or changed. The earlier "delete the rest" now covers only the old RoboLapCon tables, after their copy is checked and confirmed.
- **Health1 ID looks like `H1-00000001`.** The plan fixes no format. Eight digits from one counter, never reused. Fixed on 17 Dec 2026, when the owner had the RoboLapCon copy run and the first 822 IDs were issued.
- **A person record is shared by all centres.** `person.centre_id` is the centre of first contact, not a wall: any staff member with the "see patients" permission can find the person, so one patient does not get a second ID at another centre. Centre walls apply to leads, visits and stays.
- **Full mobile numbers sit in their own table.** `crm.person` holds only the last four digits. The full number is in `crm.person_contact`, which needs the "see contact details" permission.
- **Duplicate check never blocks a family member.** Same mobile and a similar name stops the entry and shows the existing record. Same mobile with a different name is created and put in the same household. Staff can still create a second record after seeing the warning; that choice is logged as an event.
- **A merge can be undone.** The merge log keeps the id of every row moved, so undo puts each one back.
- **Consent is never edited.** A change of mind is a new row; the latest row per purpose and channel is the answer.
- **App admin can see full mobile numbers.** The role can add and merge people, and both need the number.
- **Event log partitions are made a year ahead** (Dec 2026 to Dec 2027). A scheduled job to add later months comes with the engine slice.
- **Alpha and Bravo have no specialities for now** (owner, 17 Dec 2026). The two teams exist at Shilaj; specialities are assigned later from the admin screen.
- **The engine runs inside the database, in the same step as the event.** A trigger on `crm.event` moves the stage, makes tasks and queues messages before the staff action returns, so a board is never behind the event log. Events the engine writes itself are not fed back in, which rules out loops.
- **Three plain rule types, all in tables.** A stage rule says "when this event arrives, move to this stage". An automation rule says "when this event arrives, make a task, finish a task, cancel open tasks or queue a message". A target time says how many minutes a kind of task gets, when it turns amber, and who hears about it at each of three levels.
- **Tables the plan does not list:** `task_type` (the fixed list of kinds of work, with owner role and target time), `journey_instance` (one person's run through a journey) and `sla_escalation_level` (the three levels per target time).
- **Target times count clock minutes, day and night.** Working hours and quiet hours are not applied yet; they come with the Phase 1 lead response rules.
- **Staff cannot edit a task row.** They finish, hand over or close through functions that check the task is on their list and write the event.
- **Moving a stage by hand needs its own permission** ("Move a patient to another stage by hand"), given to CMD, unit head and Medical Director, and always needs a reason.
- **`pg_cron` is switched on** in the database (free, part of Supabase, in its own `cron` schema). It runs the target-time check every minute and adds next month's event partition on the 25th.
- **The practice journey is not stored in the live database yet.** It was run inside a test and rolled back; it is added as training data together with the first screens.
- **The Events module has sixteen tables, not ten.** The plan lists ten. RoboLapCon also has tracks, invite codes, day-wise attendance, badge and certificate print jobs, dry-lab slots and feedback, and the plan says attendance and badge and certificate records must be copied. Each got its own `programme_*` table so no row is lost or bent to fit.
- **Old RoboLapCon ids are kept as the new ids.**
- **A delegate with an unusable mobile still becomes a person**, without a mobile, and is marked "needs review" on the registration.
- **Event messages need the "see full mobile numbers" permission to read**, because each row holds the number it was sent to.
- **A new permission, "Run events"**, goes to CMD, unit head, marketing head and App admin.
- **Doctor delegates are not made referrers yet.** The referrer tables belong to Phase 6; the link is made then from `programme_registration`.
- **The RoboLapCon copy is a function that is run once on the owner's word**, not something a migration does by itself, because it creates the first 822 Health1 IDs.
- **Tests run on Vitest.** The repository had no test runner. Vitest is free and is a development tool only; the stack is unchanged.
- **The API's schema list is set in the database** (owner asked for `crm` to be exposed from the build, 17 Dec 2026). Any later change to the list goes through a migration, not the dashboard.
- **A PIN is six digits.** The plan says "PIN" without a length. Six digits, not one digit repeated and not 123456.
- **The PIN is checked in the database, not by the login service.** On a correct PIN the database hands the server a one-time password for that person's login, used at once to open the session. So the login service never holds anything as short as a PIN, and the app needs no extra secret key.
- **Five wrong PINs lock the account for 15 minutes.** A supervisor can send a new PIN link at any time.
- **First PIN and forgotten PIN both use a one-time link**, valid 48 hours, made by someone who may manage staff. No OTP is sent.
- **Staff logins are stored as `staff-<id>@staff.h1connect.invalid`** in the login service. Nobody types or sees this; staff only ever use mobile and PIN.
- **The old prototype trigger still adds a row to `public.agents` for every new login.** It is a `public` object, so it is left alone until the owner says the prototype tables can go.
- **A screen unused for 30 minutes signs out.** One setting for all roles for now; per-role times can follow.
- **The filter bar shows only the filters a screen can use, but keeps one selection for the whole app.** A filter with nothing to choose from (one centre, no consultants yet) is left out, so there is never a control that does nothing.
- **Mobile numbers are shown masked on Patient 360 for everyone for now.** A "show number" action for those allowed comes with the call screen in Phase 1.
- **Settings screens are drawn from one description file.** A new list needs an entry there, not a new screen. The plan asks for admin screens for many lists; one pattern keeps them all the same for staff.
- **Practice journeys can only be started on practice records**, so training never writes on a real patient's timeline.
- **The practice journey is training data and is loaded in the live database**, marked as practice, because the Phase 0 demo and staff training need it. It is in `supabase/seed`, not in a migration.
- **Boards refresh by asking again every 5 seconds**, not by a live push. It meets "within 5 seconds", needs no extra database setting, and works the same on a wall screen.
- **The wall view shows initials** ("R. P.") and no Health1 ID.
- **Each person sees the language set on their staff entry.** A label with no Gujarati or Hindi text shows the English.
- **Raw webhook bodies are never copied into the audit log**, because they can hold patient details in a form nobody has checked.
- **Lead stage lives in the journey, not on the lead.** Screens read `crm.lead_live`. `lead_stage_history` is a view over the event log, so there is one record of every move.
- **One open lead per person.** A new enquiry from someone with an open lead is added to it as a touch; a new lead is made only when the last one is closed.
- **Machine intake never asks "is this the same person?"** Same mobile and a similar name is taken as the same person; anything else is a new person. Staff can merge later.
- **Lead score v1 is simple addition** from tables an admin can change: half the source quality, plus points for need, payer and being known. Distance and engagement join when their data exists.
- **New leads go to the least loaded call-centre agent at the lead's centre**, capped at 40 open leads each. With nobody free, the lead sits under "Not given to anyone".
- **Late lead work goes to the marketing head, then the unit head.** The plan names no call-centre supervisor role. Both levels are settings.
- **An attempt counts as the first response.** The 5-minute clock stops at the first logged call, answered or not; an unanswered call starts a 2-hour "try again" task.
- **Calls are logged by hand into `crm.call`** until telephony is connected; the dialler will write the same table.
- **A lead with no centre given goes to the first centre in the list** (Shilaj).
- **The lead API checks its key inside the database.** The route needs no service key: it calls one database function that verifies the key, stores the body raw, then processes it. So the app still needs only the two public Supabase settings.
- **The API takes flat fields** (`utm_source`, `click_id`, ...) rather than a nested `attribution` object; simpler for a website form to send. `docs/API.md` was changed to match.
- **Bad data is refused, not retried.** Only failures that might pass later (for example a database hiccup) are retried.
- **One switched-off test login is kept** in the live database for build testing, so tests never need to create and delete login accounts.
- **Appointment times are worked out, not stored.** The plan lists a `calendar_slot` table; instead a doctor's weekly OPD timings and away hours are stored and free times are computed from them, so changing a doctor's hours needs no slot clean-up. A `calendar_slot` view can be added for reporting.
- **Reminders are rows in the notification queue** with a send-after time. Moving or cancelling an appointment cancels its unsent messages.
- **Cancel reasons live in the same list as lost reasons**, marked as for appointments.
- **A cancel or a no-show sends the lead back to Contacted** so that it is worked again, rather than leaving it at Appointment booked.
- **Staff book for the lead's centre by default** and can pick another centre. Only doctors with OPD timings at that centre are offered.

## Call Centre Module (owner's answers, 19 Dec 2026)

The scope in `docs/call-centre-module.md` differs from the build brief in a few places. These settle them:

- **No `cc_` tables.** Calls go in the existing `crm.call`, agents are `crm.staff`, and the new tables are `crm.call_transcript`, `crm.call_analysis`, `crm.call_scorecard` and `crm.call_score`. Settings go in the existing settings lists.
- **Follow-ups are tasks.** The scope's `cc_followups` becomes task types in `crm.task`, so agents have one work list. (Chosen under the brief's "one task table" rule.)
- **A paid AI model for call summaries, outcomes and scores is approved.** Speech-to-text is not chosen yet; it waits for the pilot on real recordings and its cost goes to the owner first.
- **New role: Call centre head** (`0024`). Late lead and call work goes to this role first, then the unit head. The marketing head no longer receives it.
- **Matching a call by phone number alone can find several family members.** The scope's rule stands: attach to the most recently active and mark for review.
- **Order of work:** the rest of Phase 1 first (website forms, Meta and Google lead forms, WhatsApp inbox stub, LeadSquared import), then the call centre.

## Phase 1 intake (19 Dec 2026)

- **Website enquiries are read, not pushed.** The website keeps writing to its own tables and relaying to LeadSquared. H1 Connect reads new rows once a minute, so the website needed no change and nothing in `public` was touched. When the website is changed to post to `POST /api/v1/leads`, the pull is switched off.
- **Old website rows are not imported.** Only rows created after the pull was installed become leads.
- **A chat lead with no name is called "Website visitor"**, and a lead form with no name "Name not given"; the agent corrects it on the call.
- **The webhook routes use an API key to reach the database**, like the lead API, so the app still needs no service key.
- **A Meta delivery is never guessed.** Without the page token the answers cannot be read; the delivery waits for a person.
- **One WhatsApp chat per person.** The plan's `conversation_assignment` is the table `crm.conversation`: who has the chat and whether it is open.
- **A message from a shared family number goes to one person:** the one with an open chat, else an open lead, else the newest record. The event notes that several people share the number.
- **Replies wait as "queued" until a provider is connected.** The screen says so on every chat. Nothing pretends to be sent.
- **Giving a chat to someone else needs the same permission as giving a lead** ("Give a lead to another person"). Anyone who can reply can take a chat.
- **The WhatsApp provider is still open** (plan section 20). The old prototype named AiSensy, so the webhook route reads its field names; this is the only part to change when the provider is confirmed.
- **A late lead moves at most twice.** After two moves it stays with its agent and the escalation to the call centre head carries on, so a lead never circles for ever.
- **Uploads are CSV only.** Reading Excel files needs an extra library; saving as CSV avoids it.
- **Old leads from LeadSquared arrive in stage New with no call task.** Their LeadSquared stage and owner are kept on the first touch for reference. Mapping LeadSquared stages to ours needs a real export to look at first.
- **Upload problems are stored as row number and reason only**, never the name or number from the row.
- **A call does not store the other party's number.** It keeps a scrambled form (to link later calls from the same number) and the last four digits. The full number lives only on the person record, behind the contact permission.
- **Unknown incoming callers are named "Caller" plus the last four digits** until an agent adds the real name.
- **Every missed call gets a 15-minute call-back target for now.** The scope's "by 9:30 am next day after hours" needs the call centre's working hours, which are still an open item.
- **Call-log uploads share the upload record table with lead uploads**, told apart by a yes/no column, so the migration needed no confirmation prompt.
- **Owner's instruction, 19 Dec 2026: "Every thing consider autoapproved".** Work carries on without asking for approval; choices are recorded here and reported afterwards.

## Phase 2 (19 Dec 2026)

- **Tokens count up per doctor per day at each centre**, in order of check-in. Appointment time does not reorder the queue.
- **Vitals can be skipped** ("Call in without vitals"), because not every OPD takes them.
- **The outcome closes the consult.** Recording the outcome while the patient is still marked "with the doctor" also stamps the consult as over, so the doctor needs one action, not two.
- **A walk-in's lead is not given a call task**: the patient is standing at the desk.
- **The waiting-room screen needs a signed-in device.** It shows tokens and initials only.
- **A case goes to the counsellor with the fewest open cases** at that centre. With no counsellor set up, it waits unowned and anyone who can work cases can take it.
- **One estimate per case, many versions.** Lines are free text with an amount; package prices will pre-fill them later.
- **An approved discount is shown beside the estimate**, not folded into a new version, so the original estimate stays as shared.
- **Follow-up calls are counted from the first estimate**, on day 1, 3, 7, 15 and 30, and stop when a date is booked.
- **The estimate is a page to print or show**, not a PDF: no extra library, and it prints from any phone.
- **Every checklist item is a task.** This keeps one work list per person; the checklist screen is a second view of the same items.
- **Due times count back from 8 am on the admission day**, and are never set sooner than 2 hours from now, so a next-day admission does not start with everything already late.
- **The starting checklist is the plan's section 7.1 list**, with money items chosen by who pays. Admins can change it in Settings.
- **The checklist starts when a date is booked**, not when the patient "decides"; a case with no date has no checklist.

## Phase 3 (20 Dec 2026)

- **The patient is admitted at the moment they are put in a bed.** Arrival is recorded separately, so arrival-to-bed time is measured without anyone typing it.
- **Admission closes the admission case** (stage Admitted) and moves the lead to Admitted. The pre-admission checklist stays open so late items can still be ticked; only a case closed as lost cancels it.
- **Bed state lives on the bed, with a log of every change.** Staff never type a state: holding, admitting, moving and cleaning set it.
- **A move asks the ward to receive the patient again**, even inside the same ward, so the receiving nurse always confirms.
- **Emergency and direct admissions need a ready bed at once** and use the 4-item emergency checklist, due after admission.
- **A held bed can only be released or used for its patient.** It cannot be blocked while held.
- **"Patient arrived" shows only on or after the admission date**, so tomorrow's patients cannot be marked by mistake.
- **Arrivals and Beds are two menu entries**; "Admissions" stays the counsellor's pipeline.
- **One plan per patient per day.** Saving again on the same day replaces that day's plan; earlier days are kept.
- **The expected discharge date is asked with every plan**, so it is set from day 1 and reviewed at each round.
- **Three flags are worked out, never typed**: no plan today, no expected discharge date, stay longer than expected. The other flags are raised by staff until billing, theatre and discharge data can raise them.
- **"Pending" on the board counts every open task for the patient**, whichever desk owns it.
- **In-patient screens use the same permission as the bed board** ("See the bed board and admissions").
- **Tasks that stand for a physical action have no Done button on My work**; the action on its own screen closes them.
- **The six clock times live on the theatre booking itself**, one row per case, not in a separate clock table. Simpler to read and report.
- **Clash checks cover the theatre and the surgeon.** The anaesthetist and equipment are free text until there are masters for them.
- **"Late" means more than 15 minutes past the booked start.** The reason is asked at the "in theatre" tap, so it is captured by doing the work.
- **An emergency case may overlap another case**; it carries an Emergency tag so the coordinator sees the clash.
- **A case can be booked before admission** for a patient with an admission date, so the pre-admission checklist's theatre item can be met.
- **Round ratings are 1 to 5**, and 3 or lower opens a complaint, as the plan says. One open complaint per area per stay; a repeat low rating does not open a second.
- **A service request's time limit comes from its type**, not from one shared target, so a nurse call (10 minutes) and a repair (60 minutes) are timed differently.
- **Housekeeping and repair requests go to the room coordinator** until those desks have their own roles.
- **A complaint needs a note to close**, and the "Complaint open" flag follows the complaints; nobody sets it by hand.
- **Requests are raised by staff for now.** The bedside QR page for patients needs signed links, which come with the patient-facing pages.
- **The test name is typed**, not picked from a test master. A master comes with the Lab1 and PACS connectors.
- **"Sample taken" (lab) and "Patient sent" (radiology) are the same step** under two names; it can be skipped when the test is done at the bedside.
- **A critical result is a task for the nursing in-charge** with 15 minutes, escalating to the Medical Director. Nothing is sent to the doctor's phone until notices are connected.
- **Every order is a task for the diagnostics desk**, so the patient's pending count and escalation work without extra rules.

## Phase 4 (20 Dec 2026)

- **Each discharge step's clock starts when it can be worked.** Steps with nothing before them start at "fit for discharge"; the bill starts after ward returns, payment and payer approval after the bill, the gate pass after payment.
- **Cash or cashless is decided from who pays for the stay** (insurance, corporate, PMJAY and other schemes are cashless) and sets both the steps and the overall time.
- **"Patient has left" is refused while a step is open.** A step that does not apply is marked "not needed" with a reason, so nothing is skipped silently.
- **Follow-up and feedback are steps to tick for now**; booking the follow-up visit and the survey itself come in the next slices.
- **Leaving ends the stay and clears the patient's flags**; the bed goes to "Being cleaned" with the usual 30-minute task.
- **Other kinds of discharge use a fixed short list of six steps.** Their own checklists with mandatory fields come later.
- **A follow-up plan starts when the patient leaves**, counted from the day they left. No plan after a death or a referral out.
- **Follow-ups reach the work list on their day**, not before, so the desk's list shows only what can be done today.
- **The day 3 check-in is a call for now.** It becomes the automatic WhatsApp check-in when WhatsApp is connected.
- **Three tries with no answer marks a follow-up missed.**
- **A concern is a task for the patient coordinator**, not the consultant, so one desk carries it to the doctor's team.
- **The phone number is not shown on the follow-up screen.** The desk opens the patient screen, where the contact permission and the audit log apply.
- **Feedback is asked by staff and entered by them** until patients can answer on their own phone from a signed link.
- **One question, 0 to 10**, "How likely are you to recommend Health1", with reasons to tick. 6 or lower opens service recovery, as the plan says.
- **The Google review link is not shown for a low score until the recovery case is closed.** The plan says every patient gets the link; asking an unhappy patient for a review before the call would work against the hospital.
- **Service recovery belongs to the unit head** and goes to the CMD if it is not closed in time.
- **A recall is a follow-up.** It uses the same table, list and screen as the follow-ups after discharge, so the desk has one list.
- **Recall rules read stays and OPD visits only** for now. Rules on procedure, diagnosis or health-check dates wait for that data.
- **Recalls look back 30 days**, so a rule added today picks up patients who fell due in the last month and no one older.
- **A return within 30 days is counted from the day the patient went home to the moment they are in a bed again**, at any Health1 centre.

## Phase 5 (20 Dec 2026)

- **One campaign per hoarding, print ad or banner**, each with its own QR code and short link, so offline spend is tracked the same way as online.
- **A short link with no page set opens Health1's own enquiry form.** Marketing can launch a tracked QR code before the landing-page builder exists.
- **The public enquiry form needs a consent tick**, recorded as care-communication consent with the wording version, per the plan's section 17.
- **Spam protection on the public form is a hidden field and a limit for each address** (30 in ten minutes, 200 a day; `0217`). Until 26 December it was 30 a minute for a whole campaign, which one computer could use up. No captcha service, which would be a paid or outside service. Many patients can share one address (a mobile network, a health camp), so the limit is wide.
- **Clicks are counted, not identified.** A click row holds the campaign, the time and "mobile" or "desktop" only, and is not written to the audit log.
- **Marketing numbers leave out practice records.**
- **Added the `qrcode` npm library** (free, no service behind it) to draw QR codes on the server.
- **Events is one tab; each event holds all its data inside it** (owner's direction, 20 Dec 2026). RoboLapCon 2026 is the first event; any number can be added.
- **Programme rows (sessions, faculty, categories, sponsors, money) are edited directly** under the access rules and the audit log. Delegate actions (register, status, check-in) go through rules that write events.
- **A cancelled delegate is brought back by changing their status**, not by registering again; one person has one registration per event.
- **Check-in on the screen is a tap on the delegate** until camera scanning is built.
- **Every landing page has its own campaign**, made with the page, so page visits and enquiries need no separate counting.
- **A page is a list of blocks with fixed fields**, not free design. Marketing can launch a page without a developer and every page stays readable on a phone.
- **No testimonial block yet.** Patient stories need the Medical Director's approval and signed consent (plan section 17); the block waits for that flow.
- **Sample lines carry a ✎ mark and a page cannot go live while one remains.**
- **A page cannot go live without a form, a call button or a WhatsApp button.**
- **Someone who registers for an event from its page waits for approval**; staff registrations are confirmed at once.
- **Only a public talk or a camp turns a registration into a lead.** Conference and workshop delegates are doctors, not patients.
- **A lead list behind a marketing number uses the same rules as the number**, in one database function, so the two cannot drift apart.
- **"Close to the budget" is 90% or more of the budget.**
- **"No leads in 2 days" is raised only for a campaign with spend or scans**, so an idle campaign with nothing spent does not raise it.
- **Reviews are entered by hand, and a reply is a record of what staff posted on the platform**, until Google Business Profile is connected.
- **A low review's task goes to the marketing head, then the unit head.** Unit heads can also add reviews and record replies.

## Phase 6 (21 Dec 2026)

- **A cockpit number opens the existing list screen with the centre and doctor set in the shared filters**, not a separate list per number. One list per kind of work, as everywhere else.
- **The cockpit opens on this month to date.**
- **"Usual time to leave" is the median** from "fit for discharge" to leaving.
- **The consultant grid checks access itself** (cockpit right for the centre, or the doctor's own row) and reads with the owner's rights, so a doctor's own numbers do not depend on what lists the doctor may open.
- **Who sees the cockpit**: CMD, unit heads, team leads, Medical Director, App admin. Marketing head does not.
- **Camps are events of the kind "Camp"** in the Events tab, with the same registration page and check-in. No separate camp tables.
- **A referred patient is added by staff for now**, and becomes a lead with "Referring doctor" as the source.
- **"Stopped sending" means the referrer sent at least one patient before and none in the last 90 days.**
- **A contract is "ending soon" within 60 days of its end date.**
- **Sharing a patient's status with the referrer needs a tick that the patient agreed**, stored as consent for that purpose.
- **Location on a visit is optional.** A visit can be logged when the phone gives no location.
- **No field-team role exists yet**; marketing heads and unit heads log visits.
- **A doctor sees their own patients by a database rule**, not by a screen filter: only for people whose every role is "own" in scope. A doctor with a wider role sees the centre.
- **Reports are tabs on one Reports screen**, opened from the cockpit, with the same days and centre filter as the cockpit.
- **"Slow cases" in the discharge report is the time 9 in 10 cases beat** (90th percentile).
- **"Things to tidy" is as of now**, not for the days chosen.
- **Consent on the patient screen is one Yes or No per kind of message**, for all channels. A "no" also switches off any channel that was separately on.
- **Changing the mobile number keeps the old number** as a second number, since a family may still be reached on it.
- **An opinion task goes to the named doctor when one is picked and that doctor has a login; otherwise to any consultant at the centre.** It goes up to the Medical Director if not answered.
- **One opinion per speciality can be waiting for a patient at a time.**
- **The bed forecast counts a patient with no expected discharge date as staying**, and counts overdue discharges as going home today.
- **The 9 am digest is a screen (Morning list) until WhatsApp is connected.**
- **Patient pages open from a signed link, never an OTP.** The link is 36 random letters and digits; only its scrambled form is stored, so it is shown once when made and cannot be shown again, only replaced.
- **The bedside page shows the bed number, not the patient's name**, since the QR code may be seen by visitors.
- **A patient's own low score opens service recovery exactly as a staff-recorded one does.**
- **The public database client never reuses an earlier reply**, so a page taken down or a link already used cannot look live.
- **Call scores are Yes, Partly or No per line**: full weight, half weight, nothing. A critical fail makes the score 0 but the points earned are kept.
- **Nobody scores their own call**, whatever their role.
- **A scorecard version in use is never edited.** A change is a new version; old scores keep the version they were made with.
- **Scoring is by hand until transcripts exist.** Automatic scores will be rows with source `auto` beside the same override.
- **Recordings: one per call, never replaced or removed from the app**, in a private store. Playing is allowed to whoever may see the call, through a 2-minute link, and every play is logged. A retention period is still to be set by the owner.
- **A batch of recordings is matched by the phone system's call id inside the file name.** To be checked against real DialShree file names when a sample arrives.
- **"Booked" on an agent card is appointments the agent booked divided by calls the agent answered** in the same days, capped at 100%.
- **A delegate's QR code holds only the registration id.** It is useless without a staff sign-in that may manage the event.
- **A certificate goes to a registered delegate who was checked in at the gate at least once.** Food and kit scans do not count.
- **Downloading a delegate list needs "Download lists"**, which the app admin does not hold; unit heads and the CMD do.
- **The gate records a badge once while it stays in view**, and again only after it has been away for 2 seconds.
- **Screen labels are translated by their English text**, from `crm.translation`, in the browser. One word list covers every staff screen; a label not in the list stays in English. Chosen over editing each of 147 screens because it reaches all of them now and lets an admin add or correct wording without a release.
- **Each staff member picks their own screen language**; it is saved on their staff record.
- **The first Gujarati and Hindi wording is unreviewed** and marked so, until a native speaker checks it.
- **Offline work is limited to bedside rounds for now.** The phone keeps only the app's code and the last Rounds screen; no other screen with patient data is kept on a phone.
- **Every round goes through the phone's own waiting list**, online or not, so there is one path and a round is never lost between the tap and the server.
- **A round keeps the time it was taken on the phone**, within the last 48 hours; outside that the server's time is used.
- **Signing out clears the kept Rounds screen but not rounds still waiting to be sent.**
- **A report is compared with the same number of days just before it**, not with the same dates last month, so any range the user picks has a fair comparison.
- **Downloading a report needs only the right to see reports** (figures, no patient lists), and is logged. Downloading a list of people still needs "Download lists".
- **Outcome questionnaires are chosen by the speciality of the stay**, since procedures are not yet recorded on every admission.
- **An outcome score is out of 100, 100 best**: each answer is turned to 0 to 10 with the good end at 10, and averaged.
- **Outcome follow-ups reuse the follow-up desk's list and rules** (three tries, concern goes to the doctor's team) instead of a separate queue.
- **Roles and what each role may do are group-wide settings**, changed only by someone with a group-level role. Unit heads give centre roles to their own staff.
- **"Locked" is told only to someone who typed the right PIN**, so the sign-in screen cannot be used to find out who works here.
- **Closing the browser ends the working session** on that computer; the PIN is asked again.
- **A public form never changes a consent choice that is already on record.**
- **The raw event log is for audit only.** Staff screens read events through the checked timeline; reading the table itself needs the right to see the audit log.
- **"Money" in an event means amounts in paise and the estimate change percent.** Call-score totals are not money and stay visible.
- **This session's work is on its own branch with its own draft pull request, based on the earlier session's branch**, because this session can push only to its own branch. Merge the earlier pull request first.
- **A referring doctor sees first name and initial only** of patients they sent, so a forwarded link exposes little. Progress is shown only with the patient's standing agreement.
- **A referring doctor's link lasts 180 days** and is replaced, not shown again; staff make a new one when needed.
- **The menu follows the patient's journey**, not the order screens were built. Phones get a bottom bar with My work, Patients and Menu.
- **The home dashboard uses the centre cockpit's counts for today**, read with the person's own rights, so nobody sees a number they could not open.
- **One typeface family for three languages** (Hind Vadodara and Hind).
- **The house style lives in `globals.css`** (`card`, `page-title`, button and field states), so a later change of look is made once, not on 150 screens.
- **Doctors see only their own patients everywhere** (owner, 21 Dec 2026). "Own" means an appointment, visit, case, stay or theatre case under them, or an opinion asked of them.
- **Offline now covers bedside rounds and pre-admission checklists.** The phone keeps only those screens; nothing else with patient data is kept.
- **When an offline checklist tick meets a newer change on the server, the newer change wins** and the person who ticked is told.
- **Insurance approvals are kept by hand in one table** that the ClaimOne connector will later fill, so screens do not change when it is connected.
- **The app admin does not see insurance amounts**, matching how money is hidden from that role.
- **The payer list follows ClaimOne, Health1's claims app**, so both apps name payers the same way; insurers ClaimOne does not have yet come from the General Insurance Council's member list. When the ClaimOne connector is built, payers are matched by name.
- **The patient's documents link opens a file with the server key, in one server route only.** The database first checks the link and the document and logs the opening; the key never reaches the browser. Staff open files with their own session.
- **A patient's documents link lasts 30 days** and is shown once; staff make a new one when needed. Documents are shared with the patient unless staff untick it.
- **Dashboard charts read through checked functions** that work out once what the caller may see (centres, own patients for doctors, areas of the role), for speed; the activity feed shows first names only and no amounts.
- **Connect copies the Health1 HRMS look** (logo, Inter, teal, side menu with areas and a tab strip, top bar with search, number cards) so staff see one Health1 family of apps. The design was read from the live HRMS, whose code is not in the HRMS repository on GitHub.
- **Knowledge-base articles are plain text** with two simple marks ("Say:" and "- "), so team leads can write them without formatting tools. Starter articles are drafts until a team lead ticks them.
- **Home care is run by the follow-up desk** (no separate home-care role yet); visits are planned at fixed gaps from the start day. Home-care charges wait for billing.
- **Visitor passes**: one attendant pass per stay at a time (a new one stops the old); visitor passes last until midnight; visiting hours are starting values for the owner to set. Gate scans are recorded in their own table, not the event log, to keep the log to state changes.
- **Health-check prices are placeholders** until the owner sets them in Settings; the price is copied onto each booking so later changes do not alter booked checks.
- **The scoreboard shows each person only their own card**; managers see the team. It counts work and steps, never money, and is for coaching, not pay.
- **Education leaflets are general care advice**, written in plain words and marked "not yet checked by a doctor" until one ticks them. Staff see the mark when sending; patients do not.
- **Family updates are short plain-word notes**, never reports or medicines; automatic ones only say where the patient is (theatre, ward, ICU, going home). Families read them on a signed link; WhatsApp sending waits for the provider.
- **Journey map shows every step to anyone who may open the patient**, with a link only where the role can open that screen. A front desk member sees that an operation happened and when, but not the theatre screen.
- **Day-before calls run hourly** through the working day, so an appointment booked today for tomorrow still gets its confirm call.
- **Teleconsult uses the doctor's own call link** (Meet, Zoom, WhatsApp video) rather than a paid video service; the patient's signed page gives the link only around the appointment time.
- **Preview fallbacks for public settings.** The Supabase address and publishable key are written into the code as fallbacks, since both are public and Vercel's preview had none. Secrets are never handled this way.
- **Day-care courses book all or nothing.** If any date of a course clashes on the chair, none is booked and the dates are named, so staff never find half a course booked. The confirm call goes to the front desk the morning before; sessions still booked after their day are marked "did not come" by the system.
- **Camp screening flags** use common screening limits (BP 140/90, sugar 200 random or 126 fasting, BMI 30, oxygen 94). Normal people get a record but no enquiry, so the call centre only calls those who need a doctor.
- **One grievance register for every complaint.** Ward complaints keep their quick ward screen and flow into the register by themselves, so nothing is counted twice and the quality committee sees one list.
- **Grievance target times** follow common NABH practice: acknowledge in 24 hours; resolve minor in 3 days, major in 7, critical in 2. They are target-time settings the quality team can change.
- **Minor grievances close when resolved; major and critical need the unit head's or Medical Director's review.** No separate "quality" role exists yet; those two hold the review right.
- **Loyalty cards (owner, 21 Dec 2026):** three tiers named Care, Care Plus and Care Premier; a card is bought for a year or earned by 12-month spend, whichever is higher; one card covers the household; benefits are discounts, free consults and health checks, priority and points.
- **Loyalty starting values are placeholders** (₹999, ₹2,999 and ₹5,999 a year; Care Plus at ₹50,000 and Care Premier at ₹2,00,000 of 12-month spend; 10/15/20% off consults and tests; 1/2/4 free consults; 0/1/2 health checks; 1/2/3 points per ₹100; a point is worth ₹1; 4/6/8 people). Management sets the real ones in Settings.
- **Bills are entered on the card by the desk** until the HMIS bill feed exists; the card works out the discount but does not change the HMIS bill.
- **Cards only move up by spend, never down by themselves.** At renewal the family picks the tier; a card that moved up keeps the higher tier if renewed while still in use.
- **Free visits count per card year; points do not expire** (an expiry rule can be added later if management wants one).
- **Points corrections need both the loyalty right and the money right** (unit head, billing, CMD), with a reason.
- **Tier percentages are whole numbers** in Settings.
- **A TPA is a payer of kind "TPA" and type "insurance"**, so how the patient pays stays one of five plain choices.

## The hospital-network revamp (25 and 26 December 2026)

**The shape of the app**

- **The menu is the patient line**: enquiry, appointment, OPD, tests, surgery, insurance, beds, theatre, going home, recovery. A role sees its own stops. "My work" and "Command centre" are the names used everywhere.
- **One list design for every desk**, dense on computers, cards with large buttons on phones. One type scale with two sets of values. Light look only.
- **Calls and next steps are done in the panel beside the list.** After a step the panel stays and shows which desk has the patient now. Finished lists have their own address.
- **Teal means "do it", blue only ever means "the AI prepared this", red and amber only mean an exception.** A stop turns red when more than a third of its patients are late.
- **Insurance is its own stop on the line**, because its patients wait for someone outside the hospital.
- **A link to a screen the role cannot open is not offered** (one list of rules in `src/lib/rights.ts`).
- **One hospital shows "Work by desk"**; a manager may open the list of any desk and sees that it is that desk's list.

**What happens to a patient**

- Follow-up visits are called about two days before; follow-ups that could not be reached come back; a follow-up is never closed without an answer.
- Papers tick themselves when the app knows the fact (cost agreed, theatre booked, bed kept, insurer asked). Clinical, identity and consent papers never do. A person's own mark is never taken back by the app.
- Fixing the date counts as agreeing to the cost. An operation cannot be booked before the admission day. When a family does not go ahead, theatre, bed and insurer request are let go together.
- Appointments made for today or tomorrow count as confirmed. A moved date is told again.
- The theatre desk must say whether an implant is needed. An admission without an operation asks only for the papers that apply.
- A family with a fixed date is not called "silent" before five days.
- Work that a desk cannot do at night waits for the morning: office desks 8 am to 8 pm, wards, theatre, tests and the admission desk day and night. Both in Settings.
- **Work that is given with a limit of a few hours belongs to today's list until midnight, in the evening for the next eight hours.** Only a day that somebody picked puts work under "Later".
- **A rule of the AI layer may have words of its own for the doctor.** The reasons and the points are the same for everybody; only the advice changes, and only where it spoke about the doctor. An empty field means the same words for all.
- **After a death the family is asked for no mark and no answers about the treatment.** The code beside the bed goes on until the family has left. Whatever the family is unhappy about goes into the grievance register, where it has an owner and a limit; it is not turned into a grievance by itself, because a number from 0 to 10 says too little.
- **A patient who is booked for another day and comes today: the app asks what becomes of the booking**, and proposes "Comes today instead" for the same doctor. The other booking is moved, not cancelled, so nothing counts as "did not come".
- **Papers about identity and money stay with their desk until the patient goes home; papers about the room and the instructions are past once the patient lies in bed**, those for the operation once it has begun. Closed that way they read "not needed", never "done".
- Work for a doctor who has no login goes to the desk beside the doctor, with the doctor's name after the action.
- A patient nobody has can be given to a person and then gets a next step of the right kind. Giving an enquiry or a surgery patient to a colleague hands over the whole patient.

**Risk and AI**

- The risk of losing a patient is a sum of visible rules that Settings can change, on a curve that never reaches 99, and always shows its reasons.
- The AI order of a queue is risk, lateness and value together; work due later sinks.
- The AI prepares, a person approves. Messages one by one, steps inside the hospital together. One prepared message for a patient at a time, none when a doctor is asked to call.
- Messages to patients never name a test, an operation or a diagnosis. Every message can be read in English before it is sent.
- "Later" comes back after a day, "Not needed" and "Wrong" after two weeks. An agent can be switched off for a hospital, a rule everywhere.
- Own words in a prepared message only from people who answer patients, or the counsellor for surgery messages.
- A question in plain words only ever picks filters of a list the person may see. Unclear doctor names are offered one by one.
- The chart's summary is worked out from the record, never written by a model.
- **The language model is off until a key and a model name are set.** It is asked only when a person presses a button, gets only words of the app's own word list (names, numbers, dates and links become marks), and its answer is thrown away when a mark is lost or a number appears. It fills a text box or picks filters that exist, nothing else. Every text is written down before it leaves. Each use can be switched off for each hospital. One person may ask 200 times in 24 hours. When it declines, no second model is asked. The model's name is a setting, not code.

**Numbers**

- "% lost" counts patients decided in the last 30 days, going elsewhere included. Targets without a number use the usual day of the last week. Visits with no waiting time recorded are left out of the average wait. Colour limits come from the targets list.
- "No person yet" counts work without a person and patients nobody has, not planned ones.
- Worked-out tables are not copied into the audit log. Demo rows are audited like any other.

**Rights**

- A right counts at the hospital of the row. The person is one record for the network; stays, costs and notes are read only where the staff member works. Sharing a chart across hospitals would be the owner's decision.
- The own-patients rule of doctors and the rule for amounts hold in every table and every function, not only on screens. Desks without the right to see money see that the cost was told, when, by whom and whether the family agreed, but no amount.
- For a doctor, a colleague's operation on the theatre board is only "Taken".
- A part of a mobile number finds a patient only for people who may see numbers. Every download is written down.
- Settings that count for all hospitals are changed only by the app admin or the CMD.
- Screens lock after 30 minutes without a touch, with a question one minute before, and lead back to the same screen. Wall screens never lock. A refresh nobody asked for does not count as work.
- Everyone who may keep a bed can open the screen that does it; it shows no costs.

**Words**

- Gujarati and Hindi cover every screen on which staff meet patients or patients' work. Settings, marketing, events, referring doctors, uploads, reviews, reports and the cockpit stay in English for now: they are used by managers and the office.
- Names, notes and what a patient said are never translated, also when a word in them is in the list.
- A label with a number in it is looked up with # in its place ("# days left").
- Names of tests, operations, doctors and rooms are not translated.
- Technical database messages become one plain sentence.

**Screens and forms**

- **One page for one thing** (a surgery patient, a stay, an operation, a call …): facts on top, the next step always on the right, everything else below. The shared head says who is looking at the same patient now.
- **A link shows only to whoever may open the page behind it**, otherwise the name stands there as plain text. `tests/page-doors.test.ts` compares the door of every page with the list of links; a new page needs a door before any data is read.
- **For a doctor, a link to a colleague's visit, stay or operation leads to the patient's chart**, as only the chart is the patient's own.
- **A form says before saving that something may be on the list already** (a referring doctor or company with the same number at the same hospital, or the very same name). It may still be saved as somebody else.
- **The colleague who looks after a referring doctor or a company stays in the form also after a change of role**, so saving never loses the name.
- **A sheet is read on the computer first.** Lines that would be left out are shown with the reason before anything is sent. The same call log sent twice adds nothing.
- **A step that cannot be taken back asks once.** A button that is refused says why.
- **A link that may be shown only once** (patient's documents, card, video visit, outcome questions, bedside page) is shown with a code to scan and a ready WhatsApp text in the patient's language.
- **"All screens" is the page for everything outside a role's short menu.** The old board of enquiries became the stages on top of the list.
- **The managers' and office screens stay in English**; words of a new floor screen go into the word list.
- **Feedback, bedside rounds, camps and the gate keep one large button on a phone.** Papers and rounds kept without a network are sent from any page once the network is back, under the sign-in of the person who made them.

**Enquiries, calls and booking**

- A new enquiry goes to somebody who is at work now. A missed call of a patient we know is answered in the panel, with what is open for that patient beside it.
- **The app proposes the speciality from the caller's own words** by a list of words in three languages (`crm.speciality_word`). It proposes, a person decides. Words that can mean an emergency ask a question first. The Medical Director has to check the list.
- Booking starts with the doctor's first free time in the week of the wish; a time that is already given says so before saving. One doctor, one time, one patient, except where the calendar allows more.
- **An enquiry says what it is about in this order**: the patient's own words, the speciality, the page or campaign the patient answered to, and only then where it came from.
- **Our own addresses never turn a patient away** (`0204`). An address under `/p` whose page is closed, and a code that is not known, show the enquiry form. The enquiry is taken without a campaign code; the only gate is the pace of 30 a minute, as for a campaign, and the field that only robots fill in. A page that was never live is not mentioned.
- A closed enquiry needs a reason. "Only a question" is one of them and does not count as lost.
- The campaign counts everyone who came through its page. Its value is the estimates of those patients and needs the right to see amounts.

**Emergencies**

- Announced on the phone, seen by the whole hospital as a red line within a minute, on every screen. Fifteen minutes after the expected time the desk is late with saying whether the patient came; after an hour without an answer the patient counts as not come, and the call centre calls.
- **A patient without a name can be admitted.** The record gets a working name and somebody has the task to find out who it is. When the name turns out to be a known patient, the two records are joined; joining can be taken apart again.
- **An emergency operation can be booked at any hour**, also when the theatre is closed for planned work or taken; the person who books says that it is one.
- Two records are not joined while both are in a bed, or when both have a loyalty card.
- An emergency admission asks for its own short list of papers. Whether medico-legal papers belong there is the owner's decision.

**Tests**

- The tests desk plans a day as well, not only the desk that calls: patients come straight to it.
- Whoever ordered a test takes it back while it is not done. After that only the tests desk changes it.
- The family is never told "fit to go home" about a patient who leaves against advice or for another hospital.

**In the hospital**

- A patient may be checked in from two days before the planned day; many come the evening before.
- A paper that was ticked by hand does not make a theatre time. The theatre part stays open until the operation is in the plan.

- **The usual length of a stay** is the middle of the stays of the last 18 months for the same treatment. It is offered as the day for going home; a person fixes it.
- **Beds of the next days are counted in one way everywhere**: patients who stay, admissions booked, and the patients who usually come on top. A patient without a day for going home counts for two more days. A doctor sees the same share, and only his own patients in the lists.
- The round goes ward by ward, one patient after another.
- The operation asks for surgeon, theatre and bed at the same time, and shows the first times at which all are free. A surgeon with OPD patients at that time is named, not refused.
- A patient who leaves before the operation keeps the case: a new one opens with the counsellor. Tests that were not done get a call.
- **After a death all calls, visits, family messages and reminders stop.** Only a manager corrects a wrong entry.

**After going home, home care, day-care, second opinions**

- A follow-up with questions of its own cannot be closed as "all fine" beside them.
- Three tries before a patient is given up. An unhappy patient is closed with what was done, or goes into the grievance register.
- A home visit that was missed gets a new day or a reason. The desk that accepted the home care stays its owner.
- A course in the day-care books all days or none. A session can be moved alone or with the rest of the course. A chair takes one patient at a time.
- A missed health check or day-care session is called within four hours.
- A second opinion is finished only when the patient said what they want: a visit, more time, or no.

**Numbers**

- "Went home" is the time the patient left, not the admission's end, and does not count deaths. "Operations" are those that started. An appointment is judged once its time is over. Practice patients are left out everywhere.
- Every number opens exactly the patients it counts. The hospital chosen in the top bar wins over a hospital in a link.
- The scorecard of calls can be used only when its points add up to exactly 100. Nobody scores the own call.

**Office**

- **A health camp belongs to one hospital** and only its staff screen people there.
- **Whoever runs one hospital makes and sees only the keys of that hospital**, and sees those for all hospitals, as they send enquiries there too.
- A reply to a public review never says that somebody was a patient.
- One entry of a referring doctor for each hospital is allowed, as relations are kept by the hospital.

**Staff accounts, deaths and the log**

- The account and the PIN link of somebody who works at several hospitals, or for all, are changed only by the app admin or the CMD.
- A death is recorded only where the patient is known. When it was a mistake, the case, the enquiry, tests, follow-ups and home care open again; appointments, sessions and the theatre are not taken back by themselves, each desk gets the call to book them again.
- The log is read on the screen only, never raw. Amounts, notes and phone numbers in it are left out for whoever may not see them elsewhere; the line itself stays.
- What the app writes by itself after a step (work items, messages, journey) is not shown there; the step is.
- A colleague is added with a role from the start: without one nobody can do anything, and a doctor without a doctor record sees no patient. The app says so on the first screen of such a person.
- Nobody takes away the own role. The app admin or the CMD does it for a unit head.
- A new PIN ends the older sign-ins of that person at the latest within the hour, when the browser asks for a fresh key.
- The address and device of a sign-in are shown only to somebody who may change that account. There is no limit by address: many staff of one hospital share one address, and the lock for each person after five wrong PINs is the stronger rule.

**A new hospital**

- Ready means: a patient can be booked, seen, admitted and called back. Prices, working hours, visiting hours, chairs and the review link are good to have, not needed.
- A desk nobody sits at is named, because its work would be seen by nobody. One person can have several roles, and a role for all hospitals counts for each.
- The numbers of a hospital are public and may be read by the pages of patients without a sign-in; nothing else of the hospital is given out there.

**Testing**

- Testing at network size happens on a copy, not on the live database (`docs/LOCAL_TEST_COPY.md`). Made-up patients get Health1 IDs H1-9… and mobile numbers 55500…, which cannot belong to anyone.

**The AI layer of the other session (pull request 9, handed over on 26 December)**

It was built on the April prototype: its tables stand in the website's part of the database and its screens beside the prototype's. Its ideas were taken over where they help a patient or a desk, inside the lists people already have, with their numbers in Settings. No line of its code was copied.

| Part of the handoff | What became of it |
| --- | --- |
| Lead score (chance of coming, value in rupees) | Was there: scoring rules and the risk of losing a patient, with the reasons. The rupee values were made up, and two scores side by side confuse; left out |
| Best next action, accept or dismiss | Was there: the AI desk prepares steps for every desk, a person approves, each hospital can switch it off |
| Patients drifting away | Taken over as calls: regular patients who stay away, in their own rhythm (`0211`) |
| Feedback sorted by topic, severity and owner | Taken over for grievances, feedback and reviews (`0214`). By word lists that anybody can read and correct, not by a model |
| Texts for advertisements with guard rails | Taken over (`0215`), with the guard rails in the database, not only in the prompt |
| Forecast of OPD and beds for 90 days | Two weeks (`0212`). Further ahead needs a year of real numbers; until then it would be a guess that looks like a fact |
| Unusual patterns | Taken over as warnings (`0209`, `0214`). "The same number five times in an hour is a robot" was turned round: a patient who asks again is called now |
| Referral spikes | It counted the doctor the patient asks for, not the doctor who sent the patient. Built new: whom to visit next (`0210`) |
| Coaching during a call, topics of calls | Waits for the telephone link and a speech-to-text engine |
| Which WhatsApp text wins | Waits for WhatsApp sending |
| Limits, log and test cases for the model | Log and daily limit were there. Taken over: a budget in rupees for the month (`0215`) and test cases for the prompts (`tests/model.live.test.ts`) |
| Search by meaning with a second AI company (OpenAI) | Left out: a further paid service, and texts of patients would go to a second company. Nothing here needs it |
| Seven pages "Insights" | Left out: each number stands on the list or report where somebody acts on it |
| Timers in Vercel, routes with the master key | Left out: the database has its own timers, and no screen uses the master key |

- **What a patient says decides, not how often they say it.** Asking again never lowers a patient's place.
- **Words, not a model, sort complaints and check advertisements.** Everybody can see why, it costs nothing, and it works in the three languages. A model may suggest; the words decide.
- **The list of forbidden words belongs to whoever sets the app up**, not to the person who writes the advertisement. It is a first list; the Medical Director checks it.
- **A text with a forbidden word can be kept as a draft.** It cannot be marked ready, and only a ready text has a copy button.
- **The model's budget starts at ₹5,000 a month** for all hospitals, at prices rounded up. A question costs about one rupee.
- **What is done for all hospitals together stands in the history under the first hospital**, never something about a patient.

**Screens on the wall**

- A TV gets a key of its own instead of a staff sign-in. Whoever finds the key sees the picture of that one screen and nothing else; stopping the screen makes the key worthless at once.
- A waiting room shows first letters and tokens. Two patients can have the same letters; the token decides.
- The first look of a screen calls nobody: patients who went in before it was switched on are not called again.

**A called patient who does not come**

- The visit stays open for the day. Only a person closes it, with "has left".
- "Left without seeing the doctor" is not "did not come": it is counted by itself, and the call is due within the hour while the call centre works.

**A visit by video**

- The doctor's tap on "Start the video call" makes the OPD visit. It is a visit like any other (outcome, tests, operation, next visit), marked "by video", with a token number that is shown nowhere.
- A second opinion is by video only when it has a call link; without one the patient comes in person and is checked in.
- The patient's link is open from 15 minutes before the time until three hours after it, because doctors run late. After that only while the visit goes on.
- Only the doctor of the visit gets the call link of the doctor's side. The desk can start the visit for a doctor who does not use the app, and does not see the link.
- "Not in the call" is no "did not come": the booking stands again until the evening. In the evening the call centre gets the call, with the reason in its title: no link was made, the patient was not there, or the doctor was not there.
- The link of the call is still pasted by hand (Google Meet, Zoom, WhatsApp). A fixed link for each doctor would save the step, but every patient who ever had it could come back into the doctor's room; that is for the owner to decide.

**The family of a loyalty card**

- It is the household of the holder's record at the moment somebody looks, not the one of the day the card was given.

**Everybody at once: how much the database has to carry**

- The measure is one step every 90 seconds for all 212 colleagues of six hospitals, with every screen open. That is more than a real morning. The app has to stay quick at four times that, because the live computer is smaller than the one of the test and nobody should wait on the busiest day.
- The larger database computer (`docs/GO-LIVE.md`, part 1) is a paid change and waits for the owner. The first hospital does not need it.
- Screens go on asking every 20, 30 or 60 seconds instead of being told by the database (Realtime): it is simpler, it survives a bad network, and it costs little now.
