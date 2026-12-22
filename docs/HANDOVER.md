# Health1 Connect: handover for the next build session

Written 21 Dec 2026, at commit `b940ac3` on branch `claude/compassionate-brahmagupta-p0now4`, draft pull request `drkeyurpatel-wq/connect#1`.

Read `CLAUDE.md` and `docs/BUILD_PLAN.md` first; they are the brief and the specification. This file says where the build stands, how the work has been done so far, and what to do next. `docs/CHANGELOG.md` has one entry per slice (newest first) with what was built, how it was tested and what is stubbed; `docs/DECISIONS.md` has every choice made where the plan was silent; `docs/SECURITY_REVIEW.md` has the security findings and what is still open.

## 1. The owner and how he wants the work done

- Owner: Dr Keyur Patel (CMD). He is not a developer. Write to him in plain words, lead with what now works, then how it was tested, then what is not there.
- **Keep building without pausing.** He said: "continue building the app.. don't pause for trivial stuff that can be done later" and "Every thing consider autoapproved". Pick sensible defaults, record them in `docs/DECISIONS.md`, report afterwards. Do not end a turn on a small question.
- Still ask before the things `CLAUDE.md` lists: changing anything in the `public` schema, deleting an existing file outside `src/app/leads`, adding a paid service, changing the stack. (He has since approved, once each: deleting the prototype API routes, and the settings-only fixes in `public` of migration `0074`. Those approvals do not extend to anything new.)
- Never raise the PIN link again unless he asks. His own first sign-in on the preview is still untested, by his choice ("I will check later").
- Be honest about limits: every report says what was not tested and what is a first draft (for example the Gujarati and Hindi wording, and the outcome questions).

## 2. Where the build stands

Phases 0 to 4 are built. Phase 5 and 6 are built as far as they can be without outside accounts. Phase 7 (connectors, HMIS) is not started. 74 migrations, about 150 screens, 39 unit tests.

