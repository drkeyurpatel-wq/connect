# Advised admissions: the counsellor's pipeline

> **First version, December 2026.** The screens were rebuilt on 26 December: what each desk taps now is in `desks.md`. The settings and rules described here still hold.

For counsellors, patient coordinators, unit heads and consultants. Second part of Phase 2.

## 1. How a case starts

When an OPD visit ends with **Admission advised** or **Procedure or surgery advised**, a case opens by itself and goes to the counsellor with the fewest open cases. The counsellor gets a task: **Counsel the patient and share the estimate**, due in 30 minutes.

## 2. The pipeline

![Pipeline](img/p2-cases.png)

**Admissions** in the top menu shows the open cases in four groups: **Advised**, **Estimate shared**, **Deciding**, **Date booked**. Each group shows how many cases and how much in rupees. Each card shows the estimate, the days since the advice, how urgent it is, and what is waiting. **Mine** shows only your cases. **Lost** shows closed ones with the reason.

## 3. Working a case

![Case](img/p2-case.png)

| Part of the screen | What you do |
| --- | --- |
| **The advice** | Fill in what was advised, how urgent, the expected stay, room type, who pays, implants. |
| **Estimate** | Add lines in rupees (Procedure, Stay, Implant ...) and press **Share estimate**. Every estimate is kept. A new one that is more than 10% higher needs a note on what you explained to the family. |
| **Talks with the patient and family** | After each talk, write what they said, pick where they stand, and press **Save follow-up call**, **Save counselling** or **Doctor called them**. |
| **Admission date** | When they decide, pick the date and press **Book admission date**. |
| **Discount** | Give the amount and the reason and press **Ask the unit head**. |
| **Patient is not coming** | Pick the reason and close the case. For "Went to another hospital", write which one and their price if known. |

**Follow-up calls** come to your work list by themselves on day 1, 3, 7, 15 and 30 after the first estimate. Saving a follow-up call closes that task and sets the next one. They stop when a date is booked or the case is closed.

**Estimate to print or show** opens the latest estimate on one clean page.

![Estimate](img/p2-estimate.png)

## 4. For the unit head: discounts

A discount request appears on your work list as **Decide a discount request**, due in 4 hours. Open it, then **Approve** (all of it, or a smaller amount) or **Refuse** with a note. The case then shows the approved discount and the amount to pay.

## 5. Before admission: the checklist

![Checklist](img/p2-checklist.png)

When an admission date is booked, a checklist starts by itself. Open it from the case with **Open checklist**.

- The items are in seven groups: identity and documents, money, clinical readiness, consent, theatre readiness, room, instructions to the patient.
- Each item shows **who does it** and **when it is due**, counted back from 8 am on the admission day. Each item is also a task on that role's work list.
- Items depend on who pays: a self-pay patient gets the deposit item, an insured patient gets the pre-authorisation items.
- **Done** ticks an item in one tap. **Not needed** and **Stuck** ask for a reason. A ticked item can be put back.
- The top of the screen shows how ready the patient is, for example "12 of 19 ready (63%)", with late and stuck items in red.
- If the admission date changes, the due times of the open items move with it.
- **Admissions** shows a red box, "Admission in the next 2 days and not ready", for cases with a late or stuck item.

Emergency admissions use a short list of four items.

**For admins.** The lists are in Settings → **Pre-admission checklists** and **Items on pre-admission checklists**. A change applies to cases whose date is booked afterwards.

## 6. What is not there yet

- On the checklist: a past version of a list cannot be looked up, and an item cannot yet be limited to certain payers from the Settings screen (the starting list already is).
- Starting an estimate from a package price: the price list is in Settings → Package prices, but the estimate form does not fill from it yet.
- The estimate is queued for WhatsApp but not delivered until WhatsApp is connected. It is a page, not a PDF.
- The payer check by the cashless desk, the EMI and second-opinion offers, and marking a case **Admitted** (Phase 3).
