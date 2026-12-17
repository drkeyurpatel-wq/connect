# H1 Connect — build brief for Claude Code

Read this file and `docs/BUILD_PLAN.md` in full before writing any code. `docs/BUILD_PLAN.md` is the product specification. This file is how to build it.

## What this is

H1 Connect is Health1 Hospitals' CRM and patient-journey app: one record per person from first ad click, through lead, appointment, OPD visit, admission, stay, discharge and follow-up. It is a standalone app today and becomes a module of the Health1 HMIS later. Build it so that fusion is a connector swap, never a rewrite (BUILD_PLAN section 3).

## Repository

- Repo: `drkeyurpatel-wq/connect`, default branch `main`, deployed on Vercel.
- Stack already in the repo, keep it: Next.js 14 App Router, TypeScript (strict), Tailwind, shadcn/ui, Supabase (Postgres, Auth, Realtime, Storage), zod.
- Existing code (`src/app/leads`, `login`, `auth`, `api`, `h1connect_schema_p1.sql`, `docs/phase1-spec.md`) is an earlier prototype. Treat it as reference. Reuse what fits the plan; replace what does not.
- Supabase project `yqyfmnemvedpqnkfraro` also serves the Health1 website forms and chatbot in the `public` schema. **Never alter, rename or drop any website table, policy or function in `public`.** Website API routes stay working.
- The same project holds the RoboLapCon 2026 data in `public`: `events` (1 row), `event_polls`, `event_poll_responses`, `event_qa`, `event_qa_upvotes`, `event_live_updates`, `event_certificates`, and the `rlc_*` tables (`rlc_delegates` 822 rows, `rlc_delegate_attendance` 1,324, `rlc_checkin_scans` 1,208, `rlc_whatsapp_messages` 1,512, `rlc_print_jobs` 758, `rlc_cert_print_jobs` 339, `rlc_invite_codes` 201, `rlc_drylab_slots` 90, `rlc_feedback` 43, `rlc_sessions` 23, `rlc_faculty` 11, `rlc_tracks` 6, `rlc_cert_config` 1, and three empty ones). They move into the Events module (`crm.programme_*`, BUILD_PLAN section 22): copy, match every delegate to a `crm.person`, write a before-and-after row-count table to `docs/AUDIT.md`, and drop the old tables only after the owner confirms.
- The MedHackathon feature is removed and must never be recreated. `supabase/migrations/0001_remove_medhackathon.sql` drops its three tables and three functions; apply it first if `public.mh_applications` still exists.
- Other `public` tables: the prototype CRM tables (`leads`, `lead_*`, `agents`, `appointments`, `campaigns`, `centres`, `specialties`, `sla_*`, `whatsapp_*`, `hmis_*_sync`, `lost_reasons`, `audit_log`) are reference for the new `crm` schema. `h1t_tasks` and `h1t_sync_runs` belong to another tool; leave them alone.

## First session: do these in order

1. Tag current `main` as `prototype-v0`.
2. Confirm `CLAUDE.md` and `docs/BUILD_PLAN.md` are present (already committed).
3. Read the existing code and schema. Write `docs/AUDIT.md`: what exists, what is reused, what is replaced, which `public` tables are in live use by the website and events.
4. Write `docs/EVENTS.md` (event names and payloads) and `docs/API.md` (v1 endpoints) from BUILD_PLAN sections 3 and 13 before building screens.
5. Create branch `phase-0-foundation` and start Phase 0 from BUILD_PLAN section 19.

Stop and ask the owner before: deleting any existing file outside `src/app/leads`, changing anything in the `public` schema, adding a paid service, or changing the stack.

## Architecture rules

- All new tables live in Postgres schema `crm`. Expose it through the Supabase API settings; grant per role.
- Every schema change is a numbered SQL file in `supabase/migrations`. No manual dashboard changes. Each migration is reversible or has a noted rollback.
- Row-level security on every table, by centre and role. Run the Supabase security advisor after each migration and fix every finding. Views use `security_invoker = true`.
- Every state change writes one row to `crm.event` (append-only). The journey engine reacts to events: moves stage, starts clocks, creates tasks, queues messages. Staff screens call server actions that write events; they never update stage columns directly.
- One `crm.task` table backs every work queue. One target-time and escalation engine serves every stage.
- Stages, checklists, target times, lost reasons, delay reasons, message templates and scoring rules are configuration tables with admin screens. Nothing of this kind is hard-coded.
- Each outside system is an adapter in `src/connectors/<name>` with the same interface: `handleInbound`, `send`, `healthCheck`. Until a connector is live, the same event is raised by a staff action. Stub connectors return realistic test data.
- Webhooks: verify signature, store the raw body in `crm.webhook_inbox`, then process. Retries with back-off; failures land in a review queue.
- Secrets only in environment variables. Update `.env.example` with every new key. Never commit a secret.
- Business rules run on the server (server actions, route handlers, SQL functions). The browser only displays and submits.
- Reporting reads from views and summary tables, never from ad-hoc queries in screens.

