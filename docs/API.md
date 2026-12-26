# H1 Connect — public API (v1)

This is the contract between H1 Connect and everything outside it: the Health1 website, the patient app, other Health1 software, and outside platforms that send webhooks. It is drawn from BUILD_PLAN sections 3 and 13 and is published before any screen is built.

Staff screens do not use this API. They call server actions inside the app.

The event names used here are defined in `docs/EVENTS.md`.

## 1. Basics

| Item | Rule |
| --- | --- |
| Base path | `/api/v1` |
| Format | JSON in, JSON out, UTF-8 |
| Times | UTC, ISO 8601 (`2026-12-17T08:30:00Z`) |
| Amounts | Integer paise (`34500000` is ₹3,45,000) |
| Mobile numbers | With country code, digits only after the plus (`+919876543210`) |
| Ids | UUIDs, except `health1_id`, which is the person's lifelong Health1 ID |
| Versioning | A breaking change makes `/api/v2`. New optional fields may appear in v1 at any time |

## 2. Signing in

Every integration has its own key, issued and revoked from the admin screen.

```
Authorization: Bearer h1c_live_<key>
```

- A key belongs to one integration, has a list of scopes (for example `leads:write`, `events:read`) and may be limited to one centre.
- Keys are stored hashed. The full key is shown once, when it is made.
- Test keys start with `h1c_test_` and work only on staging.
- Patient-facing pages (bedside QR, review link, estimate link) do not use a key. They open from a signed link that carries its own expiry.
- Every call is written to `crm.audit_log` with the key, the address and the record touched.

## 3. Common behaviour

**Safe retries.** Every `POST` accepts an `Idempotency-Key` header. Sending the same key again returns the first answer and creates nothing new.

**Lists.** `?limit=` (default 50, most 200) and `?cursor=`. The answer carries `next_cursor` when there is more.

**Filters.** Lists accept the same filters as the staff filter bar: `centre_id`, `team_id`, `speciality_id`, `consultant_id`, `payer_type`, `source_code`, `from`, `to`.

**Rate limit.** 600 calls a minute per key. The answer `429` carries `Retry-After`.

**Errors.** One shape for every error:

```json
{ "error": { "code": "validation_failed", "message": "mobile is required", "fields": { "mobile": "required" } } }
```

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `validation_failed` | The body or query is wrong |
| 401 | `unauthorised` | Missing or bad key |
| 403 | `forbidden` | The key lacks the scope or the centre |
| 404 | `not_found` | No such record for this key |
| 409 | `conflict` | The record changed, or the slot is taken |
| 422 | `duplicate_suspected` | A likely duplicate person; the answer lists the matches |
| 429 | `rate_limited` | Slow down |
| 500 | `server_error` | Our fault; safe to retry with the same idempotency key |

## 4. Endpoints

Scopes are shown in the last column. "Phase" is the build phase in which the endpoint goes live; until then it answers `404`.

### 4.1 Health

| Method and path | Does | Phase | Scope |
| --- | --- | --- | --- |
| `GET /health` | Says the app and database are up | 0 | none |
| `GET /connectors/status` | Last success, last failure and items waiting, per connector | 0 | `admin:read` |

### 4.2 People

| Method and path | Does | Phase | Scope |
| --- | --- | --- | --- |
| `POST /persons/match` | Runs the duplicate check on mobile, name and date of birth. Returns likely matches with a score. Creates nothing | 0 | `persons:read` |
| `POST /persons` | Creates a person and issues a Health1 ID. Answers `422` with the matches when a likely duplicate exists, unless `confirm_new` is true | 0 | `persons:write` |
| `GET /persons/{health1_id}` | Returns the person, with fields limited by scope | 0 | `persons:read` |
| `PATCH /persons/{health1_id}` | Updates demographics | 0 | `persons:write` |
| `GET /persons/{health1_id}/timeline` | The Patient 360 timeline as events | 0 | `timeline:read` |
| `POST /persons/{health1_id}/identifiers` | Adds an ABHA, PMJAY or policy number | 0 | `persons:write` |
| `GET /persons/{health1_id}/consents` | Consent per purpose and channel | 0 | `consent:read` |
| `POST /persons/{health1_id}/consents` | Records consent given or withdrawn | 0 | `consent:write` |

`POST /persons` body:

