# A copy of the database for testing at network size

There is one live database. Testing with thousands of made-up patients does not belong there, so the screens are tested on a copy that runs on the build machine and is thrown away with it.

## What it is

- PostgreSQL 16 with the extensions `pg_cron`, `pg_trgm`, `pgcrypto`, `pg_net` (empty stand-ins are enough for `pg_net` and `supabase_vault`), schema `auth` with `auth.uid()`, and the roles `anon`, `authenticated` and `service_role`.
- Settings as on the live project: `jit = off`, `work_mem = 3500kB`, `statement_timeout = 8s` for `authenticated`.
- All files of `supabase/migrations` in order, then the seeds.
- PostgREST in front of it (schemas `public, crm`) and a small sign-in server that hands out the same tokens as Supabase Auth. The app is started with `NEXT_PUBLIC_SUPABASE_URL` pointing there.

## Filling it

1. `supabase/seed/demo/05_*.sql` to `07_network_open.sql`: the functions that make people, visits, tests, operations and stays; six hospitals with wards, beds, theatres, 62 doctors and 130 staff; what is open today.
2. `supabase/seed/demo/08_demo_day.sql`: the day itself, minute by minute (arrivals, consultations, theatre, calls), so that boards look like a hospital at 11 in the morning.
3. `supabase/seed/demo/09_*.sql` and `10_network_lists.sql`: finished work of the last weeks, and the lists around it (campaigns, day-care, health checks, cards, referring doctors, chats, prices, grievances, camps, calls, feedback).
4. `supabase/seed/translations.sql`: the Gujarati and Hindi labels.

Every made-up patient has a Health1 ID starting `H1-9` and a mobile number starting `+91 55500`, which no real person can have. Everything is created by the staff member "Health1 Demo Data", so `99_remove.sql` takes it out again.

Volumes a day (OPD, enquiries, emergencies): Shilaj 70/26/5, Vastral 45/16/3, Gandhinagar 40/14/3, Himmatnagar 35/9/3, Modasa 25/8/2, Palanpur 25/7/2.

**The day moves by itself** when three functions run: `crm_private.demo_morning()` once in the morning plans the day, `crm_private.demo_clock()` and `crm_private.demo_clock_lists()` every minute let patients arrive, be seen and go. Beside them `crm_private.loops_sweep()` runs every quarter of an hour, as on the live project. A row that is planned for later is hidden until its minute comes.

**None of these files has been loaded on the live project.** That is the owner's decision.

## Files

Uploads and downloads need a store beside the database. For tests a small stand-in is enough that answers the two addresses for signed uploads and signed links and asks the rules of `storage.objects` as the signed-in person, so that a refused upload is refused here too.

## Tests that run on the copy only

| Test | What it proves |
| --- | --- |
| `supabase/tests/functions.sql` | Reads all functions without running them and lists faults. A step that fails inside a trigger is only a warning in the log, so nobody would see it. |
| `supabase/tests/rights.sql` | More than 120 attempts to do or read what a role may not. Every line must say `ok`. |
| `supabase/tests/money.sql` | Every read function, table and view, asked as each of the 15 roles without `financial.view`, on patients with known amounts. Stops when an amount comes through. About a minute. |
| `tests/db-*.test.ts` | What happens in the database when a desk saves something: every answer of every kind of call, booking, day-care, home care, second opinions, emergencies, joining records, grievances, wards, managers' numbers. They run only when `TEST_DB` is set: `TZ=UTC TEST_DB="postgresql://postgres@127.0.0.1:5433/h1" npx vitest run` |
| `tests/db-queries.test.ts` | Runs the next script as part of all tests when `TEST_API` (address of PostgREST with the sign-in server) and `TEST_KEY` (the publishable key) are set. |
| `scripts/check-queries.mjs` | Every table column and every function call in the code exists, and staff may use it. A screen with a wrong name gets nothing back and shows an empty place, without an error. |

## A hospital without anything, and one without patients

Testing with thousands of patients hides what happens on the first morning. Take a copy that has only the migrations and the lists, move the practice logins to a hospital with no wards, no doctors and no patients, and open every screen as every desk. Then add wards, beds, theatres, doctors and OPD hours to a second hospital, still without a patient, and do it again. Two screens did not open in December 2026 that worked everywhere else.

## Everybody at once

`scripts/many-at-once.mjs` lets all colleagues of the six hospitals work at the same moment and says how fast the answers come, how busy the database is and who waits for whom. It saves thousands of made-up steps, so it runs only on a database of this machine with "load" in its name.

1. Throwaway copy: `create database h1load template h1`, then `psql -d h1load -f scripts/many-at-once.sql` (a sign-in for every colleague, a colleague for every doctor).
2. Postgres on two processors with the memory setting of the live project: start it with `taskset -c 0,1` and `-c shared_buffers=320MB`.
3. PostgREST (pool of 12) and the sign-in server (pool of 10, `GOTRUE_DB_MAX_IDLE_POOL_SIZE=10`, or every check opens a new connection) on that database, on the other processors.
4. `LOAD_DB=… LOAD_API=… LOAD_AUTH=… LOAD_SECRET=<the secret of that PostgREST> node scripts/many-at-once.mjs 1 45`, then with pace 2, 4 and 6.
5. Throw the copy away.

Measured on 26 Dec 2026 with `0220` (Intel Xeon, 2.1 GHz, two processors), 212 people:

| Pace | Saved steps a minute | 95 of 100 answers within | Busy, of 2 processors |
| --- | --- | --- | --- |
| 1 (a step every 90 seconds for everybody) | 139 | 44 ms | 0.5 |
| 2 | 299 | 54 ms | 0.9 |
| 4 | 523 | 205 ms | 1.7 |
| 6 | jams | 5.5 s | 2.0 |

Before `0220`: 1.1 processors at pace 1, jammed at pace 2.

What it does not show: the processors of the live project are shared with other customers and may be slower, its memory is 1 GB, and the way between Vercel and the database is not in it.

After a walk through the screens also read the log of the database for `WARNING` and for `ERROR` lines from the app.

The SQL tests roll back at the end. They use words the live project's tool refuses, so never run them there.
