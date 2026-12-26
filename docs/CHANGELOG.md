# H1 Connect — changelog

## 27 Dec 2026 — The revamp is live, and the demo data can go in one step

- **Pull request 8 is merged**: the live site shows the new version. Before the merge the deployed preview was opened with a real browser, signed in as the demo CMD, on a computer and on a phone of 360 pixels: every page of the menu, no fault. `scripts/open-every-page.mjs` does this again at any time.
- **Taking the demo data away** (`supabase/seed/demo/99_remove.sql`, written anew). The old script took only what a demo login had made itself. What the app made for demo patients by itself stayed: on the live database 432 tasks, 539 messages and 94 AI cards, among them open work on the desks' lists. Now everything about a demo patient goes, whoever made it, also open work about a demo bed, a visitor's complaint or a low review, and the demo patients in the daily counts. It only tries as long as `v_try` is true, says what would go, and names every patient somebody entered by hand with a demo login. Tried on two copies, one with six hospitals and 8,000 practice patients; afterwards every page of a CMD and of the call centre opened without a fault.
- **A day whose patients are gone counts nobody any more** (`0221`): when the only patient of a day was put away, the old number stayed in "Lost in 30 days" for ever.
- `GET /api/health` answers anew at every call; it had been made once while building.
- A test of the calls made its own rows for every kind of call, so that it no longer needs a certain hour of the practice day.

How to test: `npx vitest run tests/db-day-with-nobody.test.ts tests/db-answers.test.ts` with the test copy; the removal with `psql -d <a copy> -f supabase/seed/demo/99_remove.sql`.

## 26 Dec 2026 — The hospital-network revamp

The owner's word: "Epic, eClinicalWorks, Athena level software with AI layers that makes sure pt goes from landing page to the full cycle including post op followup… network of 6 hospitals, 1000s of patients every months". The design is in `docs/superpowers/specs/2026-12-25-enterprise-platform-design.md`, how the HMIS is built on it in `docs/HMIS_SKELETON.md`, one page for each desk in `docs/guides/desks.md`.

**No patient falls between two desks any more** (`0109` to `0126`, `0142` to `0157`)
- Every test a doctor advises is an order with one path for OPD and in-patients: advised, planned, done, report ready, seen by the doctor, patient told. The advice at an OPD visit has several parts, and each goes to its own desk.
- A missed admission date, a cancelled operation, an insurer's answer, a missed appointment, a missed day-care session or health check, a follow-up nobody reached: each raises the next step at the right desk.
- A patient nobody has is found every 15 minutes and given a step. Work of a colleague who has left goes back to the desk.
- What one desk finishes shows up at the next by itself: papers tick themselves, a finished admission stops the reminders, a family that says no lets go of theatre, bed and insurer request together.
- A patient who goes home before the booked operation, or with tests not done, is not lost: the operation gets a new date with the counsellor, the tests get a call. After a death all calls, visits and family messages stop.
- Desks have working hours; a call raised in the evening falls due in the morning.

**One line, one list** (`0127` to `0131`, `0141` to `0150`, `0158` to `0168`)
- `crm.line_row`: one worked-out row for each open step of each patient, kept up to date by triggers, repaired every five minutes.
- Command centre for the network and for one hospital, eleven work queues in one design, one row per patient, a panel beside every list in which the step is done, boards for OPD, beds and theatre with a clock.
- The chart: who the patient is, what is open, one timeline, and the whole journey as a road with its landmarks.
- One page each for a surgery patient, a stay, an operation, an enquiry, an appointment, a follow-up, a bed, a call, a second opinion, a day-care session and a health check: everything of that thing on one screen, with the next step always in the same place.
- Where we lose patients: advised and done, by step, doctor and month, with the reasons and the patients behind every number.

**The desks** (`0147`, `0151`, `0169` to `0188`)
- Front desk: check-in desk (find or add the patient while typing, doctors with their queue beside it, token at once), day sheet, visitor gate.
- Call centre: a patient is calling (what is open for them, before you ask), every kind of call with what to say filled in, booking by week with the first free time, emergencies announced on the phone, the word list that picks the speciality from what a caller says.
- Emergencies: the hospital sees them at once and gets ready; one that does not come is called back; a patient without a name can come in and is named later; two records of one person can be joined and taken apart again.
- Wards: rounds ward by ward (also without a network), handover for the next shift, a bed kept for a patient, links for patient and family in one place.
- Theatre: book against surgeon, theatre and bed at the same time, plan of the day, why an operation is late.
- Tests (`0190`): the tests desk plans the day too, the ward takes back a test it ordered by mistake, and a reason is asked when a patient does not want one. A patient who comes up to two days before the planned admission can be checked in.
- Home care, day-care and health checks as live boards; second opinions with a next step after they were told.
- Grievances, unhappy patients, call record and scores of the team, WhatsApp, loyalty cards, camps.

**Office pages** (`0162`, `0189`)
- Forms for referring doctors, companies, events, campaigns, landing pages, reviews, uploads and keys share one layout and say when somebody or something is on the list already. A sheet is read on the computer before it is sent, with the lines that would be left out.
- A landing page lets the patient pick the hospital and a day; the call centre books that day in one tap.
- Beds in the next 7 days: every hospital, every day, with the patients behind each number.

**AI layers** (`0133`, `0140`)
- Risk of losing the patient with its reasons; five agents with 13 rules that prepare messages, calls, beds, days and workload every quarter of an hour; a person approves.
- Questions in plain words in the search box.
- A language model for long questions and for wording, off until a key is set. Names, numbers and dates never leave the server.

**Setting up a hospital, and its first day** (`0193`, `0195`, `0196`)
- **Settings, "Is the hospital ready?"**: what a hospital still needs before its first patient (number patients call, doctors, their OPD hours, staff with a PIN, somebody at every desk that work is sent to, beds, theatres), what is good to have, and whether practice data is still in. The command centre of somebody who sets hospitals up says so as well.
- **Settings, Staff**: a colleague is added on one page with role, second role and hospital, and a doctor is joined to the own sign-in there. Until now that took three lists, and joining a doctor was possible on no screen. The PIN link goes out in one tap on WhatsApp, in the language of the person.
- **Each hospital has a number that patients call** and one for emergencies. They stand on every page a patient opens from a link, and in the call scripts.
- Every screen was opened as every desk in a hospital without patients. Two faults came out: the command centre did not open for a hospital without beds or without an operation that day (`0193`), and the list of home care did not open since `0191`. A new test asks the database for every query in the code, so that such a screen cannot go out again.
- A desk whose list is empty sees what it can begin with; every empty list says how a patient comes onto it.

**One patient walked through the whole hospital as a demonstration** (`0197` to `0200`)
Kiran Shah was taken from the advertisement to the first call at home with the demo logins only, on a copy of the live database. What stood in the way is gone:
- Somebody who is booked for another day and comes today: the check-in desk asks **"Comes today instead"**. Until now it made a second visit and left the booking open, so the call centre rang for a visit that had taken place, and the patient counted as "did not come" (`0197`).
- Work that is given in the evening with a limit of a few hours stands under "To do now", not under "Later" until the next morning; every red line about an emergency is shown, not only the first three (`0198`).
- Papers after the admission: the bed that was kept is ticked when the patient lies in it; a photo ID, an insurance card, a deposit or an approval that is still missing stays with its desk until the patient goes home; what is past for the room is closed by itself (`0199`).
- An enquiry of somebody who left only a name and a number reads what the patient answered to: the page or the campaign, instead of "Social media message or comment" (`0200`).
- An emergency operation can be booked at any hour, "Now" included, and today's list offers no time that has passed.
- The panel no longer says "your desk has nothing more to do" while it asks for the next step; the call of the day before stands on the chart; a return visit that took place reads "Came"; the doctor's first screen opens the first report when nobody waits.
- On a phone: the calling page, the emergency page and the page editor fit the screen, and no field hides behind the Save bar when the keyboard is open.
- `docs/DEMO-JOURNEY.md` and `docs/DEMO.md` are written from that walk.

**The last walks through every desk** (`0201` to `0206`)
- A doctor reads advice a doctor can follow: "Look at the report now." where every other desk reads "Call the doctor now."; the words stand in Settings, "What raises the risk of losing a patient". The buttons say "I have seen it". A patient who was sent for an X-ray and comes back the same day is no "first visit" any more (`0201`).
- A day-care session nobody came to leaves one piece of work, the call for a new day; the call "confirm tomorrow's day-care" beside it is closed (`0202`).
- After a death the family is not asked for a mark from 0 to 10, nor the questions 90, 180 and 365 days later: those links stop, and the desk is sent to the grievance register. Until now a low mark reached nobody (`0202`).
- "Clean the bed" says which bed in every list.
- Of several patients with the same risk the one whose time comes first stands first: with five emergencies on their way, the one at the door in four minutes is on top (`0203`).
- On a phone, a day-care session or an operation that began earlier or later than planned shows the real time, with the plan below it. A follow-up call written down before its day stays on its page and shows what came out.
- **An old advertisement still brings the patient.** Whoever taps an ad whose page was taken down, scans a code nobody knows or types `/enquire` finds "Ask us to call you" in the language of the phone, with the numbers of the hospitals, instead of a staff page with a sign-in button. The enquiry goes to the call centre with a call due in 5 minutes, and keeps the campaign of the page when there was one (`0204`).
- A paper of the checklist that is set back always has a piece of work on somebody's list, by hand or by the app (`0205`). A request that is taken back from the insurer stands in the patient's history with the reason (`0206`).
- At 200 % zoom every page fits and every button works; the choice of other days in the cockpit opened outside the screen before. All pages without a sign-in and 55 staff pages were scanned for accessibility at two widths; two scrolling lists that a keyboard could not reach are fixed.

**Screens on the wall** (`0207`)
- A TV is connected in a minute: open the address of the app with `/w` in its browser, type the number it shows under Settings, "Screens on the wall". Nobody signs in on it, it can be stopped from the same page, and it shows only what was chosen: waiting room, beds, in-patients, command centre (one hospital or all six) or an event.
- The pictures fit any screen, small, 4K or upright, turn pages by themselves when there is too much for one, and say so when the connection is lost. Tokens, bed numbers and first letters, never a name; flags such as "VIP" or "Deposit running short", which the old screens printed, are gone.
- The waiting room calls the token with a sound, the doctor and the room, in two languages of the hospital's choice. A doctor's room stands in Settings, "OPD timings", and shows on the token, at the check-in desk and on the OPD board.

**A called patient who does not come** (`0208`)
- **Call again** shows and sounds the token once more. **Not here** puts the patient behind those who are here, frees the doctor's room and keeps the patient in view, with **Is here now** when they are back.
- A patient who gives up waiting is written down as "left without seeing the doctor" and gets a call the same day with a new time. Until now a walk-in who left was lost without a trace, and a booked one counted as "did not come".

**From the AI layer of the other session (pull request 9)** (`0209` to `0212`, `0214`, `0215`). What was taken over, what was there already and what was left out stands in `docs/DECISIONS.md`.
- **A patient who asks again is called now.** A second form or message while the enquiry is still open sets the call to ten minutes, puts the new words on the enquiry and raises the risk. Until now nothing happened, and the new words were lost (`0209`).
- **Four more warnings on the command centre**: a doctor whose OPD hours have begun and who has not started, a form or source that has gone silent, a source that brings many times more than usual, patients who left the OPD unseen (`0209`). A fifth: one kind of complaint has doubled (`0214`).
- **Whom to visit next** among 640 referring doctors: who sends fewer than before, who has stopped, who is new, whose visit is due, with the reason. The points are settings (`0210`).
- **Regular patients who stay away** are called back in their own rhythm: somebody who came every four weeks and has not been seen for eight. Rules for heart, cancer, bone, diabetes and skin patients are written and switched off until the Medical Director has looked at them (`0211`).
- **The next two weeks** (Reports): patients expected each day in the OPD, for admission and in theatre, with a span, against the places there are, and how far off the same reckoning was in the last two weeks (`0212`).
- **What patients complain about**: grievances, feedback and low reviews are read for their topic in three languages. The form proposes the kind while the desk writes, and asks when a word can mean harm. Every number opens the complaints behind it (`0214`).
- **Texts of advertisements** are written on the campaign's page and checked while you type against a list of words (promises of a cure, "the best hospital", comparisons). A text, a landing page or a promotional message with a forbidden word cannot be used. With a key the AI suggests three, checked the same way (`0215`).
- **A budget for the language model**: at most so many rupees in a month, in Settings. Above it the app works by its own rules (`0215`).

**Names in their own letters** (`0213`)
- **Whoever typed their name in Gujarati or Hindi letters was refused by every form** ("Name is required") and lost at the first step. Fixed, also on the live database, before this version goes live. રમેશ પટેલ and Ramesh Patel with the same number are one patient, and the search finds either way.
- What a caller says in Gujarati or Hindi now proposes the speciality and asks about an emergency, as English did.

**Faults found with these parts**: one patient who had died stopped the morning job that makes the calls to patients who should come back, for everybody and for up to 30 days (`0211`); a TV for all hospitals together could not be connected (`0215`).

**An independent review of these parts** (`0216`, `0217`). Nine findings, each with a test that fails without its fix; one of them led to a second place.
- **One computer can no longer close a form for everybody.** A page used to take 30 enquiries a minute from all its visitors together, so a script could keep the patients of an advertisement out and fill the call centre's list with invented names. Now requests count for the address they come from: 30 in ten minutes, 200 in a day. The same for the registration to an event, and for connecting a TV. Whoever is refused reads the telephone numbers of the hospitals.
- In "Next two weeks" one blocked half hour took the whole OPD of a doctor out of the free times. Only the blocked times count now, as on the booking page.
- With a call-back rule for one speciality switched on, a patient whose day for that rule was long past was called by no rule at all.
- A patient marked "not here" is here again when the vitals are taken.
- Practice patients raise no warning on the command centre any more. A warning with a long name that was given to somebody in the huddle says who has it.
- The pages for a call, a patient, an emergency and a grievance open on iPads and iPhones from before 2023 (Safari older than 16.4) too.
- A shortage at several hospitals says how many are left at each ("Only 0 to 1 intensive-care beds free: Palanpur 0, Vastral 1"). Before, one hospital without a free bed made the line say "No intensive-care bed free" for all that were named.
- A patient on record with a name in mixed letters ("Ramesh પટેલ") is found by the whole name. Drafts of advertisements are read only by those who work with campaigns of that hospital.

**The last check** (27 sign-ins through every page of a hospital without patients, and the version that is live against the changed database)
- A doctor no longer sees the button "Wall screen" on Beds and In-patients: a picture of a whole ward is not for a doctor who sees the own patients only, and the button led to "This page is not here".
- On a TV hung upright the first letters of every patient, the doctor and all names of the stops fit.
- On a phone the whole row of a patient who needs a bed opens the patient. A loyalty card that moved to a lower tier no longer says "Moved up from", and the next higher tier is offered first. The menu says "Ward complaints", which fits.
- The setup sheet asks for the room of each doctor; it stands on the token and on the screen in the waiting room.

**A visit by video, from the link to the advice** (`0219`)
- A fault that was there from the start: the patient could join the call, the doctor could not. There was no button for it and no place for the advice, and no visit was ever made. Tests and operations advised by video were lost, and at nine in the evening the patient counted as "did not come" and was phoned the next day.
- Now the doctor sees in "My day" that the patient is in the call, taps **Start the video call** (it opens in its own window) and writes the advice below it. Everything goes on as after any visit: tests, operation, next visit, each to its desk.
- **Not in the call** gives the booking back; the front desk sees it, phones, and sends a new link with one tap. Does the doctor not use the app? Then the desk says "The doctor is in the call" and writes down what was advised.
- The front desk is asked for a missing link the day before, and half an hour before a visit of the same day. Until now nobody was.
- The patient's link opens 15 minutes before the time and stays open for three hours and for as long as the visit goes on; it used to close after one hour, and it stopped working when the visit was moved.
- In the evening: whoever was in the call and was not written down is asked about, not called "did not come". When the doctor was not there, the patient gets a call with an apology and a new time.
- A video visit is no person in the house: no token on the wall, no place, no waiting time. The history says "Video visit", so that nobody takes it later for one in which the patient was examined.
- A patient with a second opinion in the house can be checked in at the desk; the board showed "On video" for them and offered nothing. Somebody who comes in person instead of by video gets a token like everybody.

**Everybody at once** (`0220`)
- Tested for the first time: all 212 colleagues of the six practice hospitals at work at the same moment, each taking a real step every minute and a half, 18 screens on the wall, patients sending enquiries, on a computer with two processors like that of the live database.
- Before: half of that computer was busy, and at double pace the app jammed: answers took up to 10 seconds. The numbers beside the menu, which every open screen asks for every minute, did most of it: they looked up who is asking once for every open task of the hospital.
- Now a quarter is busy, 95 of 100 answers come within 0.05 seconds, at four times the pace within 0.2. It jams at about six times. Nobody waits for the step of somebody else, no deadlock.
- On the live database the numbers beside the menu now take 12 thousandths of a second instead of 45. Every answer and every right of every sign-in was compared before and after: identical.
- The test stays in the project (`scripts/many-at-once.mjs`), to be run again after every larger change.

**A loyalty card knows its family** (`0218`)
- A husband, wife or child who was registered after the card was given could not be put on it, was not told that the family has one, and could be sold a second card. The family of a card is now always that of the holder's record.

**Rights and safety** (`0134` to `0141`, `0174`, `0180`, `0181`, `0194`)
- Own patients of doctors and the rule for amounts hold in every table and function. Two tests in `supabase/tests` prove it. Details in `docs/SECURITY_REVIEW.md`.
- Screens lock after 30 minutes. Downloads are logged every time.
- A link is offered only to whoever may open the page. `tests/page-doors.test.ts` compares the door of every page with that list.
- A button says why when the database refuses it; a step that cannot be taken back asks once.
- An independent security review of everything new (`0191`): nine findings, all closed, six of them older than this version. **Settings, "Who looked at what"** (`0192`): every record opened, changed or downloaded, by person, patient and day; every Monday the unit head gets one line when lists were downloaded.
- A death recorded by mistake can be corrected, and what it had cancelled comes back as work for each desk.
- Every sign-in is written down with its address and device, and marked when it is the first one on that device (`0194`). A new PIN ends every open sign-in of that person.

**Faults found on the way that were also in the version before**: joining two patient records failed for everybody; adding a patient by hand was refused for every desk; a critical report stayed open after the doctor had seen it and hid a second one; the page of the call centre's agents was empty for its head; ticks and rounds kept on a phone were only sent from the page they were made on; the OPD list did not open at network size; a referring doctor's page never found the link it had; the bed forecast of a doctor counted only the doctor's own patients as in bed; reports and cockpit counted "went home" in two ways; a unit head could take over the sign-in of somebody else; the gate could read the history of a patient; the family was told "fit to go home" when a patient left against advice.

**Languages**: about 6,000 labels in Gujarati and Hindi, also those with numbers or names in them. First draft; a native speaker has to check them.

How it was tested: on a copy of the database with six hospitals and about 8,000 made-up patients. Every screen and link opened as each of 22 logins on a computer and as 14 of them at phone width; the saves of every page done in the browser; one patient walked from the landing page to the follow-up call, each step by the desk that does it; every screen as every desk in a hospital that has nothing yet, and in one that is set up and has no patient; 868 automatic tests, and 20 more that wait for a key of the language model; the tests for rights and amounts; accessibility checks; all colleagues of six hospitals at work at the same moment. The version that was live before was opened against the changed database too, and works.

Not tested: real WhatsApp sending, the language model with a real key. The deployed preview was opened with a real browser, signed in as the demo CMD on the live database: all 23 pages of the menu without a fault, half of them within 0.9 seconds, measured from another continent.

## 25 Dec 2026 — Simpler and faster: call centre and front desk first

