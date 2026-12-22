# H1 Connect — audit of the repository and database

Taken on 17 Dec 2026 from `main` at `e094916` (tagged `prototype-v0`) and from Supabase project `yqyfmnemvedpqnkfraro`. Every database figure is an exact `count(*)` read on that day. Nothing in the database was changed to produce this document.

## 1. Summary

- The prototype is a thin lead-inbox scaffold: 3,500 lines, 19 routes, no tests. It builds, type-checks and lints clean.
- The prototype never carried real work. `public.leads` holds 0 rows; only its seed lists (centres, specialities, sources, stages, lost reasons) hold data.
- The live data in this project is RoboLapCon 2026 (822 delegates and their attendance, scans, messages and print jobs) and one website appointment request.
- The MedHackathon tables and functions were removed on 17 Dec 2026 by `0001_remove_medhackathon.sql`, on the owner's instruction.
- Six things in the brief did not match what is in the database. Section 7 lists them with the owner's answers.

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

### 4.3 RoboLapCon 2026 (moved to `crm.programme_*`; old tables dropped 17 Dec 2026)

| Old table | Rows before | New table | Trial copy (rolled back) | Rows after |
| --- | --- | --- | --- | --- |
| `events` | 1 | `programme` | 1 | 1 |
| `rlc_delegates` | 822 | `programme_registration` (+ 822 `crm.person`) | 822 | 822 |
| `rlc_delegate_attendance` | 1,324 | `programme_attendance` | 1,324 | 1,324 |
| `rlc_checkin_scans` | 1,208 | `programme_checkin` | 1,208 | 1,208 |
| `rlc_whatsapp_messages` | 1,512 | `programme_message` | 1,512 | 1,512 |
| `rlc_print_jobs` | 758 | `programme_print_job` (badge) | 758 | 758 |
| `rlc_cert_print_jobs` | 339 | `programme_print_job` (certificate) | 339 | 339 |
| `rlc_invite_codes` | 201 | `programme_invite_code` | 201 | 201 |
| `rlc_drylab_slots` | 90 | `programme_slot` | 90 | 90 |
| `rlc_feedback` | 43 | `programme_feedback` | 43 | 43 |
| `rlc_sessions` | 23 | `programme_session` | 23 | 23 |
| `rlc_faculty` | 11 | `programme_faculty` | 11 | 11 |
| `rlc_tracks` | 6 | `programme_track` | 6 | 6 |
| `rlc_cert_config` | 1 | `programme.settings` (signatories) | 1 | 1 |
| `rlc_certificates`, `rlc_sponsors`, `rlc_whatsapp_templates` | 0, 0, 0 | `programme_certificate`, `programme_sponsor`, none | 0, 0, 0 | 0, 0, 0 |
| `event_polls` | 59 | not copied (owner, 17 Dec 2026) | not copied | deleted with the old tables |
| `event_poll_responses` | 45 | not copied (owner, 17 Dec 2026) | not copied | deleted with the old tables |
| `event_qa` | 3 | not copied (owner, 17 Dec 2026) | not copied | deleted with the old tables |
| `event_qa_upvotes`, `event_live_updates`, `event_certificates` | 0, 0, 0 | not copied (owner, 17 Dec 2026) | not copied | deleted with the old tables |

Trial copy, 17 Dec 2026: `crm_private.copy_robolapcon()` was run inside a transaction and rolled back, to check the counts first.

Real copy, 17 Dec 2026, on the owner's word: the same function was run once and every "Rows after" figure was counted in the database afterwards. All match. The old `public` tables were not changed by the copy.

Old tables dropped, 17 Dec 2026, on the owner's word (`0010`, `0011`): 23 tables, 2 views, 53 functions and 14 types. The migration checked the counts again before dropping and used no CASCADE. `public` now has 29 tables: the website's, the prototype's, `audit_log` and the two `h1t_*` tables, all untouched. Polls (59), poll answers (45) and audience questions (3) went with the old tables, as the owner decided. The RoboLapCon website's database calls no longer work.

- 822 delegates gave 822 people, `H1-00000001` to `H1-00000822` in order of registration. None matched an existing person, because `crm.person` was empty. The real copy gave the same result, and wrote 1,644 events (one `person.created` and one `programme.registration.created` per delegate, dated at the time of registration).
- 819 people have a usable mobile; 545 have an email (277 delegates gave none).
- 4 delegates are marked "needs review": three typed an 11-digit mobile and one typed a number in the name box. Each still gets a person; the mobile as typed is kept on the registration. None of the four checked in.
- 1,511 of 1,512 messages link to a person; one message had no delegate.
- Registration status carried over: 678 registered, 106 pending, 36 rejected, 2 cancelled.
- Old row ids are kept as the new ids, so any row can be traced back.
- Not carried over: the raw replies from the WhatsApp provider, and the login ids of the staff who made each row (those logins are not `crm.staff`).
- `public.audit_log` was kept. Its 4,303 RoboLapCon rows are still there (4,304 rows in all) and are not copied into `crm`.

