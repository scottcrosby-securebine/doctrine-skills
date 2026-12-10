// node:test fast suite for hooks/dctr-lanewatch.mjs, the lane watcher (E15 The lane watcher, Recovery), run in this
// process: createWatcher's polls over fixture runs and the methods it returns, watch's loop with an injected timer and
// lock check, clearDeadLock on locks naming a live, a dead and a gated dead holder, and the three constants. It starts
// no watcher, start or stop process; those and the rest of the run lock's own cases are in
// hooks/dctr-lanewatch.integration.test.mjs. Its one stub program is the /bin/sh herdr shim below, and the proofs that
// run it without the watcher are here: clause 3a, clause 3g's held half and the two shim tests. The integration file's
// node herdr shim and its claude stub, and the proofs that run them, are there. fixture() builds a run in a repository named
// fxrepo-<n> (marked by an empty .git directory), one worktree per role whose kickoff chain names its record, a lane.log
// naming each role's pane, and the pane states a `herdr` PATH shim plays: a /bin/sh script that logs every call it gets
// (its argv and DCTR_CALLER) and answers `pane get` from a reply file per pane, exits 1 with a server_error for a pane
// that fails or that no fixture names, prints {} for an empty one, and answers a notification with text that does not
// parse; it never reaches a herdr server. Each defect case sits beside its known-good twin. A title starting "clause 2x:"
// ports that clause of hooks/dctr-lanewatch.selftest.mjs, holding every conjunct of it as its own assertion in that
// clause's order; it names the case its fixture belongs to and the answer the test asserts for it, nothing beyond those
// inputs. A title with no clause name ports no clause and names its cases and the answer asserted. It is one of: a
// proof about the shim (that its log marks a typing call as typed, which clause 2e's no-typing assertion rests on, and
// that its log keeps argument boundaries and its reply files keep pane ids apart) or about every fixture in this file,
// a mutant sweep test, a direct test of createWatcher's returned methods, of clearDeadLock or of watch called as start
// calls it, or a herdr-core test (a watcher handed a herdr-core host whose hc get is replaced in process, its lane's
// session named by a restore file or by the session file the cycle hook writes (E20-R51), the proof of that fixture,
// and each host's notify). Titles starting "clause 3" prove, without running the watcher, that the fixtures carry what the clause 2
// tests rest on; clause 3g is split, its held fixture half here and its claude stub half in the integration file.
// The tests share fixtures, TMPDIR and the shim's state, and run in file order: some read what an earlier test left,
// and each of those first calls need(), which throws a plain Error, never an assertion, when that earlier test did not
// run or threw anything but an assertion, so a crash upstream makes the reader error instead of failing an assertion.
// Files go under a temp directory this file makes, sets as TMPDIR and removes, with CLAUDE_CONFIG_DIR under it too.
// Every module-scope table, emptied, trips a test.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test as nodeTest, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-lanewatch-unit-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const T = path.join(tmp, 'T'); fs.mkdirSync(T)
process.env.TMPDIR = T
// The herdr-core tests write session files under the config dir, which must never be the real one.
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'config')
for (const k of Object.keys(process.env)) if (/^(DCTR_|HERDR_)/.test(k)) delete process.env[k]
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t) }
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the table is empty'); return r }
// Each test by its key, the title up to its first colon, once it starts, and once it throws anything but an assertion;
// the error is rethrown as it was thrown.
// Every test's key in file order, as registered, so the last test can name each earlier one that did not run.
const started = new Set(), crashed = new Set(), registered = []
const key = (title) => title.split(':')[0]
const test = (title, fn) => { registered.push(key(title)); return nodeTest(title, async () => {
  started.add(key(title))
  try { await fn() } catch (e) { if (!(e instanceof assert.AssertionError)) crashed.add(key(title)); throw e }
}) }
/** Throws a plain Error unless the test keyed `k` ran without throwing anything but an assertion. */
const need = (k, what) => { if (!started.has(k) || crashed.has(k)) throw new Error(`${k} did not complete: ${what}`) }

// The shim: one log record per call, `<ok|failed>`, DCTR_CALLER, the argument count, then each argument, every field
// ended by a NUL byte, which no argument can hold, so every argument's bytes and boundaries come back exactly.
// A pane's reply file is named from the pane id's bytes in hex, so no two ids share one.
const bin = path.join(tmp, 'bin')
write(path.join(bin, 'herdr'), `#!/bin/sh
d=$SHIM_DIR
out() { printf '%s\\0' "$st" "\${DCTR_CALLER-}" "$#" "$@" >> "$d/shim.log"; }
st=ok
if [ "$1" = pane ] && [ "$2" = get ]; then
  f="$d/panes/$(printf %s "$3" | od -An -v -tx1 | tr -d ' \\n').out"
  if [ -f "$f" ]; then out "$@"; cat "$f"; exit 0; fi
  st=failed; out "$@"; printf '%s\\n' '{"error":{"code":"server_error"}}' >&2; exit 1
fi
if [ "$1" = notification ]; then out "$@"; echo shown; exit 0; fi
out "$@"
exit 0
`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)
process.env.PATH = `${bin}:${process.env.PATH}`

const lanewatch = await import('./dctr-lanewatch.mjs')
const { createWatcher, POLL_MS, READY_LIMIT_MS, BRIDGE_EXPIRY_MS } = lanewatch
const { restoreFile, stateDir, takeRunLock, ownsRunLock, releaseRunLock } = await import('./dctr-state.mjs')
const { bridgeFile } = await import('./dctr-bridge.mjs')
const { hcHost, herdrHost, sessionFileOf } = await import('./dctr-host.mjs')
const { pausedLine, pauseReason, pauseCode, standingPauses, pausingStates } = await import('./dctr-pauses.mjs')
const { parseWakeLines, parseLimits } = await import('./dctr-run.mjs')
const { parseRecord } = await import('./dctr-record.mjs')
const WATCH = path.join(import.meta.dirname, 'dctr-lanewatch.mjs')

/** Each pane's reply file from its state: none for a failing pane, {} for an empty one, else herdr's pane get reply. */
function renderPanes(dir, panes) {
  const pd = path.join(dir, 'panes'); fs.rmSync(pd, { recursive: true, force: true }); fs.mkdirSync(pd, { recursive: true })
  for (const [id, p] of Object.entries(panes)) {
    if (p.fail) continue
    const reply = p.empty ? {} : { result: { pane: { pane_id: id, agent_status: p.status || 'idle', ...(p.session !== null && p.session !== undefined ? { agent_session: { value: p.session } } : {}) } } }
    fs.writeFileSync(path.join(pd, `${Buffer.from(id).toString('hex')}.out`), JSON.stringify(reply) + '\n')
  }
}
const kickoff = (h) => `# memory\n\n## Next Session Kickoff\n\nhandoff: ${h} | state: open\n`
let n = 0
/** A run in a repo named `fxrepo-<n>`, one worktree per role with a kickoff chain to its record, lane.log naming each
 *  role's pane, and the shim playing those panes. */
function fixture(roles, { extraLog = [] } = {}) {
  const dir = path.join(tmp, `f${++n}`), repo = path.join(dir, `fxrepo-${n}`)
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
  const run = path.join(repo, '.doctrine/records/orchestrate'); fs.mkdirSync(run, { recursive: true })
  const fx = { dir, repo, run, record: {}, pane: {}, wt: {} }
  const panes = {}, lines = []
  let i = 0
  for (const [r, p] of Object.entries(roles)) {
    const wt = path.join(dir, `wt-${r}`), pane = p.pane || `w1:p${++i}`
    write(path.join(wt, 'SESSION_MEMORY.md'), kickoff('docs/handoffs/h.md'))
    write(path.join(wt, 'docs/handoffs/h.md'), `record: docs/records/${r}.md\n`)
    fx.record[r] = path.join(wt, 'docs/records', `${r}.md`); write(fx.record[r], p.record ?? '- State: Open\n')
    fx.pane[r] = pane; fx.wt[r] = wt
    panes[pane] = { session: p.session === undefined ? `S-${r}` : p.session, status: 'idle', ...p.shim }
    lines.push(`2026-11-09T09:00:00Z orchestrator create ${r} ${pane} ${wt} cd ${wt} && env DCTR_ROLE=${r} claude`)
  }
  write(path.join(run, 'lane.log'), [...lines, ...extraLog].join('\n') + '\n')
  write(path.join(dir, 'shim.json'), JSON.stringify({ panes }))
  renderPanes(dir, panes)
  write(path.join(dir, 'shim.log'), '')
  return fx
}
const setPanes = (fx, patch) => { const f = path.join(fx.dir, 'shim.json'), s = JSON.parse(fs.readFileSync(f, 'utf8')); for (const [k, v] of Object.entries(patch)) s.panes[k] = { ...s.panes[k], ...v }; fs.writeFileSync(f, JSON.stringify(s)); renderPanes(fx.dir, s.panes) }
const TYPING = ['run', 'send-text', 'send-keys', 'prompt']
const shimLog = (fx) => {
  const f = fs.readFileSync(path.join(fx.dir, 'shim.log'), 'utf8').split('\0'), calls = []
  assert.equal(f.pop(), '', 'the shim log ends mid-field')
  for (let i = 0; i < f.length;) {
    const [st, caller, count] = f.slice(i, i + 3), argv = f.slice(i + 3, i + 3 + Number(count))
    assert.match(count, /^\d+$/); assert.equal(argv.length, Number(count), 'the shim log ends mid-record')
    calls.push({ argv, caller, failed: st === 'failed', typed: TYPING.includes(argv[1]) }); i += 3 + argv.length
  }
  return calls
}
const fullEvents = (fx) => { try { return fs.readFileSync(path.join(fx.run, 'events.log'), 'utf8').split('\n').filter(Boolean) } catch { return [] } }
const text = (l) => l.split(' ').slice(1).join(' ')
const events = (fx) => fullEvents(fx).map(text)
const notes = (fx) => shimLog(fx).filter((e) => e.argv[0] === 'notification')
/** `k` polls of watcher `w` over fixture `fx`. */
const polls = (fx, w, k = 1) => { process.env.SHIM_DIR = fx.dir; for (let j = 0; j < k; j++) w.poll() }
/** A watcher over `fx` whose pane output collects in fx.out. */
const watcher = (fx, mod = { createWatcher }) => { process.env.SHIM_DIR = fx.dir; fx.out = ''; return mod.createWatcher(fx.run, { plugin: '/plugin', out: (s) => { fx.out += s } }) }
const show = (fx) => JSON.stringify({ events: events(fx), calls: shimLog(fx).map((e) => e.argv.slice(0, 3).join(' ')) })
const ago = (ms) => new Date(Date.now() - ms).toISOString()
const asst = (at, text, usage) => JSON.stringify({ type: 'assistant', timestamp: at, uuid: `u-${at}`, message: { role: 'assistant', content: [{ type: 'text', text }], ...(usage ? { usage } : {}) } })
const transcript = (fx, r, lines) => {
  const tr = path.join(fx.dir, `${r}.jsonl`); write(tr, lines.join('\n') + '\n')
  write(restoreFile(fx.pane[r]), JSON.stringify({ session_id: `S-${r}`, transcript_path: tr }))
}
const bridge = (s, used, ageMs = 0) => {
  const f = bridgeFile(s); write(f, JSON.stringify({ session_id: s, window: 1000000, used, t: new Date().toISOString() }))
  const at = (Date.now() - ageMs) / 1000; fs.utimesSync(f, at, at)
}
const ON = '- State: Open\n- auto-cycle: on cap 10 tier 200000\n'
const RESET = '2026-11-09T12:00:00Z'
const limLine = (i, r, kind, field) => `2026-11-09T04:00:0${i}.000Z ${r} ${kind} ${field}`
const READY = 'Handoff written.\nauto-cycle: ready'

