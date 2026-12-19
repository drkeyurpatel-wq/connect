# H1 Connect: Call Centre Module

Scope of work. Owner: Neel. Sponsor: Dr. Keyur Patel. Drafted 19 Dec 2026.

Suggested location in the repo: `docs/call-centre-module.md`, linked from the main H1 Connect plan.

## 1. Purpose

Every inbound, outbound and missed call at the Health1 call centre becomes a record in H1 Connect, attached to its lead or patient, with a recording, a transcript, a summary, an outcome and a quality score. Unreturned calls and unconverted enquiries become follow-up tasks. The call is the first step of the patient journey, so the funnel starts here: call → appointment → OPD visit → admission.

## 2. Context

- Telephony: DialShree (Elision Technologies). API access, recording access and webhook support are requested from Elision and are **not yet confirmed**. Build behind an adapter so the module works from file uploads until they are.
- H1 Connect is a standalone app (Supabase + Vercel) and will later become a module of the HMIS. Keep all call-centre tables prefixed `cc_` so they move cleanly.
- Calls are in Gujarati, Hindi and English, often mixed in one call.
- Users are call-centre agents, the call-centre head, unit heads and the CMD. Agents and data-entry staff need plain screens with few tabs and plain names.

## 3. Phases

| Phase | Deliverable | Depends on |
|---|---|---|
| 0 | Manual pilot outside the app: one day's recordings scored, scorecard v1 agreed | Recordings on Drive |
| 1 | Call ingest: upload of DialShree call-log export and recordings; matching to leads | Nothing external |
| 2 | Transcript, summary, outcome and quality score for every call | Phase 0 scorecard |
| 3 | Follow-up queue, agent scorecards, funnel dashboard | Phases 1 and 2 |
| 4 | Automatic sync from DialShree (API or webhook), replacing uploads | Elision API access |
| 5 | After-hours answering bot | Separate scope, after Elision confirms call handover |

Phases 1 to 3 are this scope. Phase 4 is a swap of the ingest adapter. Phase 5 is out of scope here.

## 4. Features

### 4.1 Call ingest
- Upload screen for the DialShree call-log export (CSV/XLSX) and a batch of recording files.
- One row per call, de-duplicated on the DialShree call ID.
- Recordings stored in a private Supabase Storage bucket; the call row holds the path.
- Ingest sits behind one interface (`CallSource`) with two implementations: `UploadSource` now, `DialShreeApiSource` in Phase 4.

### 4.2 Matching to leads and patients
- Normalise phone numbers to 10 digits before matching.
- Match on phone number to an existing lead or patient. One match: attach. Several matches: attach to the most recently active and flag for review. No match on an inbound call: create a new lead with source "Call centre".
- Use the existing H1 Connect lead and patient tables. Do not create parallel ones.

### 4.3 Transcript and analysis
- Speech-to-text on each recording, with speaker separation (agent / caller) where the engine supports it. Choose the engine after testing accuracy on the Phase 0 recordings; keep it swappable.
- An LLM pass on each transcript returns, as structured JSON:
  - one-line summary
  - outcome: appointment booked / enquiry only / follow-up promised / complaint / existing-patient query / wrong number or spam
  - speciality and doctor asked for
  - reason the caller did not book, when they did not
  - complaint flag with a one-line reason
- Calls shorter than 15 seconds are logged but not transcribed.

### 4.4 Quality score
- Every transcribed call is scored against the active scorecard (section 6). Scorecards are versioned; a score always records the version it used.
- Each criterion returns a score and the transcript line that justifies it.
- The call-centre head can override any score with a note. Overrides are kept alongside the automatic score, never in place of it.

### 4.5 Follow-up queue
A task is created when:
- an inbound call is missed and no outbound call reaches that number within 15 minutes during working hours, or by 9:30 am next day after hours;
- a call ends as "enquiry only" or "follow-up promised" and no appointment exists for that lead within 48 hours;
- a call is flagged as a complaint.

