# Health1 Connect: handover for the next build session

Written 26 Dec 2026. The revamp was merged into `main` on 27 Dec 2026 at the owner's word (`drkeyurpatel-wq/connect#8`): `main`, the live site and the live database belong together. The version before it is the merge of number 7 (`c669a94`).

Read `CLAUDE.md` and `docs/BUILD_PLAN.md` first; they are the brief and the specification. Then `docs/STATUS.md` (what works, what waits), `docs/superpowers/specs/2026-12-25-enterprise-platform-design.md` (the design) and the last part of `docs/DECISIONS.md` (the rules behind the screens).

## 1. The owner and how he wants the work done

- Dr Keyur Patel (CMD). Not a developer. Write in plain words: what now works, how it was tested, what is not there.
- **Keep building without pausing.** Pick sensible defaults, write them into `docs/DECISIONS.md`, report afterwards. Do not end a turn on a small question.
- **Enterprise level** (Epic, eClinicalWorks, athenahealth) for six hospitals and thousands of patients a month: dense work queues, command centre, full chart, boards, AI layers. Sparse screens were rejected. Slow and confusing screens too: measure speed, one primary step per screen, plain words.
- Ask before: anything in the `public` schema, deleting an existing file outside `src/app/leads`, a paid service, the stack, **merging to `main`**, and anything on the live database that touches the audit log or loads practice data at network size.
- Credentials are his, "later". Never ask for a key in chat; never write the demo PIN into the repository.

## 2. How the app is built now

| Part | Where |
| --- | --- |
| One row for each open step of each patient | `crm.line_row`, kept up to date by triggers on the event log, repaired by `loops_sweep`. It keeps closed rows: always filter by `open` |
| Lists, panel, steps | `src/components/hq/` (`Queue`, `Side`, `StepBox`, `step-parts`, `Table`, `List`, `ui`), one function `crm.queue(jsonb)` |
| What a caller can say | `src/lib/answers.ts`; what a task's button does: `src/lib/work.ts` (every task code needs an entry) |
| Who may open which link | `src/lib/rights.ts`; `tests/page-doors.test.ts` compares it with the door of every page |
| Words | `supabase/seed/translations.tsv` and `.sql`; add with `scripts/load-words.mjs`, then `node scripts/known-words.mjs` |
| Event names | `docs/EVENTS.md`, words for people in `src/lib/event-labels.ts` |
| Functions behind the screens | `docs/API.md` part 9, with the rules for a new one |

