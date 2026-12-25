# A copy of the database for testing at network size

There is one live database. Testing with thousands of made-up patients does not belong there, so the screens are tested on a copy that runs on the build machine and is thrown away with it.

## What it is

- PostgreSQL 16 with the extensions `pg_cron`, `pg_trgm`, `pgcrypto`, `pg_net` (empty stand-ins are enough for `pg_net` and `supabase_vault`), schema `auth` with `auth.uid()`, and the roles `anon`, `authenticated` and `service_role`.
- Settings as on the live project: `jit = off`, `work_mem = 3500kB`, `statement_timeout = 8s` for `authenticated`.
- All files of `supabase/migrations` in order, then the seeds.
- PostgREST in front of it (schemas `public, crm`) and a small sign-in server that hands out the same tokens as Supabase Auth. The app is started with `NEXT_PUBLIC_SUPABASE_URL` pointing there.

## Filling it

1. `supabase/seed/demo/06_network_functions.sql`: the functions that make people, visits, tests, operations and stays.
2. `supabase/seed/demo/07_network_open.sql`: six hospitals with wards, beds, theatres, 62 doctors and 130 staff, and what is open today.
3. `supabase/seed/demo/08_demo_day.sql`: the day itself, minute by minute (arrivals, consultations, theatre, calls), so that boards look like a hospital at 11 in the morning.

Every made-up patient has a Health1 ID starting `H1-9` and a mobile number starting `+91 55500`, which no real person can have. Everything is created by the staff member "Health1 Demo Data", so `99_remove.sql` takes it out again.

Volumes a day (OPD, enquiries, emergencies): Shilaj 70/26/5, Vastral 45/16/3, Gandhinagar 40/14/3, Himmatnagar 35/9/3, Modasa 25/8/2, Palanpur 25/7/2.

**These three files have not been loaded on the live project.** That is the owner's decision.

## Tests that run on the copy only

| Test | What it proves |
| --- | --- |
| `supabase/tests/functions.sql` | Reads all functions without running them and lists faults. A step that fails inside a trigger is only a warning in the log, so nobody would see it. |
| `supabase/tests/rights.sql` | 43 attempts to do or read what a role may not. Every line must say `ok`. |
| `supabase/tests/money.sql` | Every read function, table and view, asked as each of the 15 roles without `financial.view`, on patients with known amounts. Stops when an amount comes through. About a minute. |
| `tests/db-answers.test.ts` | Every kind of call and every answer the page offers for it can be saved. `TEST_DB="postgresql://postgres@127.0.0.1:5433/h1" npx vitest run tests/db-answers.test.ts` |
| `scripts/check-queries.mjs` | Every table column and every function call in the code exists, and staff may use it. A screen with a wrong name gets nothing back and shows an empty place, without an error. |

After a walk through the screens also read the log of the database for `WARNING` and for `ERROR` lines from the app.

The SQL tests roll back at the end. They use words the live project's tool refuses, so never run them there.