The owner found the app too complicated, slow and confusing. First pass, keeping everything built but out of the way:
- **Speed**: links no longer pre-load the screens they point to (one list loaded its database work 5-6 times over); the word list is not read for English and read once otherwise; the sign-in is checked once per screen, not twice; profile and permissions load together; the home work list writes its audit rows in one call (`0108_log_reads.sql`), not one per patient; the managers' home no longer runs the centre cockpit query it did not show. The enquiry list went from 47 database calls to 7, the home screen from 18 to 8.
- **Call centre and front desk see a short menu** (`src/lib/simple-mode.ts`): call centre — Calls to make, Enquiries, Appointments, Find a patient, Call scripts; front desk — My work, OPD queue, Appointments, Find or add a patient. No areas, no tab strips.
- **Their home**: one big button (Add an enquiry / Patient without appointment), three or four numbers, then the work list ("Calls to make" / "What to do now"). No charts, feed or extra tiles.
- **Enquiry screen**: the call outcome and Book appointment come first; About, callback, calls, history, source and closing fold away until tapped; call scripts are one row of buttons. "Leads" is now "Enquiries" on screen.
- Demo data: open demo enquiries and their calls are given to the Demo Call Centre login so its lists are not empty.

## 23 Dec 2026 — Patient journey as a milestone road

- **Patients → a patient → See the whole journey** is redrawn. Instead of a 15-line list it shows:
  - a **Now** box: where the patient is ("At home, 11 days after going home"), the next step, in red when it is late, and a button to open it;
  - **five landmarks** on one road (Found us, OPD visits, Surgery plan, In hospital, Recovery), each with one headline (the campaign, the doctor, the procedure, the length of stay, the calls done) and the days between landmarks;
  - tap a landmark to see only its steps, with times and links; **Show every step** opens them all.
- `src/lib/journey-road.ts` groups the steps (tested in `tests/journey-road.test.ts`).

## 23 Dec 2026 — Faster clicks

- **The app's servers now run in Mumbai (`bom1`), next to the database** (`vercel.json` `regions`). Before, they ran in Washington (Vercel's default) and every database question crossed the world and back (about a quarter of a second each, 10 to 20 per screen).
- **A tap is always seen**: a thin teal bar runs across the top the moment a link or button is pressed, and a page outline (`src/app/loading.tsx`) shows while the next screen is prepared.

## 23 Dec 2026 — Dashboards with charts, live feed and today's lists

- **Every home screen** now has, under its number cards, a **Trends** section with 7 / 30 / 90 days:
  - **Managers** (CMD, unit head, medical director, marketing head): enquiries, OPD and admissions by day; the enquiry-to-admission funnel; who pays for admissions; enquiries by source; admissions by speciality; admissions, discharges and theatre by day.
  - **Call centre and follow-up desk**: enquiries and appointments by day, enquiries by source, the funnel.
  - **Front desk**: appointments and OPD by day, OPD visits by doctor.
  - **Ward, admission, theatre and insurance desks**: admissions, discharges and theatre by day, payer mix, admissions by speciality.
  - **Doctors**: their own OPD, admissions advised and theatre by day, and their payer mix.
  - Beside the charts: **Just happened** (the live patient-journey feed, first names only, each line opening the patient) and today's short lists (next appointments, theatre today, going home, oldest late work).
- **Cockpit**: trends across your centres (the same charts) above the centre cards. **Reports**: a trend chart, and breakdowns where they help, above each report.
- Charts use the Health1 teal first and a colour-blind-checked colour order; each line chart has a legend with totals, a hover tooltip and **Show as table**.
- `0106_dashboard_data.sql` (series, breakdowns, lists, feed), `0107_dashboard_speed.sql` (the same answers about 20 times faster).
- **Demo history**: `supabase/seed/demo/04_history.sql` fills Shilaj with 90 days of enquiries, appointments, OPD visits, admissions, theatre cases and discharges (all removed by `99_remove.sql`).

How it was tested: database checks as the demo CMD, front desk and doctor (a doctor sees only his own patients and no enquiries); every role's home, the cockpit and a report opened in the browser with no errors; screenshots checked.

## 23 Dec 2026 — New consultant launch kit

- **Menu → Growth → Doctor launches** (`/launches`): start a launch for a joining doctor (pick the doctor and the joining day). Ten steps are planned from that day: profile ready and photo (7 days before), OPD days in the calendar (3 days before), call centre told (1 day before), landing page and launch campaign (joining day), introductions to referring doctors (day 14), first health camp and 30-day review (day 30), 90-day review (day 90). Each step goes to a role (marketing head, unit head, call centre head, CMD), opens the screen where it is done, and is ticked "Done" with a note.
- On its due day each open step becomes a task in that role's My work; ticking it done closes the task. The launch closes itself when every step is done; it can be stopped with a reason.
- **First-90-day scorecard** on the launch: appointments booked, OPD visits, advised admission, admitted, theatre cases and patients sent by referring doctors.
- **Settings → Doctor launch steps** to change the steps, days and roles.
- `0105_consultant_launch.sql`. Demo: a launch for Dr Arjun Mehta (demo), joined 10 days ago.

How it was tested: rolled-back database check (10 steps, 6 due tasks to the right roles, a second launch for the same doctor refused, a done step closes its task, scorecard counts). Browser at phone width as the demo CMD: started the launch, ticked "Photo taken" done, and saw progress on the list.

## 22 Dec 2026 — The Health1 HRMS look

- **Same look and feel as the Health1 HRMS** (taken from the live HRMS at hrmshealth1.co.in): the Health1 logo, Inter type, the same teal (#0F766E), white cards with a thin border, and the four logo colours as a bar on the sign-in page.
- **Navigation as in the HRMS**: a white side menu with one entry per area (Today, Before admission, In hospital, After going home, Growth, Numbers), each with an icon; the area's screens as a tab strip above the page; a sticky top bar with "Search screens" (Ctrl K jumps to any screen by name) and the account menu (role, screen language, sign out). The side menu can be hidden on a computer; on a phone it slides in and lists every screen.
- **Home dashboard as in the HRMS**: "Good day, <name>" with the date and centre, and number cards with a coloured icon, a large number and a short note, rising in one after another.
- **Sign-in and set-PIN pages** in the HRMS layout: teal panel with the logo on the left, the form card on the right.
- `lucide-react` icons (the set the HRMS uses).

How it was tested: screenshots at desktop and phone width (sign-in, home, beds); the phone menu, a menu link, the account menu and Ctrl K search walked in the browser.

## 22 Dec 2026 — Wrap-up: full check, home tiles, go-live checklist

- **Whole-app check** signed in as four roles (CMD, all desks, front desk, doctor): about 1,000 page opens, every link followed. One fault found and fixed: the pre-admission checklist link on the bed, in-patient and theatre pages showed to roles that cannot open it ("This page is not here"). It now shows only to roles that work on checklists, and the room and theatre coordinators (who own checklist items but cannot open admission cases) can now open the checklist itself.
- **Home tiles** for the newer screens: health checks today (with reports awaited) and visitors inside now on the front desk and hospital desks; home visits due (with requests to accept) on the call centre and follow-up desk. `0104_home_numbers_more.sql`.
- **`docs/GO-LIVE.md`**: what has to happen before real use (merge to main, clear the demo data, real wards, beds, doctors, staff and prices).

## 22 Dec 2026 — Knowledge base and call scripts

- **Menu → Knowledge base** (`/knowledge`), for everyone: call scripts, answers for patients, hospital rules and how-tos, with search and a filter by kind. Articles for your own desk come first. Articles open in large type with "Say" lines shown as words to read out.
- **On a lead's page**, the call centre sees **Call scripts** to open in one tap (general ones, and ones for the lead's speciality when added).
- **Settings → Knowledge base** to add or change articles; tick "Checked by a team lead" when reviewed.
- 11 starter articles, all **drafts**: first call to a new enquiry, confirm tomorrow's appointment, no-show call-back, day before admission or surgery, day-1 call after going home, an upset patient or family, visiting hours and passes, documents for cashless admission, coming fasting for a health check, patient information is private, finding a patient quickly.
- `0103_knowledge_base.sql`.

How it was tested: browser at phone width as the demo call centre: list with own desk first, search ("fasting"), an article opened with its "Say" box, and the Call scripts box on Kiran Shah's lead opening a script.

## 22 Dec 2026 — Home-care handover

- **"Arrange home care after going home"** on the in-patient page, and **Home care** on the patient page: pick the care (nurse visit, physiotherapy, wound dressing, injection or drip, blood sample at home, equipment, trained attendant), the address, a mobile to call before visits, the start day, how many visits and every how many days.
- The **follow-up / home-care desk** gets "Accept the home-care request and plan the visits". Accepting makes the visits; each morning the desk gets "Home visit due today" for each visit. Each visit is marked **Visit done** or **Missed** (with a reason). After the last visit the desk gets "Call to ask how home care went" and writes what the patient said.
- **Menu → Home care** (`/home-care`): visits due today or late, requests waiting to be accepted, care going on. Cancel with a reason.
- `0102_home_care.sql`.

