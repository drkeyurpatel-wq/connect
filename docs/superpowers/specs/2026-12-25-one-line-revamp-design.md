# Health1 Connect revamp: one line for every patient

Date: 25 Dec 2026. Asked for by the owner: "Completely revamp the app into a usable model. Primary goal is to track every patient's journey in the hospital, reduce leakages in terms of ordered tests, surgical patients not being followed up due to miscommunication between departments, and interconnecting all departments that involve the patient journey. Eventually this app becomes the skeleton over which the HMIS is then built. Focus on the UI, UX as staff with different levels of training and expertise will use this."

The owner's standing instruction is to keep building on sensible defaults and report afterwards, so this design was not sent for sign-off first. It goes into a draft pull request. The live site does not change until he asks for the merge.

## The idea

Hospitals paint a line on the floor so a patient can find the next department. The app does the same.

- **Every patient is on one line** with nine stops: Enquiry, Appointment, OPD, Tests, Surgery plan, In bed, Theatre, Going home, Follow-up.
- **Every open thing has one next step, one desk that holds it, and a time.** A test advised, a surgery advised, a return visit, a referral: none can sit without an owner.
- **An open thing closes in one of three ways only:** done, done elsewhere, or the patient said no (with the reason). Nothing disappears because someone tapped "Done" on a reminder.
- **Each person sees one list:** the patients who need them now. One row per patient, one button per row.

## What was wrong (found by reading the live code)

| # | Where the patient is lost today | What will happen instead |
|---|---|---|
| 1 | A test advised in OPD is only a note. The lab never hears of it, and one tap closes the reminder | Each test is an order with its own path: advised, waiting, done, report ready, doctor has seen, patient told |
| 2 | A visit can end with only one outcome, so "tests and surgery and come back" cannot be recorded | The doctor's advice takes as many as apply |
| 3 | "Come back on a date" is saved and forgotten | It becomes a visit to book, with a call if it is not booked |
| 4 | "Sent to another Health1 speciality" creates nothing | It becomes a visit to that doctor, tracked until the patient is seen |
| 5 | A surgery patient gets five calls in 30 days, then silence. Before the estimate is shared there are none | There is always a next call until the case is closed with a reason |
| 6 | The admission date passes and nobody notices | The counsellor gets a call task the same evening |
| 7 | A cancelled operation has no new date | A task to fix the new date and tell the patient |
| 8 | Insurance approves or refuses, and nobody tells the patient | A task to tell the patient and fix the date |
| 9 | A missed appointment stays "booked" unless someone marks it | Marked at the end of the day, and the call centre calls |
| 10 | "Visit booked" after discharge saves a date but makes no appointment | It makes a real appointment, and the follow-up closes only when the patient comes |
| 11 | Three unanswered follow-up calls end the follow-up | It goes to the patient coordinator |
| 12 | A missed day-care or chemotherapy session is only marked | A call task the same day |
| 13 | A normal report is ready, and nobody is told | The doctor gets it to see, then the desk tells the patient |
| 14 | A visit can end the day with no advice recorded | The front desk gets it to fill in the next morning |
| 15 | A desk with no staff at a centre still gets tasks nobody sees | Those tasks show on the coordinator's and unit head's lists |

A job every 15 minutes looks for anything open with no next step and gives it to the patient coordinator.

## Goals

1. Any member of staff can open a patient and see in five seconds where the patient is, what is next, and who has it.
2. Nothing advised is lost without a reason on record.
3. A new member of staff can do their main job after watching someone once. One primary button per row and per screen.
4. Core screens need at most four trips to the database (measured, not guessed).

## Not in this work

- No new outside connections, no billing, no clinical notes or prescriptions.
- No module is removed. Screens outside a person's core work move behind "More".

## What would make it a failure

- A crowded screen, a second way to do the same thing, or a number that does not open its list.
- A task that can be closed without saying what happened to the patient.

## Approaches considered

1. **Tidy the existing screens.** Quick, but the leaks are in the logic, not only the look.
2. **A separate simple app beside the old one.** Clean, but two places to look and two sets of rules.
3. **One line and one list on the existing engine (chosen).** The person record, event log, task and target-time engine are sound. The leaks are closed there, and the screens on top are replaced.

## How it works

### The doctor's advice, and "Before the patient leaves"

The visit screen has two parts.

1. **What did the doctor advise?** Tick all that apply: tests (tap the common ones, or type), surgery or admission, see another Health1 doctor, come back, medicines only, sent outside. The doctor, an assistant or the front desk can fill it in.
2. **Before the patient leaves.** Each item gets a plan. Tests: doing it now, will come on a date, doing it outside, not doing it (reason). Another doctor: today, on a date, not going. Come back: book now, or call nearer the day.

### Tests, for OPD and in-patients together

One table holds every order. A small settings list says which desk does each kind and what its steps are called. When a report is ready the doctor sees it and picks what is next: all fine, come back, needs surgery, or call now. The patient is told, and only then is it closed.

### Surgery patients

One row per patient with six ticks: estimate, insurance, fitness, theatre, room, patient told. The row says who is holding it now and for how long. A cancelled or missed date brings the patient back to the top.

### Working through calls

Calls open on one page: the patient, why we are calling, the number, what to say, and large answers. After saving, the next patient is offered.

### Asking another desk

On any patient, "Ask another desk" sends a question to a department with a time to answer. It shows on their list, and the answer comes back to the person who asked.

### Screens

| Screen | For | One main thing |
|---|---|---|
| My work | Every desk | The next patient who needs you |
| Hospital now | Managers, coordinator | The line, with how many are at each stop and how many are late |
| Not followed up | Coordinator, unit head | Patients with something late or with no owner |
| Where we lose patients | CMD, unit head | Advised, done, elsewhere, lost, still open, with reasons |
| Patient | Everyone | Where, what is next, who has it |
| OPD visit | Doctor, front desk | Advice, then the plan |
| Tests | Diagnostics, doctor, front desk, ward | What is waiting on whom |
| Surgery patients | Counsellor, insurance, theatre, admission desk | Six ticks |

### Menus

Three to five entries per role, then "More", a page listing every other screen the person may open, with a line saying what each is for. The language switch (English, Gujarati, Hindi) sits in the top bar.

### Look

- Same brand as the HRMS: Health1 logo, Inter, teal, white ground.
- The line is the signature. It is drawn large on "Hospital now" and small on the patient's page. Everything else stays quiet.
- Rows start with a ticket, as on paper: the token number, the bed, or a phone.
- Names at 18 px, text at 16 px, buttons at least 48 px high. Red, amber and green only for late, soon and on time, always with a word.
- Each core screen has a "How this works" panel with three steps, in the person's language.

### Rules kept

A doctor sees only their own patients. Amounts show only to roles that may see money. Reads and writes go to the audit log. Wall screens mask names.

## For the HMIS later

The parts an HMIS module plugs into are described in `docs/HMIS_SKELETON.md`: the person, the nine stops, the order table with its desks, tasks with clocks, and events. A new department is a row in the settings list and a screen. The line and the lists do not change.

## Defaults I chose

- The OPD coordinator (front desk) calls patients whose advised tests were not done, as the build plan says. The role can be changed in Settings.
- The patient coordinator is the safety net for anything without an owner. If a centre has none, the unit head is.
- A report that is not critical has 24 hours to be seen by the doctor.
- A surgery patient is called on days 1, 3, 7, 15 and 30, then every 30 days until the case is closed.
