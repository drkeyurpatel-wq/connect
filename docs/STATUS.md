# Health1 Connect: what is finished, what is not, and what could be added

Written 21 Dec 2026 for Dr Keyur Patel. Plain list; the detail of each piece is in `docs/CHANGELOG.md`.

## 1. Working now

Every stage of the patient's journey has its screens, from first enquiry to the year after discharge:

- **Enquiries:** lead inbox with scoring and assignment, website and Meta/Google lead intake, public enquiry form, landing pages in three languages, campaigns with QR and short links, LeadSquared import.
- **Call centre:** call-log upload and matching, missed-call tasks, recordings (every play logged), call scorecards, agent cards.
- **Appointments and OPD:** booking, check-in, token, queue, waiting-room screen, visit outcome.
- **Admission:** admission case, estimates with versions, discount approval, pre-admission checklist, arrivals, admission, ward handover.
- **In hospital:** bed board and 7-day forecast, in-patient board, daily plan, flags, theatre board with case clock, lab and radiology queue, bedside requests by QR, bedside rounds (work offline), complaints (now with their own list), insurance approvals for the cashless desk (new), cross-consults, shift handover.
- **Going home and after:** discharge board with step clocks, follow-up plans, day-1 list, feedback surveys, service recovery, review links, recall rules, re-admission alert, outcome questions at 90, 180 and 365 days.
- **Numbers:** home screen with today's numbers along the journey (new), a doctor's "My day" on the phone (new), a daily huddle screen with actions (new), centre cockpit, consultant grid, "My numbers" for a doctor, 11 reports with Excel download, morning list.
- **Package prices** (new): procedure prices by centre, room and payer, loaded from a sheet; no real prices loaded yet.
- **Grievance register** (new): every complaint by any channel with NABH clocks, root cause and actions, review, monthly numbers and Excel download.
- **Loyalty cards** (new): Care, Care Plus and Care Premier for families, with discounts, free visits, points, OPD priority, renewals and the family's own card link.
- **Patient documents** (new): reports, summaries and bills on the patient's record, shared with the patient on a 30-day link with a QR code.
- **Network:** referring doctors with visits and referred patients, the doctor's own link to send patients and see their status (new), corporate accounts and contracts.
- **Events:** RoboLapCon 2026 (822 delegates) and new events, registration page, QR check-in, badges, certificates, wall screen.
- **Across the app:** mobile number + PIN sign-in, roles and centre switch, Gujarati and Hindi labels, installable on a phone, bedside rounds and pre-admission checklists work with no network, audit log on patient data, money hidden from roles without the right (event log closed today).

## 2. Built but waiting on something outside the app

| Piece | Waiting for |
| --- | --- |
| WhatsApp messages (reminders, family updates, morning brief, 8 pm doctor summary, sending badges and certificates, sending the doctor's link) | A WhatsApp Business provider and the numbers per centre |
| Telephony sync and call-tracking numbers | DialShree API documents and a sample call-log export |
| Call transcripts, summaries and automatic call scores | Choice of speech-to-text engine and its cost |
| Ad spend sync, offline conversions, Google reviews sync | Meta, Google Ads and Google Business Profile access |
| Revenue on any dashboard, interim bills, room upgrades, estimate PDF | Tariff master and bill figures (until the HMIS is live, a daily upload by billing) |
| Real use at Shilaj | Real wards, beds, theatres, doctors and prices; today only test rows exist (insurers, TPAs and schemes are now loaded) |
| Gujarati and Hindi wording | A native speaker's check |
| Outcome questions | The Medical Director's sign-off on the questions |
| Team pages for Alpha and Bravo | Their specialities (left empty by your choice) |
| **The preview website reading any data** (sign-in, public links, every screen) | In Vercel → Settings → Environment Variables, tick **Preview** for `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`, then redeploy. Checked 21 Dec 2026: the preview's log says "supabaseUrl is required". |
| Online payment for events | A payment gateway (a paid service needs your approval) |

## 3. Not built yet (no outside wait)

- Outcome-score report by doctor; patients answering outcome questions on their own phone.
- Changing a questionnaire's days and the certificate signature names on screen.
- A task when a corporate contract is about to end.
- Camp screening capture (the camp list exists; screening results are not recorded).
- Separate development and staging databases (there is one live database today).
- Moving the screens into the `(staff)` and `(public)` folders the brief names (no change for users).

## 4. From the plan, not started

These are in `docs/BUILD_PLAN.md` but have no screens yet:

- **Phase 7 connectors:** ClaimOne (cashless approvals), HRMS staff sync (a stub today), pharmacy, Lab1, PACS, MedPay, h1cares, the patient app, and the HMIS itself.
- **Billing and pharmacy queues** beyond the discharge steps they already tick.
- **Social media calendar and social inbox.**
- **A/B landing pages** and pictures on landing pages.
- **AI features** (call intelligence, reply drafts, conversion risk, no-show prediction, length-of-stay prediction, "ask the data", WhatsApp and website assistant).
- **Additions from section 18:** day-care pathway (chemo and infusions with chair booking), teleconsult and second opinion, family updates, patient education library, new consultant launch kit, knowledge base and call scripts, staff scoreboard, health-check and membership plans, visitor and attendant passes, home-care handover.

## 5. Ideas beyond the plan

Each is optional; none needs an outside service unless marked.

- **Ambulance and transfer-in log:** calls received, vehicle sent, arrival time, source hospital.
- **Birthday and anniversary greetings, vaccination and screening reminders** from the recall engine (WhatsApp provider).
- **Referrer newsletter:** monthly note to referring doctors with their patients' outcomes, where patients agreed (WhatsApp or email).
- **Staff duty roster per ward** so the right nurse in charge gets tasks by shift.

## 6. Decisions only you can make

- WhatsApp provider and numbers; DialShree API; speech-to-text engine and cost.
- Access to Meta, Google Ads and Google Business Profile.
- Call-centre working hours (for target times).
- Longer PINs or a second step for group roles.
- In Supabase Auth: confirm email sign-up is off and switch on leaked-password protection.
- Tag the prototype (`prototype-v0` on commit `e094916`) and make the repository private.
- When to merge to `main` after you have walked the preview.
