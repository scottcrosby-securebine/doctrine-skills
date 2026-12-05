// node:test suite over hooks/dctr-orchestrate.mjs's pure seams: capacityDecision in dctr-usage.mjs on the seven cases
// E15-D51 names with the margin read from HANDOFF_COST_TOKENS, capacity on a reading or none, and hostWindow on each
// host's reading; then the fixtures of hooks/dctr-orchestrate.fixtures.mjs proved without the command or the library.
// No process: files go under a temp directory this file makes and removes. Every module-scope table, emptied, trips a
// test. Titles name the cases each test runs and the outcome it asserts.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { capacityDecision, HANDOFF_COST_TOKENS } from './dctr-usage.mjs'
import { capacity, hostWindow } from './dctr-orchestrate.mjs'
import { capacityFixtures, S, R, OTHER, EXPIRY_MS } from './dctr-orchestrate.fixtures.mjs'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(path.resolve(os.tmpdir()), 'dctr-orchestrate-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const X = capacityFixtures(tmp)
const text = (f) => fs.readFileSync(f, 'utf8')

// ---------------------------------------------------------------- capacityDecision (E15-D51)

const CASES = [
  { window: 200000, load: 100000, tier: 160000, accept: false, why: 'load plus margin passes the tier, though it fits the window' },
  { window: 200000, load: 138000, tier: 160000, accept: false, why: 'load plus margin passes the tier and the window' },
  { window: 1000000, load: 47600, tier: 200000, accept: true, why: 'the E14 resume load at a 1M window' },
  { window: 200000, load: 94999, tier: 160000, accept: true, why: 'one token below the boundary' },
  { window: 200000, load: 95000, tier: 160000, accept: false, why: 'on the boundary: strictly below, never equal' },
  { window: 200000, load: 95001, tier: 160000, accept: false, why: 'one token above the boundary' },
  { window: 200000, load: 138000, tier: 220000, accept: false, why: 'below the tier, but the tier is above the window' },
]
test('the capacityDecision case table holds the seven cases E15-D51 names', () => assert.equal(CASES.length, 7))
for (const c of CASES) {
  test(`capacityDecision window ${c.window} load ${c.load} tier ${c.tier}: ${c.accept ? 'accepts' : 'refuses'} (${c.why}), margin HANDOFF_COST_TOKENS`, () => {
    const d = capacityDecision(c)
    assert.equal(d.accept, c.accept)
    assert.equal(d.margin, HANDOFF_COST_TOKENS)
  })
}

// ---------------------------------------------------------------- capacity and hostWindow, in process

test('capacity tier 220000: no reading refuses with the window unknown; on orch.jsonl a bridge reading of 1000000 accepts at load 47600 naming bridge; on the million rollout a rollout reading of 1000000 accepts at load 17401 naming rollout', () => {
  const none = capacity('220000', text(X.orch), null), br = capacity('220000', text(X.orch), { window: 1000000, source: 'bridge' })
  const ro = capacity('220000', text(X.codexMillion), { window: 1000000, source: 'rollout' })
  assert.equal(none.accept, false)
  assert.match(none.line, /^refuse window unknown: /)
  assert.equal(br.accept, true)
  assert.ok(br.line.startsWith('accept window 1000000 from bridge load 47600 tier 220000'), br.line)
  assert.equal(ro.accept, true)
  assert.ok(ro.line.startsWith('accept window 1000000 from rollout load 17401 tier 220000'), ro.line)
})

test('capacity tier 220000 with no reading: host claude names node hooks/dctr-bridge.mjs install, host codex names the missing model_context_window, and the three-argument form gives the claude line', () => {
  const none = capacity('220000', text(X.orch), null)
  const cc = capacity('220000', text(X.orch), null, 'claude'), cx = capacity('220000', text(X.codexNoWindow), null, 'codex')
  assert.equal(cc.accept, false)
  assert.ok(cc.line.includes('node hooks/dctr-bridge.mjs install'), cc.line)
  assert.equal(cx.accept, false)
  assert.ok(cx.line.includes('carries no model_context_window yet'), cx.line)
  assert.equal(none.line, cc.line)
})

test('hostWindow: under the arithmetic TMPDIR, orch.jsonl gives 1000000 from bridge, the million rollout 1000000 from rollout, the no-window rollout, a missing rollout null; under the empty TMPDIR orch.jsonl gives null', () => {
  const was = process.env.TMPDIR
  try {
    process.env.TMPDIR = X.arith
    const got = [hostWindow(X.orch), hostWindow(X.codexMillion), hostWindow(X.codexNoWindow), hostWindow(X.codexGone)]
    process.env.TMPDIR = X.emptyTmp
    got.push(hostWindow(X.orch))
    for (const i of [2, 3, 4]) assert.equal(got[i], null, `reading ${i}`)
    assert.equal(JSON.stringify(got), JSON.stringify([{ window: 1000000, source: 'bridge' }, { window: 1000000, source: 'rollout' }, null, null, null]))
  } finally { if (was === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = was }
})

test('hostWindow on the grown rollout gives its latest window 1000000 from rollout, and on the no-window rollout handed the million rollout\'s text gives 1000000 from rollout', () => {
  assert.equal(JSON.stringify(hostWindow(X.codexGrown)), JSON.stringify({ window: 1000000, source: 'rollout' }))
  assert.equal(JSON.stringify(hostWindow(X.codexNoWindow, text(X.codexMillion))), JSON.stringify({ window: 1000000, source: 'rollout' }))
})

// ---------------------------------------------------------------- the fixtures, without the command or the library

// Each main-thread assistant entry's nonzero input total, read by hand.
const readings = (f) => text(f).split('\n').flatMap((l) => {
  try { const e = JSON.parse(l); const u = e.message?.usage; if (e.type !== 'assistant' || !u || e.isSidechain) return []
    const n = u.input_tokens + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0); return n > 0 ? [n] : [] } catch { return [] }
})
const parse = (f) => { try { return JSON.parse(text(f)) } catch { return null } }
const age = (f) => Date.now() - fs.statSync(f).mtimeMs
// Each token_count's last_token_usage.input_tokens and model_context_window, read by hand.
const counts = (f) => text(f).split('\n').filter(Boolean).map((l) => JSON.parse(l))
  .filter((e) => e.type === 'event_msg' && e.payload?.type === 'token_count').map((e) => [e.payload.info.last_token_usage.input_tokens, e.payload.info.model_context_window ?? null])

test('fixture orch.jsonl reads 47600 first and 300000 later', () => assert.equal(String(readings(X.orch)), '47600,300000'))

test('fixture low-first.jsonl reads 94999 then 100000, and high-first.jsonl 100000 then 94999', () => {
  assert.equal(String(readings(X.lowFirst)), '94999,100000')
  assert.equal(String(readings(X.highFirst)), '100000,94999')
})

test('fixtures orch, low-first and high-first each hold a seat entry on line 2 and a zero-usage entry on line 3, ahead of the first reading', () => {
  for (const f of [X.orch, X.lowFirst, X.highFirst]) {
    const ls = text(f).split('\n')
    assert.equal(JSON.parse(ls[1]).isSidechain, true, f)
    assert.equal(JSON.parse(ls[2]).message.usage.input_tokens, 0, f)
  }
})

test('fixture no-usage.jsonl carries no usage reading', () => assert.equal(readings(X.noUsage).length, 0))

test('tier 190000 is above 90% of 200000 while low-first\'s first reading plus 65000 is below it and it fits the window; 180000 is not above 90% and is above that load plus 65000', () => {
  // Literal 65,000 and 90%, so the proof uses neither the library nor the command.
  const first = readings(X.lowFirst)[0], win = 200000
  assert.ok(190000 > win * 0.9)
  assert.ok(first + 65000 < 190000)
  assert.ok(190000 <= win)
  assert.ok(!(180000 > win * 0.9))
  assert.ok(first + 65000 < 180000)
})

test(`fixture ${S}.jsonl reads 101825 first, and the fresh TMPDIR's bridge file names ${S} with window 1000000 and is younger than 300000 ms`, () => {
  const fr = parse(X.fresh.f)
  assert.equal(String(readings(X.hostStart)), '101825')
  assert.equal(path.basename(X.hostStart, '.jsonl'), S)
  assert.equal(fr?.session_id, S)
  assert.equal(fr.window, 1000000)
  assert.ok(age(X.fresh.f) < EXPIRY_MS)
})

test(`fixture bridge files: the stale one names ${S} with window 1000000 and is older than 300000 ms, the garbled one does not parse, the text-window one names ${S} with a string window, the other-session one at ${S}'s path names ${OTHER} with window 1000000 and is younger than 300000 ms`, () => {
  const st = parse(X.stale.f), tw = parse(X.textWindow.f), ot = parse(X.otherSession.f)
  assert.equal(st?.session_id, S)
  assert.equal(st.window, 1000000)
  assert.ok(age(X.stale.f) > EXPIRY_MS)
  assert.equal(parse(X.garbled.f), null)
  assert.equal(tw?.session_id, S)
  assert.equal(typeof tw.window, 'string')
  assert.equal(path.basename(path.dirname(X.otherSession.f)), `dctr-${S}`)
  assert.equal(ot?.session_id, OTHER)
  assert.equal(ot.window, 1000000)
  assert.ok(age(X.otherSession.f) < EXPIRY_MS)
})

test('fixture empty TMPDIR holds no file', () => assert.deepEqual(fs.readdirSync(X.emptyTmp), []))

test(`fixture ${R}.jsonl reads 101825 first and names some-future-model-9 on its second entry; its bridge file names ${R} with window 1000000 and is younger than 300000 ms`, () => {
  const rb = parse(X.ranBridge)
  const model = text(X.ranAny).split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((e) => e.message?.model ?? null)
  assert.equal(String(readings(X.ranAny)), '101825')
  assert.equal(String(model), ',some-future-model-9')
  assert.equal(path.basename(X.ranAny, '.jsonl'), R)
  assert.equal(rb?.session_id, R)
  assert.equal(rb.window, 1000000)
  assert.ok(age(X.ranBridge) < EXPIRY_MS)
})

test('fixture arithmetic TMPDIR holds a bridge file younger than 300000 ms for orch at 1000000 and low-first, high-first, no-usage and absent at 200000, each naming its session; absent.jsonl does not exist', () => {
  const ab = Object.entries(X.arithFiles).map(([s, f]) => [s, parse(f)?.session_id, parse(f)?.window, age(f) < EXPIRY_MS])
  assert.deepEqual(ab, [['orch', 'orch', 1000000, true], ['low-first', 'low-first', 200000, true], ['high-first', 'high-first', 200000, true], ['no-usage', 'no-usage', 200000, true], ['absent', 'absent', 200000, true]])
  assert.equal(fs.existsSync(X.absent), false)
})

test('fixture rollouts: million reads 17401 then 17503 at window 1000000, no-window reads the same with no model_context_window anywhere, no-count has no token_count, and each is named rollout-', () => {
  assert.equal(JSON.stringify(counts(X.codexMillion)), '[[17401,1000000],[17503,1000000]]')
  assert.equal(JSON.stringify(counts(X.codexNoWindow)), '[[17401,null],[17503,null]]')
  assert.ok(!text(X.codexNoWindow).includes('model_context_window'))
  assert.equal(counts(X.codexNoCount).length, 0)
  for (const f of [X.codexMillion, X.codexNoWindow, X.codexNoCount]) assert.ok(path.basename(f).startsWith('rollout-'), f)
})

test('fixture grown rollout reads 17401 at window 258400, then 17503 at window 1000000, and is named rollout-', () => {
  assert.equal(JSON.stringify(counts(X.codexGrown)), '[[17401,258400],[17503,1000000]]')
  assert.ok(path.basename(X.codexGrown).startsWith('rollout-'))
})