How it was tested: rolled-back database checks (no care picked refused; accept task; 3 visits on the right days; today's visit task; missed without a reason refused; last visit closes the request and makes the call task; nothing left open after the call). Browser at phone width as the demo desk: arranged physio and dressing for Ramesh Trivedi from his stay, accepted it, marked visit 1 done, and saw it on the Home care list.

## 22 Dec 2026 — Visitor and attendant passes

- **Settings → Visiting hours**: times for wards and for ICUs (starting values: wards 10 am–12 pm and 5–8 pm, 2 at the bedside; ICU 11–11:30 am and 6–6:30 pm, 1 at the bedside) and how many visitors at once.
- **On the in-patient page, "Attendant and visitor passes"**: give an attendant pass (comes and goes any time; a new one stops the old) or a visitor pass (today only, visiting hours). Each pass is a link with a QR code shown once, plus an 8-letter pass code. Stop a pass with one tap.
- **The visitor's page** (`/g/…`, no sign-in): their QR code and pass code, the patient's first name, ward and bed, visiting hours.
- **Menu → Visitor gate** (`/visitors`): scan with the phone camera or type the code, Coming in / Going out. Answers: allowed in, not visiting hours now, room full, patient has gone home, pass stopped or ended, pass not known. Shows who is inside now, let in and turned back since midnight. New role **Security / gate**.
- `0101_visitor_passes.sql`. Every scan is kept in `crm.visitor_scan`.

How it was tested: rolled-back database checks (attendant let in, visitor outside hours, unknown code, old attendant pass stopped when a new one is given, visitor page). Browser at phone width as the demo front desk: made an attendant and a visitor pass for Ramesh Trivedi, opened the visitor's page, checked both at the gate, saw the counts and "Inside now" change, and checked the attendant out.

## 22 Dec 2026 — Health-check plans

- **Settings → Health-check plans**: name, price, tests (one per line), what else is included, who it suits (everyone, women, men; from an age), how long it takes and whether to come fasting. Five starter plans (basic, executive, women's, senior citizen, heart) with **placeholder prices**.
- **Menu → Health checks** (`/health-checks`): one day at a time; counts booked, here now, report awaited, done; one-tap steps Arrived → All tests done → Doctor reviewed the report → Report given, done; Did not come; Undo; cancel with a reason. "Paid by a company" for corporate checks.
- **Booking** (`/health-checks/new`, or "Book a health check" on the patient's page): only plans that suit the person are offered.
- **Calls and reminders**: the call centre gets "Call to confirm tomorrow's health check (fasting, time)" each morning; "All tests done" gives the front desk "Health check report ready: give it and book the doctor's review"; eleven months after a check is done the call centre gets "Call to book this year's health check" (closed when the next one is booked). Checks still booked after their day become "did not come".
- `0100_health_checks.sql`; demo: Suresh Gohil's executive check today, Jayesh Modi's heart check tomorrow with its confirm call.

How it was tested: rolled-back database checks (booking, the confirm call made and closed, report task made and closed, done with nothing left open, the yearly reminder held back while a later check exists). Browser at phone width as the demo front desk: the day board, "All tests done" with the report task appearing in My work, and a new booking with the plan's test list and fasting note.

## 22 Dec 2026 — Staff scoreboard

- **Menu → Staff scoreboard** (managers) / **My scoreboard** (everyone else), `/scoreboard`: for the last 7 days, 30 days or this month, each person's work done, the share done in time, work late right now, and what they did: calls, appointments booked, confirm calls, OPD check-ins and outcomes, estimates, insurance requests, bedside rounds, family updates and leaflet links. Managers (unit head, CMD, medical director, team lead) see everyone at their centre; everyone else sees only their own card.
- Counts come from the task list and the event log; nothing new is recorded. `0099_staff_scoreboard.sql` (`crm.staff_scoreboard`).

How it was tested: database check as the demo CMD (whole team) and demo front desk (own row only); in the browser at phone width for both, including switching to the last 30 days.

## 22 Dec 2026 — Patient education library

- **Settings → Patient leaflets and videos**: leaflets (plain text), videos and web pages, by stage (before the OPD visit, before an operation, after an operation, after going home, any time) and speciality, in English, Gujarati and Hindi, with "Checked by a doctor".
- **Patient page → Leaflets and videos**: tick and send (up to 10); the ones for the patient's stage and speciality are ticked already. A signed link `/e/<token>` (QR, shown once, six months) shows them in the chosen language, falling back to English where a translation is missing. "Sent before" shows what was sent and how often it was opened. A WhatsApp message is queued (draft template `education_share`).
- Four starter leaflets (getting ready for an operation; the first two weeks after a knee or hip replacement; when to call the hospital after going home; your first OPD visit), in three languages, **marked not yet checked by a doctor**.
- `0098_education_library.sql`.

How it was tested: in the browser at phone width as the demo front desk on Meena Desai (already home): the after-going-home leaflet was ticked by itself, sent, and the patient's page opened in Gujarati; Settings shows the list but the front desk cannot change it.

## 22 Dec 2026 — Family updates during a stay

- **In-patient page → Family updates**: add up to five family members (relation, mobile, language); send updates (today's update, after the round, condition, shifted, general); see what was sent and how often the family link was opened.
- **Updates that send themselves** when the patient goes into theatre, comes out (to the ward or ICU), is shifted, is fit to go home and goes home, for stays with family members. A failure here never stops the step itself.
- **The family's page** `/f/<token>` (QR, shown once): their patient's first name, doctor, admitted on, expected to go home, and every update newest first, in Gujarati, Hindi or English.
- **WhatsApp**: each update is queued for each family member with the draft template `family_update`; sent when the provider is connected.
- **17:00 reminder**: "Send today's update to the family" for nursing, for stays with family members and no staff update today; a staff update closes it.
- `0097_family_updates.sql`; demo: Ramesh Trivedi's son Kunal gets updates.

How it was tested: rolled-back database checks (bad mobile refused; the reminder made and then closed by an update; the message queued; going into theatre posted an update by itself; the family page in Gujarati with both updates). In the browser as the demo front desk at phone width on a build made like Vercel's: sent an update, made the family link and opened the family's page in Gujarati.

## 22 Dec 2026 — The whole patient journey, dashboards on every home screen, day-before calls

- **Journey map** (`/people/<id>/journey`, button "See the whole journey" on every patient): 15 steps from the first enquiry (with the campaign and landing page) to the last follow-up call, each with its time and a link to the screen where it was done. Anyone who may open the patient sees that each step happened; a step links only if the role can open that screen.
- **Home tiles for every role**, each opening its list: front desk (appointments, waiting, seen, day-care, confirm calls, beds, insurance, admissions tomorrow), call centre (new, not called, calls due and late, confirm calls, no-shows, booked today, follow-ups), doctor (own second opinions, day-care, theatre, in-patients, deciding, follow-ups), unit head / CMD / medical director (enquiry to OPD, in hospital, needs attention). `crm.home_numbers`.
- **Confirm call**: every hour from 08:40 to 19:40 the call centre gets "Call to confirm tomorrow's appointment" for each appointment tomorrow; the appointment page records Confirmed / Could not reach / Wants another time.
- **Day-before-admission call**: the admission desk gets "Call the day before admission: fasting, documents, time to come" for each admission planned tomorrow; the case page has the checklist and the outcome.
- **Demo**: Meena Desai's finished 30-day story (Instagram landing page to follow-up), Kiran Shah as a fresh enquiry to click through live (`docs/DEMO-JOURNEY.md`), two appointments tomorrow with confirm calls, logins for the call centre and admission desk, and the all-desks login renamed "Demo All Desks".
- `0094_day_before_calls.sql`, `0095_journey_map.sql`, `0096_home_numbers.sql`, `supabase/seed/demo/03_story.sql`.

How it was tested: database checks of each call and the journey map for the front desk and CMD; in the browser on a build made exactly like Vercel's (no settings): tiles for front desk, call centre, CMD and doctor, a tile opening its list, Meena's journey (15 of 15, ten steps linked for the front desk), a step opening its screen, and the confirm call saved as "Could not reach" with the call kept open. Outpatient tests are advised at the OPD visit (orders are for in-patients), so the journey's test step reads that outcome.

## 22 Dec 2026 — Preview works; teleconsult and second opinion

- **The Vercel preview now signs in.** The Supabase address and publishable key (both public) are fallbacks in `src/lib/supabase/public-config.ts` when the environment does not set them. Environment variables still win. The server key is not included; the patient document download still needs it in Vercel.
- **Teleconsult**: on a Teleconsult or Second opinion appointment, staff paste the doctor's own call link (Meet, Zoom, WhatsApp video; no video service added). A signed patient link `/v/<token>` (QR, shown once) shows doctor and time in the patient's language and opens the call from 15 minutes before to an hour after. The patient joining is recorded.
- **Second opinions** (`/opinions`): request with the patient's question and the advice given elsewhere; give to a doctor (4 h task), the doctor writes the opinion and advice in their own My work (48 h), the coordinator tells the patient and records how (4 h). Numbered SO-YY-#####. A doctor asked for an opinion counts that patient as their own.
- `0093_teleconsult_second_opinion.sql`, `0093b_teleconsult_link_check.sql` (the first link check could not compile; the empty table was set aside and made again).

How it was tested: rolled-back database checks (request to doctor to patient told, with the right task at each step and none left open; the doctor cannot mark it told; a video link on an ordinary visit and a link without https refused; the patient page and Join inside the window; a wrong token gives nothing). Browser as the demo front desk at phone width: pasted a Meet link, got the QR and link, the patient page opened in Gujarati; the second-opinion list and an opinion page. On the live preview: a public page read the database, and the owner signed in with the demo front desk. Demo data: a video consult today with Dr Mehta, one request with the doctor and one opinion ready to tell.

## 22 Dec 2026 — Day-care (chemotherapy, infusion, transfusion, dialysis chairs)

- **Settings → Day-care chairs**: chairs and couches by centre and use.
- **In hospital → Day-care** (`/daycare`): one day at a time. Each chair lists its sessions with time, patient, purpose, course number and doctor, plus the counts for booked, waiting, in the chair, done and did not come. One-tap steps: Arrived, In the chair, Done, Did not come, Undo. "Late" shows 15 minutes after the start with nobody here.
- **Booking** (`/daycare/new`, or Book day-care on the patient's page): one session or a course (up to 24 sessions, 1 to 90 days apart). Every date is checked for a clash on the chair first; if any clashes, nothing is booked and the dates are named.
- **Session page**: times of each step, the whole course, and cancel this session or the rest of the course with a reason.
- **Every morning (09:00)**: "Call to confirm tomorrow's day-care" for the front desk for each session tomorrow (6 hours, then to the unit head). Sessions still "booked" after their day become "did not come". The confirm task closes by itself when the patient arrives or the session is cancelled.
- A patient booked under a doctor in day-care now counts as that doctor's own patient. Doctors see their patients' sessions but cannot change them.
- `0092_daycare.sql` (+`0092b`); rights "See day-care bookings" and "Book and run day-care sessions"; Patient 360 shows the next sessions.

How it was tested: rolled-back database checks (a 3-session course 21 days apart got the right dates; a clash on the second date was refused, naming the date; the morning job made one confirm task, closed when the patient arrived; steps out of order and a cancel without a reason refused; cancelling the rest of a course). In the browser at phone width as the demo front desk: the board, Arrived on a patient, booking a 3-session course 28 days apart, and a clash refused with the date; the confirm task in My work opening its session. As the demo doctor: the first look showed his own chemo patient missing, because day-care was not yet counted in "own patients"; fixed in 0092b and checked again. Shilaj demo data now has three chairs, a 6-session chemotherapy course in the chair today, an infusion today and a transfusion tomorrow.

## 22 Dec 2026 — Questionnaire days and certificate names on screen

- **Settings → Outcome questionnaires:** each questionnaire now has "Days after going home" (for example 90, 180, 365), shown in the list and editable. Whole days from 1 to 730; repeats are dropped and the days are put in order.
- **Events → change event details:** "Names printed on certificates": up to three people with their title (for example Dr K. Patel, Course Director). A row needs both. Placeholder names such as "TBD" from the imported RoboLapCon data show empty so they get filled in. Left empty, the organising team is printed. The event's other settings are kept.

How it was tested: in the browser as the app admin, on a practice event and the joint-replacement questionnaire: the existing "Organising Chairman" title came through with its TBD name empty; two signatories saved; a row with a name but no title was refused with a message; days typed as "30, 90 , 365, 90" saved as 30, 90, 365. The questionnaire was put back to 90, 180, 365 and the practice event removed.

## 22 Dec 2026 — Health camp screening

- **Growth → Health camps** (`/camps`): pick the camp (a campaign of kind Camp) and screen people on a phone: name, mobile, age, sex, BP, sugar (random or fasting), weight and height (BMI worked out as you type), oxygen, main complaint, and "should see a doctor for".
- **Flags, the same for everyone:** BP 140/90 or more; sugar 200 random or 126 fasting or more; BMI 30 or more; oxygen below 94. The result shows at once and the form clears for the next person.
- **No duplicates:** a person already registered is found by mobile and name; otherwise a record is made.
- **Follow-up:** anyone flagged or referred becomes an enquiry from the camp, tied to the campaign, so the call centre calls them and the camp's numbers on Marketing count them.
- **Each camp's page:** screened, to see a doctor, came to OPD since, admitted since, high BP, high sugar; the list of people with their readings. The campaign page links to it.
- `0091_camp_screening.sql`; right "Screen people at health camps" for front desk, patient coordinators, call centre, nursing in-charge, marketing head, unit head and CMD.

How it was tested: rolled-back database checks (a normal reading made a record and no enquiry; high BP, high sugar and BMI 36.9 made an enquiry tied to the camp; BP typed the wrong way round refused; the same person screened twice and an existing patient both found, not made again; the camp's numbers). The first check found that a second screening of the same person made a new record, because the duplicate check names a sure match "same_person"; fixed before release. In the browser as the demo front desk at phone width: screened three people at the demo camp (one flagged, one normal, one referred), saw each result and the form clear, and the camp's numbers. A demo camp with these three people is now part of the Shilaj demo data.

## 22 Dec 2026 — Demo data in Health1 Shilaj

- **People and places:** wards General (10 beds), Twin Sharing (6), Private Rooms (6) and ICU (6); Theatre 1, Theatre 2 and a cath lab; five doctors named "(demo)" seeing patients 8 am to 9 pm every day.
- **30 made-up patients** taken through the app's own steps: 6 enquiries, 4 booked, 3 waiting in OPD, 3 seen, 3 deciding with an estimate, 1 lost, 5 in beds, 2 being discharged, 3 gone home with follow-ups planned. Also: a knee replacement in Theatre 1, a lab test and an X-ray, two insurance requests, a bedside round that opened a complaint, four grievances, three loyalty cards (one per tier), two reviews, six package prices, a referring doctor with one patient sent, and first calls on 26 enquiries.
- **Four demo logins:** front desk, Dr Arjun Mehta (demo), unit head and CMD, all at Shilaj. The PIN is not written in the repository.
- **Removal:** `supabase/seed/demo/99_remove.sql` soft-deletes everything the demo record created and switches the demo logins off. `docs/DEMO.md` has the logins, a 25-minute walk and how to remake the data.

How it was tested: each journey stage was tried in a rolled-back run first; then loaded. Signed in on the local build as all four demo logins and opened their main screens: the OPD queue (a Care Plus patient first with a priority badge), the bed board (7 occupied), the doctor's My day (6 patients, only his own), the unit head's dashboard, cockpit, huddle and grievance register, and the CMD's reports, insurance desk and package prices. Two things were tidied after the first look: patients advised admission had not left OPD, and no enquiry had a first call.

## 22 Dec 2026 — Patients answer outcome questions on their own phone

- **On a day 90/180/365 outcome follow-up**, besides asking on a call, the desk can tap **Send the questions to the patient's phone instead**: a link with a QR code, shown once, to send on WhatsApp. It works until 30 days after the follow-up is due (at least 7 days); a new link stops the old one.
- **The patient's page** (`/q/<link>`, no sign-in): one question per card with big 0–10 or Yes/No buttons, in English, Gujarati or Hindi by the patient's language, an optional "anything worrying you?" box and "Please call me back". Missing answers are named before sending; after sending, the page says the answers reached the doctor's team, and opening it again says they are already answered.
- **Same result as a call:** the answers are scored the same way, the follow-up closes, and a worry or call-back request closes it as a concern and gives the doctor's team the usual concern task. History shows "answered by the patient".
- **Patient wording:** each question now has patient wording ("Can you walk without a stick?") in English, Gujarati and Hindi, filled in for all 25 questions and editable in Settings → Outcome questions. Staff wording is unchanged.
- `0090_outcome_link.sql`.

How it was tested: rolled-back database checks (link made by the follow-up desk; page opened without sign-in shows 5 questions in patient wording and Gujarati; incomplete answers refused; full answers with a call-back saved a score, closed the follow-up as a concern and made the concern task; a second answer refused; a wrong link shows nothing). In the browser at phone width: made the link from the follow-up screen, answered on the patient page (missing answer named, then sent), reloaded to "already answered", checked the follow-up and concern task, and opened a Gujarati patient's page. The generic "0 = none, 10 = worst" line under each scale was removed because it contradicted questions like "satisfied". Practice records removed.

## 21 Dec 2026 — Contract renewal reminders and outcome scores by doctor

- **Corporate contracts:** 60 days before a contract ends, the account's owner (or the marketing head) gets "Renew the contract with <company> (ends <date>)" in My work, due 14 days before the end and opening the corporate account. A nightly job raises it once per contract; none is raised when a newer contract has already been entered. Late ones go to the unit head.
- **Reports → Outcome scores:** the outcome answers taken at 90, 180 and 365 days after discharge, by doctor, questionnaire and day: how many answered, the average, best and worst score, with the Excel download every report has. Doctors see their own patients' answers.
- `0089_contract_ending_and_outcome_report.sql`.

How it was tested: rolled-back database checks (a practice contract ending in 30 days gave one task for the marketing head due 14 days before the end; a second run made no duplicate; entering the renewal stopped further tasks; two outcome answers for a doctor gave 2 answers, average 69, best 70, worst 68). In the browser: the new report tab, its empty message and its download.

## 21 Dec 2026 — Grievance register (NABH)

- **`/grievances`** (menu: In hospital → Grievance register): every complaint from a patient, family member or visitor, by any channel (desk, phone, email, WhatsApp, letter, feedback form, online review, ward). Each has a reference number (GRV-26-00001 onwards), what it is about (doctor, nursing, room, food, billing, waiting time, staff behaviour, cleanliness, building and equipment, patient safety, other) and a severity (minor, major, critical).
- **Clocks on the usual engine:** acknowledge within 24 hours (patient coordinators); resolve within 3 days (minor), 7 days (major) or 2 days (critical, with the Medical Director told when late); review within 3 days. Each is a task in My work for the person handling it, and late ones go up as usual. The target times are ordinary target-time settings.
- **Investigation and outcome:** root cause, corrective action and preventive action (the first two needed for major and critical), how it was resolved, whether the complainant was told and satisfied. Minor grievances close when resolved; major and critical ones are reviewed and closed by the unit head or Medical Director, who can also open one again.
- **Ward complaints** (bedside rounds and stay screens) enter the register by themselves and close there when the ward closes them.
- **Numbers for the quality committee:** open now and late, waiting for review, acknowledged in 24 hours, resolved in time, by kind and by severity, complainants told and satisfied, for any month; every number opens its list. **Download register (Excel)** for unit heads and the CMD; each download is logged.
- `0088_grievance_register.sql` (with `0088b` for the "who resolves it" list and `0088c` so a centre's unit head can download their own centre's register).

How it was tested: rolled-back database checks (record for a patient and for a visitor by name; no name refused; resolving before acknowledging refused; a major grievance refused without root cause; front desk refused review; unit head closed it; a minor one closed on resolve; download; a ward complaint entering the register and closing there). In the browser as a unit head at phone width: recorded a major billing grievance, acknowledged it, was refused without a root cause, resolved and closed it, saw the month's numbers and downloaded the register. The first download as a centre's unit head was refused (it asked for all centres); fixed in `0088c` and checked again. Practice rows removed and the numbering reset, so the first real grievance is GRV-26-00001 and the first real loyalty card H1C-001001.

## 21 Dec 2026 — Loyalty cards (three tiers)

- **Tiers:** Care, Care Plus and Care Premier, a settings list (Settings → Loyalty card tiers): yearly fee, the 12-month spend that moves a card up, family size, discount on consults, tests, hospital stays and medicines, free consults and health checks a year, points per ₹100 and what a point is worth, OPD priority, helpline, card colour. Starting values are placeholders for management.
- **One card per family:** issued from the patient's page or Loyalty cards → Issue a card; family on the same record join, up to the tier's limit; members can be added or taken off.
- **Getting and moving up:** bought for a year at any tier; moves up by itself when the family's spend in the last 12 months reaches a higher tier's level. Staff can move a card up or down.
- **At the desk:** staff enter a bill (consult, tests, hospital stay, medicines, health check). The screen works out the tier's discount, a free consult or health check if asked, points spent, what the patient pays and points earned, then saves it on the card.
- **Renewal and expiry:** a front-desk task 30 days before a card ends; the card ends on its date (nightly job); renewal opens 60 days ahead and runs a year from the end date.
- **The family's phone:** a link with QR code (`/c/<link>`) showing the card with a QR of the card number, members' first names, what is left this year, points, discounts and recent visits, in English, Gujarati or Hindi.
- **Across the app:** a card box on the patient's page (or "Give a loyalty card"); a tier badge in the OPD queue, with priority tiers first among those waiting; the renewal task opens the card from My work; card events in the patient's history.
- **Loyalty screen** (`/loyalty`): families per tier, cards ending in 30 days, ended cards, members covered and money saved by families, each opening its list; search by name, Health1 ID or card number.
- `0087_loyalty_cards.sql`: tiers, cards, members, terms, a ledger of fees, bills and points, links; rights "See loyalty cards" (front desk, billing, counsellors, coordinators, call centre, marketing head, unit head, CMD, follow-up desk) and "Issue, renew and change loyalty cards" (front desk, billing, unit head, CMD).

How it was tested: rolled-back database checks as a front-desk login (issue with family; a second card for the family refused; 10% discount on a ₹1,000 consult; a free consult, and a second one refused when none was left; points earned and spent; moving up to Care Plus by spend; early renewal and points correction by the front desk refused; renewal task, renewal and expiry by the nightly job; the family's link without sign-in). In the browser at phone width: issued a Care Plus card to a practice family (wife joined by herself), worked out and saved a ₹12,000 test bill (₹1,800 off, 204 points) and a free consult, made the family's link and opened it without signing in, saw the card on the wife's page, and saw the card holder's wife put first in the OPD queue ahead of someone who came earlier. The nightly job's first run found a wrong author type for the "card ended" event; fixed before release. Practice records removed. Two new tests (`tests/loyalty.test.ts`). The whole app was opened again screen by screen before this slice: 244 screens, no errors, no broken links.

## 21 Dec 2026 — Patient documents on a link

- **On the patient's page** (card "Documents"): staff add a PDF or photo (up to 20 MB) straight from the phone or computer, say what it is (test report, discharge summary, prescription, bill, letter, other), name it, and choose whether the patient sees it. Each document opens for staff in a new tab; every opening is written to the audit log. Staff can hide a document from the patient or take it off the record.
- **The patient's link** (`/d/<link>`): made once with a QR code to send on WhatsApp or scan at the desk, works for 30 days, shows the shared documents in the patient's language (English, Gujarati or Hindi), and opens each one. Making a new link stops the old one; staff can stop it at any time. Each opening by the patient is written to the audit log and the patient's history.
- `0086_patient_documents.sql`: private file store `patient-documents` (PDF, JPG, PNG, WEBP, 20 MB), document and link tables, rights "See patient documents" and "Add patient documents and share them with the patient", and the functions behind the screens. A doctor sees only their own patients' documents.

How it was tested: rolled-back database checks (add, refuse a missing file and a one-letter name, open, link, list and open as the patient, hide, stop the link, events and audit rows). In the browser at phone width: a practice PDF was added to the practice patient, opened as staff (the file came back), the link was made with its QR code and opened without signing in, showing the document; a wrong link shows "no longer in use". **Not tested:** the patient's last step, the file itself opening from their link, needs the server key (`SUPABASE_SERVICE_ROLE_KEY`) which the test machine does not have; without it the patient sees a polite "could not be opened, please call the hospital" page. The practice document is removed. A test covers safe file names (`tests/documents.test.ts`).

## 21 Dec 2026 — Package price catalogue

- **`/packages`** (menu: Before admission → Package prices), for the call centre, counsellors and front desk: find a procedure or speciality and see its price at each centre by room type and who pays, the usual stay, what the package includes and what it does not. Filter by centre (the shared filter) and by who pays.
- **Load prices from a sheet** (`/packages/import`, for admins who manage settings): one CSV row per price with Procedure, Speciality, Centre (or All), Room type, Who pays, Price in rupees (Indian commas are fine), Stay days, Includes, Excludes, Note. New procedures are added; a price for the same procedure, centre, room and payer is updated, not doubled; rows that cannot be used are listed with the reason. `0085_package_catalogue.sql` adds stay days, includes, excludes and note to package prices, the catalogue view and the loader.
- The same prices still start an estimate on the admission case, as before.

How it was tested: rolled-back database checks (a price for All centres becomes six; a bad payer and an unknown centre are refused with the reason; loading again updates six prices instead of adding; a front-desk login cannot change prices and sees only its centre's prices). In the browser: the empty screen points to the loader; a practice sheet of four rows loaded 8 prices and 2 procedures and named the bad row; the search, the centre table, includes and excludes, and the Insurance filter all showed correctly. A new test covers the sheet reader (`tests/package-sheet.test.ts`). The practice prices were removed. No real prices are loaded yet.

## 21 Dec 2026 — Insurer, TPA and scheme list

`0084_payer_master.sql` fills the payer list the cashless desk picks from: 5 government schemes (PMJAY / MA Gujarat, MAA Yojana Rajasthan, CGHS, ESIC, ECHS), 33 insurance companies, 16 TPAs and 2 corporates, beside Self-pay.

- **Sources:** Health1's own ClaimOne payer list (every TPA, scheme and corporate, and the insurers Health1 already works with, ordered by how often each was used there; Medi Assist leads with 101 claims), and the General Insurance Council's member list (gicouncil.in) for the remaining insurers and current names. Reinsurers, the crop and export-credit insurers and the agriculture insurer are left out.
- **Current names:** insurers renamed recently carry the old name, for example "Bajaj General Insurance (formerly Bajaj Allianz)", "IndusInd General Insurance (formerly Reliance General)", "Generali Central Insurance (formerly Future Generali)".
- **Kind:** each payer now says what it is (insurance company, TPA, government scheme, corporate, self-pay), shown and editable in Settings → Payers. How the patient pays (self-pay, insurance, corporate, PMJAY, other scheme) is unchanged everywhere; a TPA counts as insurance.
- **Request form:** the insurer list is grouped by kind, busiest first, and "Through a TPA?" is now a list of the TPAs instead of free text.

How it was tested: the list was checked in the database (57 payers, all in use); Settings → Payers and the request form were opened in the browser as the app admin and the cashless desk. Not found: the full official IRDAI list of TPAs (its published PDF has been removed and other copies did not load), so TPAs come from ClaimOne only; any other TPA is added in Settings → Payers.

## 21 Dec 2026 — Insurance approvals (the cashless desk)

`/cashless` (menu: In hospital → Insurance), kept by hand until the ClaimOne connector feeds the same records (`0083_insurance_approvals.sql`):

- **Requests:** pre-authorisation (from the admission case), more approval during the stay and final approval at discharge (from the stay), for any insurer, TPA or scheme set up under Settings → Payers. Each moves: to send → with the insurer → (insurer asked a question → answered) → approved, partly approved or refused, or withdrawn. Approving less than was asked is recorded as partly approved. Only one open request of each kind per patient.
- **Tasks on the usual engine:** "Send the request" within 1 hour; "Chase the insurer" after 6 hours (pre-authorisation), 4 hours (more approval) or 3 hours (final approval); "Answer the query" within 2 hours. Late work goes to the unit head after an hour. Tasks show in My work and open the request.
- **The desk's screen:** waiting on us (to send, questions to answer), waiting on the insurer (longest first, red when it is time to chase), decided in the last 30 days, and a table by insurer: open now, usual time to answer, how many asked a question, how many refused.
- **One request's screen:** where it stands, amounts asked and approved, what happened when, and the next step. The admission case and the stay show their requests and **Start a request** (not for self-pay).
- **Who sees it:** new rights "See insurance and scheme approvals" (cashless desk, counsellor, billing, unit head, CMD) and "Record insurance and scheme approvals" (cashless desk, unit head, CMD). The app admin has neither, as with other money. A doctor's login sees only their own patients' requests.

How it was tested: rolled-back database checks as the cashless desk (each step opens the right task; approving less becomes partly approved; a closed request leaves no task; a duplicate, more approval before admission and "sent" without an amount are refused; the app admin sees nothing and cannot record). In the browser at phone width with a practice insurer: started from the case, the "Send the pre-authorisation" task appeared in My work, then sent, question, answered and decided (₹70,000 of ₹85,000, partly approved), with each step under "What happened", the decided list and the by-insurer table. Supabase's advisor reports nothing in `crm`. Typecheck, lint, build and 45 tests pass. The practice insurer and request were removed afterwards.

Not yet: insurers are added by an admin under Settings → Payers (only PMJAY and Self-pay exist today); documents sent to the insurer are not stored; the bill-near-approval alert waits for bill figures.

## 21 Dec 2026 — Pre-admission checklist works with no network

The pre-admission checklist now works like bedside rounds when the network drops on a ward or in a counselling room:

- The phone keeps the last copy of each checklist opened, so it opens with no network (`public/sw.js`). The copies are thrown away at the sign-in screen, as for Rounds.
- Every tap (Done, Not needed, Stuck, Put back) is saved on the phone first and then sent. A bar at the top says whether the network is on and how many ticks are waiting, with **Send now**; each waiting item says "Saved on this phone" with **Undo**. Ticks are also sent from any screen when the network returns, and every minute.
- A tick is sent only under the sign-in of the person who made it. If someone changed the same item on the server after the tick, the newer change stands and the phone shows "Someone changed this item after you did" (`0082_checklist_offline.sql`). Sending the same tick twice changes nothing. A later tick on the same item replaces an earlier one still waiting.

How it was tested: rolled-back database checks (a fresh tick saves; the same tick again changes nothing; an older tick after a newer server change is dropped; "Stuck" without a reason and a call-centre login are refused). In a browser on a production build: the checklist was opened, the network cut, the page reloaded from the phone's copy, an item ticked ("Saved on this phone"), the network restored; the tick was sent by itself and the checklist moved to 1 of 19 ready. A new unit test covers the phone's waiting list (`tests/checklist-queue.test.ts`). Typecheck, lint, build and 45 tests pass.

## 21 Dec 2026 — Daily huddle screen

`/huddle` (menu: Numbers → Daily huddle; also from the cockpit), one page per centre for the 9 am meeting:

- **Yesterday** against the day before: new leads, seen in OPD, advised admission, admitted, went home, usual time from fit to leaving.
- **Today, now:** beds free, in-patients, admissions booked today, expected to go home, theatre cases, OPD appointments. Numbers open their lists with the centre set.
- **Needs a decision:** late tasks (and how many at each desk), escalations still open, complaints open, long stays, low reviews without a reply; red when above zero.
- **Actions:** what, who and by when (today 1 pm, today 6 pm, tomorrow 1 pm, within a week). `0081_huddle.sql` makes each action an ordinary task (type "Action from the daily huddle", sent up to the unit head an hour after it is late), so it shows in the owner's My work and in the reports. The list shows the last week's open actions and today's finished ones.
- **Wall view** for the meeting-room TV: large type, refreshes every minute, no patient names anywhere on the page.

For unit heads, the medical director, team leads, the CMD and the app admin (the cockpit right). A group role picks the centre once; it is remembered like the other filters.

How it was tested: rolled-back database checks (an action is added as a task for the right person with the right due time; a blank action, an owner from outside the centre, a time in the past and a front-desk login are refused). On a production build: the centre was picked, an action was added, it appeared on the huddle and in the owner's My work with its Done button, and the wall view loaded at TV width. The screen also found a leftover late "clean the bed" task from the journey walk, now cancelled, along with the test action. Typecheck, lint, build and 42 tests pass.

## 21 Dec 2026 — Doctors see only their own patients

On the owner's word ("Own patients only"):

- `0079_consultant_own_people.sql`: a doctor's login (every role of theirs limited to own patients) now sees only their own patients on the Patients screen and everywhere a patient's name shows: leads, WhatsApp chats, lab orders, discharges, follow-ups, feedback and event delegate lists. A patient is the doctor's own when the doctor has an appointment, OPD visit, admission case, stay or theatre case for them, or has been asked for an opinion on them. The same rule covers the patient's phone numbers, ID documents and consent records. The bed board still shows a bed as taken, without the name of another doctor's patient. Nobody else is affected.
- `0080_own_patient_ids.sql`: speed. The first version checked each patient one by one (about 1 second for a doctor on 870 patients); the doctor's list is now worked out once per query (8 ms).

How it was tested: rolled-back checks as the test login, first as app admin (870 patients, as before), then as a doctor with one patient (1 patient, 1 phone number, no other patient, no ID documents of others). On a production build at phone width as the doctor: Patients lists only the doctor's patient; opening another patient's address directly shows "This page is not here"; home, leads, appointments, OPD, cases, in-patients, beds, follow-ups, feedback, events, board and cockpit all open without error. Supabase's advisor reports nothing in `crm`. Test rows and the test role were removed afterwards.

Known effect: a doctor can no longer find or register a patient who is not yet theirs (doctors do not hold the right to register patients today). A doctor asked for an opinion sees the patient's record, but the stay screen itself is still limited to the admitting doctor, as before.

## 21 Dec 2026 — Doctor's phone home ("My day")

For anyone linked to a doctor record, the home screen opens with **My day** instead of the centre numbers:

- Three counts at the top (waiting for you, your in-patients, theatre today) that jump to their lists.
- **OPD today**, in the order a doctor needs it: the patient with you now, then those waiting with token and wait time (amber after 20 minutes, red after 45), then those booked but not here yet, then those seen. A visit marked "consult over" without an outcome shows "Outcome needed".
- **My in-patients** by ward and bed, with the day of stay, and a tag where today's plan is missing, the stay is longer than expected, or there is no discharge date.
- **Theatre today** with time, procedure, theatre and its state, or "Late".
- **Still deciding about admission**: the doctor's open admission cases with their stage and days open.
- **My numbers** opens the doctor's own numbers page. My work stays below.

Every row opens the visit, appointment, stay, theatre list or case. The lists are filtered to the doctor even if they also hold a wider role, on top of the database rule that limits a doctor's login to their own patients. Words added in Gujarati and Hindi (first draft).

How it was tested: the practice doctor linked to the test login with the doctor's role at Shilaj, on a production build at phone width: My day showed the walk's patient as seen with "Admission advised", the empty lists showed their messages, and every link on the screen opened without error. Typecheck, lint, build and 42 tests pass. Not tried with live data in the in-patient and theatre lists (no admitted patient or theatre case exists); they use the same rows as the OPD list. Test rows and the test role were removed afterwards.

Noticed: a doctor's login sees every patient's name on the Patients screen, as before this change; see `docs/SECURITY_REVIEW.md`.

## 21 Dec 2026 — Restyle of every screen

The new look now reaches every staff screen and the public pages, through shared rules rather than screen-by-screen edits:

- **Surfaces:** 215 white boxes across the app use one card style (rounded, a fine outline and a light shadow) on the cool page ground; linked cards get a teal outline on hover.
- **Page titles:** 94 screen titles use one larger title style.
- **Buttons and fields:** teal buttons darken on hover; outlined buttons tint teal on hover; every field shows a teal ring when in use; ticks and radio buttons are teal; a teal focus outline shows wherever the keyboard is. Motion is switched off for people who ask their phone for less motion.
- **Cockpit and consultant pages:** numbers are larger and no longer underlined; section names are in sentence case instead of capitals.
- **Phone header:** the language switch and Sign out moved into the Menu sheet, so screens start higher on a phone.
- **Sign-in, set PIN and the patient, doctor and landing pages** use the same ground and the same Health1 Connect mark as the staff header.
- **New pages:** a Health1 "This page is not here" page for wrong links, and a "This screen did not load" page with Try again for any screen that fails, in place of the plain default pages.

How it was tested: screenshots at phone and desktop width of home, menu, leads, add lead, patients, cases, beds, events, network, cockpit, settings and sign-in; a check of 40 screens on a production build after the change: all loaded without error, and a wrong address shows the new page. Typecheck, lint, build and 42 tests pass.

Not changed: `src/components/AppShell.tsx` from the prototype is no longer used anywhere; deleting it needs the owner's word.

## 21 Dec 2026 — Whole-journey walk, and what it fixed

A browser walk at phone width on a production build, as the app admin, along one practice patient's whole journey: clinic hours added in Settings → new lead → call logged → appointment booked → OPD check-in, vitals, consultation, outcome "admission advised", billing, left → admission case (advice, estimate of ₹85,000 with its print page, admission date, checklist) → Arrivals → admitted to a bed → received in the ward → today's plan and expected discharge → bedside round → fit for discharge → feedback at the bedside (which ticked its discharge step by itself) → all 10 discharge steps → patient left, bed to cleaning, follow-ups planned. Also the referring doctor's link: made on the referrer page, opened without signing in, a patient sent with consent, shown on both sides. The home dashboard counted each step as it happened. No server error, console error or broken link on any screen of the walk.

Fixed from the walk:

- The OPD visit screen did not lead to the admission case it started; it now has "Open admission case".
- The patient's timeline was flooded with task and target bookkeeping, and its 100 rows cut off the enquiry and the visit. `0078_timeline_milestones.sql` adds `crm.timeline_milestones()` (same checks as `crm.timeline()`); the patient screen shows main events, with "Show every step, tasks included" for the full list.
- Timeline wording: discharge steps and checklist groups now say which step ("final bill"), stage moves read "to date booked" instead of the raw code, and four events that showed their internal name now have labels. Test: `tests/event-labels.test.ts`.

Not walked: theatre booking and case clock, lab and radiology orders, WhatsApp inbox, follow-up calls (the first is due tomorrow), service recovery, marketing screens beyond opening them, events check-in. These opened without error in the crawl.

Practice rows from the walk are soft-deleted, their tasks cancelled, and the test doctor, ward, beds, theatre and login are switched off again. The rolled-back database tests used up two Health1 IDs, and the walk used two more. The next real person gets `H1-00000927`.

## 21 Dec 2026 — New look, home dashboard, complaints list, app-wide check

- **Menu:** the wall of 22 buttons above every screen is replaced by a menu grouped in the order a patient moves (Today, Before admission, In hospital, After going home, Growth, Numbers), with the current screen marked. On a phone, a bar at the bottom holds My work, Patients and Menu; Menu opens the full list.
- **Home dashboard:** above My work, today's numbers along the patient journey (enquiries, OPD, in hospital, going home, after), for the role's centre and only for what the role may see. Each number opens the list behind it with the centre filter set. My work shows how many tasks are late, due soon and on time, and each task has a coloured edge for its state.
- **Typeface:** Hind Vadodara (Latin and Gujarati in one design) with Hind for Hindi, so the three languages read as one.
- **Complaints list** (`/complaints`, open and closed). The cockpit's "Complaints open" number used to open the in-patient board; it now opens this list.
- **App-wide check:** a crawl signed in as the app admin opened 242 screens (184 kinds) on a production build at phone width, failing on any error page, server error, browser console error or broken link. Two pages answered "not found" when opened without a patient (`/appointments/new`, `/surveys/new`); they now go to Patients and Feedback. Nothing else failed. The code has no placeholder screens and no button without an action. Lead, appointment, OPD, stay and discharge detail screens were not reached because the live database has no such records yet; see the journey walk.
- New menu and dashboard words added to the word list in Gujarati and Hindi (first draft, unreviewed).

## 21 Dec 2026 — Referring doctor's own link

- `0077_referrer_link.sql`: on a referrer's page, "Make the doctor's link" shows a link and QR code once (good for 180 days; making a new one or "Stop the link" ends the old one). The doctor opens `/r/<link>` on their phone without signing in and can send a patient with a short note, ticking that the patient agreed to share updates. Each patient becomes a lead from source "Referrer" and a referral, the same as when staff add one. The page lists the patients the doctor sent in the last six months, first name and initial only. Progress (in touch, appointment, seen, admitted, went home, with dates) shows only where the patient agreed and has not withdrawn. No diagnosis and no amounts are shown. Limits: 10 patients an hour and 30 a day per link; the same number sent twice in a day is taken once.

How it was tested: rolled-back database checks. Staff made a link. Without signing in, the page opened and two patients were sent, one sharing and one not. A repeat was taken once and a bad entry was refused. The list showed status only for the sharing patient. Making a new link stopped the old one, and stopping ended the new one. Without signing in, nobody can make links or read the link table, and staff cannot read the scrambled key. Typecheck and lint pass. The screens are walked in the browser crawl that follows.

Stubbed: the link is sent to the doctor by hand (copy or QR); sending it on WhatsApp waits for the WhatsApp provider.

## 21 Dec 2026 — Event log closed

The last open security item in our own code.

- `0075_event_log_closed.sql`: the Patient 360, lead and appointment timelines now come from `crm.timeline()`, which shows only events at the viewer's centres, only a consultant's own patients for a consultant-only login, and leaves money out (any `*_paise` amount and the estimate change percent) for anyone without "See amounts" at that centre. The raw event table is now readable only with "See the audit log" at that centre. Lead stage history (stage codes only) is served through a checked function and still works for lead staff. New monthly event tables get the same rule.
- `0076_event_payload_money_keys.sql`: correction found in testing; `total`, `from_total` and `to_total` are call-score points, not money, so they stay visible.

How it was tested: rolled-back checks on the live database as the test login in four roles. App admin: raw table and timelines work; the discount and lost-case amounts are hidden (the app admin does not hold "See amounts"). Front desk: raw table gives 0 rows; the timeline works with the discount amount left out and call scores kept; lead stage history works. CMD (holds "See amounts"): the amount shows. Consultant with no patients: a patient's timeline is empty. Not signed in: refused. Supabase's advisor reports nothing in `crm`. Typecheck, lint, build and 39 tests pass. Not walked in a browser.

Not changed: the journey engine's centre check (second line of defence, still listed as open).

## 21 Dec 2026 — Prototype API deleted; advisor findings in the old public schema

On the owner's word ("Do both"):

- Deleted the earlier prototype's API: `src/app/api/leads/**` and `src/app/api/dashboard/**` (ten route files that wrote with full database rights). Nothing in the app called them.
- `0074_public_advisor_fixes.sql`: fixed search path on eight `public` functions; three trigger functions no longer callable through the API. Settings and grants only.

How it was tested: the same checks run before and after the change, in rolled-back transactions, against the live database: a website visitor's appointment is accepted and queued to the lead relay; visitors read doctors, centres, specialities and leads as before; a new sign-in account is created; a change to a prototype table writes its audit rows; a signed-in prototype user reads as before. Supabase's advisor went from 30 findings to 15; the 15 are left on purpose and listed with reasons in `docs/SECURITY_REVIEW.md`. Typecheck, lint, build and 39 tests pass.

Not changed: `src/lib/auth.ts` and `src/lib/audit.ts` (prototype helpers, now unused), the old webhooks under `src/app/api/webhooks/` and `src/app/api/public/`, which the website may still call.

## 21 Dec 2026 — Security review and fixes

Three independent reviews (public surface, database rules, staff-side code) and the Supabase security advisor. Twelve findings fixed: one high, six medium, five low. The full list, what was checked and found sound, and what is still open are in `docs/SECURITY_REVIEW.md`.

- `0073_security_review_fixes.sql`: `raise_event` limited to practice journeys; direct writes to patient tables closed; role and permission changes limited to group-level holders; delegates' typed mobile numbers closed; public forms no longer overturn a consent withdrawal; sign-in lock that grows and no longer reveals staff mobiles.
- Code: redirects after sign-in stay inside the app (`safePath`, with tests); a missing idle marker counts as idle; the prototype API answers 410; the old Google webhook fails closed; map links must be https; a waiting round is sent only by the person who took it. Next.js 14.2.15 to 14.2.35.

How it was tested: 20 database checks, rolled back, one per fix including that the legitimate path still works (a practice journey still starts; a unit head can still give a ward role and reset an ordinary PIN; consent set on the patient screen still records). A browser walk on a production build: the four redirect cases, the switched-off routes, the idle marker, and ordinary screens that touch the changed tables (patient edit, event and delegate, rounds, staff roles). Typecheck, lint, build and 39 tests pass.

Side effects staff will notice: closing the browser now asks for the PIN again; a unit head can no longer edit roles or their rights (a group admin does); after five wrong PINs the screen keeps saying the PIN is wrong until the right one is typed, which then shows how long the lock has left.

Test leftovers, switched off: one practice person (`H1-00000922`). The next real person gets `H1-00000923`.

## 21 Dec 2026 — Outcome questions at day 90, 180 and 365

Built:

- `0072_outcome_questionnaires.sql`: `outcome_questionnaire` (one per speciality, days 90/180/365), `outcome_question` (0 to 10 or yes/no, with which end is good), `outcome_score`. A nightly job (`crm-outcome-generate`, the eighth scheduled job) makes a follow-up a week before each day falls due, for patients who went home (not after a death or referral out). `outcome_record` checks every answer, works out a score out of 100 and closes the follow-up; a concern goes to the doctor's team through the usual follow-up path. Event `outcome.recorded`.
- Five starting questionnaires with five questions each: joint replacement, spine surgery, heart procedure, cancer surgery, cancer treatment.
- Screens: the follow-up screen shows the questions for an outcome follow-up, then the score and answers once saved; two Settings lists (Outcome questionnaires, Outcome questions); the score on the patient's timeline.

How it was tested: 13 database checks, rolled back (only the right speciality and discharge kind get a follow-up; none twice; one 88 days overdue is not made; a missing answer, 12 on a 0 to 10 scale and "yes" as text refused; hand-worked scores of 68 and 14; answering twice refused; a concern needs a note and makes one task; a login that is not staff sees and does nothing). A 9-step browser walk on a production build at phone width, plus the Settings add and edit screens. Typecheck, lint, build and 37 tests pass.

Limits:

- **The questions are my first draft and are not validated clinical instruments.** The Medical Director should check and replace them (recognised scores such as the Oxford Knee Score have their own wording and licences).
- Asked by staff on a call only; the patient cannot answer on their own phone yet, and nothing is sent on WhatsApp.
- The days (90, 180, 365) can be changed only in the database for now, not on the Settings screen.
- No report of outcome scores by doctor or procedure yet; questionnaires are by speciality, not by procedure.
- A patient who went home more than 30 days before their day 90 fell due (that is, before this was switched on) is not asked late.

Test leftovers, switched off: one practice person (`H1-00000921`) with a stay, a follow-up and a score. The next real person gets `H1-00000922`.

## 21 Dec 2026 — Reports: compared with the days before, and a download for Excel

Built:

- `src/lib/reports.ts`: one description of every Reports tab (what it reads, which numbers are compared, the columns of its download), and the rules for "the same number of days just before" and for whether a change is good news.
- Reports screen: a box **Against the days before** on ten tabs, and a **Download for Excel** button on all eleven (`/reports/export`), for the same days and centre as on screen. The download writes an `export` row to the audit log.
- No database change.

How it was tested: 5 new unit tests (previous days across a month end and for one day; sums; direction and tone of a change; no percentage from zero; every compared number exists in its tab's source). A browser walk on a production build at phone width: all eleven tabs load with their comparison (ten) and a download that answers 200 with the right header rows; a wrong tab gives 404; a visitor is sent to sign-in; 11 downloads made 11 audit rows. Typecheck, lint, build and 37 tests pass.

Not checked with real figures: the live database has almost no reportable activity, so every comparison read "0 was 0" except Work done in time ("2 was 0, up 2"), which counts tasks left over from testing. The arithmetic is covered by the unit tests.

Limits: the comparison is of totals only (not per doctor or per agent, and not averages or percentages); no targets, since none are entered yet; no charts; the Things to tidy download shows short codes in its first column, not the sentences on screen.

## 21 Dec 2026 — Install on a phone, and bedside rounds without network

Built:

- The app can be added to a phone's home screen: `src/app/manifest.ts`, two icons in `public/`, and a service worker `public/sw.js` switched on from the root layout (`PwaSetup`). The tab title now reads "Health1 Connect".
- **Rounds** (`/rounds`, in the menu for roles that do rounds): every in-patient of the centre on one screen; tap, five ratings, save. Each round is saved on the phone first (`src/lib/round-queue.ts`) and then sent; with no network it waits and is sent by itself when the network returns, from any screen, or with **Send now**.
- `0071_round_offline.sql`: `round_entry.client_ref` and a changed `round_record` so a round sent twice is stored once, and the time the round was taken on the phone is kept (ignored if in the future or more than 48 hours old).
- What the phone keeps: the app's own code files and the last copy of the Rounds screen, nothing else. No other screen is kept, so no other patient data sits on the phone. Signing out removes the kept Rounds screen. Any other screen opened without network shows a plain "No network right now" page.
- The middleware lets the manifest, icons, service worker and the no-network page load without sign-in. They hold no data.
- 12 more Gujarati and Hindi labels for the Rounds screen (the table now holds 326).

How it was tested: 9 database checks, rolled back (same round twice gives one row and one event; phone time kept; future and five-day-old times replaced; a low rating opens one complaint; a patient who went home is refused; a round already stored still answers after discharge). A 16-step browser walk on a production build at phone width with the browser's network switched off and on: Rounds reloads from the phone with no network; a round saved offline waits; another screen shows the no-network page; the round is sent when the network returns and reached the database marked as saved offline; a round the server refuses is shown with its reason and can be removed; after sign-out no copy of Rounds is left. Typecheck, lint, build and 32 tests pass.

Not checked: installing on a real Android phone or iPhone (the test browser cannot press "Add to Home screen"); a real ward's patchy network; a phone left offline for days.

Limits:

- **Only rounds work offline.** Checklists and every other screen need the network; the plan also asks for offline checklists, which is not built.
- Waiting rounds live in that phone's browser storage. Clearing the browser's data or uninstalling loses them.
- The kept patient list (names, beds) stays on the phone until sign-out. On a shared phone, staff must sign out.
- No push notifications.

Test leftovers, switched off: one practice person (`H1-00000920`) with a cancelled stay, two rounds and a complaint. The next real person gets `H1-00000921`.

## 21 Dec 2026 — Gujarati and Hindi labels on the staff screens

Built:

- A language switch in the header of every staff screen (EN, ગુ, हि). It saves the person's own choice (`0070_my_language.sql`: `my_language_set`) and loads the screen again.
- `src/components/staff/ScreenWords.tsx`: for a person working in Gujarati or Hindi, every label on the screen whose whole text is in `crm.translation` is shown in that language. This covers all staff screens at once, with no change to the screens themselves. Names, numbers, typed notes and anything not in the table stay as they are; `data-keep-words` on an element leaves everything inside it alone.
- `supabase/seed/translations.tsv` (and `translations.sql` made from it): 301 labels in English, Gujarati and Hindi: the whole menu, the 27 task names, and the headings, buttons, status words and questions of Beds, Arrivals, In-patients, Discharge, Theatre, Lab and radiology, OPD today, Follow-ups, Feedback and the badge scanner. 298 were new; the table now holds 314.
- Staff guide `docs/guides/languages.md`.

How it was tested: a browser walk on a production build at phone width: switch to Gujarati (menu, page language, own name left alone), seven floor screens opened and checked for their Gujarati headings and buttons, no sideways scroll, switch to Hindi, back to English with no Gujarati or Hindi left. Typecheck, lint, build and 32 tests pass.

Found and fixed in the walk: the switch changed the language only from the next screen opened; it now loads the current screen again at once.

Limits, stated plainly:

- **The Gujarati and Hindi wording is mine and unchecked.** Every row is marked not reviewed. A native speaker should go through Settings → Screen labels before staff rely on it.
- Labels are swapped in the browser just after the screen appears, so English shows for a moment first.
- A sentence with a name or a number inside it (for example "3 of 5 calls scored") is not translated. Office screens are mostly English. Error messages from the database are English.
- The test browser had no Gujarati or Hindi fonts, so I checked the text, not how it looks; there is no screenshot in the guide.
- The words were loaded into the live table through the app's own sign-in from the seed file, not by a migration, because the list is data that admins edit. `translations.sql` reproduces it on a new database.

## 21 Dec 2026 — Events: scan check-in, badges, certificates, delegate download, wall screen

Built:

- `0069_event_extras.sql` (functions only): `programme_scan` (a scanned or typed code to a check-in, answering recorded / already / not registered / other event / not known), `programme_certificates_due`, `programme_certificates_issue` (numbered, one per delegate who was checked in at the gate, an event per certificate), `programme_export` (needs `programme.manage` and `export.bulk`, mobile only with `contact.view`, writes an `export` row to the audit log).
- Screens on an event: **Scan badges** (phone camera, Entry / Food / Kit, typed number as a fallback), **Print badges** (four to an A4 sheet, QR code on each; one badge from a delegate's page), **Certificates** (issue, list, a printable A4 landscape certificate), **Wall screen** (arrived today, no names), **Download the delegate list** (CSV that opens in Excel).
- A delegate's QR code is `H1EV:` followed by the registration id. It only works for signed-in staff who may manage the event.
- New free library `jsqr` reads QR codes from the camera picture in the browser; nothing is sent to an outside service. `src/lib/csv.ts` gained the rules for download files, with 5 tests.

How it was tested: 15 database checks, rolled back (each scan answer, a typed registration number, a badge of another event, a pending delegate, certificates issued once and numbered in name order, 500 CME hours refused, the download refused without "Download lists" and logged with it, a login that is not staff refused everywhere). A browser walk on a production build at phone width with a simulated camera showing a real delegate QR code: scan, the same badge held in view, Food, a typed id, a wrong code, badges on screen and in print layout, certificates issued and opened, wall screen, and the download refused for an admin without the right. Typecheck, lint, build and 32 tests pass.

Found and fixed in the walk:

- A badge left in front of the camera was sent again every 4 seconds. It is now sent once until it has been out of view for 2 seconds.
- A typed number was dropped if a scan was being sent at that moment. A typed number is now always sent.
- While a typed number was being sent, the badge in view was taken for a new one and re-sent.

My own slip, caught by typecheck before commit: I overwrote `src/lib/csv.ts` (the reader used by the lead and call uploads) with the new writer; restored from git and added the new functions to it.

Not checked: a real phone camera (the test used Chromium's simulated camera; iPhone Safari is untested); the download as a role that has the right, in the browser (checked in the database); printing on paper.

Test leftovers, switched off: one practice event with two practice people (`H1-00000918`, `919`; `910` to `917` were drawn by rolled-back tests). The next real person gets `H1-00000920`.

Stubbed or not built: sending certificates and badges on WhatsApp or email; a badge print is not written to "Badges and prints"; per-session scanning (the gate records entry, food and kit per day); certificates for faculty; editing the signature names on screen (they are read from the event's settings); a certificate design with the event's own artwork; issuing for RoboLapCon was not run (344 delegates would qualify; the old system already printed 334).

## 21 Dec 2026 — Call centre: recordings, scorecard, call scores with override, agent cards

Built:

- `0068_call_quality.sql`: a private storage bucket `call-recordings` (50 MB, audio only) with two access rules on `storage.objects` for that bucket alone (add: only someone who may upload the call log at that centre, for a call with no recording; read: only someone who may see the call). Tables `call_scorecard`, `call_scorecard_item`, `call_score`. Rules to start, edit and put into use a scorecard version; to score a call; to change a score with a reason (the first score stays on the row); to tie a file to a call; to log each play. Views `call_score_live`, `call_live` (now with the score). `call_agent_cards` for the Agents screen. Permissions `call.score` (call centre head, unit head, app admin) and `call.scorecard` (call centre head, app admin). Scorecard 1 seeded from the module scope's draft.
- Screens: **a call** (`/calls/<id>`: details, player, score with each line, score form, change-the-score form, recording upload); **Calls → Agents**; **Calls → Upload recordings** (batch, matched by the phone system's call id in the file name); **Settings → Call scorecard**. The Calls list now opens the call and shows its score.
- Files go from the browser straight to the store through a one-time upload link made on the server; playing goes through `/calls/<id>/recording`, which checks access, writes the play to the audit log and hands out a link that works for 2 minutes.

How it was tested: 25 database checks, rolled back (a missing line, an own call, a missed call and an older score refused; Yes/Partly/No give 100 and 83 on hand-worked cases; a critical fail gives 0 and keeps the points; an override keeps the first score; a version in use cannot be edited; weights of 90 refused; an old score keeps its version; a file path for another centre or a call that already has a recording refused; a play writes one audit row; a login that is not staff sees no score, no call and no file). A 24-step browser walk on a production build at phone width: one recording uploaded and played back (the same 8,044 bytes), a batch of two files (one matched, one skipped), score, change, score again with a critical fail, own and missed calls, agent cards, a new scorecard version edited and put into use, and a visitor without sign-in sent to sign-in and refused by the store (400). Typecheck, lint, build and 27 tests pass.

Not checked: an agent-only login (the test login is an app admin; the agent rule was checked in the database with a login that is not staff, not with a real agent); files near 50 MB; real DialShree file names.

Test leftovers: two 8 KB test audio files remain in the private bucket, tied to removed practice calls (removing a stored file needs a delete, which the owner must approve). Scorecard versions 2 and 3 were made in testing and are switched off and renumbered, so the next real version is 2. Four practice calls and one practice agent are switched off. No person was created; the next real person still gets `H1-00000910`.

Stubbed or not built: transcripts, summaries, outcomes and automatic scores (they wait for the speech-to-text engine; `call_score.source` already allows `auto`); a retention period for recordings; replacing or removing a recording; the calls-to-admissions funnel by agent; automatic sync from DialShree; the after-hours rule for missed calls.

## 21 Dec 2026 — Patient pages without sign-in: bedside QR requests and a feedback link

Built:

- `0066_patient_links.sql`, `0067`: signed links for a patient (only a scrambled form is stored; staff cannot read it). Rules to make a link, for the bedside page to list the request types and what is already asked, for a patient to raise a request (same request twice answered as "already asked"; at most 5 in a minute and 8 open), and for a patient to give a feedback score once (6 or lower opens a service recovery case). A bedside link stops at discharge and lasts 30 days; a feedback link lasts 14 days. Making a new link switches the old one off.
- Screens: staff page **Bedside QR code and feedback link** on a stay (makes a link and shows it once with its QR code; lists links made and how often they were opened). Public, no sign-in: `/b/<link>` (bedside requests) and `/s/<link>` (feedback), in the patient's language. The bedside page shows the bed, never the name. Guide: section 12 of `docs/guides/phase-3-beds-admission.md`.

How it was tested: 17 database checks, rolled back (no bedside link for a discharged stay; a wrong link gives nothing; a request makes a task for the right desk marked as asked by the patient; the same request again is "already"; an unknown kind refused; the per-minute limit held on the sixth; a patient cannot read the links table; an old link stops when a new one is made; the survey takes one answer, drops unknown tags, and a score of 3 opens one recovery case for the unit head; a bedside link cannot be used on the survey; after discharge the bedside page says the stay has ended). Then a 15-step browser walk on a production build at phone width, as staff and as a patient in a separate browser with no sign-in, in Gujarati. Typecheck, lint, build and 27 tests pass.

Found and fixed:

- **Public pages could show an out-of-date answer.** The server reused an earlier reply from the database for the same call, so an answered feedback link still showed the form in a fresh browser. The public database client now asks afresh every time. This also covers the landing pages, the enquiry form, event registration and the lead API, which use the same client; on those it could have kept a taken-down page showing and under-counted visits.
- Staff could read the scrambled form of a link (`0067`).

Test leftovers, switched off: one practice person (`H1-00000909`; `908` was drawn by a rolled-back test) with a stay, four links, a request and three answers. The next real person gets `H1-00000910`.

Stubbed or not built: a complaint raised from the bedside page (requests only); sending the links on WhatsApp; request type names are shown as entered, not translated; a patient's answer does not tick the discharge "feedback" step or close a follow-up; the Gujarati and Hindi wording needs a native speaker's check; the outcome questionnaires at day 90, 180 and 365.

## 21 Dec 2026 — Stay gaps: opinions from other specialities, shift handover, beds for the next 7 days, morning list

Built:

- `0065_cross_consult_forecast.sql`: cross-consults (a request for a doctor of another speciality to see an in-patient) with a task for that doctor or any consultant, a 4-hour target and escalation to the Medical Director; rules to ask, to record the opinion and to cancel; and a forecast function giving expected arrivals, expected discharges and beds in use at the end of each of the next days.
- Screens: an **Opinions from other specialities** section on the stay screen; **Shift handover** (per ward: plan, flags, opinions awaited, pending work; printable); **Beds → Next 7 days**; **Cockpit → Morning list** (late work, long stays, open complaints, going home today, coming in today and tomorrow with readiness). The opinion task on My work opens the patient's stay. Guides: sections 9 to 11 of `docs/guides/phase-3-beds-admission.md` and section 7 of `docs/guides/phase-6-cockpit.md`.

How it was tested: 13 database checks, rolled back (a discharged stay, a missing reason and a doctor of another speciality refused; the task goes to a consultant with 240 minutes; a second ask while one is waiting refused; an empty answer refused; answered closes the task and cancelled cancels it; events written; the forecast for four days added up by hand as 1, 2, 2, 3 of 3 beds; a direct insert refused; an unknown login sees and does nothing). Then a 9-step browser walk on a production build at phone width with a made-up in-patient: ask, a second ask refused, the handover list showing the awaited opinion and pending work, the opinion recorded, the forecast, the morning list, a bad link, no overflow. Typecheck, lint, build and 27 tests pass.

Not checked in the browser: picking a doctor of a different speciality (refused in the database test); the opinion task appearing on a consultant's own My work (the test login is not a consultant).

Test leftovers, switched off: one practice person (`H1-00000907`; `906` was drawn by a rolled-back test) with a stay and an opinion. The next real person gets `H1-00000908`.

Stubbed or not built: room upgrade and downgrade requests (need the tariff); the morning list sent on WhatsApp at 9 am; the family's daily update; diet, physiotherapy and attendant-pass requests as their own types (they can be added as request types in Settings); a notice to the requesting doctor when the opinion arrives.

## 21 Dec 2026 — Patient screen gaps: change details, change mobile, consent, undo a merge

Built:

- `0062_person_edit_consent.sql` (with fixes `0063`, `0064`): rules to change a patient's name, date of birth, gender, city, area, pincode and language (an event lists the fields that changed; nothing is written when nothing changed); to change the main mobile number (the old one stays as a second number); and to record yes or no for each kind of message, where a "no" applies to every channel at once.
- Screens: **Change details** on the patient screen; Yes and No buttons for five kinds of consent; **Records merged into this one** with **Undo this merge** (the undo rule already existed). Guide: new section at the end of `docs/guides/phase-0-foundation.md`.

How it was tested: 20 database checks across two rolled-back runs (no change writes nothing; a change lists its fields and renews the name used for matching; an empty name, a future birth date, a bad pincode and a bad mobile refused; a new main mobile keeps the old one; going back to the old number adds nothing; the same consent twice writes one row; a withdrawal turns every channel off, and saying yes again turns on only "all"; an unknown purpose refused; a merged record cannot be changed; a merge undone gives the other record its lead back; events written; an unknown login refused). Then an 11-step browser walk on a production build at phone width covering every action, including the duplicate warning when adding a like name on the same mobile. Typecheck, lint, build and 27 tests pass.

Found and fixed: the first version of the details rule failed on every change (`0063`); consent rows written close together could leave an old answer showing (`0064`).

Test leftovers, switched off: two practice people (`H1-00000904`, `905`; `896` to `903` were drawn by rolled-back tests). The next real person gets `H1-00000906`.

Stubbed or not built: removing a second mobile number; email addresses; ABHA, PMJAY and policy numbers; consent per channel from the screen (it shows them but sets "all"); changing which family a person belongs to.

## 21 Dec 2026 — Phase 6, slice 4: six more reports (call centre, beds and stay, theatre, patient experience, follow-up, referring doctors)

Built:

- `0061_reports_more.sql`: nine reporting functions, no new tables: calls per agent and the call-centre summary (time to first call, share within 5 minutes, missed calls returned and how fast); beds per ward with the usual cleaning time, and stays per centre against the expected stay; theatre per theatre (cases, cancellations, first case on time, gap between cases, time in use) and the reasons for late and cancelled cases; patient experience per centre; follow-up per centre (day 1 calls, visits booked, missed, concerns, recalls, came back within 30 days); and patients sent per referring doctor.
- Screen: six more tabs on **Reports**, eleven in all. Guide table in `docs/guides/phase-6-cockpit.md` extended.

How it was tested: 11 database checks across two rolled-back runs with made-up rows, each figure checked by hand (one call made and connected with 3 minutes of talk; a missed call returned in 20 minutes; first response 3 minutes and within 5; a bed cleaned in 25 minutes; two theatre cases with the first on time, a 20-minute gap and 120 minutes in use, plus one cancellation with its reason; one referred patient and one visit; nothing for an unknown login or a visitor). Then all eleven tabs were opened on a production build at phone width: each loads, none overflows. Typecheck, lint, build and 27 tests pass.

Not checked: the new tabs were opened with the live database, which holds no real calls, stays, theatre cases, rounds or follow-ups, so on screen they show zeros and "nothing yet". Their figures were checked in the database tests only.

Stubbed or not built: period against the previous period and against target; charts; export to Excel; a scheduled email of a saved view; revenue anywhere (no bill amounts yet).

## 21 Dec 2026 — Phase 6, slice 3: a doctor sees their own patients; five reports

Built:

- `0058_consultant_own_patients.sql`: someone whose only roles are "own" in scope (a consultant) reads only the rows of their own consultant record on appointments, OPD visits, admission cases, admissions, theatre bookings, follow-ups and feedback. Anyone with a wider role as well is not limited. This is a database rule, so it holds on every screen.
- `0059_reports.sql`, `0060`: seven reporting functions, no new tables: OPD per doctor and the outcome mix; advice-to-admission per doctor and lost reasons; discharge steps (usual time, slow cases, over the time allowed); work finished in time per desk and person; and records to tidy.
- Screen: **Reports**, opened from the cockpit, with five tabs. Counts open the list behind them. Guide: sections 5 and 6 of `docs/guides/phase-6-cockpit.md`.

How it was tested: 4 database checks on the own-patients rule (an app admin sees both doctors' rows; a doctor-only login sees only their own visit and case and can still read patients and the list of doctors; a consultant role with no doctor record sees none; a doctor who is also app admin sees all). 9 database checks on the reports (OPD counts with new and returning patients and a 30-minute usual wait; outcome mix; conversion with one lost and one deciding and their values; lost reasons; tasks; six tidy counts; nothing for an unknown login or a visitor). Then a browser walk at phone width: the OPD report, a count opening the OPD list with the patient, the other four tabs, a tidy line opening the lead list, other days. Typecheck, lint, build and 27 tests pass. The new screens were also opened on a production build as first loads, all fine.

Found: in development mode only, the first load of the cockpit after the server starts fails once and then works; it does not happen on a production build.

Known limits: the "Work done in time" report still counts some work left over from testing that has no patient on it; test data needs clearing before go-live. A doctor-only login still sees every patient in the Patients search and on lists that carry no doctor (leads, requests, lab orders).

Test leftovers, switched off: one practice person (`H1-00000895`; `893` and `894` were drawn by rolled-back tests) with a lead and an OPD visit. The next real person gets `H1-00000896`.

Stubbed or not built: reports for the call centre, beds, theatre, experience, follow-up and the network; period against the previous period and against target; charts; export to Excel.

## 21 Dec 2026 — Phase 6, slice 2: Network (referring doctors, field visits, referred patients, corporate accounts)

Built:

- `0057_network.sql`: referrers, their visits (with the place when the phone gives one) and the patients they sent; corporate accounts and their contracts; a corporate account on a lead. Rules to log a visit, to add a referred patient (the patient becomes a lead with "Referring doctor" as the source; the patient's agreement to share their status is recorded as consent) and to add an enquiry through an account. Views for the referrer list (visit due, stopped sending in 90 days), for each referred patient's progress (seen, admitted, went home) and for accounts (contract ending within 60 days or ended, enquiries, admissions). **No fee, commission or payout column exists anywhere in these tables.**
- Screens: **Network** with two lists, **add and change a referrer**, **one referrer** with visits and patients sent, **add and change an account**, **one account** with contracts and enquiries. Staff guide: `docs/guides/phase-6-network.md`.

How it was tested: 15 database checks, rolled back (a referrer added; an empty visit note and a past next-visit date refused; a visit with its place; visit due; a bad mobile refused; a referred patient with the right lead source and a consent record; referral counts; a direct insert refused; a contract ending before it starts refused; an account marked "ends soon" with its enquiry counted; events written; an unknown login and a visitor see nothing and cannot add; a check that no money column exists). Then a 13-step browser walk at phone width covering every action above, including the referred patient appearing in the lead inbox. Typecheck, lint, build and 27 tests pass. My own access checks: every table has row-level security and a policy, and every view runs with the caller's rights.

Test leftovers, all switched off: one practice referrer with a visit and a referral, one practice account with a contract, and two practice people (`H1-00000891`, `892`; `889` and `890` were drawn by rolled-back tests). The next real person gets `H1-00000893`.

Stubbed or not built: the referrer's own link to send a patient and see status; thank-you and status messages to the referrer; visit plans and coverage by area; a task when a contract nears its end; camp screening capture (camps themselves run from Events); revenue by referrer and account; a doctor delegate becoming a referrer by itself; "Add my location" was not exercised in the walk (the test browser has no location).

## 21 Dec 2026 — Phase 6, slice 1: the cockpit and the consultant grid

Built:

- `0055_cockpits.sql`: two reporting functions and one permission; no new tables. `consultant_grid` gives one row per consultant (today, pipeline, stay, discharge and after); `centre_cockpit` gives one row per centre (funnel, beds, discharge, what needs attention). Practice records are left out. `0056`: the grid applies its own access rule, so a consultant gets exactly their own row.
- Screens: **Cockpit** (a card per centre), **Consultants** (a card per consultant, with an order-by choice), **one consultant**, **Late tasks**. A consultant's menu shows **My numbers**. Every count opens the list behind it: the link sets the centre and consultant in the shared filters and opens the matching list screen; only known list screens are allowed as targets. Staff guide: `docs/guides/phase-6-cockpit.md`.

How it was tested: 11 database checks across three rolled-back runs (a doctor's row counts today's visit, an open case advised 10 days ago with its estimate value, and a review; the speciality filter; the centre row; six centres for a unit head with all-centre rights; nothing for an unknown login or a visitor; a doctor gets one row, their own, no centre cards, and nothing when asking for another doctor). Then a 10-step browser walk at phone width: the cockpit with six centre cards, the OPD number opening the OPD list with the patient, the consultant grid, "Waiting now" opening that doctor's OPD list, ordering, one consultant, late tasks, a bad link target refused, other days. Typecheck, lint, build and 27 tests pass.

Found and fixed: a consultant's own login could not read the tables behind the grid, so their row came back empty (`0056`). My first database test held a delete; Supabase asked the owner to confirm it and it timed out with nothing run.

Checked afterwards: a doctor's login with a live role reads its centre's doctors, patients and lists normally. The empty result in my first test came from the test itself, which borrowed a role row that was already switched off. One real gap remains and is not changed here: a doctor sees every patient of their centre on the list screens, not only their own, although the plan says "a consultant sees own patients".

Test leftovers, all switched off: one practice person (`H1-00000888`; `887` was drawn by a rolled-back test) with a lead and an OPD visit. The next real person gets `H1-00000889`.

Stubbed or not built: revenue and payer mix (no bill amounts yet); team pages (teams have no specialities yet); a consultant's "status now"; 12-month trends; compare mode; targets; export to Excel; the morning brief and the 8 pm summary (need WhatsApp).

## 21 Dec 2026 — Phase 5, slice 4: the leads behind each marketing number, campaigns that need a look, and reviews

Built:

- `0054_marketing_drill_alerts_reviews.sql`: a function that gives the leads counted in one marketing number, with the same rules as the numbers so the list always matches; a function that lists campaigns over or close to their budget and running campaigns with no lead in 48 hours; the reviews table with rules to add a review (3 stars or fewer makes a 24-hour task for the marketing head, then the unit head) and to record the reply that was posted (closes the task); views for the list and for each centre's average. New permission to add reviews and record replies.
- Screens: every lead number on **Marketing** opens its list of leads; a **Needs a look** box; **Reviews** (each centre's average, waiting and all), **Add review**, **one review** with its reply. A low review's task on My work opens the review. Staff guide: sections 6 to 8 of `docs/guides/phase-5-marketing.md`.

How it was tested: 12 database checks, rolled back (over budget, close to budget and no-leads alerts; the list equals the number; five stars makes no task and two stars makes one for the marketing head due in 24 hours; six stars, a future day, a short reply, a second reply and a direct insert refused; the task is done after the reply; the centre summary; events written; a visitor cannot read reviews). Then a 12-step browser walk at phone width: a campaign at 95% of its budget shown under Needs a look, its Leads number opened the one lead behind it and the lead's screen, the total opened the full list, a review added (a bad link refused with the stars kept), the centre average, the reply recorded and the waiting list emptied. Typecheck, lint, build and 27 tests pass. My own access checks: every table has row-level security and a policy, and every view runs with the caller's rights.

Test leftovers, all switched off: one practice campaign with its spend, one practice person (`H1-00000886`; `885` was drawn by a rolled-back test) and one practice review. The next real person gets `H1-00000887`.

Stubbed or not built: reviews arriving by themselves and replies posted from the app (need the Google Business Profile connection); alerts are shown on the screen, not sent as a message; budget is one figure per campaign, not a monthly plan per centre and speciality; the review's task was checked in the database, not on My work, because the test login is not the marketing head.

## 20 Dec 2026 — Phase 5, slice 3: landing pages built from blocks, with an enquiry form or an event registration form

Built:

- `0051_landing_pages.sql`: one table for pages (address, title, language, draft or live, blocks). Making a page also makes its campaign, so visits and enquiries are counted like any other campaign. Rules to make a page and to put it live or take it down; a public read that gives only live pages and counts the visit; a public event registration rule (page live, registration open, places left, category, consent, pace of requests; the delegate waits for approval; for a public talk or camp the person also becomes a lead). `0052`: staff can change only a page's title, language and blocks directly. `0053`: a campaign's short link and QR code open its live page.
- Screens: **Marketing → Pages** (list), **Make a page** from eight layouts, **one page** with its blocks (change, move, remove, add), a preview and the live or draft switch, **one block**. Public, no sign-in: `/p/<address>`, in English, Gujarati or Hindi. From an event: **Make a registration page**. Staff guide: `docs/guides/phase-5-pages.md`.
- Nine kinds of block: top banner, text, doctors, package and price, questions and answers, address and directions, call button, WhatsApp button, form.

How it was tested: 19 database checks, rolled back (page and campaign made; a used or badly formed address refused; a draft gives the public nothing; a live page is read and its visit counted; an enquiry from the page makes a lead with the page's campaign; a visitor cannot read the pages table; event registration refused without a category or consent, accepted once, a repeat answered as already registered, refused when full; an enquiry page cannot be used to register; consents and events written; a page taken down gives nothing). Then a 20-step browser walk at phone width, as staff and as a visitor with no sign-in: make a page, publishing refused while sample lines remain, a draft is not found by the public, a bad price refused, blocks changed, added and moved, the page put live and opened, a bad mobile refused, an enquiry sent, a staff screen sends the visitor to sign-in, the short link opens the page, the form shown in Gujarati, an event's registration page made, a guest registered and shown on the event as waiting, the page taken down. Typecheck, lint, build and 27 tests pass. My own access checks on the database: every table has row-level security and a policy; the functions open without sign-in are only the intended nine.

Found and fixed: staff could set a page's status directly, skipping the publish rule (`0052`).

Test leftovers, all switched off: two practice pages with their campaigns, one practice event, and two practice people (`H1-00000883`, `884`; `880` to `882` were drawn by a rolled-back test). The next real person gets `H1-00000885`.

Stubbed or not built: pictures and videos; testimonials (wait for the approval flow); A/B versions; appointment slot picker on a page; online payment of fees; a thank-you WhatsApp message; conditional form fields; error messages from the server are in English on Gujarati and Hindi pages; the Gujarati and Hindi wording needs a native speaker's check.

## 20 Dec 2026 — Phase 5, slice 2: the Events tab (RoboLapCon 2026 and any later event)

Built:

- `0050_events_actions.sql`: rules to register a delegate (matched to an existing person or a new one with a Health1 ID; the same person cannot register twice), to change a delegate's status (cancel and reject need a reason) and to record a check-in, food or gift scan once a day; one view of delegates with their person and category, and one view of each event's numbers. No new tables: the sixteen `programme_*` tables from Phase 0 are used as they are.
- Screens: **Events** (coming up and past, with numbers), **Add event**, **one event** with a tab per kind of data (delegates, attendance, check-ins, sessions, faculty, tracks, categories, messages, badges and prints, invite codes, workshop slots, feedback, certificates, sponsors, money), search and status filter on delegates, 50 rows a page, **add and change** rows for sessions, faculty, tracks, categories, sponsors and money, **Add delegate**, **one delegate** with check-in and status. Staff guide: `docs/guides/phase-5-events.md`.

How it was tested: 11 database checks, rolled back (RoboLapCon numbers 822 delegates, 678 registered, 106 waiting, 440 came; a new event added; a bad mobile and a second registration refused; check-in once a day; cancel needs a reason; a cancelled delegate cannot check in; events written). Then a browser walk at phone width against the live database: the list, RoboLapCon with every tab loading its real count (attendance 1,324, check-ins 1,208, messages 1,512, prints 1,097, invite codes 201, slots 90, feedback 43, sessions 23, faculty 11, tracks 6), paging, the waiting filter (106), one delegate; then a practice event created, a session and a category added and changed, a delegate registered and checked in, a second check-in and a cancel without a reason refused, the event's details changed. Typecheck, lint, build and 27 tests pass.

Found and fixed: adding a category failed because empty optional fields were sent as blanks instead of being left to their starting values; a sent message showed the provider's technical reply as a failure reason.

Test leftovers, all switched off: one practice event with one session, one category and one delegate (`H1-00000879`; `878` was drawn by a rolled-back test). The next real person gets `H1-00000880`.

Stubbed or not built: public registration page and payment link (waits for the landing-page builder); QR scan by camera; badge printing and certificates; messages to all or a segment; export; live count wall screen; a doctor delegate becoming a referrer record (Phase 6); event spend in the marketing numbers. RoboLapCon has no categories, certificates, sponsors or payments in the copied data, so those tabs are empty for it.

## 20 Dec 2026 — Phase 5, slice 1: campaigns with QR codes, the spend ledger, a public enquiry form, marketing return

Built:

- `0048_marketing_campaigns.sql`, `0049`: campaigns gain a kind, a budget, a short code and an optional page to open; the offline spend ledger (amounts in paise); a count of every time a short link is opened (nothing about the person is kept); sources for hoardings, print and radio; a public enquiry rule that checks the campaign, the consent tick, the mobile number and the pace of requests, then makes a lead with the campaign on it and records the consent; one reporting function that gives clicks, leads, spoken to, appointments, OPD visits, admissions and spend per campaign and per source for a date range. Permissions to see marketing numbers and to add campaigns and spend.
- Screens: **Marketing** (totals and one card per campaign and source with cost per lead and per admission), **Add campaign**, **one campaign** with its QR code, short link, numbers and spend. Public, no sign-in: the short link `/go/<code>` and the enquiry page `/enquire/<code>`. Added the free `qrcode` library to draw the codes. Staff guide: `docs/guides/phase-5-marketing.md`.

How it was tested: 10 database checks, rolled back (staff with marketing rights add a campaign and spend; unknown code gives nothing; a click is counted; no consent and a bad mobile are refused with plain messages; a good enquiry makes a lead with the right source and campaign, a call task and a consent record; a visitor who is not signed in cannot read leads; the return row shows 1 click, 1 lead and the spend and budget). Then a browser walk at phone width: add a campaign (a bad budget refused with the form kept), the QR code drawn, spend added, and then as a member of the public with no sign-in: the short link opened the enquiry form, a bad mobile was refused, the enquiry was sent, and a staff screen sent them to sign-in. The numbers then showed 1 opened, 1 lead, ₹45,000 of ₹50,000 and ₹45,000 per lead.

Found and fixed: the audit trigger could not store a click row (its key is a number, not a uuid), so clicks are not audited (`0049`); they hold nothing about a person.

Test leftovers, all switched off: one practice campaign with one spend row and a few click rows, and one practice person (`H1-00000877`; `870` to `876` were drawn by rolled-back tests). The next real person gets `H1-00000878`.

Stubbed or not built: Meta and Google spend sync and offline conversions (need the ad accounts); landing-page and form builder; a phone number per campaign for call tracking; A/B versions; budget pacing alerts; billed revenue per rupee spent (no bill amounts yet); the numbers on the Marketing screen do not yet open the list of leads behind them; Gujarati and Hindi versions of the enquiry form.

## 20 Dec 2026 — Phase 4, slice 4: recall rules and the 30-day re-admission alert

Built:

- `0047_recall_readmission.sql`: recall rules as a Settings list (counted from the day a patient went home or from their last OPD visit, optionally for one speciality), with two starting rules: one year after a stay, and six months after an OPD visit with nothing since. A job runs once a day (6:45 am India time) and turns each match into a follow-up for the follow-up desk, never twice for the same stay or visit, and not for a patient who has been admitted again, has come back or already has a booking. Recalls use the Follow-ups screens.
- A patient admitted again within 30 days of going home is noticed at the moment they are put in a bed: the stay gets the "Came back within 30 days" flag and the Medical Director gets a 24-hour task to review why. A bed move does not raise it again.

How it was tested: 8 database checks across three rolled-back runs (a return the same day raises one task for the Medical Director, the flag and the event with the days between; nothing due gives no recalls; a stay 370 days ago gives one recall, due 5 days ago, already on the work list; running again adds nothing; no recall when the patient has been admitted again since; an OPD visit 185 days ago gives one recall; the recall is booked through the follow-up rule). One of my test runs back-dated a discharge without back-dating the admission and wrongly showed no recall; with consistent dates it passed. Typecheck, lint, build and 27 tests pass. No browser walk for this slice: it adds a Settings list and reuses the Follow-ups screens walked in slice 2.

Stubbed or not built: recalls from age, procedure, diagnosis or health-check dates (the rules read stays and OPD visits only); family invitations from the household; segments and campaigns; birthday and festival greetings; consent checks for recall messages (recalls are calls by staff for now, not messages); home care handover.

## 20 Dec 2026 — Phase 4, slice 3: feedback scores, service recovery, Google review link

Built:

- `0046_surveys.sql`: feedback from 0 to 10 with reasons (a Settings list) and the patient's words, taken at discharge and on the day 30 call, once per stay at each; a score of 6 or lower opens a service recovery case with a 24-hour task for the unit head, escalating to the CMD, and needs a note to close; Google review links as a Settings list, per centre or per doctor. Saving discharge feedback ticks the discharge step; saving day 30 feedback closes the follow-up (as a concern when the score is low). Permissions to see feedback, to record it and to close a recovery case.
- Screens: **Feedback** (average, counts, unhappy patients waiting for a call, all feedback), the **feedback form**, and **one piece of feedback** with the review link and the recovery case. Links from the discharge step and the day 30 follow-up. My work opens the case from its task. Staff guide: `docs/guides/phase-4-feedback.md`.

How it was tested: 7 database checks, rolled back (score out of range refused; a good score keeps only known reasons, carries the review link, opens no case and ticks the discharge step; a second survey for the same stay refused; a low day 30 score opens a case with a 24-hour task for the unit head and closes the follow-up as a concern; closing with a two-letter note refused; closed with a note; events). Then a browser walk at phone width: the day 30 follow-up, the form stopping a save without a score, a score of 4 with two reasons and a comment, the case on the Feedback screen, a short closing note stopped, the case closed, the Settings list.

Test leftovers, all switched off: one practice person (`H1-00000869`; `868` was drawn by a rolled-back test) with a stay, follow-ups, one piece of feedback and its case; one practice review link.

Stubbed or not built: surveys the patient fills in on their own phone from a WhatsApp link (staff ask and enter the score for now); sending the review link by WhatsApp; scores per ward, department and coordinator on dashboards; day 90, 180 and 365 outcome questionnaires.

## 20 Dec 2026 — Phase 4, slice 2: follow-up plans and the follow-up desk's list

Built:

- `0045_followup.sql`: follow-up plans and their steps as Settings lists, with a standard plan (day 1 call, day 3 check-in, day 7 visit, day 30 call) and room for a plan per speciality; a plan is set by itself when a patient leaves (not after a death or a referral out); each step becomes a task for the follow-up desk on the day it falls due, released by a job that runs every 10 minutes; outcomes: fine, concern (needs a note and makes a 1-hour task for the patient coordinator, escalating to the Medical Director), no answer (missed after three tries), visit booked (needs a date) or declined. Permissions to see and to work follow-ups.
- Screens: **Follow-ups** (to do now, next 7 days, closed today, and today's day 1 call completion) and **one follow-up** with one tap for what happened. My work opens the follow-up from its task. Staff guide: `docs/guides/phase-4-followups.md`.

How it was tested: 13 database checks, rolled back (four steps set at exit with the right days; nothing released before its day; one task on the day, for the follow-up desk; releasing again adds nothing; concern without a note refused; "booked" on a call refused; two no-answers keep it due; concern closes it with a red flag and a task for the patient coordinator; logging on a closed follow-up refused; three no-answers mark it missed; booked without a date refused; visit booked; events). Then a browser walk at phone width: the list with a day 1 call due, no answer, a concern with a note, 100% day 1 completion, the closed view, a visit booked ahead of its day, the Settings list.

Found and fixed: the confirmation after "No answer" vanished because the form was rebuilt on refresh.

Test leftovers, all switched off: one practice person (`H1-00000867`; `866` was drawn by a rolled-back test) with a stay, a discharge and four follow-ups. The next real person gets `H1-00000868`.

Stubbed or not built: the day 3 check-in on WhatsApp (it is a call until WhatsApp is connected); booking the follow-up visit as an appointment from this screen (the date is recorded only); surveys with a 0 to 10 score, service recovery and the Google review link; day 90, 180 and 365 outcome questionnaires; follow-up plans for OPD-only patients; re-admission within 30 days; recall rules; home care handover.

## 20 Dec 2026 — Phase 4, slice 1: discharge board and step clocks

Built:

- `0044_discharge.sql`: discharge steps as a Settings list (11 steps from section 9 of the plan, each with its desk, minutes, whether it is for all, cash or cashless patients, and the step it waits for); the overall time allowed (cash 2 hours, cashless 4 hours); planning a discharge for a day; "fit for discharge", which starts the clock and gives each desk its step as a task; steps done or marked not needed with a reason; dependent steps start when the step before them finishes; "patient has left", which is refused while any step is open, ends the stay, clears the patient's flags and sends the bed for cleaning. Against advice, referred out and death use a short list. Permissions to mark and to work discharges; pharmacy and the diagnostics desk can now see the boards.
- Screens: **Discharge** board (in discharge now with the running clock and the step being waited on; planned; left today), **one discharge** with each step's clock, and a **Discharge** section on the patient's stay. My work opens the discharge from a step's task. Staff guide: `docs/guides/phase-4-discharge.md`.

How it was tested: 14 database checks across two rolled-back runs (past date refused; planning twice keeps one case; a cash patient gets 10 steps and 120 minutes with 7 started and 3 waiting; marking twice refused; an insured patient gets 11 steps and 240 minutes; leaving with open steps refused; returns done starts the bill for billing; skip without a reason refused; all closed; left ends the stay, frees the bed for cleaning with a task, and the patient leaves the in-patient board; plan after discharge refused; leaving twice refused; against advice gets the 5-step short list; events). Then a browser walk at phone width from a direct admission through plan, fit, a dependent step starting, a skip with a reason, the board, all steps, patient has left, the bed in cleaning and the timeline.

Test leftovers, all switched off: one practice person (`H1-00000865`; `861` to `864` were drawn by rolled-back tests) with a stay and its discharge. The next real person gets `H1-00000866`.

Stubbed or not built: family WhatsApp updates at each stage; the one exit message with summary, bill and follow-up date; delay reasons per step; Medical Director notice for against-advice, referral and death; orders for discharge patients going to the top of the diagnostics queue; bill amounts (the steps record that the bill is ready and paid, not how much); evening-before preparation list; step time reports.

## 20 Dec 2026 — Phase 3, slice 5: lab and radiology status, diagnostics queue, critical results

Built:

- `0043_diagnostics.sql`: the status of each lab and radiology order for an in-patient (ordered, sample taken or patient sent, done, reported), with a time limit by kind and urgency (Settings → Time allowed for tests); each order is a task for the diagnostics desk; a critical result makes a 15-minute task for the nursing in-charge to tell the doctor. Permissions to see orders, place them and update them.
- Screens: **Lab and radiology** (the queue, most urgent first, tabs for lab and radiology, one button per step) and a **Tests** section on the patient's stay to order and cancel. My work opens the queue from an order task and the stay from a critical-result task. Staff guide: `docs/guides/phase-3-diagnostics.md`.

How it was tested: 10 database checks, rolled back (bad kind and missing test name refused; queue order stat, urgent, routine with 45, 120 and 240 minutes; the task and its desk; out-of-order step refused; reported closes the task; critical result makes the nursing task; cancel closes the task; no step after cancel; events). Then a browser walk at phone width: three tests ordered from a stay, the queue in the right order, an order taken through to a critical result, the radiology tab, the critical task under the patient's pending work, an order cancelled, the Settings list. I ran my own access checks on the database (every table has row-level security and a policy, views run with the caller's rights, no function is open without sign-in beyond the five intended ones, every function has a fixed search path): no findings.

Test leftovers, all switched off: one practice person (`H1-00000860`; `859` was drawn by a rolled-back test) with a stay and three orders. The next real person gets `H1-00000861`.

Stubbed or not built: Lab1 and PACS connectors (the desk marks status by hand until then); orders for discharge patients going to the top (Phase 4); portering requests; pharmacy orders; orders for OPD patients; alerting the consultant directly on a critical result (the nurse's task covers it for now).

## 20 Dec 2026 — Phase 3, slice 4: service requests, bedside rounds, complaints

Built:

- `0041_requests_rounds.sql`, `0042`: six kinds of service request (Settings → Service requests), each with the desk that does it and the minutes allowed; a request is a task for that desk. The bedside round: five ratings from 1 to 5 and a comment. A rating of 3 or lower opens a complaint for that area with a 4-hour task for the patient coordinator; complaints can also be opened by hand and need a note to close. The "Complaint open" flag is set and cleared by complaints. Permission "Raise and close service requests, do rounds, handle complaints".
- Screens: three new sections on the patient's stay (Requests, Bedside round, Complaints); the In-patients board shows the last round score, open requests and "No round today". My work opens the stay from a request or complaint task. This replaces Health1 Rounds for the daily round.

How it was tested: 14 database checks, rolled back (unknown request type refused; the task goes to the right desk with the right minutes; close twice is safe; ratings out of range or missing refused; a good round opens nothing; low ratings open one complaint each with a task and the flag; a second low rating does not add a second complaint for the same area; complaint without detail refused; close without a note refused; flag stays while any complaint is open and goes with the last; events). Then a browser walk at phone width covering a request raised and done, a round with a low nursing rating, the complaint and flag it opened, the board chips, closing with a note, a complaint opened by hand and the Settings list. I could not see the task on My work in the walk because the test login's role is not the owning desk; the task and its owner were checked in the database.

Test leftovers, all switched off: one practice person (`H1-00000858`; `857` was drawn by a rolled-back test) with a stay, a request, a round and two complaints. The next real person gets `H1-00000859`.

Stubbed or not built: requests from the patient's own phone by bedside QR or WhatsApp (staff raise them for now); photo on a round; offline capture; the daily WhatsApp update to the family; complaints from social media and reviews.

## 20 Dec 2026 — Phase 3, slice 3: theatre and cath lab board, case clock

Built:

- `0040_ot_board.sql`: theatre and cath lab bookings for an admitted patient or one with an admission date; a slot is refused when the theatre or the surgeon already has a case then, unless it is marked an emergency; the six-tap case clock (sent for, in theatre, anaesthesia, procedure started, procedure over, out to recovery, ICU or ward) with each time saved; a start more than 15 minutes late needs a reason; move and cancel (with a reason) only before the patient is in theatre; a Settings list of reasons. Permissions "See the theatre and cath lab board" and "Book theatre slots and run the case clock".
- Screens: **Theatre** (one day, by theatre, with what is not ready and late cases in red), **Book a case**, and **one case** with the next step, the clock, move and cancel. The patient timeline shows each step. Staff guide: `docs/guides/phase-3-theatre.md`.

How it was tested: 18 database checks, rolled back (past time refused; theatre clash and surgeon clash refused with the other case named; back-to-back allowed; emergency booked over a clash; move into a clash refused; moved; out-of-order step refused; full clock; out without a destination refused; cancel after theatre and cancel without a reason refused; cancelled with a reason; late shown on the board; late start refused without a reason and saved with one; events). Then a browser walk at phone width: two direct admissions; a case booked with anaesthetist, robot and implant not confirmed; a clashing booking refused with the form kept, then booked as an emergency; cancelled with a reason; the first case moved, then run through all six taps to ICU; the board; the patient timeline; the Settings list. The security advisor shows 0 findings on `crm` and `crm_private`. The first attempt at the migration was refused on one column definition and nothing was applied; the file is as applied.

Test leftovers, all switched off: one test theatre and two practice people (`H1-00000855`, `856`) with their stays and two theatre cases. `851` to `854` were drawn by rolled-back tests. The next real person gets `H1-00000857`.

Stubbed or not built: WhatsApp updates to the family at in theatre, procedure over and recovery; clash checks for the anaesthetist and shared equipment (both are free text for now); notice to bumped surgeons when an emergency is inserted; theatre reports (on-time first case, utilisation, turnaround); the readiness score on the consultant's own list; blocking the doctor's OPD time from theatre bookings.

## 20 Dec 2026 — Phase 3, slice 2: live patient board, daily plan, flags

Built:

- `0038_in_stay.sql`, `0039`: the daily plan (one per patient per day) with the expected discharge date, which is needed every time and can be changed; a list of flags (Settings → Flags on in-patients) and the flags raised on a stay; the view behind the board with day of stay against expected stay, today's plan, open and late tasks, and three flags worked out by the system (no plan today, no expected discharge date, stay longer than expected). Permissions "Enter the daily plan and expected discharge date" and "Raise and clear flags on in-patients".
- Screens: **In-patients** (board by ward, "With a flag" view, filter by centre, speciality and doctor, wall screen with initials only) and **one patient's stay** (plan, flags, everything pending for the patient, plans so far).
- My work no longer offers a Done button on "admit to a bed", "accept the handover" and "clean the bed" tasks; they open the screen where the work is done, so a task cannot be ticked without the action.

How it was tested: 11 database checks, rolled back (short plan, missing date and past date refused; a second save on the same day changes the one row; automatic flags cannot be raised by hand; raising the same flag twice keeps one; clear; long stay after the date passes; events; audit rows). Then a browser walk at phone width: a direct admission appeared on the board with "No plan entered today" and "No expected discharge date"; the form stopped a plan without a date; plan and date saved and both flags went; VIP raised with a note, shown under "With a flag", then cleared; the wall screen showed "Z. S. W." and no full name; the Settings list showed 11 flags.

Test leftovers, all switched off: one practice person (`H1-00000850`; `849` was drawn by a rolled-back test) with a lead, case, stay, plan and flag. The next real person gets `H1-00000851`.

Stubbed or not built: bill so far against estimate, happiness score and pending items split by department (they come with billing totals, rounds and the department queues); flags for bill over estimate, ICU days, return to theatre and re-admission are raised by hand for now; shift handover list; cross-consult, diet and physiotherapy requests.

## 20 Dec 2026 — Phase 3, slice 1: beds and admission

Built:

- `0036_beds_admission.sql`: every bed has a live state (ready, held, patient in bed, being cleaned, blocked, under repair) with a log of each change; the stay (`admission`) from arrival to bed; the history of beds a patient has been in. Rules: hold a ready bed for a case with a date; arrival starts a 30-minute task for the admission desk; putting the patient in a bed is the admission and moves the case and the lead to Admitted; the ward gets a 15-minute task to receive the patient; a move sends the old bed for cleaning with a 30-minute task for the room coordinator; blocking needs a reason; an occupied or held bed cannot be blocked; emergency and direct admission makes the person, case, stay and bed in one step with the short checklist. Permissions "See the bed board and admissions", "Hold, block, release and clean beds; move patients", "Mark arrival, admit to a bed, accept in the ward".
- `0037_checklist_after_admission.sql`: a checklist stays open after admission; only a case closed as lost cancels it.
- Screens: **Beds** (board by ward, counts that filter, wall screen with initials only), **one bed** (the actions for its state, recent changes), **Arrivals** (expected, waiting for a bed, ward to receive, admitted today), **Emergency or direct admission**. "Admit now" on the patient screen. My work opens Arrivals or the bed from their tasks. Staff guide: `docs/guides/phase-3-beds-admission.md`.

How it was tested: 23 database checks, rolled back (hold; block refused on a held bed, on an occupied bed and without a reason; arrival and its task; arriving twice gives the same stay; a bed under repair refused; admission moves case and lead to Admitted and clears the hold; checklist still open and tickable after admission; ward receive; move, old bed to cleaning, clean task done on ready; same-bed move refused; emergency admission with the 4-item list; second admission of the same person refused; views; events). Then a browser walk at phone width: a walk-in advised admission with a date today; bed held; another bed put under repair; Patient arrived with the held bed already chosen; admitted; received in ward; moved to another bed; old bed cleaned; emergency admission with a bad mobile number refused and then accepted; the short list ticked after admission; the wall screen showed "Z. B. W." and no full name; the patient timeline showed all five steps. The security advisor shows 0 findings on `crm` and `crm_private`.

Found and fixed: the case screen said "Closed:" with no reason for an admitted patient (now "Admitted"); the checklist screen hid its buttons after admission; the Lost list included admitted cases.

Test leftovers, all switched off: one test ward with three beds, one test doctor, two practice people (`H1-00000847`, `H1-00000848`) with their leads, a visit, cases and stays. `H1-00000843` to `846` were drawn by rolled-back tests and are unused. The next real person gets `H1-00000849`.

Stubbed or not built: no wards or beds exist yet, so the board is empty until an admin adds them; discharge and releasing a bed at exit (Phase 4); wristband and label printing; the welcome WhatsApp message; arrival tap by security at the gate; room upgrade requests with the tariff difference; occupancy forecast; expected discharge date (comes with the daily plan).

## 20 Dec 2026 — Phase 2, slice 3: pre-admission checklist

Built:

- `0035_checklist.sql`: checklist templates and their items, picked by procedure, then payer, then centre; a standard list of 24 items in seven groups and a short emergency list of 4, taken from section 7.1 of the plan. When an admission date is booked the checklist starts by itself: each item gets an owner role and a due time counted back from 8 am on the admission day, and is a task on that role's work list. Items are done, marked not needed or stuck (both with a reason), or put back. Moving the date moves the open items. A closed case cancels its open items. Permission "Tick off pre-admission checklist items".
- Screens: the **checklist** for a case with its readiness score; a **Before admission** card on the case; readiness on every pipeline card and a red box for admissions in the next 2 days that are not ready; My work opens the checklist from an item's task. Settings lists for checklists and their items.

How it was tested: 10 database checks, rolled back (no checklist before a date; 22 items for an insured patient with the cash and PMJAY items left out; due time 48 hours before 8 am; waiving without a reason refused; readiness after done, not needed and stuck; date moved and due times with it; all ticked gives 100% and the "ready" event; one put back; case closed cancels tasks; ticking on a closed case refused). Then a browser walk at phone width: a self-pay case got 19 items with the deposit item and no pre-authorisation items; Done, Not needed with a reason, and Stuck with a reason; "2 of 19 ready (11%) · 1 stuck"; the red box on the pipeline; an item's task on My work opened the checklist; put back.

Test leftovers, all switched off: one test doctor and one practice person (`H1-00000842`) with a lead, a visit, a case and its checklist.

Stubbed or not built: version history of a list; limiting an item to certain payers from Settings; uploading the documents themselves; the evening-before WhatsApp instructions are an item to tick, not a message sent; red items on the unit head's and Medical Director's home screens (they are on the Admissions screen and escalate as late tasks).

## 19 Dec 2026 — Phase 2, slice 2: admission case, estimates, counsellor pipeline, discount approval

Built:

- `0033_admission_case.sql` (applied as two migrations) and `0034`: procedures and package prices (Settings lists, empty); the admission case; estimates with every version kept; the log of counselling, follow-up calls and doctor call-backs; discount requests. The case has its own journey: Advised → Estimate shared → Deciding → Date booked, with Admitted and Lost as ends. A case opens by itself from an OPD outcome that calls for one and goes to the least loaded counsellor.
- Rules: 30-minute task to share the estimate; follow-up call tasks on day 1, 3, 7, 15 and 30; a rise of more than 10% needs a note; a discount needs an estimate, goes to the unit head as a 4-hour task, and can be approved in full or in part or refused with a note; closing as lost needs a reason, and the other hospital's name when that is the reason. The lead moves to "Admission advised".
- Screens: **Admissions** (pipeline with counts and rupee value per stage; Mine; Lost), the **case screen**, and **Estimate to print or show**. My work opens the case from its tasks. Amounts are typed in rupees and stored in paise. Staff guide: `docs/guides/phase-2-admission-case.md`.

How it was tested: 17 database checks, rolled back; 1 new unit test for rupee amounts; then a browser walk at phone width: a walk-in visit ending "Admission advised" opened the case; advice saved; a bad amount refused; estimate of ₹2,95,000; a higher estimate refused without a note, then saved; follow-up call logged and the next one set for day 3; discount of ₹20,000 asked, on My work for the unit head, refusal without a note refused, ₹15,000 approved and "to pay ₹3,80,000" shown on the case and the printable estimate; date booked and the card moved to Date booked; closed as lost to another hospital; the lead at Admission advised.

Found and fixed: the lead could not reach "Admission advised" when the advice was recorded before the visit closed (`0034`); tasks made outside the journey rules for a case were not finished or cancelled by them (trigger generalised).

Test leftovers, all switched off: one test doctor, one practice person (`H1-00000841`) with a lead, a visit and a case; a unit-head role row on the test login, removed.

Stubbed or not built: pre-admission checklist; estimate from a package price; estimate as a PDF on WhatsApp; cashless desk payer check; EMI and second-opinion offers; consultant call-back request as its own task; marking a case Admitted (Phase 3).

## 19 Dec 2026 — Phase 2, slice 1: OPD check-in, queue and visit outcome

Built:

- `0032_opd.sql`: the outcome list (7) and the "why they chose Health1" list (9), both editable in Settings; OPD visits with a token per doctor per day and the time of each step; permissions "See the OPD list", "Check in patients and move them through OPD", "Record what an OPD visit ended with". Check-in from an appointment, walk-in (makes the person and a Walk-in lead when new), one-tap steps in order, and an outcome that is needed before a visit can close. "Tests advised" makes a next-day task for the front desk. A finished visit moves the lead to Visit done; arriving closes its waiting call tasks.
- Screens: **OPD today**, **Walk-in**, the **visit screen** and the **Waiting-room screen** (tokens and initials only). Staff guide: `docs/guides/phase-2-opd.md`.

How it was tested: 12 database checks, rolled back (double check-in, walk-in without a reason, outcome before being seen, steps out of order, leaving without an outcome, follow-up without a date, and changes after closing are all refused; tokens count up; appointment and lead follow). Then a browser walk at phone width: check-in from Expected, walk-in with a bad then a good mobile, three step taps, outcome with a date, billing, left, the waiting-room screen showing "2 Z. O. W." and no full name, and the lead at Visit done.

Test leftovers, all switched off: one test doctor, two practice people (`H1-00000839`, `H1-00000840`) with their leads, one appointment and two visits.

Stubbed or not built: the admission case for "admission advised" (next slice); kiosk QR check-in; the queue on the patient's phone; cross-referral bookings; waiting-time reports.

## 19 Dec 2026 — Call Centre Module, part 1: call log upload, matching, missed-call tasks, Calls screen

Built (scope: `docs/call-centre-module.md`, phases 1 and part of 3):

- `0030_call_ingest.sql`: calls from an uploaded DialShree call log go into the existing `crm.call`, one row per call id. Each is matched by phone number to a person and their lead; an unknown incoming caller becomes a lead; a missed call from a known person makes the task "Call back a missed call" (15 minutes, then the call centre head, then the unit head); a later connected call closes it. Agents are matched by a new field on Staff, "Name in the telephony system". Agents now see only their own calls and calls on their leads; permissions "See every agent's calls" and "Upload the call log".
- `0031`: a missed-call task also closes when an agent logs "Spoke" by hand.
- Screens: **Calls** (All, Missed not called back, Incoming, Outgoing; centre and date filters), **Upload call log** and its result screen.
- `src/modules/acquire/call-import.ts` with tests. Staff guide: `docs/guides/call-centre.md`.

How it was tested: 7 database checks plus 2 for the hand-logged call, rolled back; 3 unit tests; then in the browser a 6-row practice call log added 5 calls, made 2 leads from unknown callers, left 1 missed call waiting with its task shown on the lead, matched one agent by telephony name and showed the other as not matched, listed the unreadable row by number; the same file again added nothing; a sheet without a date column was refused in plain words.

Differences from the scope, as decided: no `cc_` tables; follow-ups are tasks; the caller's number is not stored on the call, only a scrambled form and the last four digits.

Test leftovers, all switched off: two practice people (`H1-00000835`, `H1-00000836`) with their leads and five calls, and two upload records.

Stubbed or not built: recordings and their storage, transcripts, summaries, scores (need the speech-to-text choice); agent cards and funnel; the 48-hour "enquiry only, no appointment" follow-up (needs call outcomes from transcripts); working-hours rule for missed calls (every missed call gets 15 minutes for now); the real export's column names are unconfirmed.

## 19 Dec 2026 — Phase 1, slices 7 and 8: late leads move on, stuck deliveries, lead upload

Built:

- `0028_lead_reassign_and_retry.sql`: every minute, a lead whose first-call task is past its target and that nobody has called goes to the next agent (at most twice per lead). Admins can re-run or set aside a stuck delivery from Settings → API keys.
- `0029_lead_import.sql` and **Leads → Upload**: a CSV of up to 5,000 leads, with LeadSquared's column names understood. Options for old leads (keep their date, no call clock) and practice files. Each upload keeps its counts and the row numbers that failed. New permission "Upload a file of leads".
- `src/lib/csv.ts`, `src/modules/acquire/lead-import.ts` with tests. Server actions now accept up to 4 MB.

How it was tested: reassign and retry: 11 database checks, rolled back (not before the target time; moves to the other agent; not again straight away; second move; stops after two; not once called; stuck delivery re-run; a finished one refused; a Meta delivery without answers refused with its reason; set aside). Upload: 5 unit tests; then in the browser a 5-row LeadSquared-style file made 2 practice leads at the right centres and specialities with no call tasks, listed the 3 unusable rows by number, the same file again added nothing, a .txt file and a file with no mobile column were refused with plain messages.

Test leftovers, all switched off: two practice people (`H1-00000833`, `H1-00000834`) and two upload records.

Stubbed or not built: Excel files must be saved as CSV first; LeadSquared's activity history (calls, notes per lead) is not imported, only the lead with its original source, stage, owner and date; old leads all arrive in stage New.

## 19 Dec 2026 — Phase 1, slice 6: WhatsApp inbox

Built:

- `0027_whatsapp.sql`: message templates (5 starting ones, none marked approved), one chat per person, messages, permissions "See WhatsApp chats" and "Reply to WhatsApp chats", the task "Reply on WhatsApp" (5 minutes, then the call centre head, then the unit head).
- Rules in the database: an unknown number makes a lead; a known person gets a reply task (one per chat); free text only within 24 hours of the patient's last message; a template only if approved; STOP records "no promotional messages on WhatsApp"; the same provider message is taken once; delivery reports only move a message forward.
- Screens: **WhatsApp** list and chat screen (thread, reply, note, template, take, give, put back, close). **My work** opens the chat from its task. Settings → **Message templates**; Settings → Connections → **Practice WhatsApp message**.
- Route `/api/v1/webhooks/whatsapp` and connector `src/connectors/whatsapp`.

How it was tested: 12 database checks, rolled back; then a browser walk at phone width against the live database: practice message in, chat appears under "Not taken by anyone" with "1 new", empty reply refused, reply shown as "Waiting to go out" and the chat became mine, note saved, a template approved in Settings and then sent, a second message made a "Reply on WhatsApp" task on My work that opened the chat, put back, take, close, task gone.

Test leftovers, all switched off: one practice person (`H1-00000832`) with a lead, a chat and six messages.

Stubbed or not built: no WhatsApp provider is connected, so nothing is delivered and the webhook route reads the field names the old prototype used for AiSensy (untested against a real provider); the self-service menu; one number per centre; sending the queued appointment confirmations and reminders; quiet hours; auto-reply to a new enquiry.

## 19 Dec 2026 — Phase 1, slices 4 and 5: website enquiries, Meta and Google lead forms

Built:

- `0025_website_intake.sql`: once a minute the database reads the website's four enquiry tables (appointment requests, contact form, second opinion, chat leads) and makes a lead from each new row, with centre and speciality matched from what the visitor chose. It only reads; nothing in `public` changes and the website's LeadSquared relay keeps working. Rows from before today are not imported.
- `0026_webhook_leads.sql` and two routes: `/api/v1/webhooks/meta` and `/api/v1/webhooks/google-ads`. Signature or key is checked, the delivery is stored, then the lead is made. See `docs/API.md` section 5.1.
- Connectors `src/connectors/meta`, `google-ads` and `website`. Settings → Connections shows all three.
- New environment keys: `META_PAGE_ACCESS_TOKEN`, `WEBHOOK_INTAKE_API_KEY`.

How it was tested: website: 8 database checks, rolled back (each of the four forms, the same row twice, the same person on two forms, a bad phone number, a pull of an old row, a second pull taking nothing); the minute job was then seen running. Meta and Google: 6 unit tests, then the two routes were called on the app running in the build session against the live database: Meta verify challenge answered; wrong token 403; bad signature 401; good signature with no page token stored and waiting; Google wrong key 401; good delivery made a practice lead with its click id and a 5-minute call task; the same delivery again made nothing new; a delivery with no phone waits for a person; a non-JSON body 400.

Test leftovers, all switched off: one practice person (`H1-00000831`), one switched-off key, three test deliveries.

Stubbed or not built: neither webhook is connected to a real Meta or Google account yet (keys are not set on Vercel); a delivery waiting for a person cannot yet be re-run from the screen; nothing is sent back to Meta or Google (Phase 5); consent is not captured from the forms.

## 19 Dec 2026 — Phase 1, slice 3: appointments

Built:

- `0022_appointments.sql`: kinds of appointment (6), a doctor's weekly OPD timings, hours when a doctor is away, appointments; permissions "See appointments" and "Book, move and cancel appointments"; cancel reasons (4); the task "Call the patient who did not come" (4 hours, then the unit head). Functions to list free times, book, move, cancel and mark a no-show; each writes one event. The view `appointment_live`.
- `0023_no_show_lead_stage.sql`: a lead whose patient did not come goes back to Contacted.
- Screens: **Appointments** (one day, filters for centre, speciality, consultant), **Book appointment** (from a lead or a patient), and the **appointment screen** (move, cancel, patient did not come). The lead screen and the patient screen each show the person's appointments.
- Settings lists: **OPD timings**, **Doctor not available**, **Kinds of appointment**. Settings forms can now take a time, a date, and a date with time (typed in India time).

How it was tested: 13 checks in the database, rolled back (free times leave out a blocked time; a full, blocked or past time is refused; booking moves the lead and closes its task; three messages queued; moving replaces them; a lead reason is refused for a cancel; cancel frees the time and moves the lead back; no-show before time is refused; no-show makes the callback task). Then a browser walk at phone width against the live database with a test doctor and a practice lead: added a "doctor not available" hour in Settings, booked from the lead, saw the taken time as Full, moved, cancelled, booked again from the patient screen, marked did not come and saw the task on the patient screen. Security advisor: 0 findings in `crm`.

Test leftovers, all switched off: one test doctor with its timings, one practice person (`H1-00000830`) with one lead and two appointments, and their events in the log.

Also added: the role **Call centre head** (`0024`), which now hears about late lead work first; a no-show callback goes to it after 1 hour and to the unit head after 2.

Stubbed or not built: confirmations and reminders are queued but nothing sends them until WhatsApp is connected; no waitlist or overbooking; a no-show is marked by hand; leave and theatre hours are typed in, not pulled from HRMS or the OT board; booking from WhatsApp, the website and the API; check-in (Phase 2).

## 19 Dec 2026 — Phase 1, slice 2: lead intake API and API keys

Built:

- `0021_api_intake.sql`: API keys (only a hash is stored), `POST /api/v1/leads` handled in the database, every delivery stored raw in `crm.webhook_inbox` before it is processed, and a retry every minute for failed ones after 1, 5, 15, 60 and 240 minutes, then left for a person.
- `src/app/api/v1/leads/route.ts`: checks the body, refuses unknown fields, answers in plain JSON.
- **Settings → API keys**: make a key (shown once), see when each was last used, switch one off, and see deliveries that need a look.
- `docs/API.md` now describes the call as built.

How it was tested (app running in the build session against the live database): a key was made on the screen and was not shown again after reload; then the API was called: no key and wrong key gave 401; a body with a short name and an unknown field gave 422 naming both; an 11-digit mobile gave 422; a non-JSON body gave 400; a good body gave 201 and the lead appeared under "Not given to anyone" at the right centre with its campaign; the same delivery again gave 200 and wrote nothing; the same person from another source was added to the same lead; after switching the key off, 401. Security advisor: 0 findings in `crm`.

Test leftovers: one switched-off test login ("ZZ Test Login"), kept to be reused for later tests so that no accounts need deleting; one switched-off practice person (`H1-00000829`); one switched-off key; two processed test deliveries in the inbox.

Not built yet: Meta and Google lead-form webhooks, the website's own forms posting here, consent on the API call, and reading leads through the API. An unknown `speciality_code` is ignored without a message.

## 19 Dec 2026 — Phase 1, slice 1: lead inbox

Built:

- `0019_leads.sql`: sources (19), campaigns, lost reasons (7), scoring rules, assignment rule, leads, touches, calls; permissions "See leads", "Work on leads", "Give a lead to another person"; the lead journey with its eight stages, three kinds of task and their target times.
- `0020_lead_functions.sql`: one intake function for every source; staff actions (add, log call, set callback, close, give to someone); the views `lead_live` and `lead_stage_history`. Two engine functions were extended: a task made for a lead goes to the lead's owner, and an event that names a lead in its payload moves that lead's journey.
- Screens: **Leads** (Mine, Not given to anyone, All open, Closed; search; filters for centre, speciality, source, dates), **Lead board** with wall view, **Add lead**, and the **lead screen** with After a call, Set a callback, Owner, Close this lead, the calls, where they came from and what has happened.
- **My work** now shows tasks given to you by name whichever role you are working in, and a lead task opens the lead instead of offering Done.
- The prototype screens in `src/app/leads` are replaced.

Rules as built:

- A new lead is scored (half the source's quality, plus points for need, payer and being a known person), given to the least loaded call-centre agent at that centre under a cap of 40 open leads, and gets "Call the new enquiry" with 5 minutes.
- A known person with an open lead: the enquiry is added to that lead and the first source is kept. A different name on the same mobile is a new person in the same family, with their own lead.
- The same delivery sent twice (same key) writes nothing the second time.
- First response time is stamped on the first logged call.

How it was tested: 14 checks in the database, rolled back (intake, repeat delivery, repeat enquiry, family member, unknown source, scoring, assignment between two agents, direct edit refused, no answer, callback, spoke, close rules, giving a lead away, an appointment event moving the stage). Then in a browser at phone width with throwaway agents against the live database: bad mobile refused; lead created with score 80 and a 5-minute task; the same person entered again went to the same lead; the task appeared in My work and opened the lead; No answer, callback, Spoke, change owner, board, wall view, close rules and Closed list all behaved as above. Two faults found and fixed: personally owned tasks did not show when working in another role, and a lead task could be marked Done without logging the call. Security advisor: 0 findings in `crm`.

Not built yet in Phase 1: intake from the website, Meta and Google (the API and webhooks), appointments and reminders, WhatsApp inbox, the dialler, the LeadSquared import, and reassigning a lead by itself when it goes late. Shifts and language are not used in assignment yet. The older prototype API routes under `src/app/api` are untouched.

## 18 Dec 2026 — Phase 0, slice 10: board, wall view, labels in three languages, connections

Built:

- `0017_board_labels_connectors.sql`, `0018_audit_skip_webhook_inbox.sql`: `crm.translation`, `crm.webhook_inbox`, `crm.connector_status`, the view `crm.journey_board`; raw webhook bodies are kept out of the audit log.
- **Board** (`/board`): the shared board component, a column per stage and a card per patient, with the filter bar; refreshes every 5 seconds.
- **Wall screen view**: the same board with names shown as initials and no header.
- **Labels**: the header, My work and task words now come from the translation table and follow the language on the staff entry. 16 labels have Gujarati and Hindi text. Settings has a "Screen labels" list.
- **Connections** page in Settings: one tile per outside system. HRMS shows as "Test data only, not connected".

How it was tested (browser at phone width, throwaway App admin set to Gujarati, live database): header and My work show in Gujarati; the board shows a practice patient under New with "1 task waiting, on time"; the wall view hides the name and the header; finishing the task in another tab moved the card to Called on the wall by itself in about 4 seconds; Connections and Screen labels load. Security advisor: 0 findings in `crm`. 12 tests pass.

Needs a person: the Gujarati and Hindi wording was written by the build, not by a native speaker. Each label has a "checked" tick in Settings; all are unticked.

Not built yet: only the header and My work use the translation table; the other screens are still English in the code. No connector writes to the webhook inbox yet.

Test leftovers: one more practice person (`H1-00000827`), switched off.

## 18 Dec 2026 — Phase 0, slice 9: settings, late work on the home screen, practice journey, staff guide

Built (code only, plus practice data; no schema change):

- **Settings**: 18 lists drawn from one description file (`src/lib/admin/lists.ts`): centres, wards, beds, theatres, staff, roles given to staff, consultants, teams, team specialities, specialities, payers, target times, escalation levels, kinds of task, journeys, stages, stage rules and automation rules. Each has a list, Add and a change form. Shown only to those with the matching permission; the database checks again on save.
- **PIN link** on a staff member's page.
- **Late work sent up to you** on the home screen: open escalations for the role in use, closed only with a note.
- **Practice record** tick on Add patient, and **Start: Practice journey** on a practice record.
- `supabase/seed/practice_journey.sql`, loaded into the database: a three-stage practice journey with two tasks and a 5-minute target time.
- `docs/guides/phase-0-foundation.md`: the staff guide, with pictures.

How it was tested (browser at phone width, throwaway App admin, live database): settings index shows four groups and 18 lists; a ward was added, changed and switched off; a repeated short code is refused in plain words; a staff member was added, given a role and a PIN link was made; an unknown list gives "page not found". Then the Phase 0 demo: a practice record was created, the practice journey started, the task appeared in My work, was made late, went red and appeared under "Late work sent up to you", could not be closed without a note, was closed with one, and two Done presses took the journey to its end. The patient's timeline shows every step.

Test leftovers: one more practice person (`H1-00000826`), switched off. The practice journey and its settings stay for training.

Not built yet: checklists and fixed lists such as lost reasons get their settings lists in the phase that creates their tables. Undoing a merge, editing a patient and recording consent have no screen yet. Labels are in English only. The timeline shows stage codes, not stage names.

## 18 Dec 2026 — Phase 0, slice 8: patients, Patient 360, merge, the shared filter bar

Built:

- `0015_person_screens.sql`, `0016_person_search_fix.sql`: search by name, Health1 ID, mobile or its last four digits; possible duplicates of a record; the signed-in person's permissions.
- **Patients** list with search and the shared filter bar (centre, from, to). The filter choice is kept as the user moves between screens.
- **Add patient**: name, mobile, date of birth, gender, city, language. A likely duplicate stops the save and shows the existing record, with "Open this patient" and "This is a different person. Add anyway".
- **Patient 360**: header, timeline in plain words, open tasks, family on the same mobile, consent, events attended, and for those allowed, possible duplicates with "Merge into this record" (reason required).
- The header on every screen now has My work and Patients.
- Opening the list or a record writes a read row to the audit log.

How it was tested (browser at phone width, throwaway account, live database): list loads; search by Health1 ID, full mobile, last four digits and part of a name each find the right record; date filter narrows the list and is still set after leaving and coming back; bad mobile refused with the typed name kept; a new patient opens their 360 with "Record created"; a misspelt repeat on the same mobile shows the warning; "Add anyway" creates it; a different name on the same mobile is added without warning and shows as family; merge removes the duplicate, adds a timeline line, and the merged record points to the one kept. One fault found and fixed: a search with digits was also matched as a name and returned everyone.

Test leftovers: three practice people (`H1-00000823` to `825`, names starting "ZZ") are marked as practice records and switched off; the next real person gets `H1-00000826`.

Not built yet: editing a patient's details, recording consent and undoing a merge have no screen. Consultant, payer and source filters appear when those lists have entries. Timeline words are in English only.

## 17 Dec 2026 — Phase 0, slice 7: sign-in with mobile and PIN, role switcher, My work

Built:

- `0013_staff_sign_in.sql`, `0014_my_profile_role_id.sql`: PIN stored as a hash; five wrong tries lock the account for 15 minutes; one-time links for setting a PIN (48 hours); `crm.my_profile` for the header.
- Screens: `/login` (mobile and 6-digit PIN), `/set-pin` (opens from the one-time link), and the home screen "My work", which lists the open tasks for the role and centre in use, oldest first, with a Done button.
- Header on every staff screen: name, "Working as" role and centre switcher (shown when a person has more than one role), Sign out.
- A screen left unused for 30 minutes signs out and asks for the PIN again (`SESSION_IDLE_MINUTES`).
- Every sign-in writes an audit row; opening the work list writes a read row for each patient shown.
- The first App admin (the owner) is on the staff list with a one-time PIN link.

How it was tested: with a throwaway test account, through the live API and login service, called from the database: weak PIN refused, bad link refused, wrong PIN refused, correct PIN opened a real session, and that session saw only its own centre. The test account was then removed. Typecheck, lint, build and 11 tests pass.

Then walked in a browser at phone width, with a second throwaway account against the live database: not signed in goes to sign-in; incomplete link, weak PIN and two different PINs are each refused with a plain message; PIN set; wrong PIN and bad mobile refused; sign-in opens "My work" with the open task; switching role changes the list; Done clears the task; 31 minutes unused signs out; Sign out works. Two phone layout faults found and fixed (role chooser ran off the edge, task name was cut short). Test accounts, tasks and settings were removed; three test events (`task.created` x2, `task.completed` x1) stay in the event log because it cannot be edited.

Not tested: the Vercel preview itself. The browser walk used the app running in the build session.

Not built yet: signing out is not written to the audit log. Staff are added by hand; the HRMS sync does not write staff yet. Labels are in English only.

## 17 Dec 2026 — `crm` schema exposed through the API

Done, on the owner's word: `0012_expose_crm_schema.sql` sets the API's schema list to `public, graphql_public, crm`.

How it was checked, by calling the live API from the database: the list now reads `public, graphql_public, crm`; a website table in `public` still answers (200); a call to `crm` without signing in is refused ("permission denied for schema crm"), as it should be.

Note: the list is now a database setting. The "Exposed schemas" box in the Supabase dashboard no longer decides it.

## 17 Dec 2026 — Phase 0, slice 6: display helpers, connector shape, HRMS stub

Built (code only; no database change):

- `src/lib/format.ts`: amounts in Indian format from paise (₹3,45,000; ₹3.9 L), India time from UTC, one stored form for mobile numbers (same rules as the database), masked mobile, plain-word clocks.
- `src/connectors/types.ts`: the one shape every connector follows (`handleInbound`, `send`, `healthCheck`).
- `src/connectors/hrms`: HRMS staff sync as a stub with four made-up test staff.
- `tests/` with Vitest (a free development tool, added to `package.json`); `npm test` runs 11 tests.

How to test: `npm test`. Typecheck, lint and build pass.

Stubbed: the HRMS connector returns test data only and says so in its health check. It does not write staff to the database yet; that comes with sign-in.

## 17 Dec 2026 — old RoboLapCon tables dropped

Done, on the owner's word:

- `0010_drop_robolapcon_public.sql`: checks the counts once more, then drops the 23 old tables, 2 views, their functions and 14 types from `public`, and the copy function. No CASCADE.
- `0011_drop_get_event_by_slug.sql`: one leftover function.

How it was checked: `public` has 29 tables left, none named `rlc_*` or `event*`; website, prototype and `h1t_*` tables untouched; `public.audit_log` still has 4,304 rows; `crm` still has 822 people, 822 registrations, 1,512 messages, 1,208 check-ins. Security advisor: 0 findings in `crm`; `public` down from 120 to 29.

Cannot be undone from the repository. Polls, poll answers and audience questions are gone, as decided.

## 17 Dec 2026 — RoboLapCon 2026 copied into the Events tables

Done: `crm_private.copy_robolapcon()` was run once on the owner's word. No file or schema change.

How it was checked: each new table was counted against its old table; all 13 match (`docs/AUDIT.md` section 4.3). 822 people hold `H1-00000001` to `H1-00000822`; 819 have a mobile, 545 an email; 4 registrations are marked "needs review"; 1,644 events written.

Not done: the old `rlc_*` and `events` tables are untouched. The Health1 ID format is now fixed, since real IDs exist.

## 17 Dec 2026 — Phase 0, slice 5: Events tables and the RoboLapCon copy

Built (database only, schema `crm`; nothing in `public` changed):

- `0009_programme.sql`: sixteen `programme_*` tables with row-level security, the "Run events" permission, and `crm_private.copy_robolapcon()`.

How it was tested: the copy was run in a transaction and rolled back. Every table matched its old count (see `docs/AUDIT.md` section 4.3); 822 delegates gave 822 people; 4 delegates are marked for review. Security advisor: 0 findings in `crm` and `crm_private`.

Not done yet:

- The real copy has not been run. `crm.person` and `crm.programme` are still empty.
- No Events screens; those are Phase 5.
- The old RoboLapCon tables are untouched and stay until the owner confirms.

## 17 Dec 2026 — Phase 0, slice 4: journeys, tasks, target times, escalation

Built (database only, schema `crm`; nothing in `public` changed):

- `0008_engine.sql`: settings tables `journey_definition`, `stage`, `stage_rule`, `automation_rule`, `task_type`, `sla_policy`, `sla_escalation_level`; running tables `journey_instance`, `task`, `escalation`, `notification`; the view `task_live` with a colour per task.
- The engine: a trigger on the event log starts journeys, moves stages, makes and closes tasks and queues messages. A check every minute turns tasks amber and red and moves late ones up the chain.
- Staff actions: `crm.raise_event`, `crm.task_complete`, `crm.task_assign`, `crm.escalation_close`, `crm.journey_override_stage`.

How it was tested (a practice journey New, Called, Done, run as a front-desk user, then rolled back):

- Starting the journey made the task "Call the patient", green, 5 minutes on the clock.
- At 60% of the time the task turned amber; past the time it turned red, went to the front desk at once and to the unit head 10 minutes later, with a notice queued for each.
- Closing an escalation without a note is refused; the front desk cannot close the unit head's escalation.
- Finishing the call moved the stage to Called and made the next task; the late task is marked "not in time".
- The visit event ended the journey, cancelled the open task and queued a notice.
- Refused: editing a task row directly, raising an engine event by hand, moving a stage by hand without the permission.
- Security advisor: 0 findings in `crm` and `crm_private`. The minute check ran on its own and succeeded.

Not built yet:

- No screens. Queued notices are not sent anywhere yet; the "app" ones will show on screen, WhatsApp and SMS wait for their connectors.
- No journeys, task types or target times are stored; the real ones come with Phase 1 and the admin screens.
- Working hours are not applied to target times.

## 17 Dec 2026 — Phase 0, slices 2 and 3: event log, audit log, person record

Built (database only, schema `crm`; nothing in `public` changed):

- `0004_event_and_audit.sql`: `crm.event`, append-only, one partition a month, with a single writer function that ignores a repeated key; `crm.audit_log`, filled by a trigger on every `crm` table, plus `crm.log_read` for screens to record a view.
- `0005_person.sql`: household, person, contacts, identifiers, consent and merge log; Health1 ID; duplicate check (`crm.person_find_matches`); `crm.person_create`, `crm.consent_record`, `crm.person_merge`, `crm.person_unmerge`.
- `0006_person_fixes.sql`: two faults found in testing (staff could not draw the next Health1 ID; App admin could not save a mobile number).
- `0007_event_key_policy.sql`: closes the one security advisor note.

How it was tested (as a signed-in staff member in the database, then rolled back):

- New person gets `H1-00000001`, mobile shown as `XXXXXX2345`, event `person.created` written.
- Same name and mobile again: stopped, existing record shown with score 80.
- Different name on the same mobile: created, both people put in one household.
- Merge moves consent and retires the duplicate; undo restores the person, the mobile and the consent.
- Changing or deleting an event is refused. Sending the same event key twice gives one event.
- A wrong mobile number is refused.
- Every insert and update left an audit row.
- A billing user sees people but no mobile numbers, and is refused when adding or merging.
- Security advisor: 0 findings in `crm` and `crm_private`.

Not built yet:

- No screen yet; still waiting for `crm` to be added to the exposed schemas.
- Journey, task, target-time and notification tables come next.
- Monthly event partitions exist to Dec 2027; the job that adds later months is not written.

## 17 Dec 2026 — Phase 0, slice 1: `crm` schema and master lists

Built:

- `0001_remove_medhackathon.sql` applied: the three MedHackathon tables and three functions are gone.
- `0002_crm_schema_and_masters.sql`: schemas `crm` and `crm_private`; 15 master tables (centre, staff, speciality, team, team_speciality, ward, bed, theatre, role, permission, role_permission, staff_role, consultant, consultant_centre, payer); three access helpers; 45 row-level security policies.
- `0003_seed_masters.sql`: 6 centres, teams Alpha and Bravo at Shilaj, 30 specialities, 20 roles, 12 permissions, 79 role-permission links, 2 payers.

How it was tested (in the database, then rolled back):

- A front-desk user at Shilaj sees 1 centre, 2 teams, 30 specialities and only their own staff row, and is refused when adding a ward.
- A login with no staff record sees 0 rows.
- An app admin sees all 6 centres, can add a ward, and is refused when deleting one.
- Security advisor: 0 findings in `crm` and `crm_private`.

Not built yet:

- No screen reads `crm` yet. The `crm` schema must first be added under Supabase, Settings, API, Exposed schemas.
- Wards, beds, theatres, consultants and staff are empty. Alpha and Bravo have no specialities assigned.
- Sign-in is still the prototype's email login.

## 17 Dec 2026 — first session: audit and contracts

Built:

- `docs/AUDIT.md`: what the prototype holds, what is reused and replaced, every `public` table by owner with exact row counts, and the RoboLapCon before-and-after table (the "after" column is filled when the copy runs).
- `docs/EVENTS.md`: the v1 event list with envelope and payloads.
- `docs/API.md`: the v1 endpoints, inbound and outbound webhooks.
- `docs/DECISIONS.md`: choices made so far.

How to check: read the three documents against BUILD_PLAN sections 3, 13 and 22. `npm run typecheck`, `npm run lint` and `npm run build` pass; no code changed.

Not done in that step: no database change. The `prototype-v0` tag is not on GitHub yet.