**Traps**
- A function, list or constant from a `'use client'` file can never be used on the server; it type-checks and fails only when the page opens. `node scripts/check-client-calls.mjs` finds it.
- **A limit for a public form counts by address**: `crm_private.too_often('<form>')`. `createAnonClient()` sends the visitor's address in the header `x-h1-from`. Never a limit that all visitors share: one computer uses it up.
- **No search pattern that looks back** (`(?<=…)`, `(?<!…)`) in anything a browser gets: Safari before 16.4 refuses the whole file. `tests/old-browsers.test.ts` finds it.
- Never import `next/link` directly; use `src/components/shared/Link.tsx`. In forms with `space-y-*` write `<input type="hidden" hidden …>`.
- A function that shows patients writes the audit log, so it must be volatile.
- `crm_private.put_in(signature, marker, pairs)` changes a piece of a long function. When an older file is run again, the later pieces have to be run again too; each migration names what it builds on. `0204` follows `0166`; `0205` follows `0035`, `0037`, `0082` and every file that writes `papers_auto` (`0123`, `0126`, `0199`); `0206` follows every file that writes `chart_log` (`0132`, `0179`, `0199`, `0200`); `0197` follows `0151`; `0198` follows every file that writes the lists (`0129`, `0145`, `0146`, `0150`, `0152`, `0164`, `0178`, `0182`, `0193`); `0199` follows `0036`, `0112`, `0132` and `0179`; `0200` follows `0111`, `0120`, `0132`, `0158`, `0163`, `0182` and `0199`. `0201` follows the files of `doctor_day`, `side`, `chart`, `case_more` and `stay_page`; `0202` those of `daycare_daily`, `person_died`, `survey_record`, `patient_link_issue` and `stay_links_page`; `0203` every file that writes `queue`; `0207` those of `check_in_desk`, `token_card` and `opd_flow`; `0208` those of `opd_step`, `opd_flow`, `doctor_day`, `opd_page`, `opd_board`, `token_card`, `check_in_desk`, `side_more`, `call_card`, `leak_items`, `check_in_undo`, `chart_log` and `watch_now`; `0209` those of `lead_intake`, `event_loops`, `line_calc`, `chart_log`, `watch_now`, `command`, `huddle`, `wall_command` and `action_give`; `0210` those of `referrer_live` and `network_numbers`; `0216` those of `outlook`, `recall_generate`, `opd_step`, `watch_now` and `api_wall`; `0218` those of `loyalty_card_live`, `loyalty_member_change`, `loyalty_for_person` and `loyalty_card_issue`; `0219` those of `teleconsult_set`, `coming_page`, `opd_step`, `opd_undo`, `day_end`, `event_loops`, `day_before_calls`, `doctor_day`, `opd_page`, `opd_flow`, `side_more`, `check_in_desk`, `check_in_person`, `appointment_page`, `wall_data`, `here_now`, `ticket_of`, `patient_aside`, `watch_now`, `chart_log`, `chart`, `task_detail`, `leak_items`, `call_card` and the two functions of the patient's video link; `0217` those of `asked_from`, `api_enquiry` and `api_public_programme_register`; `0211` those of `recall_generate`; `0213` those of `normalise_name`, `normalise_mobile`, `patient_find` and `speciality_words_learn`; `0214` those of `grievance_desk`, `behind`, `watch_now` and the view `review_live`; `0215` those of `ai_call_begin` and `write_event`.
- **Letters of Gujarati and Hindi.** The live database sorts by ICU rules: there `[[:alpha:]]` does not contain the vowel signs, on a plain Postgres copy it does. For words in their own letters write `U&'[^[:alpha:]\0900-\0963\0971-\097F\0A81-\0AE5\0AF9-\0AFF]+'` after `normalize(text, nfc)`, in JavaScript `[^\p{L}\p{M}]+` after `.normalize('NFC')`. Try such a function on the live project too.
- Word lists (`speciality_word`, `topic_word`, `ad_word`) are looked up by equality of one, two or three words, or by `position` of a few hundred words; never scan them for every row of a report.
- A person who has died: a trigger refuses new visits and skips new follow-ups in silence. A job that writes for many people must go on when one of them is refused.
- `0220` follows every file that writes `my_tasks`, `alerts`, `pulse`, `centres_with`, `my_centres`, `my_stops`, `own_consultant_id`, `own_patient_ids` or `my_session`. `put_in` skips a function that has its marker: when a draft of the same file was tried on a copy, put the old functions back first, or the copy keeps the draft.
- **Speed.** A small helper that is asked often (rights, own patients, who is signed in) is PL/pgSQL, not plain SQL: a plain SQL function gets its plan anew at every call, ten times the cost. In a query over many rows write `(select crm_private.current_staff_id())` or a materialized `with`, never the bare call: it runs once for every row. What an open screen asks again by itself (`pulse`, boards, "My day") has to stay under 30 ms at network size.
- Names of colleagues come from `crm_private.staff_name(id)` or `staffNames()`; most roles may not read the staff table.
- `crm_private.event_loops()` is only called for the event names in the WHEN list of its trigger. A new name does nothing there until the trigger knows it.
- `crm.opd_visit.video`: a visit by video is not in the house. Whatever counts, shows or calls people in the house leaves it out (`and not v.video`).
- A test that runs beside others never waits for a hard lock (a new month of `crm.event`, `alter table`): take it with `nowait` and try again, or two tests wait for each other for ever.
- A test of words like "yesterday" sets the clock (`vi.useFakeTimers({ now, toFake: ['Date'] })`), or it fails after midnight.
- Postgres: `null` in `not (a or b)`; `text || null` is null; `now()` is the start of the transaction; qualify every column in a function that returns a table.

## 3. The live database

