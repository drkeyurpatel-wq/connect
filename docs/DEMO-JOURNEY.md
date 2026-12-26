# One patient through the whole hospital: demo script

From the Instagram advertisement to the follow-up call at home, on the real screens. Walked step by step on 26 Dec 2026 with the demo logins below, on a copy
of the live database. Every label is written as the screen shows it.

**Time:** the finished story takes 3 minutes, the live walk about 25. For a short demo do Part 1 and steps 1 to 8 of Part 2.

## Before you start

- Everything happens at **Health1 Shilaj**. The PIN of the demo logins is not written here; the owner has it.
- Use two windows: a normal one and a private one (or a laptop and a phone), so that two desks are signed in side by side.
- **Demo All Desks** can work as any desk: the round button with the initials, top right → **Working as** → pick the desk.
- A list looks for news by itself about once a minute. The round arrow above the list loads it at once.

| Login | Who | Used for |
| --- | --- | --- |
| 90000 00094 | Demo CMD | Part 1, and the result at the end |
| 90000 00095 | Demo Call Centre | Step 2 |
| 90000 00091 | Demo Front Desk | Steps 3, 5 and 7 |
| 90000 00092 | Dr Arjun Mehta (demo) | Steps 4, 6, 8 and 18 |
| 90000 00096 | Demo Admission Desk | Steps 14 and 15 |
| 90000 00090 | Demo All Desks | Every other desk |
| 90000 00093 | Demo Unit Head | The command centre |

## Part 1. A finished story: Meena Desai (3 minutes)

As the CMD: type **Meena Desai** in the search box at the top and open the record.

- The line at the top is the whole journey: Enquiry, Appointment, OPD, Surgery plan, Insurance, In bed, Theatre, Going home, Recovery, each with its day and
  the days between them. **Tap a stop to see what happened there.**
- On the left: how Meena found us, the doctor, the insurer, the risk of losing the patient.
- **Summary** (blue) says in three lines where Meena stands. Blue is always the AI layer.
- **Full history** is there for whoever wants every step. Nobody has to read it.

## Part 2. Live: a new patient

Kiran Shah has asked through the advertisement and nobody has called yet. Or start with step 1 and use your own made-up patient; every later step is the same.