Each task has an owner, a due time and a status. A later connected call to the same number closes it and links the closing call. Thresholds are settings, not hard-coded.

### 4.6 Screens
1. **Calls**: list with filters for date, agent, unit, direction, outcome and score. Row opens the call: player, transcript, summary, score with reasons, linked lead.
2. **Follow-ups**: open tasks, oldest first, with one-tap call-back logging.
3. **Agents**: one card per agent for the week: calls handled, average score, booking rate, three lowest-scored calls.
4. **Funnel**: calls → appointments → OPD visits → admissions, by unit, speciality, source and agent.
5. **Lead page**: a call timeline added to the existing lead view.

## 5. Data model

| Table | Key columns |
|---|---|
| `cc_agents` | id, dialshree_agent_id, name, unit, active |
| `cc_calls` | id, dialshree_call_id (unique), direction, status, caller_number, dialled_number, agent_id, queue, unit, started_at, answered_at, ended_at, duration_sec, wait_sec, recording_path, lead_id, patient_id, match_status |
| `cc_transcripts` | call_id, language, text, segments (jsonb), engine |
| `cc_call_analysis` | call_id, summary, outcome, speciality, doctor, lost_reason, complaint_flag, complaint_reason, model |
| `cc_scorecards` | version, criteria (jsonb), active |
| `cc_scores` | call_id, scorecard_version, criteria_scores (jsonb), total, critical_fail, override_total, override_note, overridden_by |
| `cc_followups` | id, call_id, lead_id, reason, owner, due_at, status, closed_at, closing_call_id |
| `cc_settings` | key, value |

Row-level security on every table. Processing (transcribe → analyse → score) runs as a background job per call with a status column, so a failed call can be retried without re-uploading.

## 6. Scorecard v1 (draft, to be fixed after Phase 0)

| # | Criterion | Weight |
|---|---|---|
| 1 | Greeting with hospital name and agent name | 10 |
| 2 | Caller's need understood before answering | 15 |
| 3 | Information given was correct (doctor, timing, price, location) | 20 |
| 4 | Appointment or next step offered | 20 |
| 5 | Caller's name and number confirmed | 10 |
| 6 | Tone: polite, unhurried, caller's language | 15 |
| 7 | Clear closing with what happens next | 10 |

Critical fails, which set the call's score to zero and flag it: wrong medical or price information, rudeness, an emergency call not transferred immediately.

## 7. Privacy and access

- Recordings and transcripts carry patient health information. Private bucket, signed URLs with short expiry, no public links.
- Agents see their own calls. The call-centre head sees all calls for their unit. Unit heads and the CMD see all.
- Every play of a recording is logged (who, when).
- Retention period for recordings is a setting; default to be confirmed.
- The IVR greeting should state that calls are recorded for quality. Confirm with the call-centre head that it does.

## 8. Acceptance for Phases 1 to 3

- A day's DialShree export and recordings upload in one step and produce one row per call with no duplicates on re-upload.
- At least 95% of calls from known numbers attach to the right lead.
- Every call over 15 seconds has a transcript, summary, outcome and score within 30 minutes of upload.
- The call-centre head agrees with the automatic outcome on at least 9 of 10 sampled calls.
- A missed call with no call-back appears in Follow-ups on time and closes itself when the call-back connects.
- The Agents screen for a week matches a manual count from the DialShree report.

## 9. Open items

| Item | Owner |
|---|---|
| Elision: API for call logs and recordings, webhook or CRM push, handover of calls to an external voice agent | Dr. Keyur / call-centre head |
| One day's recordings and call log on Drive for the Phase 0 pilot | Call-centre head |
| Exact columns of the DialShree call-log export (sample file) | Call-centre head |
| Working hours and units covered by the call centre | Call-centre head |
| Speech-to-text engine, chosen on Phase 0 accuracy | Neel |
| Recording retention period | Dr. Keyur |
