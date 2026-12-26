/**
 * Everybody at once: all colleagues of six hospitals at work at the same moment, on a THROWAWAY copy of the database (docs/LOCAL_TEST_COPY.md).
 * Every open screen asks as often as the app does, everybody takes a real step now and then (check in, call, advise, plan, move a bed), and patients send enquiries.
 * It says how fast the answers come, how busy the database is, and who waits for whom.
 *
 *   LOAD_DB=postgresql://postgres@127.0.0.1:5433/h1load LOAD_API=http://127.0.0.1:3009 LOAD_AUTH=http://127.0.0.1:9997 LOAD_SECRET=… node scripts/many-at-once.mjs [pace] [seconds]
 *
 * pace 1: one step in 90 seconds for everybody. pace 4: everything four times as often, as if there were four times as many people.
 */
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { build } from 'esbuild';

const DB = process.env.LOAD_DB ?? '', API = new URL(process.env.LOAD_API ?? 'http://127.0.0.1:3009'), AUTH = process.env.LOAD_AUTH ? new URL(process.env.LOAD_AUTH) : null, SECRET = process.env.LOAD_SECRET ?? '';
const PACE = Number(process.argv[2] ?? 1), SECONDS = Number(process.argv[3] ?? 60), WARM = 8, STEP = 90;
if (!/\/[a-z0-9_]*load[a-z0-9_]*$/.test(DB) || !/@(127\.0\.0\.1|localhost)[:/]/.test(DB)) { console.error('This test saves thousands of made-up steps. It runs only on this machine, on a database with "load" in its name.'); process.exit(1); }

// What the call pages offer as answers comes from the app itself.
const { outputFiles } = await build({ entryPoints: ['src/lib/answers.ts'], bundle: true, write: false, format: 'esm', alias: { '@': './src' } });
const { answersFor, NO_ANSWER } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);

