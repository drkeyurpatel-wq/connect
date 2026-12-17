# H1 Connect — decisions

Choices made where the plan was silent or two parts pulled apart. Newest first.

## 17 Dec 2026

- **Centres are Shilaj, Vastral, Modasa, Gandhinagar, Himmatnagar and Palanpur** (owner). Udaipur is not carried over.
- **RoboLapCon polls and audience questions are not copied** (owner). They are deleted with the old tables.
- **`crm` migrations run on the live Supabase project** (owner). There is no separate staging database yet.
- **A twentieth role, App admin, sits beside the nineteen in the plan.** Someone has to set up centres, wards and staff without being given the CMD's view of patients and money.
- **Group-wide lists leave `centre_id` empty.** The plan says every table carries the centre; specialities, roles, permissions and payers apply to all centres, and an empty centre says so. Only a group-wide role can change those rows.
- **A speciality belongs to one team per centre**, so Alpha and Bravo add up to Shilaj with no double counting.
- **Access helper functions live in a second schema, `crm_private`**, which is never exposed through the API. This keeps the security advisor clean.
- **Rows are never deleted from `crm`.** Signed-in users have no delete right; a row is retired with `deleted_at`.
- **Starting lists are migrations, not seed scripts.** Centres, roles and permissions are needed in production, so they ship in `supabase/migrations`. `supabase/seed` is kept for training and demo data only.
- **Wards, beds, theatres and consultants are not seeded.** Real ones come from the admin screen or HRMS; made-up ones would sit in the live database.

- **`public.appointments` is treated as a website table.** The brief lists it with the prototype CRM tables, but it was created by the website-forms migration, takes anonymous inserts from the site and relays to LeadSquared. It is left untouched.
- **Old form addresses stay as they are for now.** `/api/public/leads` and `/api/webhooks/website-form` keep writing to `public.leads` until the Phase 1 intake replaces them, so "website API routes stay working" holds through Phase 0.
- **Event payloads carry ids, never names or mobile numbers.** The plan says events carry "a small payload"; keeping personal details out lets other Health1 software read events without a second layer of masking.
- **Retry gaps for webhooks are 1, 5, 15, 60 and 240 minutes.** The plan fixes 5 attempts and back-off but no timings.
- **API keys carry scopes and an optional centre limit.** The plan says "keys per integration"; scopes keep a billing key from reading leads.

Open points waiting for the owner are in `docs/AUDIT.md`, section 7.
- **Website tables are kept** (owner, 17 Dec 2026). Nothing in the website's part of `public` is dropped or changed. The earlier "delete the rest" now covers only the old RoboLapCon tables, after their copy is checked and confirmed.
- **Health1 ID looks like `H1-00000001`.** The plan fixes no format. Eight digits from one counter, never reused. It can be changed freely until the first real person is created.
- **A person record is shared by all centres.** `person.centre_id` is the centre of first contact, not a wall: any staff member with the "see patients" permission can find the person, so one patient does not get a second ID at another centre. Centre walls apply to leads, visits and stays.
- **Full mobile numbers sit in their own table.** `crm.person` holds only the last four digits. The full number is in `crm.person_contact`, which needs the "see contact details" permission.
- **Duplicate check never blocks a family member.** Same mobile and a similar name stops the entry and shows the existing record. Same mobile with a different name is created and put in the same household. Staff can still create a second record after seeing the warning; that choice is logged as an event.
- **A merge can be undone.** The merge log keeps the id of every row moved, so undo puts each one back.
- **Consent is never edited.** A change of mind is a new row; the latest row per purpose and channel is the answer.
- **App admin can see full mobile numbers.** The role can add and merge people, and both need the number.
- **Event log partitions are made a year ahead** (Dec 2026 to Dec 2027). A scheduled job to add later months comes with the engine slice.