| Area | Built | Waiting or missing |
| --- | --- | --- |
| Foundation | crm schema, masters, mobile + PIN sign-in, roles, person/household/consent, duplicate check and merge, event log, journey engine, tasks, target times and escalation, audit log, admin lists, filter bar | Separate staging and development databases; HRMS sync is a stub |
| Lead to appointment | Lead inbox, scoring, assignment, lead API with keys, website intake (reads the website tables, changes nothing in them), Meta/Google lead webhooks, appointments, WhatsApp inbox on a test stub, LeadSquared import | Real WhatsApp provider; Meta/Google keys; telephony (DialShree) |
| Call centre | Call-log upload, matching, missed-call tasks, recordings in a private store with every play logged, versioned scorecard, manual scores with override, agent cards | Transcripts, summaries, automatic scores (need the speech-to-text engine; AI model already approved); DialShree sync |
| OPD to admission | Check-in, token, queue, waiting-room screen, outcomes, admission case, estimates with versions, discount approval, pre-admission checklist | Tariff master and estimate PDF; cashless desk payer check |
| Admission and stay | Bed board, holds, arrival, admission, ward handover, in-patient board, daily plan, flags, theatre board with case clock, diagnostics queue, service requests, bedside rounds, complaints, cross-consults, shift handover, 7-day bed forecast | Room upgrade requests (need tariff); interim bill amounts |
| Discharge and after | Discharge board and step clocks, follow-up plans, day-1 list, surveys, service recovery, review links, recall rules, re-admission alert, outcome questions at day 90/180/365 | Family WhatsApp updates; patient answering on their own phone for outcomes; home care handover |
| Marketing | Campaigns with QR and short links, spend ledger, public enquiry form, landing-page builder (3 languages), marketing numbers with drill-down, alerts, reviews list | Ad spend sync and offline conversions; social calendar and inbox; call-tracking numbers; A/B pages; pictures on pages |
| Events | Events tab with RoboLapCon 2026 (822 delegates) and any new event; public registration page; QR scan check-in; badges; certificates; delegate download; wall screen | Online payment; sending badges/certificates/messages |
| Cockpits and network | Centre cockpit, consultant grid, "My numbers" for a doctor, 11 reports with comparison to the days before and Excel download, morning list, referring doctors with visits and referred patients, corporate accounts and contracts | Revenue anywhere (no bills); team pages (Alpha/Bravo have no specialities, by the owner's choice); morning brief and 8 pm summary on WhatsApp; AI features |
| Across the app | Gujarati and Hindi labels from one word list with a switch per person; installable on a phone; bedside rounds work offline | Native-speaker check of the wording; offline checklists |

## 3. Next steps, in order

1. ~~Close the event log~~ Done 21 Dec 2026 (`0075`, `0076`, see CHANGELOG). Screens read events through `crm.timeline()`; never read `crm.event` directly from a screen again. Next migration number: `0091`.
2. ~~Referring doctor's own link~~ Done 21 Dec 2026 (`0077`, page `/r/<link>`).
3. ~~Offline checklists~~ Done 21 Dec 2026 (`0082`, `src/lib/checklist-queue.ts`).
4. Other leftovers that need nobody: outcome-score report by doctor; patient self-answer for outcome questions; editing the days of a questionnaire and the certificate signature names on screen; a contract-ending task; camp screening capture; more office screens in the word list.
5. Things that need the owner or others (ask once, do not block on them): WhatsApp provider and numbers; DialShree API and a sample call-log export; speech-to-text engine and its cost; Meta/Google/Google Business Profile access; call centre working hours; real wards, beds, theatres, doctors and prices for Shilaj; a native speaker for the labels; the Medical Director for the outcome questions; longer PINs or a second step for group roles; in Supabase Auth, confirm email sign-up is off and switch on leaked-password protection; the `prototype-v0` tag on commit `e094916` and making the repository private (this session cannot push tags).

## 4. How the work is done (follow this)

**One slice at a time**: migration, access rules, server action, screen, test, guide, changelog, push. Before every push: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Then add one line for the slice to the pull request body (insert it before the line "- Each slice has an entry in `docs/CHANGELOG.md`").

**Database**

- Supabase project `yqyfmnemvedpqnkfraro`. There is only this one database, and it is live for the website. All new work is in schema `crm` (API-exposed) and `crm_private` (security-definer workers). Thin `language sql` wrappers in `crm` call the workers.
- Apply a migration with the Supabase tool `apply_migration`, and save the same SQL as `supabase/migrations/NNNN_name.sql` with a header comment (what it does, rollback). Next number: `0091`.
- **Never put DELETE or DROP in any SQL, even in a test that rolls back.** Supabase asks the owner to confirm, the prompt times out, and the tool is unusable for that turn. Use `create or replace`, `alter policy`, `revoke`/`grant`, and soft delete (`deleted_at`).
- New table pattern: `id`, `centre_id`, `created_at`, `created_by`, `updated_at`, `deleted_at`; `touch_updated_at` trigger; row-level security on; policies; `revoke insert, update, delete … from authenticated` when writes go through functions (default privileges grant them otherwise); then `select crm_private.attach_audit();`.
- Permission helpers: `crm_private.current_staff_id()`, `can(permission, centre)`, `can_any(permission)`, `sees_centre(centre)`. `can(p, null)` is true only for a group-level holder.
- Every state change writes an event: `crm_private.write_event(name, centre, subject_type, subject_id, payload, person_id, health1_id, …)`. Add new event names to `docs/EVENTS.md`.
- Tasks: `crm_private.create_task(task_type, centre, person, instance, subject_type, subject_id, event, correlation)` and `finish_task(task, 'done'|'cancelled', note, source, corr, caus)`.
- Scheduled jobs (pg_cron): target sweep, event partition, webhook retry, website pull, lead reassign, follow-up release, recall generate, outcome generate.
- Known traps: `text[] || 'literal'` fails (use `array_append`); `now()` is the transaction's time (use `clock_timestamp()` to order rows written together); `row_number() … filter` is invalid; a `returns table` function makes its column names ambiguous in the body, so qualify every column; `execute_sql` with several statements returns only one result.

**Testing against the live database**

- Database checks: one `do $$ … raise exception 'TEST RESULTS (rolled back):%', out; end $$` block per slice through `execute_sql`. It always rolls back. To act as a signed-in person inside it: `perform set_config('request.jwt.claims', json_build_object('sub', <auth uid>, 'role', 'authenticated')::text, true); set local role authenticated;` and `reset role` to go back. Wrap values in `coalesce(…, 'NULL')` so the output never vanishes.
- Test login (kept switched off between uses): staff id `4326fef0-f0cf-4a44-a8ef-07f9daf62120`, auth uid `39f409cb-a8bb-4117-98ad-5ebbb911a510`, mobile ending 0001, role app admin for all centres. Switch on with `update crm.staff set active = true …` and `update crm.staff_role set active = true where staff_id = … and deleted_at is null`; switch both off again after. Its PIN is not written here; issue a new PIN link with `crm_private.issue_pin_link(<staff id>)` and set one when needed. The app admin does not hold `export.bulk`.
- Test doctor `be73eada-b650-4cc2-81cb-73e8f2a43945` (Anesthesia, Shilaj), ward `ZZW`, beds `ZZ-%`, theatre `ZZT1`: all switched off; switch on by UPDATE for a walk, off after.
- Browser walks: the build machine cannot reach Supabase directly from the browser, so a 12-line Node relay on `localhost:54321` forwards to the project (run it with `NODE_USE_ENV_PROXY=1`); build with `NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321` and the publishable key from `.env.example`, `next start -p 3111`, and drive it with Playwright at a 390-pixel width. Use a production build, not dev mode. The relay and the walk scripts lived in the session's scratch folder and are gone; recreate them.
- Clean up after every walk by UPDATE only: soft-delete practice rows, cancel their open tasks, switch the test login off. Then check `select last_value from crm.health1_id_seq` and write the next real Health1 ID in the changelog. It is at 931 now, so **the next real person gets `H1-00000932`**.

**Code**

- Next.js 14.2.35 App Router, TypeScript strict, Tailwind, `@supabase/ssr`. Server actions call the database with the signed-in person's own session; the database enforces every rule. No screen uses the service-role key.
- Screens are flat under `src/app/<area>` (not yet moved to the `(staff)`/`(public)` groups of the brief).
- Public paths (no sign-in): `/login`, `/set-pin`, `/auth/*`, `/go`, `/enquire`, `/p`, `/b`, `/s`, `/api/v1/*`, `/api/webhooks/*`, `/api/public/*`, `/api/health`. The anonymous database client must keep `cache: 'no-store'`.
- Settings lists are described in `src/lib/admin/lists.ts`; add a list there for any new configuration table.
- Labels: staff screens are translated in the browser from `crm.translation` by their exact English text (`src/components/staff/ScreenWords.tsx`). When adding a floor screen, add its labels to `supabase/seed/translations.tsv`, regenerate `translations.sql`, and load the new rows.

## 5. State of the live database

- Only one live staff member: Keyur Patel (App admin, mobile ending 2505), with no PIN set. Every other staff row is a switched-off test row.
- 822 live people, all RoboLapCon delegates. No real wards, beds, theatres, consultants, campaigns, referrers or review links. Shilaj's teams Alpha and Bravo exist with no specialities.
- Centres: Shilaj, Vastral, Modasa, Gandhinagar, Himmatnagar, Palanpur.
- Practice rows (names starting `ZZ`) are soft-deleted. Three finished test tasks with no person still count in the "Work done in time" report. Two 8 KB test audio files sit in the private `call-recordings` bucket (removing them needs a delete the owner must approve).
- The old `public` schema: the website tables and the lead relay are untouched and working; the RoboLapCon and MedHackathon tables are gone (copied or dropped with the owner's word); the prototype CRM tables remain, empty.

## 6. Deploys

- **Demo data (22 Dec 2026):** Shilaj holds demo wards, beds, theatres, doctors "(demo)" and 30 made-up patients, all created by staff "Health1 Demo Data" (+919000000090). Remove with `supabase/seed/demo/99_remove.sql`. The internal helper `crm_private.demo_patient` (owner-only) remakes patients. Health1 IDs H1-00001031 to 1060 are demo; the next real person gets H1-00001061.

- **21 Dec 2026: the Preview environment in Vercel has no Supabase settings.** Every data screen on the preview fails with "supabaseUrl is required" (seen in Vercel runtime errors). The owner must add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to Preview and redeploy. This session cannot read or change Vercel settings (403). The preview can be fetched with the Vercel tool `web_fetch_vercel_url`.

Vercel builds a preview for every push to the pull request; all have been "Ready" so far. Nothing has been walked on the preview by a person. `main` still holds the prototype; do not merge until the owner has seen the preview and says so.