// ---------------------------------------------------------------- reports (E15-D9, D10)

let inbox, afterOne
test('clause 2a: a report file and a part file land in the inbox between polls: one event, report 20261109T090000000Z.1-a-report.md', () => {
  inbox = fixture({ a: {} })
  const w1 = watcher(inbox)
  polls(inbox, w1)
  write(path.join(inbox.run, 'inbox/20261109T090000000Z.1-a-report.md'), 'done')
  write(path.join(inbox.run, 'inbox/.20261109T090001000Z.2-a-report.md.part'), 'half')
  polls(inbox, w1)
  afterOne = events(inbox)
  polls(inbox, w1, 2)
  assert.deepEqual(afterOne, ['report 20261109T090000000Z.1-a-report.md'], show(inbox))
})
test('clause 2b: two more polls over that unchanged inbox: no line added', () => {
  need('clause 2a', 'the inbox fixture, afterOne and the two polls after it')
  assert.deepEqual(events(inbox), afterOne, show(inbox))
})
test('clause 2b2: a watcher started again on that run: no report raised again', () => {
  need('clause 2a', 'the inbox fixture and afterOne')
  polls(inbox, watcher(inbox))
  assert.deepEqual(events(inbox), afterOne, show(inbox))
})

// ---------------------------------------------------------------- exits and unknown reads (E15-D11, D111, D110)

let live
test('clause 2c: a pane reporting no agent session, a reset line after its create line, and a create line naming no worktree, over two polls: no throw, one exit naming role a, and every pane read names a\'s pane', () => {
  const exit = fixture({ a: { session: null } }, { extraLog: ['2026-11-09T09:05:00Z orchestrator reset a HEAD', '2026-11-09T09:06:00Z orchestrator create z w9:p9'] })
  const w = watcher(exit)
  assert.doesNotThrow(() => polls(exit, w, 2))
  // As the selftest did: 2d's fixture is built and polled before either outcome is read.
  live = fixture({ a: {} }, { extraLog: ['2026-11-09T09:05:00Z orchestrator reset a HEAD'] })
  polls(live, watcher(live), 2)
  assert.deepEqual(events(exit), [`exit a ${exit.pane.a}`], show(exit))
  assert.ok(shimLog(exit).filter((e) => e.argv[1] === 'get').every((e) => e.argv[2] === exit.pane.a), show(exit))
})
test('clause 2d: a pane still reporting an agent session, a reset line after its create line, over two polls: no event', () => {
  need('clause 2c', 'the live fixture and its two polls')
  assert.equal(events(live).length, 0, show(live))
})
test('clause 2e: a pane read that fails, then one that prints {}: no event, no typing call, and two pane reads', () => {
  const unknown = fixture({ a: { shim: { fail: true } } })
  const wu = watcher(unknown); polls(unknown, wu)
  setPanes(unknown, { [unknown.pane.a]: { fail: false, empty: true } }); polls(unknown, wu)
  assert.equal(events(unknown).length, 0, show(unknown))
  assert.ok(!shimLog(unknown).some((e) => e.typed), show(unknown))
  assert.equal(shimLog(unknown).filter((e) => e.argv[1] === 'get').length, 2, show(unknown))
})

// ---------------------------------------------------------------- seat deadlines (E15-D12, D13, D14)

let waves
test('clause 2f: s1 past its deadline whose handle never grows, over three polls: one deadline event naming s1', () => {
  waves = fixture({ a: {} })
  const out = (s) => path.join(waves.wt.a, `${s}.out`)
  for (const s of ['s1', 's2', 's3', 's4']) write(out(s), 'x')
  write(waves.record.a, ['- State: Open',
    `- wave: ${ago(600000)} seat s1 handle s1.out deadline ${ago(60000)}`,
    `- wave: ${ago(600000)} seat s2 handle s2.out deadline ${ago(60000)}`,
    `- wave: ${ago(600000)} seat s3 handle s3.out`,
    `- wave: ${ago(600000)} seat s4 handle s4.out deadline ${new Date(Date.now() + 3600000).toISOString()}`, ''].join('\n'))
  const ww = watcher(waves)
  polls(waves, ww); fs.appendFileSync(out('s2'), 'more'); polls(waves, ww); fs.appendFileSync(out('s2'), 'more'); polls(waves, ww)
  assert.equal(events(waves).filter((e) => e.startsWith('deadline a s1 line ')).length, 1, show(waves))
})
test('clause 2g: in that run s2 past its deadline growing each poll, s3 undated and s4 ahead: no event but s1\'s', () => {
  need('clause 2f', 'the waves fixture and its three polls')
  assert.ok(events(waves).every((e) => e.startsWith('deadline a s1 line ')), show(waves))
})

// ---------------------------------------------------------------- standing pauses (E15-D105)

const ROLES = { p: {}, b: {}, q: {}, al: {}, ok: {} }
const GAINS = {
  p: '- auto-cycle paused: session idle, waiting for you', b: '- State: Blocked. waits on Q2', q: '- question: Q1 opened 2026-11-09T09:00:00Z which way?',
  al: '- alarm: round fired 2026-11-09T09:00:00Z count 4', ok: '- alarm: round fired 2026-11-09T09:00:00Z count 4\n- ruling: R1 2026-11-09T09:10:00Z go on',
}
test('clause 2h: records gaining a paused line, a Blocked state, an open question, an alarm, and an alarm with a ruling after it: none before, one event for each of p, b, q and al naming its reason, none for ok, four in all', () => {
  const pauses = fixture(ROLES)
  const wp = watcher(pauses)
  polls(pauses, wp)
  const quiet = events(pauses).length
  for (const [r, line] of rows(GAINS)) fs.appendFileSync(pauses.record[r], line + '\n')
  polls(pauses, wp, 2)
  const pe = events(pauses)
  const count = (r) => pe.filter((e) => e.startsWith(`pause ${r} `)).length
  const has = (r, re) => pe.some((e) => e.startsWith(`pause ${r} `) && re.test(e))
  assert.equal(quiet, 0, show(pauses))
  assert.equal(count('p'), 1, show(pauses)); assert.ok(has('p', /auto-cycle paused: session idle/), show(pauses))
  assert.equal(count('b'), 1, show(pauses)); assert.ok(has('b', /Blocked\. waits on Q2/), show(pauses))
  assert.equal(count('q'), 1, show(pauses)); assert.ok(has('q', /question Q1 unanswered: which way\?/), show(pauses))
  assert.equal(count('al'), 1, show(pauses)); assert.ok(has('al', /round alarm with no ruling/), show(pauses))
  assert.ok(!pe.some((e) => e.startsWith('pause ok ')), show(pauses))
  assert.equal(pe.length, 4, show(pauses))
})
test('clause 2h2: a permission pause tagged [session S-other] in fp\'s record and one tagged [session S-op] in op\'s: none for fp, one for op', () => {
  const owners = fixture({ fp: {}, op: {} })
  const wo = watcher(owners)
  polls(owners, wo)
  fs.appendFileSync(owners.record.fp, '- auto-cycle paused: waiting for your permission approval [session S-other]\n')
  fs.appendFileSync(owners.record.op, '- auto-cycle paused: waiting for your permission approval [session S-op]\n')
  polls(owners, wo, 2)
  const oev = events(owners)
  assert.ok(!oev.some((e) => e.startsWith('pause fp ')), show(owners))
  assert.equal(oev.filter((e) => e.startsWith('pause op ') && /waiting for your permission approval/.test(e)).length, 1, show(owners))
})
test('clause 2h3: a pause tagged S-other on panes that fail, read {} or name no session, and uk\'s own idle pause while its once-read pane fails then recovers: one pause event, uk\'s idle pause, and the same one after recovery', () => {
  const unk = fixture({ uf: { shim: { fail: true } }, ue: { shim: { empty: true } }, un: { session: null }, uk: { record: '- State: Open\n- auto-cycle: on cap 10 tier 60%\n' } })
  const wun = watcher(unk)
  polls(unk, wun)
  setPanes(unk, { [unk.pane.uk]: { fail: true } })
  for (const r of ['uf', 'ue', 'un', 'uk']) fs.appendFileSync(unk.record[r], '- auto-cycle paused: waiting for your permission approval [session S-other]\n')
  fs.appendFileSync(unk.record.uk, '- auto-cycle paused: session idle, waiting for you [session S-uk]\n')
  polls(unk, wun, 2)
  const umid = events(unk).filter((e) => e.startsWith('pause '))
  setPanes(unk, { [unk.pane.uk]: { fail: false } })
  polls(unk, wun)
  const uev = events(unk).filter((e) => e.startsWith('pause '))
  assert.equal(umid.length, 1, show(unk))
  assert.match(umid[0], /^pause uk line \d+ auto-cycle paused: session idle/, show(unk))
  assert.equal(uev.length, 1, show(unk))
  assert.equal(uev[0], umid[0], show(unk))
})

// ---------------------------------------------------------------- held ready lines (E15-D107, #135)

