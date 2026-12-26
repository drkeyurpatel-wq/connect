# Beds and admission

> **First version, December 2026.** The screens were rebuilt on 26 December: what each desk taps now is in `desks.md`. The settings and rules described here still hold.

For room coordinators, the admission desk, nursing in-charges and patient coordinators. This is the first part of Phase 3.

## 1. Beds

![Beds](img/p3-beds-board.png)

**Beds** in the top menu shows every bed, ward by ward. The six boxes at the top count beds in each state; tap a box to see only those beds.

| Colour | Meaning |
| --- | --- |
| Green | Ready: can take a patient |
| Blue | Held for a patient who is coming |
| White | A patient is in the bed |
| Amber | Being cleaned; turns red after 30 minutes |
| Red | Blocked or under repair, with the reason |

The screen refreshes by itself. **Wall screen** opens a large view for the nursing station that shows bed numbers and initials only.

## 2. One bed

![One bed](img/p3-bed-one.png)

Tap a bed to open it. What you can do depends on its state:

- **Ready**: hold it for a patient who has an admission date, or take it out of use (a reason is needed).
- **Held**: release the hold.
- **Patient in bed**: open the patient, open the paperwork list, press **Patient received in ward**, or move the patient to another ready bed.
- **Being cleaned**: press **Bed is clean and ready**.
- **Blocked or under repair**: press **Put bed back in use**.

When a patient moves, the old bed goes to "Being cleaned" by itself and the room coordinator gets a 30-minute task.

## 3. Arrivals

![Arrivals](img/p3-arrivals.png)

**Arrivals** is the admission desk's day, in three lists:

1. **Expected today and tomorrow**: patients with an admission date, with how ready their paperwork is and whether a bed is held. Press **Patient arrived** when they reach the hospital. The 30-minute clock to the bed starts.
2. **Arrived, waiting for a bed**: pick a bed and press **Admit to this bed**. A held bed is already chosen for you. This is the moment the patient is admitted.
3. **In bed, ward to receive**: the ward nurse presses **Patient received in ward**. The time from arrival to bed is saved.

## 4. Emergency or direct admission

Press **Emergency or direct** on Arrivals (or **Admit now** on a patient's screen). Enter the name and mobile number, pick the doctor and a ready bed, and press **Admit now**. The patient goes straight to the bed. A short paperwork list of four items opens next and can be finished after the patient is settled.

## 5. Things to know

- An admin adds wards and beds in **Settings** before the bed board shows anything.
- A bed with a patient in it cannot be blocked. Move or discharge the patient first.
- A patient can have only one stay open at a time.
- The pre-admission checklist stays open after admission, so late items can still be ticked.

## 6. In-patients

![In-patients](img/p3-inpatients.png)

**In-patients** in the top menu is the live patient board: one row for every admitted patient, ward by ward. Each row shows the bed, the patient, the doctor, the day of stay, today's plan, how many things are pending and any flags.

- Tap **With a flag** to see only patients who need attention.
- **Wall screen** shows the same board with initials only, for the nursing station or command room.
- The filter bar narrows the board to one centre, speciality or doctor.

## 7. One patient's stay

![One stay](img/p3-stay.png)

Tap a patient to open their stay.

- **Today's plan**: at the doctor's round, write the plan for the day and the **expected discharge date**. The date is needed every time and can be changed on any day.
- **Flags**: raise a flag such as VIP or "Deposit running short", with a note. Press **Clear** when it no longer applies.
- **Pending for this patient**: every open task for the patient, whoever it belongs to, with the time left.

Three flags appear by themselves and cannot be cleared by hand; they go when the cause is fixed:

| Flag | Goes when |
| --- | --- |
| No plan entered today | Today's plan is saved |
| No expected discharge date | A date is entered with the plan |
| Stay longer than expected | A new expected discharge date is entered |

## 8. Requests, bedside rounds and complaints

![Requests, round and complaints](img/p3-stay-service.png)

These are on each patient's stay screen (In-patients → tap the patient).

**Requests.** When the patient or family asks for something, open **Raise a request**, tap what is needed (housekeeping, a nurse, food, a repair, a billing question, a question for the doctor) and add a note. The request goes to the right desk as a task with a time limit. Press **Done** when it is finished.

**Bedside round.** Once a day, ask the patient or family for five ratings from 1 (poor) to 5 (very good): doctor, nursing, room, food and billing clarity. Add a comment if they have one and press **Save round**.

**Complaints.** Any rating of 3 or lower opens a complaint by itself, with a 4-hour task for the patient coordinator. A complaint can also be opened by hand. To close one, write what was done; a complaint cannot be closed without it.

While a complaint is open the patient carries a **Complaint open** flag on the board. It goes when the last complaint is closed.

On the In-patients board each row now also shows the last round score, open requests, and "No round today" until the day's round is done.

## 9. Opinion from another speciality

On a patient's stay screen, under **Opinions from other specialities**:

![Opinion](img/p3-opinion.png)

1. Press **Ask for an opinion**, pick the speciality, optionally a named doctor, and write why.
2. That doctor (or any doctor of the speciality) gets a task with 4 hours to answer. If it is not answered, it goes up to the Medical Director.
3. The doctor opens the task from **My work**, writes the opinion and presses **Record the opinion**. Tick "No longer needed" to cancel instead.

Only one opinion per speciality can be waiting at a time.

## 10. Shift handover

**In-patients → Shift handover** lists every patient of a ward with the plan for today, flags, opinions awaited and everything still pending. Read it out at the change of shift, or print it from the browser.

![Shift handover](img/p3-handover.png)

## 11. Beds for the next 7 days

**Beds → Next 7 days** shows, for each day, how many patients are coming in (admission dates booked), how many are going home (expected discharge dates) and how many beds would be in use at the end of the day. A day that would be short of beds is shown in red.

![Next 7 days](img/p3-forecast.png)

This is only as good as the expected discharge dates. A patient with no date is counted as staying.

## 12. Bedside QR code and feedback link

On a patient's stay screen, under Requests, press **Bedside QR code and feedback link**.

![Links for the patient](img/p3-patient-links.png)

### Bedside QR code

1. Press **Make the bedside QR code**. The code and its link are shown once: print it or show it to the patient before leaving the page.
2. The patient or attendant scans it with the phone camera. No app, no sign-in and no SMS code.
3. They tap what they need: housekeeping, a nurse, food, a repair, a question about the bill or for the doctor. The right desk gets the task at once, marked "asked by the patient".

![The page the patient sees](img/p3-bedside-page.png)

- The page shows the bed number, never the patient's name.
- It is in the patient's language (English, Gujarati or Hindi).
- It stops working when the patient goes home. Making a new code switches the old one off.
- Treat the code like a key: give it only to the patient or their attendant.

### Feedback link

Press **Make the feedback link**, choose "the day they go home" or "30 days after", and send the link to the patient. They give a score from 0 to 10 themselves.

![The feedback page](img/p4-feedback-page.png)

- A score of 6 or lower opens a service recovery case for the unit head, as when staff record it.
- The link takes one answer and works for 14 days.
- Until WhatsApp is connected, the link has to be shared by hand (shown on the screen, or as a QR code).
