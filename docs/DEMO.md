# Health1 Connect: demo guide

The demo data stands in **Health1 Shilaj**: made-up patients, wards, theatres and doctors, whose names end in "(demo)". Everything went through the app's own
steps, so histories, limits and numbers are real. The other five hospitals are empty until they are set up.

For one patient from the advertisement to the follow-up call, use [`DEMO-JOURNEY.md`](DEMO-JOURNEY.md). This page is the tour of the screens.

## Demo logins (the PIN is given separately and never written here)

| Mobile | Who | What to show |
| --- | --- | --- |
| 90000 00094 | Demo CMD | Command centre, Where we lose patients, Cockpit, Reports, a patient's record |
| 90000 00093 | Demo Unit Head | Command centre, Daily huddle, Grievance register, Settings → Is the hospital ready? |
| 90000 00095 | Demo Call Centre | My work, an enquiry with its script, booking, A patient is calling |
| 90000 00091 | Demo Front Desk | Check in, the OPD queue, planning tests and visits before the patient leaves |
| 90000 00092 | Dr Arjun Mehta (demo) | My day on a phone: only the doctor's own patients |
| 90000 00096 | Demo Admission Desk | Coming in, beds, the call of the day before |
| 90000 00090 | Demo All Desks | Every other desk: the round button top right → **Working as** |

## A tour in 15 minutes

1. **Command centre, as the unit head (3 min).** The line shows how many patients stand at each stop, how many are late, and between which stops patients are
   lost. Tap any number: it opens the patients behind it. **Work by desk** shows which desk is behind. **AI watch** says what needs somebody now.
2. **Not followed up (2 min).** Everybody whose next step is late or who has no person. This is the list that must be empty in the evening.
3. **Where we lose patients (2 min).** From enquiry to recovery: how many went on, how many are open, how many were lost, and why. Tap a number for the names.
4. **AI desk (2 min).** Steps the app has prepared, for example a message to somebody who did not come. A person reads and sends each one. Today this works by
   fixed rules on our own data; free questions and wording need the key of the language model.
5. **A desk, as the call centre (3 min).** One list, most urgent first. **Start with the first**, and after each save the next patient opens by itself.
6. **A patient's record (2 min).** Meena Desai or Hansa Patel: the journey as one line, what is open, tests, papers, family.
7. **The doctor's phone (1 min).** My day as Dr Mehta.

Good to know: the demo data was made on 22 Dec 2026. Nobody works on it, so more and more of it is late. That shows how the app points at late work, but the
numbers are not those of a hospital at work.

## Practice data at the size of the network

`supabase/seed/demo/05_*.sql` to `10_*.sql` hold about 8,000 made-up patients, 280 beds, 57 doctors and 130 colleagues without a sign-in for all six hospitals,
with a day that plays by the clock. It is made for test copies (`docs/LOCAL_TEST_COPY.md`) and is loaded into the live database only when the owner says so.

## Removing the demo data

Only when the owner asks for it. Run `supabase/seed/demo/99_remove.sql` as it stands first: it tries everything, says what would go, and takes it all back. It names
every patient somebody entered by hand with a demo login; show the owner that list. Then change `v_try` to false and run it again. Everything a demo login made and
everything about a demo patient is put away (nothing is erased for good), the beds are free, the daily counts are corrected, and the demo logins no longer work.
The owner's own login has to be ready before.

## Making it again

`01_people_and_places.sql` (once), `02_journeys.sql` (patients), `03_story.sql` (Meena, Kiran, the campaign and its page) and `04_history.sql` (90 days). Part 2
needs the helper `crm_private.demo_patient`, defined at the top of the same file; only the database owner can run it.
