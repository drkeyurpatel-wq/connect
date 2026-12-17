# H1 Connect — changelog

## 17 Dec 2026 — Phase 0, slice 1: `crm` schema and master lists

Built:

- `0001_remove_medhackathon.sql` applied: the three MedHackathon tables and three functions are gone.
- `0002_crm_schema_and_masters.sql`: schemas `crm` and `crm_private`; 15 master tables (centre, staff, speciality, team, team_speciality, ward, bed, theatre, role, permission, role_permission, staff_role, consultant, consultant_centre, payer); three access helpers; 45 row-level security policies.
- `0003_seed_masters.sql`: 6 centres, teams Alpha and Bravo at Shilaj, 30 specialities, 20 roles, 12 permissions, 79 role-permission links, 2 payers.

How it was tested (in the database, then rolled back):

- A front-desk user at Shilaj sees 1 centre, 2 teams, 30 specialities and only their own staff row, and is refused when adding a ward.
- A login with no staff record sees 0 rows.
- An app admin sees all 6 centres, can add a ward, and is refused when deleting one.
- Security advisor: 0 findings in `crm` and `crm_private`.

Not built yet:

- No screen reads `crm` yet. The `crm` schema must first be added under Supabase, Settings, API, Exposed schemas.
- Wards, beds, theatres, consultants and staff are empty. Alpha and Bravo have no specialities assigned.
- Sign-in is still the prototype's email login.

## 17 Dec 2026 — first session: audit and contracts

Built:

- `docs/AUDIT.md`: what the prototype holds, what is reused and replaced, every `public` table by owner with exact row counts, and the RoboLapCon before-and-after table (the "after" column is filled when the copy runs).
- `docs/EVENTS.md`: the v1 event list with envelope and payloads.
- `docs/API.md`: the v1 endpoints, inbound and outbound webhooks.
- `docs/DECISIONS.md`: choices made so far.

How to check: read the three documents against BUILD_PLAN sections 3, 13 and 22. `npm run typecheck`, `npm run lint` and `npm run build` pass; no code changed.

Not done in that step: no database change. The `prototype-v0` tag is not on GitHub yet.
