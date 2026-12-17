# H1 Connect — audit of the repository and database

Taken on 17 Dec 2026 from `main` at `e094916` (tagged `prototype-v0`) and from Supabase project `yqyfmnemvedpqnkfraro`. Every database figure is an exact `count(*)` read on that day. Nothing in the database was changed to produce this document.

## 1. Summary

- The prototype is a thin lead-inbox scaffold: 3,500 lines, 19 routes, no tests. It builds, type-checks and lints clean.
- The prototype never carried real work. `public.leads` holds 0 rows; only its seed lists (centres, specialities, sources, stages, lost reasons) hold data.
- The live data in this project is RoboLapCon 2026 (822 delegates and their attendance, scans, messages and print jobs) and one website appointment request.
- The MedHackathon tables and functions are still in the database. `0001_remove_medhackathon.sql` is in the repo and has not been applied.
- Six things in the brief do not match what is in the database. They are listed in section 7 and need the owner's call.

## 2. Code in the repository

| Path | What it does | Verdict |
| --- | --- | --- |
| `src/lib/supabase/{browser,server,service}.ts` | Supabase clients for browser, server and service role | **Reuse**, extended to select the `crm` schema |
| `src/lib/webhook-verify.ts` | Constant-time HMAC and Meta signature checks | **Reuse** inside `src/connectors/*` |
| `src/lib/utils.ts` | `cn()` class helper | **Reuse** |
| `src/lib/pdf-header.ts`, `src/lib/logo-base64.ts` | Health1 header for exported documents | **Reuse** when estimates and certificates are built |
| `src/middleware.ts` | Redirects signed-out users to `/login`; lets `/api/webhooks`, `/api/public`, `/api/health` through | **Reuse the shape**; session check is rewritten for mobile + PIN and `/api/v1` |
| `src/app/api/health/route.ts` | Health check | **Reuse**, moved to `/api/v1/health` |
| `src/lib/auth.ts` | Loads the signed-in user from `public.agents` with three roles (admin, manager, agent) | **Replace**: 19 roles, per-centre access, role switcher, from `crm.staff` |
| `src/lib/audit.ts` | Writes a read entry to `public.audit_log` | **Replace**: writes to `crm.audit_log` |
| `src/app/login`, `src/app/auth/callback` | Email + password and email magic link | **Replace**: mobile number + PIN |
| `src/components/AppShell.tsx` | Side menu | **Replace**. Seven of its ten links point at pages that do not exist (`/pipeline`, `/my-tasks`, `/reports/*`, `/settings/*`, `/audit`) |
| `src/app/page.tsx` | Dashboard with three counters | **Replace** by role home screens |
| `src/app/leads/*` | Lead list, lead detail, new-lead form | **Replace** in Phase 1 (lead inbox). Kept as reference until then |
| `src/app/api/leads/*` | List, create, read, assign, change stage, add activity, send WhatsApp, register in HMIS | **Replace**. The stage route updates `leads.stage_id` directly, which the event rule forbids. Zod schemas are reference for Phase 1 |
| `src/app/api/dashboard/*` | Pipeline, SLA and agent-performance queries run from the route | **Replace**: reporting reads from views |
| `src/app/api/webhooks/{meta-leads,google-leads,aisensy,hmis-event}` | Inbound webhooks that write straight to tables | **Replace** by connectors that store the raw body in `crm.webhook_inbox` first. Payload parsing is reference |
| `src/app/api/webhooks/website-form`, `src/app/api/public/leads` | API-key form intake that inserts into `public.leads` | **Keep working as is** until the Phase 1 intake replaces it (see 4.2) |
| `h1connect_schema_p1.sql` | The prototype schema | **Reference** for `crm`; not applied again |
| `docs/phase1-spec.md`, `DEPLOY.md`, `README.md` | Prototype spec and deploy notes | **Reference**. They describe the old four-phase plan; `README.md` and `DEPLOY.md` are rewritten at the end of Phase 0 |

Other findings in the code:

- shadcn/ui is named in the stack but is not installed (no `components.json`, no `components/ui`). It is set up in Phase 0.
- `.env.example` lacks `WEBSITE_FORM_API_KEY`, which the form route reads. It lists `CRON_SECRET`, which nothing reads.
- `next.config.mjs` allows server actions from `h1connect.vercel.app`; the live address in the plan is `connect-two-gamma.vercel.app`.
- `.env.example` and `DEPLOY.md` contain the Supabase publishable key. That key is public by design and is safe under row-level security. No secret key is in the repository.
- There are no tests and no `supabase/seed` folder.
- The repository is still public. Section 21 of the plan asks for it to be private before the build.