```json
{
  "name": "Ramesh Patel",
  "mobile": "+919876543210",
  "date_of_birth": "1968-04-12",
  "gender": "male",
  "city": "Ahmedabad",
  "language": "gu",
  "preferred_centre_id": "…",
  "household": { "relationship_to_mobile_holder": "self" },
  "confirm_new": false
}
```

One mobile number can belong to several people in a family, so mobile alone never decides a match.

### 4.3 Leads and enquiries

| Method and path | Does | Phase | Scope |
| --- | --- | --- | --- |
| `POST /leads` | Takes an enquiry from any source. Matches or creates the person, records the touch, creates or re-opens the lead, assigns an owner and starts the response clock | 1 | `leads:write` |
| `GET /leads/{id}` | Returns the lead and its stage | 1 | `leads:read` |
| `GET /leads` | Lists leads with the common filters | 1 | `leads:read` |
| `POST /touches` | Records a click or page view with campaign tags, with no lead yet | 1 | `leads:write` |

`POST /leads` (built, Phase 1). Send the key as `Authorization: Bearer h1c_live_…`. Send `Idempotency-Key: <your id for this form submission>` so that a repeat of the same delivery writes nothing twice.

```json
{
  "full_name": "Ramesh Patel",
  "mobile": "9876543210",
  "source_code": "WEBSITE",
  "centre_code": "SHILAJ",
  "speciality_code": "ORTHOPEDICS",
  "concern": "Knee pain",
  "concern_type": "surgical",
  "payer_type": "insurance",
  "language": "gu",
  "city": "Ahmedabad",
  "date_of_birth": "1970-05-01",
  "utm_source": "google", "utm_medium": "cpc", "utm_campaign": "knee-dec", "utm_term": "knee replacement ahmedabad", "utm_content": "ad-3",
  "click_id_type": "gclid", "click_id": "…",
  "landing_page_url": "https://…/knee-replacement",
  "device": "mobile"
}
```

- Needed: `full_name`, `mobile`, `source_code`. Everything else is optional. A field not in this list is refused.
- `source_code` is a code from Settings (for example `WEBSITE`, `LANDING_PAGE`, `META_LEAD_FORM`, `GOOGLE_LEAD_FORM`, `PRACTO`). An unknown code is stored as `OTHER`.
- With no `centre_code` the lead goes to the first centre in the list. A key limited to one centre always uses that centre.
- `concern_type`: `surgical`, `medical`, `health_check`, `other`. `payer_type`: `cash`, `insurance`, `corporate`, `pmjay`, `other_scheme`. `language`: `en`, `gu`, `hi`.
- Never send diagnosis, reports or amounts.

| Answer | Meaning |
| --- | --- |
| `201` | `{ "lead_id": "…", "health1_id": "H1-…", "is_repeat_enquiry": false, "already_received": false }`. `is_repeat_enquiry` is true when the person already had an open lead and the enquiry was added to it |
| `200` | The same `Idempotency-Key` was sent before; the first answer is returned and nothing new is written |
| `202` | Stored, and will be processed shortly. Do not send it again |
| `400` | The body is not JSON |
| `401` | The key is missing, wrong, switched off or may not send leads |
| `422` | A field is missing or not allowed; `error.fields` lists each one |

Not built yet: consent on this call (it will take `consent` as in section 3 of `docs/EVENTS.md`), `GET /leads`, `GET /leads/{id}` and `POST /touches`.

### 4.4 Calendar and appointments

| Method and path | Does | Phase | Scope |
| --- | --- | --- | --- |
| `GET /consultants` | Consultants with centre and speciality | 1 | `calendar:read` |
| `GET /slots` | Free slots by `consultant_id` or `speciality_id`, `centre_id`, `from`, `to` | 1 | `calendar:read` |
| `POST /appointments` | Books a slot. Answers `409` when the slot has gone | 1 | `appointments:write` |
| `GET /appointments/{id}` | Returns the appointment | 1 | `appointments:read` |
| `PATCH /appointments/{id}` | Reschedules | 1 | `appointments:write` |
| `POST /appointments/{id}/cancel` | Cancels with a reason | 1 | `appointments:write` |

### 4.5 Journey status (patient app, website, referrer link)