The "Rows after" column is filled in when the copy runs in Phase 0.

Facts that shape the delegate match:

- 822 delegates, 822 distinct phone numbers, no blank phone. Every delegate can be matched or created as a person by mobile and name.
- 277 delegates have no email.
- Status: 678 registered, 106 pending, 36 rejected, 2 cancelled. All 822 are copied; status is carried over.
- No date of birth was collected, so the duplicate check runs on mobile and name only for these rows.

Also RoboLapCon's: views `events_public`, `rlc_sponsors_public`, and the `rlc_*` / `event_*` functions that the RoboLapCon site called. All dropped on 17 Dec 2026 with the tables.

### 4.4 MedHackathon (removed)

Before removal: `medhack_registrations` 0 rows, `mh_applications` 0 rows, `mh_admin_config` 1 settings row, and functions `mh_list_applications`, `mh_set_status`, `mh_submit_application`.

`0001_remove_medhackathon.sql` was applied on 17 Dec 2026 after the owner said to delete MedHackathon completely. A check afterwards found no `mh_*` or `medhack*` table or function left. `public` now holds 52 tables.

### 4.5 Another tool (left alone)

`h1t_tasks` 30 rows, `h1t_sync_runs` 2 rows, function `h1t_set_updated_at`.

## 5. What the new build keeps from the prototype schema

- The seed lists (centres, specialities, sources, stages, lost reasons) are the starting content for the `crm` configuration tables, corrected to the plan's lists (for example, the plan's eight lead stages and seven closing reasons).
- The audit trigger idea (`audit_row_change`) carries over to `crm.audit_log`.
- The centre-access helper idea (`has_centre_access`) carries over, rewritten for roles per centre.
- Nothing else is reused. The prototype has no person record, no event log, no task table and no journey configuration, which are the core of the plan.

## 6. Security advisor

Run on 17 Dec 2026 after migrations `0002` and `0003`, and again after `0004` to `0007`.

| Where | Findings |
| --- | --- |
| `crm`, `crm_private` | 0 (one note after `0005`, a key table with no policy, fixed by `0007`) |
| `public` (website and RoboLapCon objects) | 120: 1 security-definer view, 100 security-definer functions open to anonymous or signed-in callers, 10 functions without a fixed search path, 5 tables with row-level security and no policy, 3 extensions in `public`, 1 sign-in setting |

The `public` findings belonged to the website and RoboLapCon objects. After the RoboLapCon objects were dropped on 17 Dec 2026 the count fell from 120 to 29, all on website and prototype objects that this build must not alter; `crm` and `crm_private` stay at 0.

## 7. Points raised with the owner, and the answers (17 Dec 2026)

| # | Point | Answer |
| --- | --- | --- |
| 1 | Apply `0001_remove_medhackathon.sql`? | Yes, delete MedHackathon completely. Done |
| 2 | `public.appointments` is a website table, though the brief lists it with the prototype | Treated as a website table. See the open point below |
| 3 | `public.audit_log` is shared: RoboLapCon triggers wrote 4,303 of its 4,304 rows | Open: copied to `crm.audit_log` with the RoboLapCon move unless told otherwise |
| 4 | Polls (59), poll answers (45) and audience questions (3) have no home in the plan | Delete them. They are not copied and go with the old tables |
| 5 | Six centres were seeded, the plan names four | Shilaj, Vastral, Modasa, Gandhinagar, Himmatnagar and Palanpur. Udaipur is removed |
| 6 | Where do `crm` migrations run? | On the live project, `crm` schema only |

**"Delete the rest": settled.** The owner first said to merge the useful content from the website and RoboLapCon tables into `crm` and delete the rest, then confirmed on 17 Dec 2026: **keep the website tables.**

- The eight website tables stay exactly as they are. They take live form posts from the Health1 website and relay them to LeadSquared. They are looked at again only when the website posts to H1 Connect (Phase 1 intake), and nothing is dropped without a fresh yes from the owner.
- The RoboLapCon tables were dropped on 17 Dec 2026, after the copy was counted and the owner confirmed. Polls and audience questions were not copied and went with them.

Two more for information:

- The repository is public; the plan asks for private. Only the owner can change this in GitHub settings.
- The `prototype-v0` tag exists in this working copy but could not be pushed from the build session. It marks commit `e094916`.
