# Security review, 21 Dec 2026

Three independent reviews of the whole build (public pages and API; database access rules; staff-side server code), plus Supabase's security advisor on the live database. Each finding was checked against the live definitions before it was fixed.

## Fixed (migration `0073_security_review_fixes.sql` and code)

| # | Severity | What was wrong | Fix |
| --- | --- | --- | --- |
| 1 | High | Any signed-in staff member could raise any event for any patient at any centre, so move a case to lost, cancel its tasks or close target-time work without doing it. | `crm.raise_event` now only starts a practice journey on a practice record, which is its one use. |
| 2 | Medium | Anyone who may edit patients could change any column of a patient row directly: hide a patient, change the Health1 ID, merge without a log. | Direct insert and update on person, contact, identifier, household and consent are closed; every screen already used the checked functions. |
| 3 | Medium | A unit head could become a group admin: by resetting the PIN of a group admin whose home centre was theirs, by changing a role's rights, or by giving themselves a group-wide role. | Roles, permissions and role rights need a group-level holder; group-wide roles and roles with no centre can be given only by a group-level holder; so can a PIN link for someone who holds one. |
| 4 | Medium | Delegates' mobile numbers as typed (822 of them) were readable by any staff at the centre, as were event payments and invite codes. | The typed-mobile column is closed (screens show the masked number); payments and invite codes need the right to manage events. |
| 5 | Medium | `/auth/callback?next=…` would send a browser to any other site, behind a genuine Health1 Connect link. | Only a path inside the app is followed, here and after sign-in. |
| 6 | Medium | Staff PINs could be guessed at 480 tries a day per account for ever, and the answers told a stranger which mobile numbers belong to staff. | The lock now grows (15 minutes, 1 hour, 4 hours, 16 hours, a day) until a correct sign-in, each lock is written to the audit log, and "locked" is said only to someone who typed the right PIN. |
| 7 | Medium | The earlier prototype's API (`/api/leads/**`, `/api/dashboard/**`) was still deployed and wrote with full database rights after only a read check. | Both paths now answer 410 Gone from the middleware. The files are still in the repo. |
| 8 | Low | A public enquiry or event form could switch a patient's consent back on after they had withdrawn it. | A public form records consent only for a person with no recorded choice for that purpose. |
| 9 | Low | The idle lock on shared desktops could be skipped by removing a cookie, or by closing the browser. | A missing marker now counts as idle. |
| 10 | Low | The old Google lead webhook accepted anything when its token was not set. | It refuses when the token is not set. |
| 11 | Low | Bedside rounds waiting on a phone would be sent under the name of whoever signed in next. | A round is sent only under the sign-in of the person who took it. |
| 12 | Low | A landing page's map link could hold a link that is not a web address. | Only `https://` links are shown. |

Next.js was also updated from 14.2.15 to 14.2.35, which includes the fix for the middleware bypass reported in 2025 (not exploitable on Vercel hosting, but it would be on a self-hosted copy).

## Checked and found sound

Middleware path matching; signature and key checks on the v1 webhooks; API keys, PIN-link tokens and patient-link tokens (random, stored hashed, not readable); the bedside and survey pages (no names returned); no dynamic SQL reachable without sign-in; only the intended functions are open without sign-in; all 31 views run with the caller's rights; all 336 functions set their search path; the recordings store; generic settings and event row saves (table and columns fixed in code); CSV downloads; cookies are never used to decide access; no secret in the repo. Supabase's advisor reports nothing in the `crm` schema.

## Still open

- **A doctor's login sees every patient's name and Health1 ID on the Patients screen** of their centre (`crm.person` is read by centre, not by the doctor's own patients). Their visits, cases, stays and timelines are limited to their own patients. Narrowing the person list needs a decision: front-desk work by a doctor (registering a new patient, finding a family member) depends on seeing it. Found 21 Dec 2026; not changed.
- **The journey engine does not compare a journey's centre with the event's centre.** With fix 1 no staff member can raise an arbitrary event any more, so this is a second line of defence, not an open door.
- **A known staff mobile can still be locked out by a stranger** typing wrong PINs. That is the price of a lock per account; a supervisor's PIN link clears it.
- **A 6-digit PIN remains guessable over a long time** across many accounts (about 20 tries a day per account now). Longer PINs or a second factor for group roles are the real answer; that is an owner decision.
- **Public forms can be called directly**, skipping the hidden spam field; the limit is 30 a minute per campaign. Campaign click counts can be inflated.
- **Project settings I cannot see from here**: whether email sign-up is switched off in Supabase Auth (it should be: staff accounts are made by the app), and leaked-password protection (the advisor says it is off).

## Follow-up the same day, on the owner's word

- **Prototype API files deleted**: `src/app/api/leads/**` and `src/app/api/dashboard/**` (ten route files). The middleware still answers 410 on those paths.
- **Old `public` schema** (`0074_public_advisor_fixes.sql`): a fixed search path on eight functions, and three trigger functions no longer callable through the API. Settings and grants only; no table, policy or function body was changed. Checked before and after in rolled-back transactions: a website visitor's appointment is accepted and reaches the lead relay; visitors still read doctors, centres and specialities; a new sign-in account is still made; the prototype triggers still run.
- **The advisor went from 30 findings to 15, and the 15 are left on purpose**:
  - `is_admin`, `is_manager`, `has_centre_access`, `is_lead_owner` (eight findings) stay callable. The access rules on the website's own tables call them for every visitor, so removing the right would break the website. They only answer true or false about the caller.
  - `chat_messages` and `chat_sessions` have row-level security with no policy, which means only the server can use them. That is the safe state.
  - `pg_trgm`, `moddatetime` and `pg_net` stay in `public`; moving them could break the website's lead relay and search.
  - `h1t_set_updated_at` belongs to another tool.
  - Leaked-password protection is a project setting in the Supabase dashboard.
- **Noted, not changed**: a trigger from the prototype (`handle_new_auth_user`) gives every new sign-in account a row in the prototype's `agents` table, as an agent with no centre. With no centre it sees none of the prototype's leads (there are none), so it is harmless today; it should go when the prototype tables are retired.

## Closed after the review

- **The event log** (21 Dec 2026, `0075`, `0076`): timelines come through `crm.timeline()` with the centre rule, the consultant own-patients rule and money left out without "See amounts"; the raw table needs "See the audit log".