| Method and path | Does | Phase | Scope |
| --- | --- | --- | --- |
| `GET /persons/{health1_id}/journey` | Current stage, next step and what the patient is waiting for, in plain words | 2 | `journey:read` |
| `GET /admission-cases/{id}` | Case status, readiness score and checklist items the patient must act on | 2 | `journey:read` |
| `GET /admissions/{id}/discharge` | Discharge steps done and pending | 4 | `journey:read` |
| `GET /persons/{health1_id}/documents` | Summary, bills, estimates and reports as signed links | 4 | `documents:read` |
| `POST /service-requests` | Raises a bedside request | 3 | `requests:write` |
| `POST /feedback` | Submits a survey answer | 4 | `feedback:write` |

### 4.6 Events in and out

| Method and path | Does | Phase | Scope |
| --- | --- | --- | --- |
| `GET /events` | Reads the event log in order. Filters: `name`, `centre_id`, `after` (event id), `from`, `to` | 0 | `events:read` |
| `POST /events` | Lets another Health1 system send an event from the published list | 0 | `events:write:<name>` |
| `GET /webhooks` | Lists this key's subscriptions | 0 | `webhooks:manage` |
| `POST /webhooks` | Subscribes an address to named events | 0 | `webhooks:manage` |
| `DELETE /webhooks/{id}` | Ends a subscription | 0 | `webhooks:manage` |

`POST /events` accepts only names the key is scoped to. A billing key may send `bill.finalised` and nothing else. The body is the envelope from `docs/EVENTS.md` without `id` and `recorded_at`; `idempotency_key` is required.

### 4.7 Reporting (MIS dashboard, second brain)

| Method and path | Does | Phase | Scope |
| --- | --- | --- | --- |
| `GET /reports/{view}` | Reads a reporting view: `funnel_daily`, `consultant_daily`, `discharge_step`, `campaign_daily` | 1 to 6, as each view ships | `reports:read` |
| `GET /reports/export/daily` | The daily export file as a signed link | 6 | `reports:read` |

Reports never return a patient's name or mobile number.

### 4.8 Programmes (events module)

| Method and path | Does | Phase | Scope |
| --- | --- | --- | --- |
| `GET /programmes/{slug}` | Public details of a conference or camp | 5 | none |
| `POST /programmes/{slug}/registrations` | Registers a delegate; matches or creates the person | 5 | `programmes:write` |
| `POST /programmes/{slug}/checkins` | Records a badge scan | 5 | `programmes:write` |

## 5. Webhooks coming in

One address per connector: `POST /api/v1/webhooks/{connector}`.

Each one works the same way:

1. Verify the signature. A bad signature answers `401` and is logged.
2. Store the raw body and headers in `crm.webhook_inbox`.
3. Answer `200` straight away.
4. Process from the inbox: turn the message into events from the published list.
5. On failure, retry with growing gaps (1, 5, 15, 60 and 240 minutes). After 5 attempts the item lands in the review queue on the admin screen and `webhook.failed` is raised.

A message that arrives twice is processed once, using the sender's own message id.

| Connector | Path | Signature | Raises | Phase |
| --- | --- | --- | --- | --- |
| Meta lead forms and page inbox | `/webhooks/meta` | `X-Hub-Signature-256`, app secret. `GET` answers the verify challenge | `touch.recorded`, `lead.created`, `social.message.received` | 1, 5 |
| Google lead forms | `/webhooks/google-ads` | Shared key in the body | `touch.recorded`, `lead.created` | 1 |
| WhatsApp Business API | `/webhooks/whatsapp` | Provider HMAC | `whatsapp.message.received`, `whatsapp.message.sent`, `whatsapp.message.failed` | 1 |
| Telephony (DialShree) | `/webhooks/telephony` | Provider HMAC or shared key, from the vendor's document | `call.started`, `call.ended`, `call.missed` | 1 |
| Listing sites | `/webhooks/listings` | Shared key | `lead.created` | 1 |
| Payment gateway | `/webhooks/payments` | Gateway signature | `deposit.collected`, `bill.settled`, `programme.payment.received` | 2 |
| Google Business Profile | `/webhooks/google-business` | Google push token | `review.received`, `social.message.received` | 5 |
| HRMS | `/webhooks/hrms` | Health1 HMAC | `staff.synced` | 0 as a stub, live in 7 |
| ClaimOne | `/webhooks/claimone` | Health1 HMAC | `preauth.*`, `enhancement.*`, `claim.*` | 7 |
| Billing / HMIS | `/webhooks/hmis` | Health1 HMAC | `interim_bill.updated`, `bill.finalised`, `bill.settled`, and later registration and admission events | 7 |
| Lab1, PACS | `/webhooks/lab`, `/webhooks/pacs` | Health1 HMAC | `order.*` | 7 |
| Pharmacy / VPMS | `/webhooks/pharmacy` | Health1 HMAC | `pharmacy.cleared` | 7 |
| h1cares | `/webhooks/h1cares` | Health1 HMAC | `homecare.status.updated` | 7 |