let held, heldWritten
test('clause 2i: ready lines older than the limit (old), younger (young), and older with a cycle line after the first poll (cyc), none warned: one ready event, old\'s, and one stalled event each for old, young and cyc, four in all', () => {
  held = fixture({ old: {}, young: {}, cyc: {} })
  for (const r of ['old', 'cyc']) transcript(held, r, [asst(ago(READY_LIMIT_MS + 60000), READY)])
  transcript(held, 'young', [asst(ago(READY_LIMIT_MS / 2), READY)])
  // Clause 3b proves the two ages as written, so a run slowed by load never ages the young one past the limit.
  heldWritten = Date.now()
  const wh = watcher(held)
  polls(held, wh)
  fs.appendFileSync(held.record.cyc, '- auto-cycle: cycle 1 tree abc\n')
  polls(held, wh, 2)
  const ev = events(held)
  assert.equal(ev.filter((e) => e.startsWith('ready ')).length, 1, show(held))
  assert.ok(ev.find((e) => e.startsWith('ready ')).startsWith('ready old S-old '), show(held))
  assert.deepEqual(ev.filter((e) => e.startsWith('stalled ')).map((e) => e.split(' ').slice(0, 3).join(' ')), ['stalled old S-old', 'stalled young S-young', 'stalled cyc S-cyc'], show(held))
  assert.equal(ev.length, 4, show(held))
})
let unw
test('clause 2i2: ready lines whose session no warned line names (none), whose record warns it (own), and warns another session (other): stalled for none and other at the first poll, loud, never again over two polls and a restart', () => {
  const unwarnedAt = ago(1000)
  unw = fixture({ none: {}, own: { record: '- State: Open\n- auto-cycle: warned S-own 60%\n' }, other: { record: '- State: Open\n- auto-cycle: warned S-gone 60%\n' } })
  for (const r of ['none', 'own', 'other']) transcript(unw, r, [asst(unwarnedAt, READY)])
  const wunw = watcher(unw)
  polls(unw, wunw)
  const unwFirst = events(unw).filter((e) => e.startsWith('stalled '))
  const unwOut = unw.out
  polls(unw, wunw, 2)
  polls(unw, watcher(unw))
  assert.deepEqual(unwFirst, [`stalled none S-none ${unwarnedAt}`, `stalled other S-other ${unwarnedAt}`], show(unw))
  assert.deepEqual(events(unw).filter((e) => e.startsWith('stalled ')), unwFirst, show(unw))
  assert.match(unwOut, /WAITING ON YOU: .*stalled none S-none/, show(unw))
})
test('clause 2i3: an unwarned ready entry followed by a half-written line: no stalled event; that line completed into a ready entry: one stalled event naming it', () => {
  const partAt = ago(2000), partDoneAt = ago(1000)
  const part = fixture({ p: {} })
  transcript(part, 'p', [asst(partAt, READY)])
  fs.appendFileSync(path.join(part.dir, 'p.jsonl'), '{"type":"assistant","timestamp":"')
  const wpart = watcher(part)
  polls(part, wpart)
  const partMid = events(part).filter((e) => e.startsWith('stalled '))
  fs.writeFileSync(path.join(part.dir, 'p.jsonl'), [asst(partAt, READY), asst(partDoneAt, READY)].join('\n') + '\n')
  polls(part, wpart)
  assert.equal(partMid.length, 0, show(part))
  assert.deepEqual(events(part).filter((e) => e.startsWith('stalled ')), [`stalled p S-p ${partDoneAt}`], show(part))
})

// ---------------------------------------------------------------- context past the tier, stale bridge (E15-D108, D109)

let tier
test('clause 2j: tier 200000 with a first reading of 150000 (resolved 215000): two polls at 205000 nothing, one at 216000 nothing, a second one event; the twin whose record warns its session none', () => {
  tier = fixture({ c: { record: ON }, w: { record: `${ON}- auto-cycle: warned S-w 215000\n` } })
  for (const r of ['c', 'w']) transcript(tier, r, [asst(ago(60000), 'working', { input_tokens: 150000 })])
  const wt = watcher(tier)
  bridge('S-c', 205000); bridge('S-w', 205000); polls(tier, wt, 2)
  const at205 = events(tier).length
  bridge('S-c', 216000); bridge('S-w', 216000); polls(tier, wt)
  const at216once = events(tier).length
  polls(tier, wt)
  assert.equal(at205, 0, show(tier))
  assert.equal(at216once, 0, show(tier))
  assert.deepEqual(events(tier), ['context c S-c past tier 215000 at 216000'], show(tier))
})
test('clause 2j2: a gauge latch first reading of 160000 (tier 225000) and a bridge at 220000, two polls: no event', () => {
  const latched = fixture({ l: { record: ON } })
  transcript(latched, 'l', [asst(ago(60000), 'working', { input_tokens: 150000 })])
  write(path.join(stateDir('S-l'), 'gauge.json'), JSON.stringify({ session_id: 'S-l', firstUsed: 160000 }))
  bridge('S-l', 220000); polls(latched, watcher(latched), 2)
  assert.equal(events(latched).length, 0, show(latched))
})
let yWritten
test('clause 2k: a bridge file twice the expiry old (x) and one half the expiry old (y), at 300000, two polls: x one unknown event, y its past-tier line', () => {
  const stale = fixture({ x: { record: ON }, y: { record: ON } })
  for (const r of ['x', 'y']) transcript(stale, r, [asst(ago(60000), 'working', { input_tokens: 150000 })])
  bridge('S-x', 300000, 2 * BRIDGE_EXPIRY_MS); bridge('S-y', 300000, BRIDGE_EXPIRY_MS / 2); yWritten = Date.now()
  polls(stale, watcher(stale), 2)
  assert.deepEqual(events(stale).filter((e) => e.startsWith('context x ')), ['context x S-x unknown'], show(stale))
  assert.deepEqual(events(stale).filter((e) => e.startsWith('context y ')), ['context y S-y past tier 215000 at 300000'], show(stale))
})

// ---------------------------------------------------------------- limits and the account episode (E15-D227, D230, D231, XS-36)

let lim, firstEv, firstNotes, limEv, midNotes, titles, limEvents, limNotes
test('clause 2l: one account line seen on a first poll, then an account, a model and an other line: one limit event, then three over two polls', () => {
  lim = fixture({ a: {}, b: {}, c: {} })
  write(path.join(lim.run, 'limits.log'), limLine(1, 'a', 'account', RESET) + '\n')
  const wl = watcher(lim)
  lim.w = wl
  polls(lim, wl)
  firstEv = events(lim).filter((e) => e.startsWith('limit ')); firstNotes = notes(lim).length
  fs.appendFileSync(path.join(lim.run, 'limits.log'), [limLine(2, 'b', 'account', RESET), limLine(3, 'a', 'model', '-'), limLine(4, 'a', 'other', 'server_error')].join('\n') + '\n')
  polls(lim, wl, 2)
  limEv = events(lim).filter((e) => e.startsWith('limit ')).slice(1)
  assert.equal(firstEv.length, 1, show(lim))
  assert.equal(limEv.length, 3, show(lim))
})
test('clause 2m: those events: each account event names role, time, reset and the wake-all command; the model event /model; the other event its error', () => {
  need('clause 2l', 'the limits fixture, firstEv and limEv')
  const CMD = `roll, then run: node '/plugin/hooks/dctr-send.mjs' wake-all '${lim.run}'`
  assert.equal(firstEv[0], `limit a account 2026-11-09T04:00:01.000Z reset ${RESET} ${CMD}`)
  assert.equal(limEv[0], `limit b account 2026-11-09T04:00:02.000Z reset ${RESET} ${CMD}`)
  assert.equal(limEv[1], 'limit a model 2026-11-09T04:00:03.000Z /model')
  assert.equal(limEv[2], 'limit a other 2026-11-09T04:00:04.000Z error server_error')
})
test('clause 2l2: then a woken line and a third account line, and a watcher started again on that run: no limit event and no notification raised again', () => {
  need('clause 2l', 'the limits fixture and its watcher lim.w')
  midNotes = notes(lim).length
  sleep(5)
  fs.appendFileSync(path.join(lim.run, 'events.log'), `${new Date().toISOString()} woken a 2026-11-09T04:00:01.000Z\n`)
  fs.appendFileSync(path.join(lim.run, 'limits.log'), limLine(5, 'c', 'account', RESET) + '\n')
  polls(lim, lim.w, 2)
  titles = notes(lim).map((e) => e.argv[2])
  limEvents = events(lim).length; limNotes = notes(lim).length
  polls(lim, watcher(lim), 2)
  assert.equal(events(lim).length, limEvents, show(lim))
  assert.equal(notes(lim).length, limNotes, show(lim))
})
test('clause 2n: that run: one notification after the first account line, none for the second, one more after the woken line, each titled with the repo name, reset and wake-all, with --sound request', () => {
  need('clause 2l', 'the limits fixture and firstNotes')
  need('clause 2l2', 'midNotes, titles and its polls')
  assert.equal(firstNotes, 1)
  assert.equal(midNotes, 1)
  assert.equal(notes(lim).length, 2)
  assert.ok(titles.every((t) => t === `${path.basename(lim.repo)} run: account limit, reset ${RESET}; roll, then wake-all`), JSON.stringify(titles))
  assert.ok(notes(lim).every((e) => JSON.stringify(e.argv.slice(3)) === '["--sound","request"]'), JSON.stringify(notes(lim)))
})
test('clause 2n2: a run in no git repo, a woken line before the first notification, then unfinished and retry lines and a second account line: one notification, titled with the run\'s path', () => {
  const episode = fixture({ a: {}, b: {} })
  fs.rmSync(path.join(episode.repo, '.git'), { recursive: true })
  write(path.join(episode.run, 'events.log'), `${ago(3700000)} report 20261108T040000000Z.1-a-report.md\n${ago(3600000)} woken a 2026-11-08T04:00:01.000Z\n`)
  write(path.join(episode.run, 'limits.log'), limLine(1, 'a', 'account', RESET) + '\n')
  const we = watcher(episode)
  polls(episode, we)
  sleep(5)
  fs.appendFileSync(path.join(episode.run, 'events.log'), `${new Date().toISOString()} unfinished a 2026-11-09T04:00:01.000Z\n${new Date().toISOString()} retry b 2026-11-09T04:00:01.000Z\n`)
  fs.appendFileSync(path.join(episode.run, 'limits.log'), limLine(2, 'b', 'account', RESET) + '\n')
  polls(episode, we)
  assert.equal(notes(episode).length, 1, JSON.stringify(notes(episode)))
  assert.equal(notes(episode)[0].argv[2], `${episode.run} run: account limit, reset ${RESET}; roll, then wake-all`)
})