const sql = (q) => execFileSync('psql', [DB, '-At', '-c', q], { maxBuffer: 1 << 28 }).toString().trim();
const json = (q) => JSON.parse(sql(q) || 'null');
const any = (a) => a[Math.floor(Math.random() * a.length)];
const mixed = (a) => a.map((x) => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
/** Things to work on, by hospital; everybody takes another one. */
const pool = (q) => { const m = {}; for (const r of mixed(json(`select coalesce(json_agg(x), '[]') from (${q}) x`))) (m[r.c] ??= []).push(r); return m; };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const token = (sub, role) => { const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ ...(sub ? { sub } : {}), role, aud: role, exp: Math.floor(Date.now() / 1000) + 14_400 })}`; return `${head}.${crypto.createHmac('sha256', SECRET).update(head).digest('base64url')}`; };

const people = json(`select json_agg(x) from (select distinct on (s.id) s.auth_user_id as uid, r.code as role, r.id as role_id, sr.centre_id as centre from crm.staff s join crm.staff_role sr on sr.staff_id = s.id and sr.active and sr.deleted_at is null join crm.role r on r.id = sr.role_id where s.active and s.deleted_at is null and s.auth_user_id is not null order by s.id, sr.created_at) x`);
const centres = json('select json_agg(id) from crm.centre where deleted_at is null and active'); const today = sql('select crm_private.today_ist()');
const shift = Date.parse(sql(`select to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`)) - Date.now();
const day = (n) => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10), later = (minutes) => new Date(Date.now() + shift + minutes * 6e4).toISOString();
const now = `(slot_start at time zone 'Asia/Kolkata')::date = crm_private.today_ist()`;
const W = {
  visits: pool(`select id, centre_id as c from crm.appointment where status = 'booked' and deleted_at is null and ${now}`),
  tests: pool(`select id, centre_id as c, status from crm.care_order where status in ('ordered', 'taken') and deleted_at is null and place = 'here'`),
  stays: pool(`select id, centre_id as c, person_id as p from crm.admission where status = 'admitted' and deleted_at is null`),
  beds: pool(`select id, centre_id as c from crm.bed where status = 'cleaning' and deleted_at is null and active`),
  cases: pool(`select id, centre_id as c, status from crm.ot_booking where status = 'booked' and deleted_at is null and ${now}`),
  leaving: pool(`select id, centre_id as c from crm.discharge_step where status = 'pending' and deleted_at is null`),
  insurance: pool(`select id, centre_id as c, status from crm.insurance_request where status in ('to_send', 'sent', 'query') and deleted_at is null`),
  doctors: pool('select id, centre_id as c from crm.consultant where deleted_at is null and active'),
  patients: pool('select id, centre_id as c from (select distinct on (person_id) person_id as id, centre_id from crm.line_row where open and not is_training order by person_id, updated_at desc) z limit 4000'),
};
const lateReason = sql('select code from crm.ot_reason where active and deleted_at is null limit 1');

const agent = new http.Agent({ keepAlive: true, maxSockets: 500 }); const times = {}, refused = {}; let counting = false, stop = false, saved = 0, open = 0, most = 0, started = 0;
const note = (what, ms, problem) => { if (!counting) return; (times[what] ??= []).push(ms); if (problem) refused[problem] = (refused[problem] ?? 0) + 1; };
const send = (what, url, options, body) => new Promise((done) => {
  const t0 = performance.now(); open += 1; most = Math.max(most, open);
  const end = (code, text) => { open -= 1; let data = null; try { data = text ? JSON.parse(text) : null; } catch { /* not an answer */ } note(what, performance.now() - t0, code >= 300 ? `${what}: ${String(data?.message ?? data?.msg ?? code).slice(0, 130)}` : null); done({ ok: code < 300, data }); };
  const r = http.request({ agent, host: url.hostname, port: url.port, ...options }, (m) => { let text = ''; m.setEncoding('utf8'); m.on('data', (d) => (text += d)); m.on('end', () => end(m.statusCode, text)); });
  r.on('error', (e) => end(599, JSON.stringify({ message: e.message }))); r.end(body);
});
/** The app asks the sign-in server on every request whether the sign-in still counts (middleware). */
const gate = (p) => (AUTH && p.uid ? send('(sign-in check)', AUTH, { path: '/user', headers: { Authorization: `Bearer ${p.token}` } }) : null);
const ask = (p, fn, args) => send(fn, API, { path: `/rpc/${fn}`, method: 'POST', headers: { Authorization: `Bearer ${p.token}`, 'Content-Type': 'application/json', 'Content-Profile': 'crm', 'Accept-Profile': 'crm' } }, JSON.stringify(args ?? {}));
const rpc = async (p, fn, args) => { await gate(p); return ask(p, fn, args); };
const page = async (p, fn, args) => { await rpc(p, 'my_session'); return ask(p, fn, args); };
const pulse = (p) => rpc(p, 'pulse', { p_role: p.role_id, p_centre: p.centre });
const list = (p, name) => rpc(p, 'queue', { p: { stop: name, role: p.role_id, centre: p.centre, facets: true } });
const step = async (p, fn, args) => { const r = await rpc(p, fn, args); if (r.ok && counting) saved += 1; await pulse(p); return r; };
const wait = (s) => new Promise((r) => setTimeout(r, (s * 1000) / PACE));

const at = (p) => p.centre ?? any(centres); let n = Math.floor(Math.random() * 9e5);
const name = () => `Zz Load ${any(['Asha', 'Bharat', 'Chetna', 'Dilip', 'Falguni', 'Girish', 'Hetal'])} ${any(['Patel', 'Shah', 'Mehta', 'Rathod', 'Desai'])}`;
const mobile = () => `+9197${String(10_000_000 + ((n += 1) % 89_999_999)).slice(0, 8)}`;
/** One row of the own list: read what is known, call, save the answer. */
const nextCall = async (p) => {
  const rows = (await list(p, 'mine')).data?.rows ?? []; if (!rows.length) return; const id = any(rows.slice(0, 40)).task; if (!id) return;
  await rpc(p, 'side', { p_kind: 'task', p_id: id }); await wait(4); const card = await rpc(p, 'call_card', { p_task: id }); if (!card.data?.task) return;
  const easy = answersFor(card.data).filter((a) => !a.href && !(a.fields ?? []).some((f) => ['slot', 'reason', 'tests', 'report', 'coming'].includes(f)));
  const a = Math.random() < 0.35 || !easy.length ? NO_ANSWER : any(easy); const f = a.fields ?? [];
  await step(p, 'call_save', { p_task: id, p_answer: a.key, p: { ...(a.note ? { note: 'Said on the phone' } : {}), ...(f.includes('on') ? { on: day(3) } : {}), ...(f.includes('at') ? { at: later(120) } : {}) } });
};
const lookAt = async (p, name1) => { await list(p, name1); const x = W.patients[at(p)]; if (x?.length) await page(p, 'chart', { p_person: any(x).id }); };

/** What each desk has open (asked again every so many seconds), and what it does. */
const DESKS = {
  front_desk: { open: ['check_in_desk', (p) => ({ p_centre: at(p), p_first: false }), 20], act: async (p) => {
    const c = at(p), x = Math.random(); await page(p, 'check_in_desk', { p_centre: c, p_first: true });
    if (x < 0.6 && W.visits[c]?.length) return step(p, 'opd_check_in', { p_appointment: W.visits[c].pop().id });
    return step(p, 'opd_walk_in', { p: { centre_id: c, full_name: name(), mobile: mobile(), consultant_id: any(W.doctors[c]).id, choice_reason_code: 'NEAR_HOME', city: 'Ahmedabad' } }); } },
  consultant: { open: ['doctor_day', () => ({}), 30], act: async (p) => {
    const q = (await page(p, 'doctor_day', {})).data?.opd ?? []; const inside = q.find((x) => x.status === 'in_consult' && !x.advised), next = q.find((x) => ['waiting', 'vitals_done'].includes(x.status) && !x.video), x = Math.random();
    if (inside) { await rpc(p, 'chart', { p_person: inside.person_id }); await wait(5);
      return step(p, 'opd_advise', { p_visit: inside.id, p: x < 0.4 ? { medicines: true, note: 'Tablets for a week' } : x < 0.75 ? { tests: [{ name: any(['Complete blood count', 'Lipid profile', 'MRI knee']), kind: 'lab' }], review_on: day(7) } : { surgery: { text: 'Total knee replacement, left' } } }); }
    if (next) await step(p, 'opd_step', { p_visit: next.id, p_step: 'called_in' }); } },
  call_centre_agent: { act: async (p) => { if (Math.random() < 0.6) return nextCall(p); const m = mobile(); await rpc(p, 'patient_find', { p_q: m.slice(3), p_centre: p.centre }); return step(p, 'enquiry_take', { p: { full_name: name(), mobile: m, centre_id: at(p), source_code: 'INBOUND_CALL', kind: 'call', concern: 'Knee pain for two months' } }); } },
  nursing_incharge: { open: ['bed_board', (p) => ({ p_centre: at(p) }), 30], act: async (p) => { const s = W.stays[at(p)]; if (!s?.length) return; const x = any(s); await page(p, 'chart', { p_person: x.p }); await step(p, 'stay_set_plan', { p_admission: x.id, p_plan: 'Walk with help, change the dressing, light food', p_expected_discharge_on: day(1 + Math.floor(Math.random() * 4)) }); } },
  diagnostics_desk: { open: ['tests_board', (p) => ({ p_centre: at(p), p_tab: 'today' }), 30], act: async (p) => { const c = at(p), o = W.tests[c]?.pop(); await page(p, 'tests_board', { p_centre: c, p_tab: 'today' }); if (!o) return; const to = o.status === 'ordered' ? 'taken' : 'reported'; const r = await step(p, 'order_step', { p_order: o.id, p_step: to, p_critical: false }); if (r.ok && to === 'taken') W.tests[c].unshift({ ...o, status: 'taken' }); } },
  room_coordinator: { open: ['bed_board', (p) => ({ p_centre: at(p) }), 30], act: async (p) => { const b = W.beds[at(p)]?.pop(); return b ? step(p, 'bed_set_status', { p_bed: b.id, p_status: 'ready', p_note: null }) : nextCall(p); } },
  admission_desk: { open: ['bed_board', (p) => ({ p_centre: at(p) }), 30], act: nextCall },
  ot_coordinator: { open: ['theatre_day', (p) => ({ p_centre: at(p), p_day: today }), 20], act: async (p) => { const c = at(p), o = W.cases[c]?.pop(); if (!o) return nextCall(p); const to = { booked: 'sent_for', sent_for: 'in_ot', in_ot: 'anaesthesia', anaesthesia: 'started', started: 'ended', ended: 'out' }[o.status]; const r = await step(p, 'ot_step', { p_booking: o.id, p_step: to, p_reason_code: lateReason, p_out_to: to === 'out' ? 'ward' : null }); if (r.ok && to !== 'out') W.cases[c].unshift({ ...o, status: to }); } },
  cashless_desk: { act: async (p) => { const c = at(p), o = W.insurance[c]?.pop(); await list(p, 'insurance'); if (!o) return nextCall(p);
    const [does, p1, to] = o.status === 'to_send' ? ['sent', { requested_paise: 12_000_000, claim_ref: 'CL/77' }, 'sent'] : o.status === 'query' ? ['answered', {}, 'sent'] : Math.random() < 0.5 ? ['query', { note: 'Send the MRI report' }, 'query'] : ['decided', { outcome: 'approved', approved_paise: 11_000_000 }, null];
    const r = await step(p, 'insurance_request_update', { p_id: o.id, p_action: does, p: p1 }); if (r.ok && to) W.insurance[c].unshift({ ...o, status: to }); } },
  billing: { act: async (p) => { const s = W.leaving[at(p)]?.pop(); await list(p, 'money'); return s ? step(p, 'discharge_step_set', { p_step: s.id, p_status: 'done', p_note: null }) : nextCall(p); } },
  manager: { act: async (p) => (Math.random() < 0.5 ? page(p, 'command', { p_centre: p.centre }) : lookAt(p, any(['surgery', 'tests', 'enquiry', 'insurance']))) },
  desk: { act: nextCall },
};
const deskOf = (role) => (['unit_head', 'cmd', 'medical_director', 'app_admin'].includes(role) ? DESKS.manager : DESKS[role] ?? DESKS.desk);
const every = async (seconds, f) => { await wait(Math.random() * seconds); while (!stop) { const t = Date.now(); await f(); await wait(Math.max(0.1, seconds - ((Date.now() - t) * PACE) / 1000)); } };
const now_and_then = async (seconds, f) => { await wait(Math.random() * seconds); while (!stop) { await f().catch((e) => note('(this test)', 0, e.message)); await wait(-Math.log(1 - Math.random()) * seconds); } };

/** Who waits for whom, looked at five times a second. A ring of waiting sessions is a deadlock; it is written down, and one of them is ended. */
const watch = spawn('psql', [DB, '-At', '-F', '\t', '-q'], { stdio: ['pipe', 'pipe', 'inherit'] }); let text = '', looks = 0, waiting = 0; const rings = [];
const LOOK = `select a.pid, array_to_string(pg_blocking_pids(a.pid), ','), regexp_replace(left(a.query, 200), '\\s+', ' ', 'g'), (select string_agg(coalesce(l.relation::regclass::text, l.locktype) || ' ' || l.mode, ', ') from pg_locks l where l.pid = a.pid and not l.granted) from pg_stat_activity a where a.datname = current_database() and a.pid <> pg_backend_pid() and cardinality(pg_blocking_pids(a.pid)) > 0;\nselect 'END';\n`;
watch.stdout.on('data', (d) => { text += d; for (let i = text.indexOf('END\n'); i >= 0; i = text.indexOf('END\n')) {
  const m = Object.fromEntries(text.slice(0, i).split('\n').filter(Boolean).map((l) => l.split('\t')).map((r) => [r[0], r])); text = text.slice(i + 4); looks += 1; waiting += Object.keys(m).length;
  for (const first of Object.keys(m)) { const ring = [first]; for (let x = m[first]; x; x = m[ring.at(-1)]) { const next = x[1].split(',').find((y) => m[y]); if (!next) break; if (next === first) { rings.push(ring.map((y) => `${m[y][2]} (waits for ${m[y][3]})`).join('\n    <-> ')); sql(`select pg_terminate_backend(${first})`); ring.length = 0; break; } if (ring.includes(next)) break; ring.push(next); } if (!ring.length) break; }
  setTimeout(() => watch.stdin.write(LOOK), 200); } }); watch.stdin.write(LOOK);
/** Seconds of processor time of all database programs on this machine. */
const busy = () => fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)).reduce((sum, d) => { try { const s = fs.readFileSync(`/proc/${d}/stat`, 'utf8'); if (!s.includes('(postgres)')) return sum; const f = s.slice(s.lastIndexOf(')') + 2).split(' '); return sum + (Number(f[11]) + Number(f[12]) + Number(f[13]) + Number(f[14])) / 100; } catch { return sum; } }, 0);

for (const p of people) { p.token = token(p.uid, 'authenticated'); const d = deskOf(p.role); void every(60, () => pulse(p)); if (d.open) void every(d.open[2], () => rpc(p, d.open[0], d.open[1](p))); void now_and_then(STEP, () => Promise.resolve(d.act(p))); }
const boss = people.find((p) => p.role === 'cmd'); if (boss) for (const c of centres) for (const w of ['opd', 'beds', 'stays']) void every(20, () => rpc(boss, 'wall_now', { p_kind: w, p_centre: c, p_programme: null }));
const patient = { token: token(null, 'anon') }; void every(6, () => ask(patient, 'api_enquiry', { p: { full_name: name(), mobile: mobile(), consent: 'true', language: 'gu', centre: any(centres), concern: 'Chest pain' } }));

let before = 0; setTimeout(() => { counting = true; started = Date.now(); before = busy(); }, WARM * 1000);
setTimeout(() => {
  stop = true; counting = false; const s = (Date.now() - started) / 1000, used = (busy() - before) / s; const all = Object.values(times).flat().sort((a, b) => a - b); const of = (a, x) => `${Math.round(a[Math.min(a.length - 1, Math.floor(a.length * x))])} ms`;
  console.log(`${people.length} people at pace ${PACE}: ${(all.length / s).toFixed(0)} questions a second, ${Math.round((saved / s) * 60)} saved steps a minute. Half of the answers within ${of(all, 0.5)}, 95 of 100 within ${of(all, 0.95)}, 99 within ${of(all, 0.99)}, slowest ${of(all, 1)}. Database busy with ${used.toFixed(2)} processors.`);
  console.log(`Waiting for somebody else's step: ${(waiting / Math.max(looks, 1)).toFixed(2)} on average. Deadlocks: ${rings.length}.`); for (const r of rings.slice(0, 5)) console.log(`  ${r}`);
  for (const [k, a] of Object.entries(times).sort((x, y) => y[1].reduce((m, z) => m + z, 0) - x[1].reduce((m, z) => m + z, 0)).slice(0, Number(process.env.LINES ?? 14))) { a.sort((x, y) => x - y); console.log(`  ${k.padEnd(26)}${String(a.length).padStart(6)} times   half within ${of(a, 0.5).padStart(8)}   95 of 100 within ${of(a, 0.95).padStart(8)}`); }
  for (const [k, v] of Object.entries(refused).sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`  refused ${v} times: ${k}`);
  process.exit(0);
}, (WARM + SECONDS) * 1000);