### 5.1 As built so far (Phase 1)

**Meta lead forms: `/api/v1/webhooks/meta`.** `GET` answers Meta's verify challenge when `hub.verify_token` matches `META_LEADS_VERIFY_TOKEN`. `POST` checks `X-Hub-Signature-256` with `META_LEADS_APP_SECRET`; a bad signature answers `401` and nothing is stored. Meta's delivery carries only the lead id, so the answers are then read from the Graph API with `META_PAGE_ACCESS_TOKEN`. Without that token the delivery is stored and waits under "Deliveries that need a look"; no lead is made up. If Meta cannot be reached we answer `503` and Meta sends it again.

**Google Ads lead forms: `/api/v1/webhooks/google-ads`.** `POST` checks the `google_key` in the body against `GOOGLE_LEADS_VERIFY_TOKEN`; a wrong key answers `401`. The key is removed before the body is stored. A delivery marked `is_test` by Google becomes a practice record. The click id (`gcl_id`) is kept on the touch.

Both: answers are matched by the usual field names (`full_name`, `phone_number`, `city`, and a centre question named `centre`, `branch` or `preferred_centre`); every other question and its answer goes into the lead's concern text. An answer with no usable mobile number waits for a person. The same lead id is processed once.

Both routes hand the stored delivery to the database with `WEBHOOK_INTAKE_API_KEY`, an API key made in Settings → API keys with "Send enquiries in".

**Website forms and chat** do not use a webhook yet. The database reads the website's own tables once a minute and makes a lead from each new row (`0025`). Nothing in those tables is changed.

Health1 HMAC: `X-H1-Signature: sha256=<hex>` over `<timestamp>.<raw body>`, with `X-H1-Timestamp`. A message older than 5 minutes is refused.

## 6. Webhooks going out

A subscriber gives an address and a list of event names. H1 Connect then posts each matching event to it.

```
POST <subscriber address>
X-H1-Event: bed.assigned
X-H1-Delivery: <uuid>
X-H1-Timestamp: 1765960200
X-H1-Signature: sha256=<hex>

{ …event envelope from docs/EVENTS.md… }
```

- Signed with the subscription's own secret, the same way as inbound Health1 HMAC.
- Any `2xx` answer inside 10 seconds counts as delivered.
- Otherwise it retries at 1, 5, 15, 60 and 240 minutes, then lands in the review queue.
- Events for one person are delivered in order.
- A subscriber only receives events its key is scoped to, and only for its centre if the key is limited to one.

## 7. What never goes through this API

- Diagnosis, speciality, procedure or amount to Meta or Google. Offline conversions carry a stage name and a hashed identifier only.
- Referral fees, commissions or payouts. They do not exist in H1 Connect.
- Clinical notes and lab values. H1 Connect holds their status, never their content.
- A one-time password for patients. Patient pages open from a signed link.

## 8. Old prototype addresses

| Old address | State |
| --- | --- |
| `POST /api/public/leads`, `POST /api/webhooks/website-form` | Stay working as they are until `POST /api/v1/leads` is live in Phase 1. Then they forward to it |
| `POST /api/webhooks/meta-leads`, `google-leads`, `aisensy`, `hmis-event` | Replaced by the connector addresses in section 5, in the phase shown |
| `/api/leads/*`, `/api/dashboard/*` | Internal to the prototype screens; removed with them in Phase 1 |
| `GET /api/health` | Stays, and also answers at `/api/v1/health` |

## 9. Inside the app: one function for one screen

Not public. Staff screens ask the database through these functions, signed in as the person, so the same rules hold whoever asks. A module of the HMIS that is built later uses the same ones. All of them live in schema `crm`; each is a thin cover over a worker of the same name in `crm_private`, which checks the right at the hospital of the row, the own-patients rule of doctors and the rule for amounts, and writes the look into the audit log.

**Lists and boards** (one `jsonb` in, one `jsonb` out; at most 200 rows a page)