// ---------------------------------------------------------------- orchestrator stalls (E15-D238)

const STALL_LINES = ['unwoken orchestrator L', 'unfinished orchestrator L', 'skip orchestrator L no-agent']
test('clause 2o: an unwoken, an unfinished and a no-agent skip line naming the orchestrator, and the same for a, two polls then a restart: one notification each naming the orchestrator and the word', () => {
  for (const line of rows(STALL_LINES)) {
    const fx = fixture({ a: {} })
    const w = watcher(fx)
    const word = line.split(' ')[0], L0 = '2026-11-09T04:00:01.000Z'
    const ev = (r) => `${new Date().toISOString()} ${line.replace('orchestrator', r).replace(' L', ` ${L0}`)}`
    fs.appendFileSync(path.join(fx.run, 'events.log'), `${ev('orchestrator')}\n${ev('a')}\n`)
    polls(fx, w, 2)
    polls(fx, watcher(fx))
    const t = notes(fx).map((e) => e.argv[2])
    assert.equal(t.length, 1, `${word}: ${JSON.stringify(t)}`)
    assert.ok(t[0].includes('orchestrator'), `${word}: ${JSON.stringify(t)}`)
    assert.ok(t[0].includes(word), `${word}: ${JSON.stringify(t)}`)
  }
})

// ---------------------------------------------------------------- the pane only through laneOf (E15-D214)

