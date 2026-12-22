# Health1 Connect: demo guide

Demo data lives in **Health1 Shilaj**. It was made on 22 Dec 2026 through the app's own steps, so histories, tasks, clocks and
dashboards are real. Every demo row was created by the staff record "Health1 Demo Data", and doctors' names end in "(demo)".
Patients are made-up names with mobiles 90000 00201 to 90000 00230.

## Before the demo

1. In Vercel, the Preview environment needs `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`, then a redeploy. Without them the preview shows nothing.
2. Open the preview website on a phone and on a laptop.
3. The data is dated the day it was made. A day or two later, waiting times and late tasks grow; ask for a fresh set the day before the demo.

## Demo logins (PIN given separately, never written in the repository)

| Mobile | Who | What to show |
| --- | --- | --- |
| 90000 00091 | Demo Front Desk | OPD queue with loyalty priority badges, bed board, issuing a loyalty card, recording a grievance |
| 90000 00092 | Dr Arjun Mehta (demo) | "My day" on a phone: his OPD, in-patients, today's knee replacement; he sees only his own patients |
| 90000 00093 | Demo Unit Head | Today's numbers, cockpit, daily huddle, grievance register, insurance desk |
| 90000 00094 | Demo CMD | The same at group level, reports with Excel download, package prices |

## A 25-minute walk

1. **Unit head, home screen (2 min):** today along the journey: 30 enquiries, 20 seen in OPD, 7 in beds, 2 being discharged. Tap any number to see the patients behind it.
2. **Enquiry to appointment (3 min):** Leads → Daxa Makwana (Meta form, knee pain): score, first call done, book with Dr Mehta.
3. **OPD (3 min):** OPD → Rekha Soni is first in the queue with a Care Plus priority badge although others arrived earlier. Call her in, record the outcome.
4. **Admission decision (3 min):** Admissions → Pravin Barot (bilateral knees, ₹5.2 L estimate shared, family deciding). The pre-admission checklist works offline.
5. **In hospital (4 min):** Beds → 7 occupied. Ramesh Trivedi (PR-01): knee replacement in Theatre 1 today, X-ray ordered, pre-authorisation with Medi Assist waiting to be sent. Vijay Rathod's low food score at the bedside round opened a complaint and a grievance by itself.
6. **Going home (3 min):** Discharge → Hansa Patel and Geeta Chauhan with step clocks. Kokila, Dinesh and Jyoti went home: their follow-up calls are already planned.
7. **Doctor's phone (2 min):** sign in as Dr Mehta on a phone: "My day".
8. **Quality and loyalty (3 min):** Grievance register (4 open, one major acknowledged, monthly numbers, Excel download). Loyalty cards: three families, one on each tier.
9. **Video consult and second opinion (3 min):** Appointments → Paresh's teleconsult today: paste a Meet link and show the patient's page. Second opinions: one is with Dr Mehta, one is ready to tell the patient.
10. **Day-care (2 min):** Day-care → chair 1 has a chemotherapy course (session 1 of 6) in the chair now; tap Arrived for the iron infusion; tomorrow's transfusion has a confirm call in the front desk's My work.
11. **Health camp (2 min):** Health camps → Bopal society health camp (demo): screen a person on a phone; a high reading becomes an enquiry for the call centre.
12. **Patient's side (2 min):** from a loyalty card, "Make the patient's card link" and open it on a phone: the family's card with QR, benefits and points.

## Removing the demo data

Run `supabase/seed/demo/99_remove.sql`. It soft-deletes every row the demo record created, frees its beds and switches off the
demo logins. Nothing else is touched, and nothing is physically removed.

## Making it again

`supabase/seed/demo/01_people_and_places.sql` (once) and `02_journeys.sql` (patients). Part 2 needs the helper
`crm_private.demo_patient`, defined at the top of the same file; only the database owner can run it.