| Screen | Function | Input |
| --- | --- | --- |
| Command centre, morning brief | `command`, `brief` | `centre` |
| Every work queue and its panel | `queue`, `side`, `beside`, `patient_aside` | `stop`, `stage`, `centre`, `doctor`, `payer`, `desk`, `person`, `q`, `sort`, `page` |
| My work, not followed up, late by desk | `queue`, `slipping`, `late_by_desk`, `next_call` | `desk`, `staff` |
| AI desk | `ai_desk`, `ai_approve`, `ai_dismiss`, `ai_sent_by_hand` | the step, the text |
| Enquiry desk, a patient is calling | `enquiry_desk`, `enquiry_take`, `call_card`, `call_save` | number or name; what was agreed |
| Booking | `booking_page`, `booking_week`, `slots_ahead`, `appointment_book`, `appointment_reschedule` | doctor, hospital, week |
| Check-in desk, OPD now, doctor's day | `check_in_desk`, `check_in_person`, `check_in_undo`, `opd_flow`, `doctor_day`, `opd_page`, `opd_step`, `opd_advise` | |
| Tests | `tests_board`, `order_place`, `order_plan`, `order_step`, `order_see`, `order_told` | |
| Surgery patients | `surgery_board`, `case_page`, `papers_page`, `estimate_share`, `case_book_date` | |
| Insurance | `insurance_ask_form`, `insurance_request_create`, `insurance_request_update`, `insurer_numbers` | |
| Beds | `bed_board`, `bed_week`, `bed_keep_page`, `coming_page`, `direct_desk` | `way` (`in`, `out`, `past`, `none`), `day`, `at` |
| Emergencies | `emergency_hospitals`, `emergency_announce`, `emergency_step`, `person_named` | |
| Theatre | `theatre_day`, `ot_plan`, `ot_book`, `ot_move`, `ot_step`, `ot_details` | |
| One stay, handover, links | `stay_page`, `stay_set_plan`, `stay_set_day`, `handover`, `stay_links_page`, `round_record` | |
| Going home | `discharge_mark_fit`, `discharge_plan`, `discharge_step_set`, `discharge_complete` | |
| After going home | `followup_log`, `survey_page`, `recovery_close`, `home_care_visit_save`, `home_care_call_save`, `outcome_record` | |
| Second opinions | `second_opinion_add`, `second_opinion_step`, `second_opinion_answer` | `answer`: `comes`, `thinking`, `no` |
| Day-care, health checks | `daycare_day`, `daycare_plan`, `daycare_busy`, `daycare_book`, `daycare_move`, `daycare_seat`, `daycare_step`, `health_day`, `check_plan`, `health_check_book`, `health_check_move`, `health_check_step` | |
| Grievances | `grievance_desk`, `grievance_take`, `grievance_page`, `grievance_step`, `grievance_export` | |
| Calls of the team | `call_page`, `call_team`, `call_score_save`, `call_import` | |
| Chat | `chat_people`, `conversation_assign`, `whatsapp_reply` | |
| The chart | `chart`, `timeline`, `person_find`, `person_find_matches`, `person_merge`, `person_unmerge`, `person_died`, `person_alive` | |
| Where we lose patients, huddle, cockpit, reports | `leakage`, `huddle`, `action_give`, `cockpit`, `behind`, `report_*`, `scoreboard` | `from`, `to`, `by`; `behind` gives the patients of one number |
| Campaigns | `campaigns`, `campaign_patients`, `marketing_return` | |
| Referring doctors and companies | `network_like`, `network_numbers`, `network_owners`, `referrer_link_issue` | |

**Without a sign-in** only functions that start with `api_` answer, and the two for signing in and for setting a PIN. Each takes a signed link, a key, or the address of a public page. `supabase/tests/rights.sql` holds the list: a new function that a stranger can call makes the test fail until it is added on purpose.

**Rules for a new function**

- `security definer`, `set search_path = ''`, execute taken from `public` and `anon`, given to `authenticated` and `service_role`.
- Ask `crm_private.can('right', hospital)` with the hospital of the row; for doctors `can_for('right', hospital, patient)`.
- A function that shows patients is volatile, because it writes the audit log: `log_list(screen, people, hospital)`.
- Leave amounts out unless `financial.view` holds at that hospital. `supabase/tests/money.sql` asks every read function as each role without that right.

