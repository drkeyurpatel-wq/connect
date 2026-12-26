# OPD: check-in, queue and visit outcome

> **First version, December 2026.** The screens were rebuilt on 26 December: what each desk taps now is in `desks.md`. The settings and rules described here still hold.

For the front desk, OPD coordinators, patient coordinators and consultants. This is the first part of Phase 2.

## 1. OPD today

![OPD today](img/p2-opd-today.png)

**OPD** in the top menu shows today at your centre in three lists:

- **Here now**: everyone checked in, with their token, the doctor, how long they have waited, and one button for the next step.
- **Expected today, not here yet**: today's appointments. Press **Check in** when the patient arrives; they get the next token for that doctor.
- **Seen and left**: finished visits with what each ended with.

The screen refreshes by itself. A wait of more than 30 minutes shows in red.

## 2. The steps

Each patient has one button, in this order. Each tap saves the time.

| Button | When |
| --- | --- |
| **Vitals done** | Weight, BP and so on are taken. Skip it with "Call in without vitals" on the visit screen. |
| **Call in** | The patient goes in to the doctor. |
| **Consult over** | The patient comes out. |
| **Outcome** | Opens the visit to record what it ended with. This is always needed. |
| **Billing done** | The patient has paid. |
| **Patient left** | The visit closes. |

## 3. The outcome

![Visit](img/p2-opd-visit.png)

The doctor or the OPD coordinator picks one: Medicines only, Tests advised, Come back on a date, Procedure or surgery advised, Admission advised, Sent to another Health1 speciality, Referred outside Health1.

- **Come back on a date** asks for the date.
- **Tests advised** makes a task for the front desk, "Check the advised tests were done", due the next day.
- A visit cannot be closed without an outcome. The outcome can be corrected until the patient has left.

## 4. Walk-ins

Press **Walk-in**, enter the name and mobile number, pick the doctor, and ask once why they chose Health1. The patient gets a token. A person already on record is not added twice. A new person also gets a lead with the source "Walk-in".

## 5. Waiting-room screen

![Waiting-room screen](img/p2-opd-wall.png)

**Waiting-room screen** opens a view for the TV in the waiting area: one box per doctor with the token now inside and the tokens waiting. It shows tokens and initials only, never full names.

## 6. What is not there yet

- Starting an admission case when admission or a procedure is advised (next part of Phase 2).
- Check-in by QR at a kiosk, and the queue on the patient's phone.
- Cross-referral bookings for "Sent to another Health1 speciality".
- Waiting-time reports per doctor and hour; the times are being saved for them.
