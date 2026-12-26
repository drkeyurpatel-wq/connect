# Health1 Connect — staff guide, Phase 1 (leads)

> **First version, December 2026.** The screens were rebuilt on 26 December: what each desk taps now is in `desks.md`. The settings and rules described here still hold.

This guide is being written as Phase 1 is built. So far it covers the lead inbox. Appointments, WhatsApp and the dialler are added as they are built.
Names starting with "ZZ" in the pictures are made-up practice records.

## 1. Leads

Press **Leads** at the top.

- **Mine** shows the open leads that are with you. **Not given to anyone** shows leads waiting for an owner. **All open** and **Closed** show the rest.
- The highest score is at the top. The number on the right is the lead score, 0 to 100.
- The dot is the clock on the next thing to do: green is on time, amber is due soon, red is late.
- Search by name, Health1 ID or the last 4 digits of the mobile. Use the filters for centre, speciality, source and dates.
- **Board** shows the same leads as cards under their stage. **Wall screen view** hides names.

## 2. A new lead

Every new lead gives its owner a task, **Call the new enquiry**, with **5 minutes** on the clock. It shows in **My work**. Press **Open** to go to the lead.

To add an enquiry yourself (a phone call or a walk-in), press **Add lead**, fill in the name, mobile, where it came from and the centre, and press **Save lead**. If the person already has an open lead, the enquiry is added to that lead and you are taken to it.

## 3. The lead screen

![Lead screen](img/lead.png)

After each call, press what happened. Nothing else needs updating.

| You press | What the app does |
| --- | --- |
| **Spoke to them** | Stage becomes Contacted. The waiting task closes. |
| **No answer**, **Busy**, **Switched off** | Stage becomes Attempted. A task **Try the enquiry again** is made, due in 2 hours. |
| **Wrong number** | The lead closes with the reason "Wrong number". |

- **Set a callback**: pick the date and time. The task turns amber at that time and red 10 minutes later.
- **Take this lead** makes you the owner. Supervisors can give a lead to anyone under **Owner**.
- **Close this lead**: a reason is always needed. For "Will decide later", give the date to call again.
- **Open patient screen** shows the person's full record.

## 4. Lead board

![Lead board](img/lead-board.png)

A column per stage: New, Attempted, Contacted, Appointment booked, Visit done, Admission advised. It refreshes every 5 seconds.

## 5. Appointments

![Book appointment](img/p1-appointment-book.png)

**To book:** open the lead (or the patient screen) and press **Book appointment**. Pick the centre, the doctor and the day, and press **Show times**. Tap a time, pick the kind of visit and press **Book appointment**. A time that is taken shows **Full**.

When an appointment is booked the lead moves to **Appointment booked**, its waiting call task closes, and a confirmation and two reminders (24 hours and 2 hours before) are put in the message queue.

![One appointment](img/p1-appointment.png)

On the appointment screen:

| You do | What the app does |
| --- | --- |
| **Move to another time**: pick a day, tap a time | The time changes and the old reminders are replaced. |
| **Cancel appointment** with a reason | The time is freed. The lead goes back to Contacted. |
| **Patient did not come** (shown once the time has passed) | The call centre gets a task **Call the patient who did not come**, due in 4 hours. The lead goes back to Contacted. |

**Appointments** in the top menu shows one day at a time, earliest first. Use **Day before**, **Day after** or the date box.

**For admins.** A doctor can be booked only when they have **OPD timings** (Settings → OPD timings): the day, from and to, minutes per patient and patients per time. Leave and theatre hours go under **Doctor not available**. All times are India time.

## 6. WhatsApp

![WhatsApp chat](img/p1-whatsapp-chat.png)

**WhatsApp** in the top menu shows the chats: **Mine**, **Not taken by anyone**, **All open**, **Closed**. A chat with new messages shows a red **new** count and comes first.

- A message from a number we do not know makes a new lead by itself, with the usual **Call the new enquiry** task.
- A message from someone we know makes a task **Reply on WhatsApp**, due in 5 minutes. It closes when you reply.
- **Send reply** works for 24 hours after the patient last wrote. After that WhatsApp allows only an **approved template**; pick one and press **Send template**.
- **Save as note** keeps a note for the team. It is never sent to the patient.
- **Take this chat** makes it yours. Your first reply also takes it.
- **Close chat** when nothing more is needed. It opens again by itself if the patient writes.
- If a patient replies **STOP**, the chat shows "No promotional messages" and promotional templates are no longer offered for them.

WhatsApp is not connected yet. Until it is, your replies show **Waiting to go out** and do not reach the patient.

**For admins.** Wording lives in Settings → **Message templates**. Mark a template **Approved** only after WhatsApp has approved it. To practise, Settings → **Connections** → **Practice WhatsApp message** makes a pretend message from a patient.

## 7. Uploading a file of leads

![Upload result](img/p1-upload-result.png)

For the call centre head and the marketing head. **Leads → Upload**.

1. Save the sheet as **CSV**. The first row must be headings. Two are needed: **Name** (or First Name and Last Name) and **Mobile** (or Phone). A LeadSquared export works as it is.
2. Pick the centre to use when the file does not name one, and where the leads came from.
3. Tick **These are old leads** for past data: each lead keeps its own date and no 5-minute call task is made. Leave it unticked for fresh leads that must be called now.
4. Press **Upload leads**. The next screen shows how many were new, how many were already known, and the row numbers that could not be used.

A person already on record is not added twice. Uploading the same file again adds nothing.

## 8. Things the app does by itself

- **A new lead nobody has called** within its 5 minutes moves to the next agent, at most twice. After that it stays and the call centre head is told.
- **Website enquiries** (appointment request, contact form, second opinion, chat) appear as leads within a minute or two.
- **For admins:** Settings → API keys → **Deliveries that need a look** lists enquiries that could not be processed. **Try again** re-runs one; **Looked at, take off the list** removes it from the list.
