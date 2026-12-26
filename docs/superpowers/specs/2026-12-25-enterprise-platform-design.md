# Design: Health1 Connect as a hospital-network platform

25 December 2026. Follows the owner's word on the first pictures: "it looks horrible, basic like running a small clinic… epic, Eclinicalworks, Athena level software with AI layers that makes sure pt goes from landing page to the full cycle including post op followup… network of 6 hospitals, 1000s of patients every months". It replaces the look of `2026-12-25-one-line-revamp-design.md`; the thinking of that note (one line for every patient, one list for every desk) stays and is what the screens below are built on.

## 1. What it is for

Every patient who asks about Health1, comes to the OPD, is advised a test or an operation, is admitted or goes home has a next step. Every next step has a desk, a time limit and a person. The platform shows where that is not true, before the patient is lost.

## 2. The parts

| Part | Screen | What it answers |
| --- | --- | --- |
| Command centre | `/` for managers | What needs a decision now, where patients are stuck, which hospital is behind its usual day |
| The patient line | the menu, the strip on top, the chart | Enquiry, appointment, OPD, tests, surgery, insurance, beds, theatre, going home, recovery: how many stand there and how many are late |
| Work queues | `/leads`, `/appointments`, `/diagnostics`, `/cases`, `/cashless`, `/discharge`, `/followups`, `/work` | Who is next, why, and what to do. One component, one database function |
| The panel beside the list | in every queue and on every board | The patient, the reasons, the next step done on the spot |
| Boards | `/opd`, `/beds`, `/ot` | A floor as it stands: rooms, beds, theatres with a clock |
| The chart | `/people/<id>` | One patient from the first call to the last follow-up |
| AI desk | `/ai` | Messages, calls, beds, dates and workload prepared for a person to approve |
| Asking | the search box | "Surgery patients of Dr Mehta without a date" opens that list |

## 3. Why it is dense and still easy

- A manager compares hundreds of rows, so computers show 25 to 60 rows of 13-pixel type with columns that can be sorted and filtered. A nurse holds a phone, so the same list becomes cards with large buttons. One set of sizes with two values, not two designs.
- One colour says "do it" (teal), blue only ever means "the AI prepared this", red and amber only mean an exception. A stop turns red when more than a third of its patients are late, not when one is.
- Every row says the step in words, not in codes, and names the desk that has it.
- The menu is the patient line, so a new member of staff learns the hospital from it. Each role sees its own stops, never the whole list.
- Gujarati and Hindi change the words in place.

## 4. The AI layers, and what each really is

1. **Risk of losing the patient (0 to 98).** A sum of rules that can be read and changed in Settings (days of silence, unanswered calls, cost not told, insurer said no, a date moved twice). It always shows its reasons. No model learned from data yet: there is no history to learn from.
2. **The next best step.** Follows from the stage and the rules above.
3. **Prepared steps.** Thirteen rules, five agents, every quarter of an hour. A person approves each message; steps inside the hospital can be approved together.
4. **Usual stay.** The middle value of our own past stays for the same operation.
5. **Asking in plain words.** The app's own rules first. A language model only on a press of a button, and only when a key is set.
6. **Wording.** Simpler, shorter, warmer, Gujarati, Hindi, for a text a person is writing.

For 5 and 6 names, numbers and dates never leave the server: the text is reduced to words of the app's own word list, everything else becomes a mark. An answer that loses a mark or brings a number is thrown away. Every text is written down before it leaves. Each use can be switched off for each hospital.

Not built, and not claimed: call transcripts, no-show prediction from history, image or clinical decision support. The app never gives a diagnosis or treatment advice to a patient.

## 5. How it stays fast with thousands of patients

- `crm.line_row` holds one worked-out row for every open step. Triggers keep it up to date in the same transaction; a job repairs it every five minutes. Queues, boards, menu numbers, risk and AI read only this table.
- One call for each screen. Counts, facets, rows and rights come from one function in 20 to 100 milliseconds on 8,000 patients.
- Access rules are worked out once for each question, not once for each row.
- Lists refresh themselves every half minute while the screen is in front of someone.

## 6. What was looked at

- eClinicalWorks: AI workbench and one place to act on what it finds (https://www.healthcareittoday.com/?p=2538366)
- athenahealth: agents that prepare the routine work inside the workflow (https://www.techtarget.com/searchhealthit/news/366651216/Athenahealth-dials-in-on-value-based-care-with-AI-native-capabilities)
- Epic: the storyboard that keeps the patient in view on every screen (https://ehealth.connect-care.ca/epic-systems/epic-modules/storyboard)
- GE command centres: one wall for beds, waits and discharges of a network (https://hlth.com/insights/news/ge-healthcare-launches-careintellect-to-predict-hospital-capacity-constraints)

What was taken: the idea of each, not its look. The look is the Health1 HRMS: its teal, its type, its logo.