## 3. Database: how it got here

The project has 62 applied migrations in `supabase_migrations`, all made from the dashboard or a tool between 19 Apr and 13 Jul 2026. None of them is in the repository. The repository holds one migration file, `0001_remove_medhackathon.sql`, which is not applied.

| Dates | Migrations | What they built |
| --- | --- | --- |
| 19 Apr 2026 | 7 | Prototype CRM tables, policies and seed lists |
| 20 Apr 2026 | 2 | `h1t_tasks`, `h1t_sync_runs` (another tool) |
| 27 Apr to 22 Jun 2026 | 44 | RoboLapCon: `rlc_*`, `events`, `event_*`, 44 functions |
| 16 May to 1 Jul 2026 | 7 | MedHackathon (to be removed) |
| 13 Jul 2026 | 3 | Website forms, LeadSquared relay, website chat |

Schemas present: `public`, `private` (one table, `integration_secrets`), and the Supabase system schemas. There is no `crm` schema yet.

## 4. `public` tables by owner

### 4.1 Website (never altered, renamed or dropped)

| Table | Rows | Used by |
| --- | --- | --- |
| `appointments` | 1 | Website appointment form. Anonymous insert only |
| `contact_messages` | 0 | Website contact form |
| `second_opinion_requests` | 0 | Website second-opinion form |
| `career_applications` | 0 | Website careers form |
| `newsletter_subscribers` | 0 | Website newsletter sign-up |
| `chatbot_leads` | 0 | Website chatbot hand-off |
| `chat_sessions`, `chat_messages` | 0, 0 | Website chat history. No policies, so server access only |

Also the website's: function `notify_leadsquared_relay` with triggers on `appointments`, `contact_messages`, `second_opinion_requests` and `chatbot_leads` (each new row is relayed to LeadSquared through `pg_net`), and `private.integration_secrets`.

All eight tables were created on 13 Jul 2026 and are wired to the live site. The low counts mean little traffic has arrived through them yet, not that they are unused.

### 4.2 Prototype CRM (reference for `crm`)

| Table | Rows | Note |
| --- | --- | --- |
| `centres` | 6 | Shilaj, Vastral, Modasa, Gandhinagar, Udaipur, Himmatnagar |
| `specialties` | 30 | Seed list |
| `lead_sources` | 10 | Seed list |
| `lead_stages` | 9 | Seed list |
| `lost_reasons` | 8 | Seed list |
| `sla_policies` | 1 | 15-minute first response |
| `agents` | 1 | The first user, made admin by the bootstrap trigger |
| `leads`, `lead_activities`, `lead_stage_history`, `lead_assignments` | 0 | Never used |
| `campaigns`, `doctors`, `sla_events` | 0 | Never used |
| `whatsapp_messages`, `whatsapp_templates` | 0 | Never used |
| `hmis_patient_sync`, `hmis_appointment_sync` | 0 | Never used |
| `audit_log` | 4,304 | 4,303 rows were written by RoboLapCon triggers; 1 by the prototype |

Functions: `is_admin`, `is_manager`, `has_centre_access`, `is_lead_owner`, `audit_row_change`, `handle_new_auth_user`, `set_updated_at`, `update_updated_at`.

The repo's form routes (`/api/public/leads`, `/api/webhooks/website-form`) insert into `public.leads`. With 0 rows there, no site is posting to them today.

### 4.3 RoboLapCon 2026 (moves to `crm.programme_*`)

