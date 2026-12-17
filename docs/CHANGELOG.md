# H1 Connect — changelog

## 17 Dec 2026 — first session: audit and contracts

Built:

- `docs/AUDIT.md`: what the prototype holds, what is reused and replaced, every `public` table by owner with exact row counts, and the RoboLapCon before-and-after table (the "after" column is filled when the copy runs).
- `docs/EVENTS.md`: the v1 event list with envelope and payloads.
- `docs/API.md`: the v1 endpoints, inbound and outbound webhooks.
- `docs/DECISIONS.md`: choices made so far.

How to check: read the three documents against BUILD_PLAN sections 3, 13 and 22. `npm run typecheck`, `npm run lint` and `npm run build` pass; no code changed.

Not done: no database change of any kind. `0001_remove_medhackathon.sql` is not applied. The `prototype-v0` tag is not on GitHub yet.