## Folder layout

```
src/app/(staff)/...        role work lists, boards, Patient 360, cockpits
src/app/(public)/...       landing pages, forms, bedside QR, review links
src/app/api/v1/...         public API and webhooks
src/modules/<stage>/...    acquire, convert, admit, stay, discharge, after, network
src/engine/...             events, journey, tasks, sla, notifications
src/connectors/...         meta, google-ads, whatsapp, telephony, claimone, hrms, ...
src/lib/...                supabase clients, auth, permissions, formatting
supabase/migrations/...    numbered SQL
supabase/seed/...          centres, specialities, consultants, roles, sample patients
docs/...                   BUILD_PLAN, AUDIT, EVENTS, API, staff guides
tests/...                  one test per main path
```

## Product rules that override convenience

- One person, one Health1 ID, for life. Duplicate check (mobile + name + date of birth) at every entry point. A mobile number can belong to several family members.
- The common filter bar (centre, team, speciality, consultant, payer, source, date range) is one shared component used on every list and dashboard; the selection persists across screens.
- Every number on a dashboard opens the list of patients behind it.
- Staff login is mobile number + PIN. Patients never get an OTP; patient-facing pages open from a signed link.
- Floor screens are phone-first: large touch targets, one primary action, plain labels. Labels support English, Gujarati and Hindi through a translation table.
- Staff are of varied education levels. Use everyday words ("Waiting for bill", not "Pending RCM adjudication"). No dead buttons, no placeholder screens in a merged branch.
- Amounts: stored as integer paise, shown in Indian format (₹3,45,000; ₹3.9 L). Times stored in UTC, shown in IST.
- Referrer module records relationships and outcomes only. No fee, commission or payout fields.
- Only hashed identifiers and stage names go to Meta or Google. Never diagnosis, speciality, procedure or amount.
- Every read and write of patient data is written to `crm.audit_log`.
- Use "Health1" in all user-facing text. Never the abbreviation "H1N1".
- Wall-screen views mask patient names.

## Working method

- One phase per branch (`phase-0-foundation`, `phase-1-leads`, ...). Within a phase, build one vertical slice at a time: migration, RLS, server action, screen, seed data, test.
- Before every push: `npm run typecheck`, `npm run lint`, `npm run build`. A failing build is never pushed.
- One change, one push, one verification. After a deploy, open the Vercel preview and walk the main path.
- Each slice ends with a short entry in `docs/CHANGELOG.md`: what was built, how to test it, what is stubbed.
- Each phase ends with a `docs/guides/<phase>.md` staff guide and a check against that phase's "Done when" line in BUILD_PLAN section 19. Merge to `main` only then.
- If the plan is silent or two parts conflict, pick the simpler option for staff, note the choice in `docs/DECISIONS.md`, and continue.
- The Events module uses tables named `programme_*`. `crm.event` is the system event log and is unrelated to conferences.
- Do not build ahead: features from a later phase wait for their phase, except tables and events that an earlier phase must leave room for.

## Phase 0 checklist (start here)

- [ ] Environments: development, staging, production; `.env.example` complete
- [ ] `crm` schema, migration tooling, seed scripts
- [ ] Masters: centre, ward, bed, theatre, speciality, team, consultant, staff, role, permission, payer
- [ ] Seed: Shilaj, Vastral, Modasa, Gandhinagar; Shilaj teams Alpha and Bravo with their specialities
- [ ] Auth: mobile + PIN, role and centre switcher, session timeout, HRMS staff sync stub
- [ ] Person, household, identifiers, consent, duplicate check and merge with log
- [ ] Event table, journey definitions, stage rules, task table, target-time and escalation engine, notification queue
- [ ] Common filter bar, list and board components, Patient 360 shell with timeline
- [ ] RoboLapCon 2026 data copied into `crm.programme_*` with delegates matched to `crm.person`; row counts reported
- [ ] Audit log on all reads and writes
- [ ] Admin screens for masters, journeys, checklists, target times, fixed lists
- [ ] Demo: create a person, merge a duplicate, run a dummy journey with tasks and an escalation firing

Then continue with Phase 1 (lead to appointment) from BUILD_PLAN section 19.
