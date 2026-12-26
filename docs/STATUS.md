# Health1 Connect: what is finished, what is not, and what could be added

Written 26 Dec 2026 for Dr Keyur Patel. Plain list; the detail of each piece is in `docs/CHANGELOG.md`, one page for each desk in `docs/guides/desks.md`.

## 1. Working now

One patient line for six hospitals, from the first click to the calls after going home. Every step has one desk, a time limit and a next step.

- **Command centre** for the network and for each hospital: where every patient stands, who is late, who is most likely to be lost, beds of the next 7 days, morning brief.
- **Work lists** for every desk with a panel in which the step is done, and boards for OPD, beds and theatre.
- **Enquiries and calls**: a patient is calling, every kind of call with what to say filled in, booking by week, confirm calls, missed calls, WhatsApp desk, call log, scores.
- **OPD**: check-in desk, tokens, queue, the doctor's day, advice with several parts; a patient who is called and not there stays in view, and one who leaves unseen gets a call the same day.
- **Screens on the wall**: waiting room, beds, in-patients, command centre and events on any TV, connected with a number, without a sign-in and without names.
- **Tests**: from advised to patient told, also those done elsewhere; critical results.
- **Surgery and insurance**: cost, decision, date, papers, theatre, bed and insurer on one page; requests to insurers with their answers.
- **In the hospital**: arrivals, emergencies on their way, bed board, stays, rounds without a network, theatre with a clock, handover, family messages, visitor passes, complaints.
- **Going home and after**: steps of every desk, follow-up calls and visits, feedback and unhappy patients, home care, outcome questions, recalls.
- **Around it**: day-care, health checks, second opinions, video visits, loyalty cards, health camps, documents, leaflets, grievance register (NABH), referring doctors and companies, campaigns and landing pages, events, new doctor launches.
- **Numbers**: where we lose patients, daily huddle, cockpit, reports with Excel download, scoreboard, the next two weeks, what patients complain about.
- **AI layers**: risk of losing a patient with its reasons; prepared messages, calls, beds and days that a person approves; questions in plain words; warnings when something is unusual; which referring doctor to visit next; regular patients who stay away; complaints read for their topic; texts of advertisements checked for forbidden words. These work by visible rules and your own data. The language model is built in, with a budget for each month, but switched off until its key is set.
- **Rights**: a doctor sees the own patients, amounts only for roles that may see money, everything else by hospital. Every look at a patient is written down, and unit heads, the CMD and the app admin can read who looked at what.

## 2. Built but waiting on something outside the app

| Piece | Waiting for |
| --- | --- |
| Sending WhatsApp messages by itself | A WhatsApp Business provider and the numbers per hospital. Until then a person sends the prepared message from their own WhatsApp |
| Calls coming in by themselves, call-tracking numbers | DialShree API documents and a sample export |
| Transcripts and automatic call scores | Choice of a speech-to-text engine and its cost |
| Ad spend, conversions, Google reviews by themselves | Access to Meta, Google Ads and Google Business Profile |
| Income on any screen, interim bills | Bills: a daily upload by billing, later the HMIS |
| **Patients opening a document file from their link** | `SUPABASE_SERVICE_ROLE_KEY` in Vercel (Production and Preview) |
| **Long questions in plain words, better wording** | `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` in Vercel |
| The number patients should call, Google review links | One entry for each hospital in Settings, Centres and Review links. Settings, "Is the hospital ready?" shows what each hospital still needs |
| Real use | Real wards, beds, theatres, doctors, prices and staff of each hospital |
| Gujarati and Hindi | A native speaker |
| Words that point to a speciality or an emergency (now also in Gujarati and Hindi letters), forbidden words of advertisements, calls to heart, cancer, bone, diabetes and skin patients who stay away (written, switched off), call scripts, leaflets, outcome questions | The Medical Director |

## 3. Not built yet (no outside wait)

- A separate test database in the cloud. Testing runs on a copy on the build machine.
- A waiting list for a bed when a hospital is full.
- Call scripts in Gujarati and Hindi; the articles are in English.
- Screening at a camp without a network.
- Managers' and office screens in Gujarati and Hindi.
- A forecast further ahead than two weeks: it needs a year of real numbers.
- Topics and coaching of calls: wait for the telephone link and a speech-to-text engine.

## 3a. Last checks before this version is finished (26 Dec 2026)

| What | Stage |
| --- | --- |
| Screens of every role opened, saves done in the browser | Done on a computer and on a phone |
| Security review | Done, everything found is closed |
| A hospital without any patient yet | Done: every screen opened as every desk, two faults found and fixed |
| Keyboard only, 200 % zoom, screen reader names on the newest pages | Done |
| Script for a demonstration (`docs/DEMO.md`, `docs/DEMO-JOURNEY.md`) | Done: written from one patient walked through all desks with the demo logins |
| Practice data at network size | Built and tested on the copy; loading it needs the owner's word |

## 4. From the plan, not started

- **Connections**: ClaimOne, HRMS staff list (a stand-in today), pharmacy, lab, X-ray pictures, MedPay, the patient app, the HMIS. How the HMIS is built on this app is in `docs/HMIS_SKELETON.md`.
- **Social media calendar and inbox.**
- **Two versions of a landing page against each other**, pictures on landing pages.
- **An assistant for patients** on WhatsApp and the website.

## 5. Ideas beyond the plan

- Medico-legal papers (police informed, MLC number) as part of an emergency admission.
- One chart across all six hospitals: today a stay is read only where the staff member works.
- Ambulance log, duty roster of the wards, vaccination reminders, a monthly note to referring doctors.

## 6. Decisions only you can make

- What to do with pull request 9 of the other session. Its ideas are in this version now (table in `docs/DECISIONS.md`); merging it would bring the April prototype back.
- Whether the practice data at network size (about 8,000 made-up patients in six hospitals) may be loaded into the live database for demonstrations, and whether the demo CMD login may see all six hospitals.
- WhatsApp provider, DialShree, speech-to-text engine, access to Meta and Google.
- Longer PINs, a second step, or a PIN that works only on approved devices, for people who see all hospitals.
- In Supabase: switch off sign-up by e-mail, switch on the protection against known passwords.
- Deleting old files that nothing uses any more (list in `docs/HANDOVER.md`), and two practice recordings in the store.
- Making the repository private, and the tag `prototype-v0` on commit `e094916`.