- Supabase project `yqyfmnemvedpqnkfraro`, also serving the website. Work only in `crm` and `crm_private`.
- Migrations up to **`0221`** are applied. Next number: **0222**. Nothing calls `crm.journey_map` any more since the merge: take its execute right away with the next migration, when nobody wants to go back to the version before. On the live project `0147` is recorded as `0147_theatre_plan`, the file is `0147_book_a_theatre.sql`.
- **The deployed code on `main` uses the same database**, so every migration has to work with the code that is live, until the new code is.
- **Never put DELETE, DROP or TRUNCATE into SQL for the live project**, not even in a trial that rolls back or in a comment. Use `create or replace`, `alter policy`, `revoke`, `deleted_at`.
- Trials: one `do $$ … raise exception 'TRIAL …' $$` block, which always rolls back.
- After a change: security advisor, and the same function read back and compared with the copy.
- Demo data: Shilaj only (30 patients of the story, 90 days of history), made by the staff record "Health1 Demo Data". The other five hospitals are empty. `supabase/seed/demo/99_remove.sql` hides all of it when the owner asks: run it as it is first (it only tries, and names what was entered by hand with a demo login), show him that list, then with `v_try` false. The demo logins end with it, so his own login has to be ready.

## 4. Testing

- `docs/LOCAL_TEST_COPY.md`: the copy at network size, the seeds, the tests that need it. Everything runs there first.
- Two tests must never change whole tables of the copy at the same time: with the shifted clock Postgres does not notice that they block each other. Give a test a hospital of its own, or change only its own patients.
- `tests/model.live.test.ts` runs only with a key for the language model. It has not been run with a real one yet.
- Before every push: `npm run typecheck`, `npm run lint`, `node scripts/check-client-calls.mjs`, `TZ=UTC TEST_DB=… npx vitest run`, the three files in `supabase/tests`, `npm run build`. A migration is applied twice on a clean copy and must change nothing the second time.
- After a change to anything an open screen asks again by itself: `scripts/many-at-once.mjs` (how: `docs/LOCAL_TEST_COPY.md`, "Everybody at once"). At pace 4 the answers have to stay under half a second.
- **The deployed preview can be opened from the build machine**: Vercel's `get_access_to_vercel_url` gives a link that lets a browser in, then `scripts/open-every-page.mjs` signs in and opens every page of the menu. It uses the live database, so only look, with a demo login. Do it before every merge.
- Then open every screen as every role on a production build, computers at 1440 and phones at 360 pixels, and do the saves of the changed pages in a browser.

## 5. Files nothing uses any more (deleting needs the owner's word)

`src/app/(staff)/appointments/CallForms.tsx`, `appointments/SlotPicker.tsx`, `appointments/call-actions.ts`, `cashless/Forms.tsx`, `cockpit/Parts.tsx`, `daycare/DaycareForms.tsx`, `health-checks/HcForms.tsx`, `diagnostics/OrderForms.tsx`, `discharge/DischargeForms.tsx`, `inpatients/StayForms.tsx`, `inpatients/FamilyForms.tsx`, `inpatients/[id]/FamilyCard.tsx`, `inpatients/[id]/VisitorCard.tsx`, `visitors/VisitorForms.tsx`, `ot/OtForms.tsx`, `people/[id]/journey/JourneyRoad.tsx`; `src/components/AppShell.tsx`, `components/charts/ChartsBlock.tsx`, `DashboardLoading.tsx`, `RoleDashboard.tsx`, `RangePicker.tsx`; `components/staff/DoctorDay.tsx`, `HomeWidgets.tsx`, `InsurancePanel.tsx`, `JourneyRail.tsx`, `NavMenu.tsx`, `StaffFrame.tsx`, `StaffShell.tsx`, `TaskRow.tsx`; `src/lib/journey-road.ts`, `orders.ts`, `simple-mode.ts`, `audit.ts`, `pdf-header.ts`, `utils.ts`; `src/connectors/website/index.ts`, `src/connectors/hrms/index.ts`. A few tests still import helpers from some of them.

## 6. What comes next

1. What the owner says after he has seen the pull request.
2. The points of `docs/STATUS.md`, part 3.
3. Connections, one at a time, when the owner has the access: WhatsApp first, as it carries reminders, family messages and links.