| Old table | Rows before | New table | Rows after |
| --- | --- | --- | --- |
| `events` | 1 | `programme` | pending |
| `rlc_delegates` | 822 | `programme_registration` (+ `crm.person`) | pending |
| `rlc_delegate_attendance` | 1,324 | `programme_registration` day rows | pending |
| `rlc_checkin_scans` | 1,208 | `programme_checkin` | pending |
| `rlc_whatsapp_messages` | 1,512 | `programme_message` | pending |
| `rlc_print_jobs` | 758 | `programme_certificate` (badge jobs) | pending |
| `rlc_cert_print_jobs` | 339 | `programme_certificate` | pending |
| `rlc_invite_codes` | 201 | `programme_category` / registration codes | pending |
| `rlc_drylab_slots` | 90 | `programme_session` slots | pending |
| `rlc_feedback` | 43 | `survey_response` linked to the programme | pending |
| `rlc_sessions` | 23 | `programme_session` | pending |
| `rlc_faculty` | 11 | `programme_faculty` | pending |
| `rlc_tracks` | 6 | `programme_session` tracks | pending |
| `rlc_cert_config` | 1 | `programme` settings | pending |
| `rlc_certificates`, `rlc_sponsors`, `rlc_whatsapp_templates` | 0, 0, 0 | `programme_certificate`, `programme_sponsor`, `message_template` | pending |
| `event_polls` | 59 | see section 7, item 4 | pending |
| `event_poll_responses` | 45 | see section 7, item 4 | pending |
| `event_qa` | 3 | see section 7, item 4 | pending |
| `event_qa_upvotes`, `event_live_updates`, `event_certificates` | 0, 0, 0 | see section 7, item 4 | pending |

The "Rows after" column is filled in when the copy runs in Phase 0.

Facts that shape the delegate match:

- 822 delegates, 822 distinct phone numbers, no blank phone. Every delegate can be matched or created as a person by mobile and name.
- 277 delegates have no email.
- Status: 678 registered, 106 pending, 36 rejected, 2 cancelled. All 822 are copied; status is carried over.
- No date of birth was collected, so the duplicate check runs on mobile and name only for these rows.

Also RoboLapCon's: views `events_public`, `rlc_sponsors_public`, and 44 `rlc_*` / `event_*` functions that the RoboLapCon site calls. They stay until the owner confirms the old tables can go.

### 4.4 MedHackathon (to be removed)

| Object | State |
| --- | --- |
| `medhack_registrations` | 0 rows |
| `mh_applications` | 0 rows |
| `mh_admin_config` | 1 row (the admin panel setting) |
| `mh_list_applications`, `mh_set_status`, `mh_submit_application` | Present |

`0001_remove_medhackathon.sql` stops if either registration table holds rows. Both are empty, so it will run. It is not applied yet (section 7, item 1).

### 4.5 Another tool (left alone)

`h1t_tasks` 30 rows, `h1t_sync_runs` 2 rows, function `h1t_set_updated_at`.

## 5. What the new build keeps from the prototype schema

- The seed lists (centres, specialities, sources, stages, lost reasons) are the starting content for the `crm` configuration tables, corrected to the plan's lists (for example, the plan's eight lead stages and seven closing reasons).
- The audit trigger idea (`audit_row_change`) carries over to `crm.audit_log`.
- The centre-access helper idea (`has_centre_access`) carries over, rewritten for roles per centre.
- Nothing else is reused. The prototype has no person record, no event log, no task table and no journey configuration, which are the core of the plan.

## 6. Security advisor

Not run for this audit, because nothing was changed. It is run after the first `crm` migration and after each one that follows, as the brief requires.

## 7. Points that need the owner's decision

1. **MedHackathon removal.** The brief says to apply `0001` first; it also says to ask before changing anything in `public`. The tables are empty apart from one settings row. Waiting for a yes.
2. **`public.appointments` is a website table.** The brief lists it with the prototype CRM tables. It was created by the website-forms migration, takes anonymous inserts from the site and relays to LeadSquared. It is treated here as a website table and will not be touched.
3. **`public.audit_log` is shared.** RoboLapCon triggers wrote 4,303 of its 4,304 rows. It cannot be dropped with the prototype tables while the `rlc_*` tables exist. Proposed: copy the RoboLapCon rows into `crm.audit_log` with the rest of the event data.
4. **Polls and Q&A have no home in the plan.** Section 22 lists ten `programme_*` tables; none holds live polls (59), poll answers (45) or audience questions (3). Proposed: add `programme_poll`, `programme_poll_response` and `programme_question` so nothing is lost.
5. **Six centres are seeded, the plan names four.** Udaipur and Himmatnagar exist in `public.centres`. Proposed: seed all six in `crm.centre`, with Udaipur and Himmatnagar switched off until they go live.
6. **Migration numbering.** The database holds 62 timestamp-named migrations that are not in the repo; the repo uses `0001_…`. Proposed: keep four-digit numbers in the repo for `crm`, and record the existing 62 in this document as history rather than re-creating them as files.

Two more for information:

- The repository is public; the plan asks for private. Only the owner can change this in GitHub settings.
- One Supabase project exists. The plan asks for separate development, staging and production. This is the first Phase 0 question.
