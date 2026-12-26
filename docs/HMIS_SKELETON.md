# Health1 Connect as the skeleton of the HMIS

How the hospital system is built on what exists here, so that joining the two is a connector and a new screen, never a rewrite. For the next builder; plain enough for a hospital manager.

## 1. What the skeleton already is

| Piece | Where | What the HMIS takes from it |
| --- | --- | --- |
| One person, one Health1 ID, for life | `crm.person`, `crm.person_contact`, `crm.household`, duplicate check and merge | The patient master. Every bill, order and note hangs on `person.id`. |
| Places and people | `crm.centre`, `ward`, `bed`, `theatre`, `consultant`, `speciality`, `staff`, `role`, `permission` | The masters. One set of roles and rights for all modules. |
| The patient line | `crm.line_stop` (nine stops), `crm.line_row` (one worked-out row for each open step of each patient) | Where every patient stands, for any module that needs to know. |
| Steps with an owner and a clock | `crm.task`, `crm.task_type`, `crm.sla_policy`, `crm.desk_hours` | Billing, pharmacy, laboratory and stores add their kinds of work as rows here. No second work list. |
| What happened | `crm.event` (append-only) and the triggers behind it | The bus between modules. A module listens to events and writes its own; it never changes another module's tables. |
| Who saw and changed what | `crm.audit_log` | One log for all modules. |
| Access rules in the database | row-level security, `crm_private.can(right, hospital)`, own patients for doctors, amounts only with `financial.view` | A new screen cannot forget a rule, because the rule is in the table. |
| Papers and links for patients | `crm.patient_link`, documents, family updates | Reports and bills use the same signed links. |

## 2. What an episode of care looks like

```
person
 ├─ lead                     how they found us
 ├─ appointment
 ├─ opd_visit                one visit, one doctor, one token
 │   └─ care_order           every test: advised → planned → done → reported → seen by the doctor → patient told
 ├─ admission_case           advised an operation or an admission: cost, papers, insurance, date
 │   ├─ estimate, discount, insurance_request, checklist
 │   └─ ot_booking           the operation, step by step
 ├─ admission                the stay: beds, daily plan, orders, requests
 │   └─ discharge_case       eleven steps, each with a desk and a time limit
 └─ followup_task            calls, visits, outcome questions after going home
```

The HMIS adds the missing leaves to this tree. It does not make a second tree.

## 3. Module by module

| Module | New tables (own schema `hmis`) | Hangs on | Events it writes | What changes in Connect |
| --- | --- | --- | --- | --- |
| Billing | `bill`, `bill_line`, `receipt`, `advance` | `opd_visit`, `admission` | `bill.made`, `bill.paid`, `advance.received` | The steps "Final bill prepared" and "Payment done" tick themselves; amounts on dashboards come from bills instead of estimates. |
| Pharmacy | `prescription`, `prescription_line`, `issue`, `return` | `opd_visit`, `admission` | `medicine.issued`, `medicine.returned` | The steps "Discharge medicines delivered" and "Ward returns" tick themselves. |
| Laboratory and radiology | `sample`, `result` (or the present systems through a connector) | `care_order` | `order.sample.taken`, `order.reported` with the critical mark | The buttons "Sample taken" and "Report ready" on the test desk go away; the same events come from the laboratory system. |
| Clinical notes | `note`, `vital`, `discharge_summary` | `opd_visit`, `admission` | `note.signed`, `summary.signed` | The chart gets a "Notes" part; the step "Discharge summary written and signed" ticks itself. |
| Stores and implants | `item`, `stock`, `request` | `ot_booking` | `item.ready` | "Implant ready" on the theatre day comes from stores. |
| Insurance claims | ClaimOne through its connector | `insurance_request` | the present `insurance.*` events | The desk stops typing the insurer's answer. |

## 4. Rules for every new module

1. **Same event, whoever raises it.** Today a person presses "Report ready"; tomorrow the laboratory system sends the same event with the same payload. Screens, clocks and tasks do not notice.
2. **Read through one call, write through one function.** A screen asks one database function for its page and calls one function for a step. The function checks the right, changes the row and writes the event in the same transaction.
3. **A step always has an owner.** A new kind of step gets a row in `crm.task_type` with its desk and its time limit. Work for a doctor who does not use the app goes to the desk beside the doctor.
4. **Rights by hospital.** A right counts at the hospital of the row. Ask `crm_private.can('…', centre_id)` in functions, and the array form `centre_id = any ((select crm_private.centres_with('…'))::uuid[])` in access rules.
5. **Amounts are paise in whole numbers** and are given only to people with `financial.view`. `supabase/tests/money.sql` asks every read function as every other role; add new functions to it by giving them the usual names.
6. **Lists live in Settings.** Stages, checklists, time limits, reasons, texts, risk rules and AI rules are tables with a settings screen.
7. **Practice records** (`person.is_training`) stay out of every number.

## 5. Order of building

1. Real masters for all six hospitals, and HRMS as the source of staff (its connector exists as a stub).
2. Billing, because it unlocks amounts everywhere and closes two steps of going home.
3. Laboratory and radiology results in, because a report is the step on which most follow-up hangs.
4. Pharmacy.
5. Clinical notes and the discharge summary.
6. Stores.

## 6. What must be decided before it starts

- Whether a doctor or nurse at one hospital may read a patient's stay at another. Today the person is one record for the network, and the stays, costs and notes are read only where the staff member works.
- Separate databases for testing and for live use. Today there is one.
- Which present systems stay (laboratory, PACS, ClaimOne, Tally) and are connected, and which are replaced.
