# Health1 Connect — staff guide, Phase 0

> **First version, December 2026.** The screens were rebuilt on 26 December: what each desk taps now is in `desks.md`. The settings and rules described here still hold.

This guide covers what is in the app after Phase 0: signing in, your work list, patients and settings.
Names starting with "ZZ" in the pictures are made-up practice records.

## 1. Sign in

![Sign-in screen](img/sign-in.png)

1. Open Health1 Connect and type your **mobile number** and your **6-digit PIN**.
2. Press **Sign in**.

- First time, or forgot your PIN? Your supervisor sends you a **PIN link** on WhatsApp. Open it, choose 6 digits only you know, then sign in. The link works once and for 48 hours.
- Five wrong tries lock your sign-in for 15 minutes.
- If the screen is not used for 30 minutes, it signs out by itself. Sign in again.
- Never share your PIN. Nobody at Health1 will ask you for it.

## 2. My work

![My work screen](img/my-work.png)

This is the first screen after sign-in. It shows what is waiting on you, oldest first.

- The dot shows the clock: **green** is on time, **amber** is due soon, **red** is late.
- When you have done the task, press **Done**. Nothing else needs to be updated.
- **Late work sent up to you** appears at the top when someone's task has gone past its time and reached your level. Write what was done about it and press **Close**. It cannot be closed without a note.
- If you hold more than one role, use **Working as** at the top to switch. The list changes to that role and centre.

## 3. Patients

Press **Patients** at the top.

**To find a patient**, type any one of these and press **Find**:

- part of the name
- the Health1 ID, for example H1-00000123
- the mobile number, or only its last 4 digits

Use **Centre**, **From** and **To** to narrow the list. Your choice stays as you move between screens; press **Clear** to remove it.

**To add a patient**, press **Add patient**, fill in the name and mobile number, and press **Save patient**.

- If the app says **"This person may already be on record"**, look at the record it shows. If it is the same person, press **Open this patient**. Only if it is truly someone else, press **This is a different person. Add anyway**.
- A family can share one mobile number. Add each person with their own name; the app links them as a family.
- Tick **Practice record** only for a made-up patient used in training.

## 4. The patient screen

![Patient screen](img/patient-360.png)

Open any patient to see everything about them on one screen:

- name, Health1 ID, age, city and the last 4 digits of the mobile
- **Timeline**: everything that has happened, newest first
- **Journey**: where the patient is now
- **Waiting to be done**: open tasks and who owns them
- **Family on this record**, **Consent for messages** and **Events** attended

**Possible duplicate records** shows only to those allowed to merge. If two records are the same person, write why and press **Merge into this record**. Everything moves to the record you are on. A merge can be undone; ask the App admin.

## 5. Board

![Board](img/board.png)

Press **Board** at the top. Every patient in a journey shows as a card under their stage.

- The coloured edge shows the state of their open tasks: green on time, amber due soon, red late.
- Press a card to open the patient.
- The board refreshes by itself every 5 seconds.
- **Wall screen view** is for a screen on the wall: names are hidden and only initials show. Press **Leave wall view** to go back.

## 6. Settings (App admin and those allowed)

![Settings screen](img/settings.png)

Press **Settings**. Pick a list, press **Add** for a new entry, or press an entry to change it.

- **Places**: centres, wards, beds, theatres and cath labs.
- **People**: staff, the roles given to staff, consultants, teams and each team's specialities.
- **Care**: specialities and payers.
- **Journeys and target times**: target times, who hears about late work, kinds of task, journeys, stages and the rules that move them.
- **Words on screen**: the labels in English, Gujarati and Hindi. Each person sees the language set on their staff entry.
- **Connections**: whether each link to other software is working.

Nothing is ever deleted. To stop using an entry, open it and untick **In use**.

**To add a new staff member:**

1. Settings → **Staff** → **Add**. Enter name, mobile number and home centre. Save.
2. Settings → **Roles given to staff** → **Add**. Pick the person, the role and the centre. Save.
3. Settings → **Staff** → open the person → **Make PIN link**. Copy the link and send it to them on WhatsApp. It is shown only once.

## 7. Practice journey

To learn the screens without touching a real patient:

1. Add a patient with **Practice record** ticked.
2. On their screen, press **Start: Practice journey**.
3. A task appears in **My work** for the App admin with 5 minutes on the clock. Press **Done** to move the patient to the next stage, or leave it to see it turn amber, then red, then appear under **Late work sent up to you**.

## Changing a patient's details, consent, and undoing a merge

These were added later and sit on the patient's screen.

### Change details

Open the patient and press **Change details**.

![Change details](img/p0-person-edit.png)

- Change the name, date of birth, gender, city, area, pincode or language, and press **Save changes**.
- To change the mobile number, type the new one under **Mobile number**. The old number stays on the record as a second number.
- The Health1 ID never changes.

### Consent

Under **Consent for messages** there is a Yes and a No for each kind of message: care messages, reminders, offers and health tips, using their story or photo, and telling their referring doctor how they are doing.

![Consent](img/p0-person-consent.png)

Press what the patient told you. The answer in use is shown filled in, with its date. A **No** stops that kind of message on every channel at once.

### Undo a merge

If two records were merged by mistake, open the record that was kept. Under **Records merged into this one**, press **Undo this merge**, then **Yes, undo the merge**. The other record comes back with everything that was moved from it.

![Merged records](img/p0-person-merged.png)