let viaReader
const READER = 'found = { time: m[1], caller: m[2], role: r, pane, worktree'
test('clause 2p: a copy whose laneOf returns w7:p7 (no agent session) for a while lane.log names w1:p1, two polls: one exit a w7:p7, both reads of w7:p7; the source derives no pane from lane.log but through laneOf', async () => {
  const copy = path.join(tmp, 'copy'); fs.cpSync(import.meta.dirname, copy, { recursive: true })
  const libCopy = path.join(copy, 'dctr-run.mjs'), lib = fs.readFileSync(libCopy, 'utf8')
  fs.writeFileSync(libCopy, lib.replace(READER, "found = { time: m[1], caller: m[2], role: r, pane: r === 'a' ? 'w7:p7' : pane, worktree"))
  viaReader = fixture({ a: { pane: 'w1:p1' } })
  setPanes(viaReader, { 'w7:p7': { session: null, status: 'unknown' } })
  const copied = await import(path.join(copy, 'dctr-lanewatch.mjs'))
  polls(viaReader, watcher(viaReader, copied), 2)
  const read = shimLog(viaReader).filter((e) => e.argv[1] === 'get').map((e) => e.argv[2])
  const src = fs.readFileSync(WATCH, 'utf8').split('\n')
  const laneTextUses = src.filter((l) => /\blaneText\b/.test(l) && !/^\s*\/\//.test(l))
  assert.equal(lib.split(READER).length, 2)
  assert.deepEqual(events(viaReader), ['exit a w7:p7'], show(viaReader))
  assert.equal(read.length, 2, show(viaReader))
  assert.ok(read.every((p) => p === 'w7:p7'), show(viaReader))
  assert.ok(!src.some((l) => /LANE_LINE/.test(l)))
  assert.ok(laneTextUses.every((l) => /const laneText = readText\(path\.join\(run, 'lane\.log'\)\)|laneRoles\(laneText\)/.test(l)), JSON.stringify(laneTextUses))
  assert.ok(laneTextUses.every((l) => !/laneText\.|laneText\)\.|split\(/.test(l.replace(/laneOf\(laneText, role\)/, ''))), JSON.stringify(laneTextUses))
})

test('clause 2v: POLL_MS is 30000, READY_LIMIT_MS 600000 and BRIDGE_EXPIRY_MS 300000', () => {
  assert.deepEqual([POLL_MS, READY_LIMIT_MS, BRIDGE_EXPIRY_MS], [30000, 600000, 300000])
})

// ---------------------------------------------------------------- round-1 repairs

test('clause 2w: a pane that exits, recovers and exits again: two exit lines for a; a pane whose session value is empty: one exit line for e', () => {
  const again = fixture({ a: { session: null }, e: { session: '' } })
  const wa = watcher(again)
  polls(again, wa)
  setPanes(again, { [again.pane.a]: { session: 'S-a' } }); polls(again, wa)
  setPanes(again, { [again.pane.a]: { session: null } }); polls(again, wa)
  assert.equal(events(again).filter((e) => e.startsWith('exit a ')).length, 2, show(again))
  assert.equal(events(again).filter((e) => e.startsWith('exit e ')).length, 1, show(again))
})
test('clause 2x: seats past their deadlines whose handles are agent:abc123, agent b77 (worktree wt/b), a1b2c3 and the directory docs, three polls: no event', () => {
  const agents = fixture({ a: {} })
  write(agents.record.a, ['- State: Open', `- wave: ${ago(600000)} seat s5 handle agent:abc123 deadline ${ago(60000)}`,
    `- wave: ${ago(600000)} seat s6 handle agent b77 (worktree wt/b) deadline ${ago(60000)}`, `- wave: ${ago(600000)} seat s7 handle a1b2c3 deadline ${ago(60000)}`,
    `- wave: ${ago(600000)} seat s8 handle docs deadline ${ago(60000)}`, ''].join('\n'))
  polls(agents, watcher(agents), 3)
  assert.equal(events(agents).length, 0, show(agents))
})
test('clause 2y: an unwoken line naming the orchestrator: one notification, argv `<repo> run: orchestrator unwoken by wake-all`, --sound, request', () => {
  const titled = fixture({ a: {} })
  fs.appendFileSync(path.join(titled.run, 'events.log'), `${new Date().toISOString()} unwoken orchestrator 2026-11-09T04:00:01.000Z\n`)
  polls(titled, watcher(titled))
  assert.deepEqual(notes(titled).map((e) => e.argv.slice(2)), [[`${path.basename(titled.repo)} run: orchestrator unwoken by wake-all`, '--sound', 'request']])
})
test('clause 2z: restarts mid-episode, after a woken line and within the next episode, and a stall line written while none ran: account notifications one then two in all, one orchestrator unfinished notification', () => {
  const mid = fixture({ a: {}, b: {} })
  write(path.join(mid.run, 'limits.log'), limLine(1, 'a', 'account', RESET) + '\n')
  polls(mid, watcher(mid))
  fs.appendFileSync(path.join(mid.run, 'limits.log'), limLine(2, 'b', 'account', RESET) + '\n')
  polls(mid, watcher(mid))
  fs.appendFileSync(path.join(mid.run, 'events.log'), `${new Date().toISOString()} unfinished orchestrator 2026-11-09T04:00:01.000Z\n`)
  polls(mid, watcher(mid), 2)
  polls(mid, watcher(mid))
  const midAccount = notes(mid).filter((e) => /account limit/.test(e.argv[2])).length
  sleep(5)
  fs.appendFileSync(path.join(mid.run, 'events.log'), `${new Date().toISOString()} woken a 2026-11-09T04:00:01.000Z\n`)
  const afterWoken = watcher(mid)
  fs.appendFileSync(path.join(mid.run, 'limits.log'), limLine(3, 'a', 'account', RESET) + '\n')
  polls(mid, afterWoken)
  fs.appendFileSync(path.join(mid.run, 'limits.log'), limLine(4, 'b', 'account', RESET) + '\n')
  polls(mid, watcher(mid))
  const t = JSON.stringify(notes(mid).map((e) => e.argv[2]))
  assert.equal(midAccount, 1, t)
  assert.equal(notes(mid).filter((e) => /account limit/.test(e.argv[2])).length, 2, t)
  assert.equal(notes(mid).filter((e) => /orchestrator unfinished/.test(e.argv[2])).length, 1, t)
})
test('clause 2aa: two limits.log lines with the same role and time, then a restart: two limit events', () => {
  const twin = fixture({ a: {} })
  write(path.join(twin.run, 'limits.log'), [limLine(1, 'a', 'model', '-'), limLine(1, 'a', 'other', 'server_error')].join('\n') + '\n')
  polls(twin, watcher(twin)); polls(twin, watcher(twin))
  assert.equal(events(twin).filter((e) => e.startsWith('limit ')).length, 2, show(twin))
})
test('clause 2ab: watch with a timer that stops it at its second wait: watch is a function, waits [POLL_MS, POLL_MS], two polls', async () => {
  const looped = fixture({ a: {} })
  const waits = []
  let loopPolls = 0
  const counting = { poll: () => { loopPolls += 1 } }
  process.env.SHIM_DIR = looped.dir
  // Caught by identity, so any error the unit throws itself still fails the test as that error.
  const STOP = {}
  // Two arguments, as the selftest called it, so watch's own default holds runs.
  await lanewatch.watch?.(counting, async (ms) => { waits.push(ms); if (waits.length >= 2) throw STOP }).catch((e) => { if (e !== STOP) throw e })
  assert.equal(typeof lanewatch.watch, 'function')
  assert.deepEqual(waits, [POLL_MS, POLL_MS])
  assert.equal(loopPolls, 2)
})
test('watch as start calls it, holds reading ownsRunLock on a lock this process took, with a timer that stops it at its second wait: waits [POLL_MS, POLL_MS], two polls', async () => {
  const lk = path.join(tmp, 'watchlock', 'run.lock'); fs.mkdirSync(path.dirname(lk))
  const took = takeRunLock(lk)
  const waits = []
  let loopPolls = 0
  const STOP = {}
  try {
    await lanewatch.watch({ poll: () => { loopPolls += 1 } }, async (ms) => { waits.push(ms); if (waits.length >= 2) throw STOP }, () => ownsRunLock(lk)).catch((e) => { if (e !== STOP) throw e })
  } finally { releaseRunLock(lk) }
  assert.equal(took, true)
  assert.deepEqual(waits, [POLL_MS, POLL_MS])
  assert.equal(loopPolls, 2)
})

test('clause 2ai: restarts between polls over an exit, a Blocked pause, a stale and a past-tier bridge, a held ready line and a late seat, then the exit, pause and stale bridge cleared and back: six events besides ry\'s stalled line, the same after a restart, two each for the exit, the pause and the unknown context', () => {
  const rs = fixture({ dead: { session: null }, pz: {}, sx: { record: ON }, cx: { record: ON }, ry: {}, wv: {} })
  fs.appendFileSync(rs.record.pz, '- State: Blocked. waits\n')
  for (const r of ['sx', 'cx']) transcript(rs, r, [asst(ago(60000), 'working', { input_tokens: 150000 })])
  bridge('S-sx', 300000, 2 * BRIDGE_EXPIRY_MS); bridge('S-cx', 300000)
  transcript(rs, 'ry', [asst(ago(READY_LIMIT_MS + 60000), READY)])
  write(path.join(rs.wt.wv, 'w.out'), 'x'); fs.appendFileSync(rs.record.wv, `- wave: ${ago(600000)} seat s9 handle w.out deadline ${ago(60000)}\n`)
  polls(rs, watcher(rs), 2)
  const rsFirst = events(rs).filter((e) => !e.startsWith('stalled ')).sort()
  polls(rs, watcher(rs), 2)
  const rsAgain = events(rs).filter((e) => !e.startsWith('stalled ')).sort()
  const rw = watcher(rs)
  setPanes(rs, { [rs.pane.dead]: { session: 'S-dead' } }); polls(rs, rw)
  setPanes(rs, { [rs.pane.dead]: { session: null } }); polls(rs, rw)
  fs.appendFileSync(rs.record.pz, '- State: Open\n'); polls(rs, rw)
  fs.appendFileSync(rs.record.pz, '- State: Blocked. waits\n'); polls(rs, rw)
  bridge('S-sx', 100000); polls(rs, rw)
  bridge('S-sx', 100000, 2 * BRIDGE_EXPIRY_MS); polls(rs, rw)
  const d = JSON.stringify([rsFirst, events(rs)])
  assert.equal(rsFirst.length, 6, d)
  assert.deepEqual(rsAgain, rsFirst, d)
  assert.equal(events(rs).filter((e) => e.startsWith('exit dead ')).length, 2, d)
  assert.equal(events(rs).filter((e) => e.startsWith('pause pz ')).length, 2, d)
  assert.equal(events(rs).filter((e) => e === 'context sx S-sx unknown').length, 2, d)
})

// ---------------------------------------------------------------- round-2 repairs (WB17, WB18, WB19, WB25)

test('clause 2al: a late seat codex, then after a restart a later late seat codex on a new wave line: two deadline events, as many as without the restart', () => {
  const dl = fixture({ wv: {} }), dl2 = fixture({ wv: {} })
  for (const fx of [dl, dl2]) { write(path.join(fx.wt.wv, 'w.out'), 'x'); fs.appendFileSync(fx.record.wv, `- wave: ${ago(600000)} seat codex handle w.out deadline ${ago(60000)}\n`) }
  const a = watcher(dl); polls(dl, a, 2); const b = watcher(dl2); polls(dl2, b, 2)
  for (const fx of [dl, dl2]) { write(path.join(fx.wt.wv, 'w2.out'), 'y'); fs.appendFileSync(fx.record.wv, `- wave: ${ago(300000)} seat codex handle w2.out deadline ${ago(30000)}\n`) }
  polls(dl, watcher(dl), 2); polls(dl2, b, 2)
  assert.equal(events(dl).length, 2, JSON.stringify([events(dl), events(dl2)]))
  assert.equal(events(dl).length, events(dl2).length, JSON.stringify([events(dl), events(dl2)]))
})
test('clause 2am: a held ready line, then after a restart the same session ready on a later entry: two ready events, as many as without the restart', () => {
  const ry = fixture({ ry: {} }), ry2 = fixture({ ry: {} })
  for (const fx of [ry, ry2]) transcript(fx, 'ry', [asst(ago(READY_LIMIT_MS + 120000), READY)])
  const c = watcher(ry); polls(ry, c, 2); const d = watcher(ry2); polls(ry2, d, 2)
  for (const fx of [ry, ry2]) transcript(fx, 'ry', [asst(ago(READY_LIMIT_MS + 120000), READY), asst(ago(READY_LIMIT_MS + 60000), 'again\nauto-cycle: ready')])
  polls(ry, watcher(ry), 2); polls(ry2, d, 2)
  const r1 = events(ry).filter((e) => e.startsWith('ready ')), r2 = events(ry2).filter((e) => e.startsWith('ready '))
  assert.equal(r1.length, 2, JSON.stringify([events(ry), events(ry2)]))
  assert.equal(r1.length, r2.length, JSON.stringify([events(ry), events(ry2)]))
})
test('clause 2an: a Blocked pause raised, cleared while no watcher ran, and back after the restart: two pause events', () => {
  const pz = fixture({ pz: {} })
  fs.appendFileSync(pz.record.pz, '- State: Blocked. waits\n'); polls(pz, watcher(pz))
  fs.appendFileSync(pz.record.pz, '- State: Open\n'); const e = watcher(pz); polls(pz, e)
  fs.appendFileSync(pz.record.pz, '- State: Blocked. waits\n'); polls(pz, e)
  assert.equal(events(pz).filter((x) => x.startsWith('pause pz ')).length, 2, JSON.stringify(events(pz)))
})
test('clause 2ao: two unfinished lines naming the orchestrator in the same millisecond, then a restart: two notifications', () => {
  const twinStall = fixture({ a: {} })
  const sameMs = new Date().toISOString()
  fs.appendFileSync(path.join(twinStall.run, 'events.log'), `${sameMs} unfinished orchestrator 2026-11-09T04:00:01.000Z\n${sameMs} unfinished orchestrator 2026-11-09T04:00:02.000Z\n`)
  polls(twinStall, watcher(twinStall)); polls(twinStall, watcher(twinStall))
  assert.equal(notes(twinStall).length, 2, JSON.stringify(notes(twinStall).map((e) => e.argv[2])))
})

// ---------------------------------------------------------------- round-3 repairs (WB31, WB32, WB36)

test('clause 2as: a Blocked state raised, then cleared and written again in the same words while no watcher ran: two pause events', () => {
  const again2 = fixture({ pz: {} })
  fs.appendFileSync(again2.record.pz, '- State: Blocked. waits\n'); polls(again2, watcher(again2))
  fs.appendFileSync(again2.record.pz, '- State: Open\n- State: Blocked. waits\n'); polls(again2, watcher(again2))
  assert.equal(events(again2).filter((x) => x.startsWith('pause pz ')).length, 2, JSON.stringify(events(again2)))
})
test('clause 2at: an exit raised, a restart whose first read fails, then a read still exited: one exit event', () => {
  const blind = fixture({ dead: { session: null } })
  polls(blind, watcher(blind))
  setPanes(blind, { [blind.pane.dead]: { fail: true } }); const wb = watcher(blind); polls(blind, wb)
  setPanes(blind, { [blind.pane.dead]: { fail: false } }); polls(blind, wb)
  assert.equal(events(blind).filter((x) => x.startsWith('exit dead ')).length, 1, JSON.stringify(events(blind)))
})
test('clause 2au: a stale bridge raised, fresh at the first poll after a restart, then stale again: two unknown events', () => {
  const ctx = fixture({ x: { record: ON } })
  transcript(ctx, 'x', [asst(ago(60000), 'working', { input_tokens: 150000 })])
  bridge('S-x', 300000, 2 * BRIDGE_EXPIRY_MS); polls(ctx, watcher(ctx))
  bridge('S-x', 100000); const wc = watcher(ctx); polls(ctx, wc)
  bridge('S-x', 100000, 2 * BRIDGE_EXPIRY_MS); polls(ctx, wc)
  assert.equal(events(ctx).filter((x) => x === 'context x S-x unknown').length, 2, JSON.stringify(events(ctx)))
})

// ---------------------------------------------------------------- round-4 repairs (WB46, N3)

let pa
const pauseCount = (r) => events(pa).filter((x) => x.startsWith(`pause ${r} `)).length
test('clause 2bc: a round alarm ruled and fired again while no watcher ran: two pause events for al', () => {
  pa = fixture({ al: {}, pp: { record: ON }, qq: {} })
  fs.appendFileSync(pa.record.al, '- alarm: round fired 2026-11-09T09:00:00Z count 4\n')
  fs.appendFileSync(pa.record.pp, '- auto-cycle paused: session idle, waiting for you\n')
  fs.appendFileSync(pa.record.qq, '- question: Q1 opened 2026-11-09T09:00:00Z which way?\n'); polls(pa, watcher(pa))
  fs.appendFileSync(pa.record.al, '- ruling: R1 2026-11-09T09:10:00Z go on\n- alarm: round fired 2026-11-09T10:00:00Z count 8\n')
  fs.appendFileSync(pa.record.pp, '- auto-cycle: on cap 10 tier 200000\n- auto-cycle paused: session idle, waiting for you\n')
  fs.appendFileSync(pa.record.qq, '- question: Q1 answered 2026-11-09T09:10:00Z left\n- question: Q1 opened 2026-11-09T10:00:00Z which way?\n'); polls(pa, watcher(pa))
  assert.equal(pauseCount('al'), 2, JSON.stringify(events(pa)))
})
test('clause 2bd: in that run a paused line resolved by an on line and written again in the same words: two pause events for pp', () => {
  need('clause 2bc', 'the pa fixture and its two watchers\' polls')
  assert.equal(pauseCount('pp'), 2, JSON.stringify(events(pa)))
})
test('clause 2be: in that run a question answered and opened again in the same words: two pause events for qq', () => {
  need('clause 2bc', 'the pa fixture and its two watchers\' polls')
  assert.equal(pauseCount('qq'), 2, JSON.stringify(events(pa)))
})

// ---------------------------------------------------------------- held messages (E15-D254)

let hm
test('clause 2bg: pending X1.md for a working pane (a), a failing pane (c) and a pane with no session (n), b with none: no held event while a works; once idle one `held a X1.md` over two polls, no more after a restart, one more for X2.md', () => {
  hm = fixture({ a: { shim: { status: 'working' } }, b: {}, c: { shim: { fail: true } }, n: { session: null } })
  const mark = (r, name) => write(path.join(hm.run, 'pending', r, name), '')
  for (const r of ['a', 'c', 'n']) mark(r, 'X1.md')
  const heldEvents = () => events(hm).filter((e) => e.startsWith('held '))
  const whm = watcher(hm)
  polls(hm, whm)
  const hmBusy = heldEvents()
  setPanes(hm, { [hm.pane.a]: { status: 'idle' } }); polls(hm, whm, 2)
  const hmIdle = heldEvents()
  polls(hm, watcher(hm), 2)
  const hmRestart = heldEvents()
  mark('a', 'X2.md'); polls(hm, whm, 2)
  assert.equal(hmBusy.length, 0, show(hm))
  assert.deepEqual(hmIdle, ['held a X1.md'], show(hm))
  assert.deepEqual(hmRestart, hmIdle, show(hm))
  assert.deepEqual(heldEvents(), ['held a X1.md', 'held a X2.md'], show(hm))
})

// ---------------------------------------------------------------- what the watcher's pane shows (E15-D273 to D275)

// A row is what a terminal shows between newlines: the text after its last carriage return.
const paneRows = (out) => out.split('\n').map((p) => p.slice(p.lastIndexOf('\r') + 1)).filter(Boolean)
const STATUS_ROW = /^last poll (\S+) · (\d+) roles$/
const LOUD = '>>> WAITING ON YOU: '

test('clause 2bk: a Blocked record and a report, then a restart and a second report: both lines reach the pane byte for byte; the restarted watcher\'s only row but its up line and status rows is the new report line', () => {
  const ev = fixture({ a: { record: '- State: Blocked. waits on Q2\n' } })
  write(path.join(ev.run, 'inbox/r1.md'), 'done')
  const we = watcher(ev)
  polls(ev, we)
  const shown = paneRows(ev.out).filter((l) => !/ up /.test(l) && !l.startsWith(LOUD) && !STATUS_ROW.test(l))
  const raised = fullEvents(ev)
  const re = watcher(ev); polls(ev, re)
  write(path.join(ev.run, 'inbox/r2.md'), 'done'); polls(ev, re)
  const restartShown = paneRows(ev.out).filter((l) => !/ up /.test(l) && !STATUS_ROW.test(l))
  const newOne = fullEvents(ev).at(-1)
  const d = JSON.stringify([raised, shown, ev.out])
  assert.equal(raised.length, 2, d)
  assert.deepEqual(shown, raised, d)
  assert.equal(restartShown.length, 1, d)
  assert.equal(restartShown[0], newOne, d)
  assert.match(newOne, / report r2\.md$/, d)
})

// The loud fixture: lane a Blocked with an open question, p paused on a permission prompt (R7), m paused idle (R8), al
// on an alarm with no ruling, an account and a model limit, a report, and wake-all's unwoken lines for the orchestrator
// and for a.
let loudFx
const UNWOKEN_O = '2026-11-09T10:00:00.000Z unwoken orchestrator 2026-11-09T09:30:00Z', UNWOKEN_A = '2026-11-09T10:00:00.001Z unwoken a 2026-11-09T09:30:00Z'
test('clause 2bl: the loud fixture: one WAITING line, after its own, for a\'s Blocked state and question, p\'s R7 pause, al\'s alarm, a\'s account limit and the orchestrator\'s unwoken line, six; none for m\'s R8 pause, b\'s model limit, the report or a\'s unwoken line; none from a restart', () => {
  loudFx = fixture({
    a: { record: '- State: Blocked. waits on Q1\n- question: Q1 opened 2026-11-09T09:00:00Z which way?\n' },
    p: { record: `- State: Open\n${pausedLine(pauseReason('R7'), 'S-p')}\n` },
    m: { record: `- State: Open\n${pausedLine(pauseReason('R8'), 'S-m')}\n` },
    al: { record: '- State: Open\n- alarm: round fired 2026-11-09T09:00:00Z count 4\n' },
  })
  write(path.join(loudFx.run, 'events.log'), `${UNWOKEN_O}\n${UNWOKEN_A}\n`)
  write(path.join(loudFx.run, 'limits.log'), '2026-11-09T09:20:00Z a account 3am\n2026-11-09T09:21:00Z b model -\n')
  write(path.join(loudFx.run, 'inbox/r1.md'), 'done')
  const wl = watcher(loudFx)
  polls(loudFx, wl)
  const rowsShown = paneRows(loudFx.out), raised = fullEvents(loudFx).slice(2)
  const loud = rowsShown.filter((l) => l.startsWith(LOUD)).map((l) => l.slice(LOUD.length))
  const want = [...raised.filter((l) => / pause (a|p|al) /.test(l) || / limit a account /.test(l)).map(text), text(UNWOKEN_O)]
  // Each mark sits on the row after the line it marks: the event's own line, or the stall's notified line.
  const beside = rowsShown.every((l, i) => !l.startsWith(LOUD) || (rowsShown[i - 1] && (rowsShown[i - 1].endsWith(l.slice(LOUD.length)) || / notified 0 unwoken$/.test(rowsShown[i - 1]))))
  const re = watcher(loudFx); polls(loudFx, re)
  const d = JSON.stringify([want, loud, rowsShown])
  assert.equal(want.length, 6, d)
  assert.ok(raised.some((l) => / pause al .*alarm with no ruling$/.test(l)), d)
  assert.deepEqual([...loud].sort(), [...want].sort(), d)
  assert.ok(beside, d)
  assert.ok(raised.some((l) => / pause m /.test(l)), d)
  assert.ok(raised.some((l) => / report r1\.md$/.test(l)), d)
  assert.ok(raised.some((l) => / limit b model /.test(l)), d)
  assert.ok(!loudFx.out.includes(LOUD), d)
})

test('clause 2bm: watch over two roles for three polls, a report written at the second wait: three \\r status lines, a quiet poll adds `\\rlast poll <now> · 2 roles` alone, the event poll starts with \\n, the report on a row of its own, no trailing newline', async () => {
  const sf = fixture({ a: {}, b: {} })
  const ws = watcher(sf)
  let waits = 0
  const marks = []
  const t0 = Date.now()
  const resolved = await lanewatch.watch(ws, async () => { marks.push(sf.out.length); if (++waits === 2) write(path.join(sf.run, 'inbox/r2.md'), 'done') }, () => waits < 3)
  const t1 = Date.now(), out = sf.out
  const quietPoll = out.slice(marks[0], marks[1]), eventPoll = out.slice(marks[1])
  const tail = out.split(/\r|\n/).at(-1), m = STATUS_ROW.exec(tail), report = fullEvents(sf).find((l) => / report r2\.md$/.test(l))
  const reportRow = paneRows(out).find((r) => report && r.includes(report))
  const d = JSON.stringify([out, marks, report])
  assert.equal((out.match(/\r/g) ?? []).length, 3, d)
  assert.match(quietPoll, /^\rlast poll \S+ · 2 roles$/, d)
  assert.ok(Boolean(m), d)
  assert.equal(m[2], '2', d)
  assert.ok(Date.parse(m[1]) >= t0, d)
  assert.ok(Date.parse(m[1]) <= t1, d)
  assert.ok(eventPoll.startsWith('\n'), d)
  assert.equal(reportRow, report, d)
  assert.ok(!out.endsWith('\n'), d)
  assert.deepStrictEqual(resolved, undefined, d)
})

// Each stall word wake-all writes, naming the orchestrator and naming a.
const STALLS = ['unwoken', 'unfinished', 'skip'].flatMap((word, i) => ['orchestrator', 'a'].map((r, j) =>
  `2026-11-09T10:0${i}:0${j}.000Z ${word} ${r} 2026-11-09T09:30:00Z${word === 'skip' ? ' no-agent' : ''}`))
let stallFx
test('clause 2bl2: an unwoken, an unfinished and a skip line naming the orchestrator, and the same three naming a: three WAITING lines, each the orchestrator line\'s own text', () => {
  stallFx = fixture({ a: {} })
  write(path.join(stallFx.run, 'events.log'), STALLS.join('\n') + '\n')
  const ws = watcher(stallFx)
  polls(stallFx, ws)
  const marks = paneRows(stallFx.out).filter((l) => l.startsWith(LOUD)).map((l) => l.slice(LOUD.length))
  const want = STALLS.filter((l) => l.split(' ')[2] === 'orchestrator').map(text)
  assert.equal(want.length, 3, JSON.stringify([want, marks]))
  assert.deepEqual(marks, want)
})

test('clause 2ba3: watch whose lock check ends it after one poll, then endRow: one newline added after `\\rlast poll <t> · 1 roles`; watch ended before any poll, then endRow: nothing written', async () => {
  const er = fixture({ a: {} }), we = watcher(er)
  let asks = 0
  const endedAfterOne = await lanewatch.watch(we, async () => {}, () => ++asks <= 1)
  const afterWatch = er.out
  we.endRow?.()
  const none = fixture({ a: {} }), wn = watcher(none)
  const endedBefore = await lanewatch.watch(wn, async () => {}, () => false)
  wn.endRow?.()
  const d = JSON.stringify([afterWatch, er.out, none.out])
  assert.match(afterWatch, /\rlast poll \S+ · 1 roles$/, d)
  assert.equal(er.out, `${afterWatch}\n`, d)
  assert.equal(none.out, '', d)
  assert.deepStrictEqual([endedAfterOne, endedBefore], [undefined, undefined], d)
})

// ---------------------------------------------------------------- the sweep's cases (e20-unit-lanewatch)

test('a session first read past its tier: nothing after one poll, one past-tier event after the second; past tier, then stale, then past tier again: no past-tier event until the second fresh poll', () => {
  const fresh = fixture({ f: { record: ON }, g: { record: ON } })
  for (const r of ['f', 'g']) transcript(fresh, r, [asst(ago(60000), 'working', { input_tokens: 150000 })])
  const w = watcher(fresh)
  bridge('S-f', 300000); bridge('S-g', 300000); polls(fresh, w)
  const once = events(fresh)
  bridge('S-g', 300000, 2 * BRIDGE_EXPIRY_MS); polls(fresh, w)
  const afterStale = events(fresh).filter((e) => e.startsWith('context g '))
  const fSecond = events(fresh).filter((e) => e.startsWith('context f '))
  bridge('S-g', 300000); polls(fresh, w)
  const freshOnce = events(fresh).filter((e) => e.startsWith('context g '))
  polls(fresh, w)
  assert.deepEqual(once, [], show(fresh))
  assert.deepEqual(afterStale, ['context g S-g unknown'], show(fresh))
  assert.deepEqual(fSecond, ['context f S-f past tier 215000 at 300000'], show(fresh))
  assert.deepEqual(freshOnce, ['context g S-g unknown'], show(fresh))
  assert.deepEqual(events(fresh).filter((e) => e.startsWith('context f ')), ['context f S-f past tier 215000 at 300000'], show(fresh))
  assert.deepEqual(events(fresh).filter((e) => e.startsWith('context g ')), ['context g S-g unknown', 'context g S-g past tier 215000 at 300000'], show(fresh))
})
test('bridge files at 300000 naming another session (o), with used the string "300000" (u), and with no window under a 60% tier (nw), beside a good one (k), two polls: one event, k\'s past-tier line', () => {
  const bad = fixture({ o: { record: ON }, u: { record: ON }, nw: { record: '- State: Open\n- auto-cycle: on cap 10 tier 60%\n' }, k: { record: ON } })
  for (const r of ['o', 'u', 'nw', 'k']) transcript(bad, r, [asst(ago(60000), 'working', { input_tokens: 150000 })])
  write(bridgeFile('S-o'), JSON.stringify({ session_id: 'S-z', window: 1000000, used: 300000 }))
  write(bridgeFile('S-u'), JSON.stringify({ session_id: 'S-u', window: 1000000, used: '300000' }))
  write(bridgeFile('S-nw'), JSON.stringify({ session_id: 'S-nw', used: 300000 }))
  bridge('S-k', 300000)
  polls(bad, watcher(bad), 2)
  assert.deepEqual(events(bad), ['context k S-k past tier 215000 at 300000'], show(bad))
})
test('a ready line read through a restore file naming another session (rs), and an unwarned ready entry followed by a system entry (sy): one event, stalled for sy naming the ready entry', () => {
  const at = ago(READY_LIMIT_MS + 60000)
  const rf = fixture({ rs: {}, sy: {} })
  transcript(rf, 'rs', [asst(at, READY)])
  write(restoreFile(rf.pane.rs), JSON.stringify({ session_id: 'S-other', transcript_path: path.join(rf.dir, 'rs.jsonl') }))
  transcript(rf, 'sy', [asst(at, READY), JSON.stringify({ type: 'system', timestamp: ago(1000), subtype: 'turn_duration', content: 'done' })])
  polls(rf, watcher(rf))
  assert.deepEqual(events(rf), [`stalled sy S-sy ${at}`], show(rf))
})
test('two markers pending at once for an idle pane, two polls: two held events, one per marker', () => {
  const two = fixture({ a: {} })
  for (const m of ['X1.md', 'X2.md']) write(path.join(two.run, 'pending', 'a', m), '')
  polls(two, watcher(two), 2)
  assert.deepEqual(events(two), ['held a X1.md', 'held a X2.md'], show(two))
})
test('an R7 and an R9 paused line for the pane\'s session standing at once after an on line: two pause events, each naming its line', () => {
  const both = fixture({ a: { record: `${ON}${pausedLine(pauseReason('R7'), 'S-a')}\n${pausedLine(pauseReason('R9'), 'S-a')}\n` } })
  polls(both, watcher(both))
  assert.deepEqual(events(both), [`pause a line 3 auto-cycle paused: ${pauseReason('R7')}`, `pause a line 4 auto-cycle paused: ${pauseReason('R9')}`], show(both))
})
test('an unwoken line naming the orchestrator written without its newline: no notification and no line appended; once completed: one notification', () => {
  const half = fixture({ a: {} })
  const line = `${new Date().toISOString()} unwoken orchestrator 2026-11-09T04:00:01.000Z`
  write(path.join(half.run, 'events.log'), line)
  const w = watcher(half)
  polls(half, w)
  const before = { notes: notes(half).length, text: fs.readFileSync(path.join(half.run, 'events.log'), 'utf8') }
  fs.appendFileSync(path.join(half.run, 'events.log'), '\n'); polls(half, w)
  assert.deepEqual(before, { notes: 0, text: line }, show(half))
  assert.equal(notes(half).length, 1, show(half))
})

test('createWatcher over a fixture run: an object holding endRow and poll, both functions, and nothing else', () => {
  const w = watcher(fixture({ a: {} }))
  // Reflect.ownKeys: symbol-keyed and non-enumerable own keys count too.
  assert.deepStrictEqual(Reflect.ownKeys(w).map(String).sort().map((k) => [k, typeof w[k]]), [['endRow', 'function'], ['poll', 'function']])
})
const lockText = (pid) => `pid ${pid}\nns -\ntoken \n`
test('clearDeadLock on a lock naming this live process: alive, the lock unchanged; naming an exited pid: removed, no lock; naming an exited pid behind a fresh .break gate: left, the lock unchanged', () => {
  const lk = path.join(tmp, 'cleardead', 'r.lock'), liveText = lockText(process.pid), deadText = lockText(spawnSync('true', { timeout: 10000 }).pid)
  write(lk, liveText); const live = lanewatch.clearDeadLock(lk); const liveLeft = fs.readFileSync(lk, 'utf8')
  write(lk, deadText); const dead = lanewatch.clearDeadLock(lk); const deadGone = !fs.existsSync(lk)
  write(lk, deadText); fs.mkdirSync(`${lk}.break`); const gated = lanewatch.clearDeadLock(lk); const gatedLeft = fs.readFileSync(lk, 'utf8')
  const d = JSON.stringify([live, liveLeft, dead, deadGone, gated, gatedLeft])
  assert.deepStrictEqual(live, 'alive', d)
  assert.deepStrictEqual(liveLeft, liveText, d)
  assert.deepStrictEqual(dead, 'removed', d)
  assert.ok(deadGone, d)
  assert.deepStrictEqual(gated, 'left', d)
  assert.deepStrictEqual(gatedLeft, deadText, d)
})

// ---------------------------------------------------------------- clause 3: the fixtures carry it

test('clause 3h: without the watcher: the loud fixture\'s m record stands paused on R8 and p\'s on R7, al\'s on a round alarm, its seeded lines are unwoken lines for the orchestrator (0) and a (1), and its limits.log reads account then model', () => {
  need('clause 2bl', 'the loud fixture')
  const reason = (r) => standingPauses(parseRecord(fs.readFileSync(loudFx.record[r], 'utf8')).entries).map((x) => pauseCode(x.reason))
  const wake = parseWakeLines(`${UNWOKEN_O}\n${UNWOKEN_A}\n`), lim2 = parseLimits(fs.readFileSync(path.join(loudFx.run, 'limits.log'), 'utf8'))
  assert.deepEqual(reason('m'), ['R8'])
  assert.deepEqual(reason('p'), ['R7'])
  assert.equal(pausingStates(parseRecord(fs.readFileSync(loudFx.record.al, 'utf8')).entries).alarm, 'round')
  assert.deepEqual(wake.map((w) => [w.word, w.role, w.index]), [['unwoken', 'orchestrator', 0], ['unwoken', 'a', 1]])
  assert.deepEqual(lim2.map((l) => l.kind), ['account', 'model'])
})

test('clause 3g (held half): without the watcher: a working pane reads working through the shim, the held fixture\'s markers are X1.md and X2.md under <run>/pending/a, and there is no <run>/held/', () => {
  need('clause 2bg', 'the held fixture hm, its X2.md marker and the polls after it')
  const fx = fixture({ a: { shim: { status: 'working' } } })
  process.env.SHIM_DIR = fx.dir
  const g = spawnSync(path.join(bin, 'herdr'), ['pane', 'get', fx.pane.a], { encoding: 'utf8', timeout: 10000 })
  assert.equal(JSON.parse(g.stdout).result.pane.agent_status, 'working')
  assert.deepEqual(fs.readdirSync(path.join(hm.run, 'pending', 'a')).sort(), ['X1.md', 'X2.md'])
  assert.ok(!fs.existsSync(path.join(hm.run, 'held')))
})

// ---------------------------------------------------------------- herdr-core (E20-D9c)

// A watcher whose host is herdr-core's, its hc get replaced in process by one answering terminal t5 with `status` (the
// Claude Code state, or null for no agent), and its own reads of t5 counted. The lane's create line names t5; its
// session is the one t5's restore file names, written under this file's TMPDIR.
const coreHost = (status) => {
  const h = hcHost({ HC_TERMINAL_ID: 't1', TERM_PROGRAM: 'ghostty' })
  h.asked = []
  h.hcGet = (id) => { h.asked.push(id); return { state: 'live', status: status === null ? null : { app: 'claude-code', state: status } } }
  return h
}
const coreWatcher = (fx, host) => { process.env.SHIM_DIR = fx.dir; fx.out = ''; return createWatcher(fx.run, { plugin: '/plugin', out: (s) => { fx.out += s }, host }) }
test('herdr-core watcher, lane a on terminal t5 that hc reports no agent on (status null) though its restore file names S-a: one poll raises exit a t5, reads t5 through hc get once, and makes no herdr call', () => {
  const fx = fixture({ a: { pane: 't5' } }), h = coreHost(null)
  write(restoreFile('t5'), JSON.stringify({ session_id: 'S-a', transcript_path: null }))
  polls(fx, coreWatcher(fx, h))
  assert.deepEqual(events(fx), ['exit a t5'], show(fx))
  assert.deepEqual(h.asked, ['t5'])
  assert.equal(shimLog(fx).length, 0, show(fx))
})
test('herdr-core watcher, lane a on terminal t5 reading idle, its restore file naming S-a, with a pending marker m1.md: one poll raises held a m1.md and no exit, and makes no herdr call', () => {
  const fx = fixture({ a: { pane: 't5' } }), h = coreHost('idle')
  write(restoreFile('t5'), JSON.stringify({ session_id: 'S-a', transcript_path: null }))
  write(path.join(fx.run, 'pending', 'a', 'm1.md'), '')
  polls(fx, coreWatcher(fx, h))
  assert.deepEqual(events(fx), ['held a m1.md'], show(fx))
  assert.equal(shimLog(fx).length, 0, show(fx))
})
test('herdr-core watcher, lane a on terminal t6 reading idle, never cleared: no restore file, its session file naming S-a as the cycle hook writes it (E20-R51): one poll raises no event, no exit, and reads t6 through hc get once', () => {
  const fx = fixture({ a: { pane: 't6' } }), h = coreHost('idle')
  write(sessionFileOf('t6'), 'S-a\n')
  polls(fx, coreWatcher(fx, h))
  assert.deepEqual(events(fx), [], show(fx))
  assert.deepEqual(h.asked, ['t6'])
  assert.equal(shimLog(fx).length, 0, show(fx))
})
test('herdr-core watcher fixture, without the watcher: t6 has no restore file and its session file, under this file\'s CLAUDE_CONFIG_DIR, names S-a', () => {
  assert.ok(!fs.existsSync(restoreFile('t6')))
  assert.ok(sessionFileOf('t6').startsWith(process.env.CLAUDE_CONFIG_DIR + path.sep))
  assert.equal(fs.readFileSync(sessionFileOf('t6'), 'utf8'), 'S-a\n')
})
test('herdr-core watcher, an account limit line for a and an unwoken line naming the orchestrator: the limit event and the notified line are written to events.log as in the herdr TUI, with their WAITING ON YOU lines, and no notification is shown: no herdr call at all', () => {
  const fx = fixture({ a: { pane: 't5' } }), h = coreHost('idle')
  write(restoreFile('t5'), JSON.stringify({ session_id: 'S-a', transcript_path: null }))
  write(path.join(fx.run, 'limits.log'), limLine(1, 'a', 'account', RESET) + '\n')
  write(path.join(fx.run, 'events.log'), `${new Date().toISOString()} unwoken orchestrator 2026-11-09T04:00:00.000Z\n`)
  polls(fx, coreWatcher(fx, h))
  const ev = events(fx)
  assert.equal(ev.filter((e) => e.startsWith('limit a account ')).length, 1, show(fx))
  assert.ok(ev.includes('notified 0 unwoken'), show(fx))
  assert.equal((fx.out.match(/>>> WAITING ON YOU: /g) || []).length, 2, fx.out)
  assert.equal(shimLog(fx).length, 0, show(fx))
})
test('the herdr TUI host\'s notify sends herdr notification show <title> --sound request, which the shim logs; herdr-core\'s notify calls nothing', () => {
  const fx = fixture({ a: {} })
  process.env.SHIM_DIR = fx.dir
  try { herdrHost({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1' }).notify('t') } catch { /* the shim answers text that does not parse */ }
  const h = coreHost('idle')
  for (const k of ['herdrApp', 'hc', 'hcGet']) h[k] = () => { throw new Error(`${k} called`) }
  assert.doesNotThrow(() => h.notify('t'))
  assert.deepEqual(notes(fx).map((e) => e.argv), [['notification', 'show', 't', '--sound', 'request']])
})

test('clause 3a: without the watcher: the shim answers a null session with no agent_session, a failing pane with exit 1, an empty one with {}, a live one with its session S-up, and a notification with text that does not parse', () => {
  const fx = fixture({ dead: { session: null }, gone: { shim: { fail: true } }, blank: { shim: { empty: true } }, up: {} })
  process.env.SHIM_DIR = fx.dir
  const get = (r) => spawnSync(path.join(bin, 'herdr'), ['pane', 'get', fx.pane[r]], { encoding: 'utf8', timeout: 10000 })
  const d = get('dead'), g = get('gone'), b = get('blank'), u = get('up')
  const nt = spawnSync(path.join(bin, 'herdr'), ['notification', 'show', 't'], { encoding: 'utf8', timeout: 10000 })
  assert.equal(d.status, 0)
  assert.ok(!JSON.parse(d.stdout).result.pane.agent_session, d.stdout)
  assert.equal(g.status, 1)
  assert.equal(b.stdout.trim(), '{}')
  assert.equal(JSON.parse(u.stdout).result.pane.agent_session.value, 'S-up')
  assert.throws(() => JSON.parse(nt.stdout), SyntaxError)
})

let shimProof
test('the shim\'s log, without the watcher: a pane run call is logged as typed and a pane get call as not, each with its argv', () => {
  const fx = fixture({ a: {} })
  shimProof = fx.dir
  process.env.SHIM_DIR = fx.dir
  for (const args of [['pane', 'run', fx.pane.a, 'true'], ['pane', 'get', fx.pane.a]]) spawnSync(path.join(bin, 'herdr'), args, { timeout: 10000 })
  assert.deepEqual(shimLog(fx).map((e) => [e.argv, e.typed]), [[['pane', 'run', fx.pane.a, 'true'], true], [['pane', 'get', fx.pane.a], false]])
})

test('the shim, without the watcher: notification show a<TAB>b and notification show a b log as their own argv; pane get w1_p1 exits 1 while w1:p1 answers', () => {
  const fx = fixture({ a: { pane: 'w1:p1' } })
  process.env.SHIM_DIR = fx.dir
  for (const args of [['notification', 'show', 'a\tb'], ['notification', 'show', 'a', 'b']]) spawnSync(path.join(bin, 'herdr'), args, { timeout: 10000 })
  const near = spawnSync(path.join(bin, 'herdr'), ['pane', 'get', 'w1_p1'], { encoding: 'utf8', timeout: 10000 })
  const named = spawnSync(path.join(bin, 'herdr'), ['pane', 'get', 'w1:p1'], { encoding: 'utf8', timeout: 10000 })
  assert.deepEqual(shimLog(fx).map((e) => [e.argv, e.failed]), [[['notification', 'show', 'a\tb'], false], [['notification', 'show', 'a', 'b'], false], [['pane', 'get', 'w1_p1'], true], [['pane', 'get', 'w1:p1'], false]])
  assert.equal(near.status, 1)
  assert.match(near.stderr, /server_error/)
  assert.equal(named.status, 0)
  assert.equal(JSON.parse(named.stdout).result.pane.pane_id, 'w1:p1')
})

test('clause 3b: without the watcher: s1 and s2 past their deadlines, s3 none, s4 ahead; s1\'s handle 1 byte, s2\'s 9; the old ready line past the limit when written and the young one within it', () => {
  need('clause 2f', 'the waves fixture and the appends between its polls')
  need('clause 2i', 'the held fixture and heldWritten')
  const size = (s) => fs.statSync(path.join(waves.wt.a, `${s}.out`)).size
  const rec = fs.readFileSync(waves.record.a, 'utf8')
  const dl = [...rec.matchAll(/seat (s\d) handle \S+(?: deadline (\S+))?/g)].map((m) => [m[1], m[2] ? Date.parse(m[2]) : null])
  assert.ok(dl[0][1] < Date.now(), JSON.stringify(dl))
  assert.ok(dl[1][1] < Date.now(), JSON.stringify(dl))
  assert.equal(dl[2][1], null)
  assert.ok(dl[3][1] > Date.now(), JSON.stringify(dl))
  assert.equal(size('s1'), 1)
  assert.equal(size('s2'), 9)
  assert.ok(heldWritten - Date.parse(JSON.parse(fs.readFileSync(path.join(held.dir, 'old.jsonl'), 'utf8')).timestamp) > READY_LIMIT_MS)
  assert.ok(heldWritten - Date.parse(JSON.parse(fs.readFileSync(path.join(held.dir, 'young.jsonl'), 'utf8')).timestamp) < READY_LIMIT_MS)
})

test('clause 3c: without the watcher: 150000 plus 65000 is 215000, above 205000 and below 216000; S-x\'s bridge older than the expiry and S-y\'s younger when written; the twin\'s record warns S-w', () => {
  need('clause 2j', 'the tier fixture')
  need('clause 2k', 'the S-x and S-y bridge files and yWritten')
  need('clause 2au', 'S-x\'s bridge file left stale')
  assert.equal(150000 + 65000, 215000)
  assert.ok(205000 < 215000)
  assert.ok(216000 > 215000)
  assert.ok(Date.now() - fs.statSync(bridgeFile('S-x')).mtimeMs > BRIDGE_EXPIRY_MS)
  assert.ok(yWritten - fs.statSync(bridgeFile('S-y')).mtimeMs < BRIDGE_EXPIRY_MS)
  assert.match(fs.readFileSync(tier.record.w, 'utf8'), /warned S-w/)
})

test('clause 3c2: without the watcher: the stall fixture\'s own record warns S-own, other warns S-gone and not S-other, and none warns nobody', () => {
  need('clause 2i2', 'the unw fixture')
  assert.match(fs.readFileSync(unw.record.own, 'utf8'), /^- auto-cycle: warned S-own /m)
  assert.match(fs.readFileSync(unw.record.other, 'utf8'), /^- auto-cycle: warned S-gone /m)
  assert.doesNotMatch(fs.readFileSync(unw.record.other, 'utf8'), /warned S-other\b/)
  assert.doesNotMatch(fs.readFileSync(unw.record.none, 'utf8'), /warned/)
})

test('clause 3d: without the watcher: the reader fixture\'s lane.log names w1:p1, whose pane has session S-a, and w7:p7 has none', () => {
  need('clause 2p', 'the viaReader fixture and its w7:p7 pane')
  assert.match(fs.readFileSync(path.join(viaReader.run, 'lane.log'), 'utf8'), /create a w1:p1 /)
  const s = JSON.parse(fs.readFileSync(path.join(viaReader.dir, 'shim.json'), 'utf8'))
  assert.equal(s.panes['w1:p1'].session, 'S-a')
  assert.equal(s.panes['w7:p7'].session, null)
})

test('clause 3j: without the watcher: the 2bl2 events.log reads as unwoken, unfinished and skip, each naming the orchestrator then a', () => {
  need('clause 2bl2', 'the stall fixture\'s events.log')
  const parsed = parseWakeLines(fs.readFileSync(path.join(stallFx.run, 'events.log'), 'utf8'))
  assert.deepEqual(parsed.map((w) => `${w.word} ${w.role}`), ['unwoken orchestrator', 'unwoken a', 'unfinished orchestrator', 'unfinished a', 'skip orchestrator', 'skip a'])
})

// Last, so it reads what every test before it left.
const fixtureDirs = () => fs.readdirSync(tmp).filter((d) => /^f\d+$/.test(d)).map((d) => path.join(tmp, d))
test('every fixture in this file: no shim log but the shim proof\'s holds a typing call (run, send-text, send-keys, prompt), and every events.log line starts with an ISO time', () => {
  need('the shim\'s log, without the watcher', 'shimProof')
  const missing = registered.slice(0, -1).filter((k) => !started.has(k) || crashed.has(k))
  if (missing.length) throw new Error(`${missing.join(', ')} did not complete: the fixtures and events.log lines this test reads`)
  const typed = fixtureDirs().filter((d) => shimLog({ dir: d }).some((e) => e.typed))
  // Only the empty element after the last newline is dropped, so an empty line inside the log is checked and fails.
  const logLines = (t) => { const l = t.split('\n'); if (l.at(-1) === '') l.pop(); return l }
  const lines = fixtureDirs().flatMap((d) => { try { return logLines(fs.readFileSync(path.join(d, `fxrepo-${path.basename(d).slice(1)}`, '.doctrine/records/orchestrate/events.log'), 'utf8')) } catch { return [] } })
  const bad = lines.filter((l) => !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z \S/.test(l))
  assert.ok(fixtureDirs().length > 40, String(fixtureDirs().length))
  assert.ok(lines.length > 100, String(lines.length))
  assert.deepEqual(typed, [shimProof])
  assert.deepEqual(bad, [])
})