| # | Sign in as | What you do | What it shows |
| --- | --- | --- | --- |
| 1 | Your own phone, no sign-in | Open the landing page `/p/knee-care-demo` (see "The landing page" below). Type a made-up name and a number that starts with 90000 00, tap a day, tick the box, **Ask Health1 to call me**. | The patient leaves a name, not an account. |
| 2 | Call Centre | **My work**: the new enquiry is there within a minute. **Start with the first** → **Book an appointment**. The doctor of the speciality and the day the patient asked for are picked already → tap a time → **Save, next patient**. | The limit for the first call is 5 minutes. Late ones turn red here and on the command centre. |
| 3 | Front Desk | **Check in** → type the name → tap the patient. Fill in what is missing (**Age**, **Woman**). For somebody booked for another day: **Comes today instead** → **Check in, give token**. | One record for life: the app finds the patient again and asks only for what is missing. |
| 4 | Dr Mehta | **My day** → **Call in**. Under **What did you advise?** tick **Tests** and type `X-ray knee, standing`; tick **Come back** → **In 3 days** → **Save the advice**. | The advice is one form. Each part goes to its own desk. |
| 5 | Front Desk | **My work** → **Start with the first** → **Plan tests and visits** → **Do it now** → **Book a time now** → day and time → **Save** → **Patient can go**. | **Nobody leaves the OPD with an advised test and no plan.** This is where most tests are lost today. |
| 6 | All Desks as **Diagnostics desk**, then Dr Mehta | Diagnostics: the patient → **Scan done** → **Report ready**. Doctor: the report opens on **My day** by itself → **Come back to me** → **Save**. | A finished report asks the doctor for the next step. It cannot lie unseen. |
| 7 | Front Desk | **Check in** → the patient → **Comes today instead** → **Check in, give token**. | |
| 8 | Dr Mehta | **Call in** (it says what the patient comes for: the report) → tick **Operation or admission** → name of the operation and the side: `Total knee replacement, left` → **Save the advice**. | |
| 9 | All Desks as **Counsellor** | A green strip says the patient **is in the hospital now**: tap it → **Write the cost** → who pays: **Insurance** → room → tap the package price → **Save the cost** → **The family agrees** → **Gave a date** → **Tomorrow** → **Save**. | The counsellor hears of the operation while the family is still in the building. The page shows 22 papers and which desk has each. |
| 10 | All Desks as **Cashless / PMJAY desk** | **My work** → the patient → **Pick the insurer** → insurer and TPA → **Start the request**. Open it again: **It is sent**. Again: **What did the insurer answer?** → **Approved** → amount → **Save**. | The desk is asked to send within an hour and to chase the insurer after some hours. |
| 11 | All Desks as **Counsellor** | **My work** → **Insurance decided: tell the patient** → **Told, the date stays**. | The answer of the insurer goes back to the family, by task and not by memory. |
| 12 | All Desks as **OT / cath lab coordinator** | **My work** → the patient → **Book the theatre** → a free time → implant **It is here**, anaesthetist → **Book Theatre 1, …**. | |
| 13 | All Desks, desk by desk | As counsellor, patient coordinator, room coordinator and OT coordinator, and as Dr Mehta: open the patient in **My work** and press **Done** for the papers of that desk. The room coordinator keeps a bed. | Each desk sees only its own papers. The surgery page shows who is holding it up. |
| 14 | Admission Desk | **Call the day before admission** → **Ready, coming tomorrow**. It comes on the list between 8:40 am and 8:10 pm, at ten past the hour. | All 22 papers are done before the patient travels. |
| 15 | Admission Desk | **Coming in** → the patient → **The patient is here already** → **Admit to …** (the bed that was kept). | |
| 16 | All Desks as **Nursing in-charge** | **My work** → the patient → **Received in the ward**. | The ward takes over by name. Until then the patient is not in anybody's hands, and the list says so. |
| 17 | All Desks as **OT / cath lab coordinator** | **Theatre** → the patient. To operate on the same day in the demo: **Time, team and implant** → **Another time or theatre** → **Today** and a time (in the evening tick **Emergency: at any hour…**) → **Move to …**. Then one button after the other: **Send for patient**, **Patient in theatre**, **Anaesthesia started**, **Procedure started**, **Procedure over**, **Patient out of theatre, to: Ward**. | Family, ward and command centre read the same clock. |
| 18 | Dr Mehta | **My day** → **In bed** → the patient → **Write the plan** → text, day to go home **Tomorrow** → **Save the plan** → **Fit to go home**. | |
| 19 | All Desks as **Nursing in-charge** | **Going home** → the patient → **Done** on each step → **Patient has left**. The bill waits for the ward's returns, the gate pass for the payment. | Every step has a desk and a limit in minutes. The bed goes to cleaning by itself. |
| 20 | All Desks as **Follow-up desk** | **Recovery** → the patient → **Open** → **What did the patient say?** → **All fine** → **Save**. | Calls on day 1, 3 and 30 and the check-up visit were planned at the moment the patient left. **Has a problem** tells the doctor and the desk at once. |

**The end:** as the CMD open the patient again. All ten stops are green, and the record says which advertisement brought the patient. As the unit head open the
**Command centre**: the same patient has moved through every number on the line.

## The landing page

The demo page is a draft until somebody puts it live: All Desks as **Marketing head** → **Campaigns** → **Landing pages** → **Knee pain? Walk again with
Health1 (demo)** → **Put it live**. **Code, link and numbers** shows the QR code to scan with your phone. **Take it down** after the demo, as anybody with the
link can open it.

## If something is different

- **An empty list:** look at the tabs above it; work for another day stands under **Later**.
- **"This step is finished":** somebody else (or you, as another desk) did it already. Close the panel.
- **The same patient again:** a patient can be walked only once. For the next demo use step 1 with a new name.
- **WhatsApp:** messages to the patient and the family are written and ready, and are sent by hand until a provider is connected.
