// node:test suite over hooks/dctr-pool.mjs: each export tested at its own seam, each refusal or error case beside its
// known-good twin. Pure: no process, no tmp dir, no herdr; suiteOutcome over real child processes is in
// dctr-pool.integration.test.mjs. Titles name the inputs each test hands the export and the output it asserts.
// Every module-scope table, emptied, trips a test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  poolShortfall, anchorCount, anchorVerdict, shardOf, suiteOutcome, failLines, baselineReport, ELAPSED_MS, elapsedLabel,
  progressLine, mapPool,
} from './dctr-pool.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Suite output: two FAIL lines each with a detail line under it, the second indented; and FAIL lines each followed
// straight by a PASS or a FAIL line, which is no detail.
const RED = 'PASS  clause 1a — ok\nFAIL  clause 2w — the control typed nothing\n        {"typed":[]}\nPASS  clause 3a — ok\n  FAIL  clause 9 — indented\n        detail nine\n'
const ADJ = 'FAIL  clause 4 — first\nPASS  clause 5 — next\nFAIL  clause 6 — second\nFAIL  clause 7 — third\n'
const RED_LINES = ['FAIL  clause 2w — the control typed nothing', '{"typed":[]}', 'FAIL  clause 9 — indented', 'detail nine']
// Malformed DCTR_SHARD specs, each with the list length it is handed.
const N = 1417
const BAD_SHARDS = {
  'n zero': ['0/0', N], 'k equal to n': ['3/3', N], 'a k past n beside a valid one': ['0,7/6', N], 'a repeated k': ['0,0/2', N],
  'no slash': ['2', N], 'a letter': ['a/2', N], 'two slashes': ['0/2/3', N], 'a negative k': ['-1/2', N], 'a fractional n': ['0/1.5', N],
  'an empty k': [',1/2', N], 'a space': ['0 /2', N], 'a shard that selects nothing': ['5/6', 5],
}
// Suite results as the mutation runner builds them: a numeric exit code, or a code that is no exit status.
const RUNS = {
  clean: { code: 0, out: 'PASS  a\n' },
  noticed: { code: 1, out: 'PASS  a\nFAIL  b\n' },
  noticedIndented: { code: 1, out: '    FAIL  b\n' },
  silent: { code: 1, out: '' },
  silentMidLine: { code: 1, out: 'xFAIL  b\n' },
  silentNoOut: { code: 2 },
  killed: { code: null, signal: 'SIGKILL', out: 'PASS  a\nFAIL  b\n' },
  unspawned: { code: 'ENOENT', out: '' },
  eagain: { code: 'EAGAIN', out: '' },
}
const WANT = { clean: 'clean', noticed: 'noticed', noticedIndented: 'noticed', silent: 'silent', silentMidLine: 'silent', silentNoOut: 'silent', killed: 'error', unspawned: 'error', eagain: 'error' }
// In-flight items for progressLine, read at NOW: two of different ages, oldest first, and a torn set.
const NOW = 1_000_000
const TWO = [{ label: '001', started: NOW - 130000 }, { label: '007', started: NOW - 5000 }]
const TORN = [{ label: 'x', started: NOW - 1000 }, null, { label: 'y' }, { label: 'z', started: NaN }]
// elapsedLabel: milliseconds and the label each prints.
const ELAPSED = {
  0: 'gate · 0s elapsed', [-1]: 'gate · 0s elapsed', [-61000]: 'gate · 0s elapsed', 999: 'gate · 0s elapsed', 5000: 'gate · 5s elapsed',
  59999: 'gate · 59s elapsed', 60000: 'gate · 1m00s elapsed', 65000: 'gate · 1m05s elapsed', 125000: 'gate · 2m05s elapsed',
  90000: 'gate · 1m30s elapsed', 3671000: 'gate · 61m11s elapsed', 3599999: 'gate · 59m59s elapsed',
}

test('poolShortfall counts undefined slots and missing tail slots: 3 of [] , 1 of [1,undefined,3], 5 of new Array(5), 0 of [1,2,3] and of [0,false,\'\'], 0 for a surplus', () => {
  assert.equal(poolShortfall([], 3), 3)
  assert.equal(poolShortfall([1, undefined, 3], 3), 1)
  assert.equal(poolShortfall(new Array(5), 5), 5)
  assert.equal(poolShortfall([1, 2, 3], 3), 0)
  assert.equal(poolShortfall([0, false, ''], 3), 0)
  assert.equal(poolShortfall([1, 2, 3, 4], 3), 0)
})

test('anchorCount returns the occurrence count: 2 for a twice in "a b a", 1 for b, 0 for z, 1 for aa in "aaa"', () => {
  assert.equal(anchorCount('a b a', 'a'), 2)
  assert.equal(anchorCount('a b a', 'b'), 1)
  assert.equal(anchorCount('a b a', 'z'), 0)
  assert.equal(anchorCount('aaa', 'aa'), 1)
})

test('anchorVerdict is apply for 1 hit, missing for 0, ambiguous for 2 and for 7', () => {
  assert.equal(anchorVerdict(1), 'apply')
  assert.equal(anchorVerdict(0), 'missing')
  assert.equal(anchorVerdict(2), 'ambiguous')
  assert.equal(anchorVerdict(7), 'ambiguous')
})

test('shardOf: shards k/6 of 1417 hold exactly k, k+6, k+12 and so on and cover every index once, 0,1,2/4 with 3/4 is the whole list, and an unset or empty spec keeps every index in order', () => {
  const seen = new Array(N).fill(0)
  for (let k = 0; k < 6; k++) {
    const got = shardOf(`${k}/6`, N)
    assert.equal(got.length, Math.ceil((N - k) / 6))
    got.forEach((v, j) => assert.equal(v, k + 6 * j))
    for (const i of got) seen[i] += 1
  }
  assert.ok(seen.every((c) => c === 1))
  const all = Array.from({ length: N }, (_, i) => i)
  assert.deepEqual([...shardOf('0,1,2/4', N), ...shardOf('3/4', N)].sort((a, b) => a - b), all)
  assert.deepEqual(shardOf(undefined, N), all)
  assert.deepEqual(shardOf('', N), all)
})

test('shardOf throws on each malformed spec: n zero, k equal to n, a k past n beside a valid one, a repeated k, no slash, a letter, two slashes, a negative k, a fractional n, an empty k, a space, and a shard that selects no index of a 5-item list', () => {
  for (const [name, [spec, len]] of rows(BAD_SHARDS)) assert.throws(() => shardOf(spec, len), /DCTR_SHARD/, name)
})

test('suiteOutcome: exit 0 is clean, a non-zero exit with a FAIL line at a line start (indented too) is noticed, a non-zero exit with no such line is silent, and a null code (signal) or an errno string (ENOENT, EAGAIN) is error', () => {
  for (const [name, run] of rows(RUNS)) assert.equal(suiteOutcome(run), WANT[name], name)
})

test('failLines returns each FAIL line with the non-blank line under it as its detail, indented lines included, never a PASS or FAIL line that follows as detail, and nothing for output with no FAIL line or none at all', () => {
  assert.deepEqual(failLines(RED), RED_LINES)
  assert.deepEqual(failLines(ADJ), ['FAIL  clause 4 — first', 'FAIL  clause 6 — second', 'FAIL  clause 7 — third'])
  assert.deepEqual(failLines('PASS  clause 1a — ok\nfailed to FAIL nothing\n'), [])
  assert.deepEqual(failLines(undefined), [])
})

test('baselineReport prints one FAIL line naming the suite and "green alone", "red again alone" or "not rerun alone (EAGAIN)" or the signal, then each FAIL and detail line of the pool run behind a dot, and of a red rerun, never a green one, behind "· alone:"', () => {
  const red = { code: 1, out: RED }
  const dotted = RED_LINES.map((l) => `      · ${l}`), alone = RED_LINES.map((l) => `      · alone: ${l}`)
  const head = (end) => `  FAIL baseline s.mjs — every suite must pass before any mutation means anything; ${end}:`
  assert.deepEqual(baselineReport('s.mjs', red, { code: 0, out: 'PASS  x\n' }), [head('green alone'), ...dotted])
  assert.deepEqual(baselineReport('s.mjs', red, red), [head('red again alone'), ...dotted, ...alone])
  assert.deepEqual(baselineReport('s.mjs', red, { code: 'EAGAIN', out: '' }), [head('not rerun alone (EAGAIN)'), ...dotted])
  assert.deepEqual(baselineReport('s.mjs', red, { code: null, signal: 'SIGKILL', out: '' }), [head('not rerun alone (SIGKILL)'), ...dotted])
  assert.deepEqual(baselineReport('s.mjs', red, { code: 0, out: RED }), [head('green alone'), ...dotted])
  for (const again of [{ code: 0, out: '' }, red, { code: 'EAGAIN', out: '' }]) {
    assert.equal(baselineReport('s.mjs', red, again).filter((l) => /^ *(FAIL|ok|ERROR) /.test(l)).length, 1)
  }
})

test('ELAPSED_MS is 10000', () => {
  assert.equal(ELAPSED_MS, 10000)
})

test('elapsedLabel prints whole seconds under a minute, zero-padded m and s from one minute, and 0s for 0 and negative ages: 999 → 0s, 59999 → 59s, 60000 → 1m00s, 65000 → 1m05s, 90000 → 1m30s, 3599999 → 59m59s, 3671000 → 61m11s, -1 → 0s', () => {
  for (const [ms, want] of rows(ELAPSED)) assert.equal(elapsedLabel('gate', Number(ms)), want, ms)
})

test('progressLine names the oldest of two items in flight with its elapsed time, "none running" for an empty set, and skips null, unstarted and NaN-started entries', () => {
  assert.equal(progressLine(0, 252, TWO, NOW), '  · 0/252 settled, 2 running, oldest 001 · 2m10s elapsed')
  assert.equal(progressLine(0, 252, [...TWO].reverse(), NOW), '  · 0/252 settled, 2 running, oldest 001 · 2m10s elapsed')
  assert.equal(progressLine(47, 252, [], NOW), '  · 47/252 settled, none running')
  assert.equal(progressLine(1, 3, TORN, NOW), '  · 1/3 settled, 1 running, oldest x · 1s elapsed')
  assert.equal(progressLine(1, 3, [null, { label: 'y' }], NOW), '  · 1/3 settled, none running')
})

test('mapPool over 7 items at limit 3, later items finishing first, visits each item once and returns results in input order', async () => {
  const seen = []
  const out = await mapPool([1, 2, 3, 4, 5, 6, 7], 3, async (v, i) => { seen.push(i); await sleep((7 - v) * 2); return v * 10 })
  assert.deepEqual(out, [10, 20, 30, 40, 50, 60, 70])
  assert.deepEqual(seen.slice().sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6])
})

test('mapPool over 12 items runs at most 4 at once at limit 4 and more than 1, and exactly 1 at once at limit 1', async () => {
  const peakAt = async (limit) => {
    let active = 0, peak = 0
    await mapPool(Array.from({ length: 12 }, (_, i) => i), limit, async () => { active += 1; peak = Math.max(peak, active); await sleep(5); active -= 1 })
    return peak
  }
  const four = await peakAt(4)
  assert.ok(four <= 4 && four > 1, `peak ${four} at limit 4`)
  assert.equal(await peakAt(1), 1)
})

test('mapPool on an empty list returns [] without calling fn', async () => {
  assert.deepEqual(await mapPool([], 4, async () => { throw new Error('must not run') }), [])
})

test('mapPool at limit NaN, undefined or Infinity runs every item of [1,2,3] and returns [1,2,3]', async () => {
  for (const limit of [NaN, undefined, Infinity]) {
    let ran = 0
    const out = await mapPool([1, 2, 3], limit, async (v) => { ran += 1; return v })
    assert.equal(ran, 3, String(limit))
    assert.deepEqual(out, [1, 2, 3], String(limit))
  }
})

test('the RED, ADJ, BAD_SHARDS, RUNS, TWO, TORN and ELAPSED fixtures, read without the unit, hold the shapes the tests above claim', () => {
  const red = RED.split('\n'), at = red.flatMap((l, i) => (/^ *FAIL /.test(l) ? [i] : []))
  assert.equal(at.length, 2)
  for (const i of at) assert.ok(red[i + 1].trim() && !/^ *(PASS|FAIL) /.test(red[i + 1]), red[i + 1])
  assert.ok(/^ +FAIL /.test(red[at[1]]))
  const adj = ADJ.split('\n'), next = adj.flatMap((l, i) => (/^FAIL /.test(l) ? [adj[i + 1]] : []))
  assert.ok(next.some((n) => /^PASS /.test(n)) && next.some((n) => /^FAIL /.test(n)))
  for (const [name, [spec, len]] of rows(BAD_SHARDS)) {
    const parts = spec.split('/'), ks = (parts[0] ?? '').split(','), n = Number(parts[1])
    let none = true
    for (let i = 0; i < len; i++) if (ks.map(Number).includes(i % n)) none = false
    const bad = parts.length !== 2 || !/^[1-9]\d*$/.test(parts[1]) || ks.some((k) => !/^\d+$/.test(k) || Number(k) >= n) || new Set(ks).size !== ks.length || none
    assert.ok(bad, name)
  }
  assert.equal(BAD_SHARDS['a shard that selects nothing'][1], 5)
  for (const [name, run] of rows(RUNS)) {
    const fail = /^ *FAIL /m.test(run.out ?? '')
    const shape = typeof run.code !== 'number' ? 'error' : run.code === 0 ? 'clean' : fail ? 'noticed' : 'silent'
    assert.equal(shape, WANT[name], name)
  }
  assert.ok(TWO.length === 2 && TWO[0].started < TWO[1].started && TWO[0].label !== TWO[1].label)
  assert.equal(TORN.filter((x) => x && Number.isFinite(x.started)).length, 1)
  assert.ok(TORN.includes(null) && TORN.some((x) => x && !('started' in x)) && TORN.some((x) => x && Number.isNaN(x.started)))
  const ages = Object.keys(ELAPSED).map(Number)
  assert.ok(ages.some((a) => a < 0) && ages.some((a) => a >= 60000) && ages.some((a) => a >= 60000 && (a / 1000) % 60 < 10) && ages.some((a) => a >= 60000 && Math.floor(a / 1000) % 60 >= 30) && ages.some((a) => Math.floor(a / 1000) % 60 === 59 && Math.floor(a / 60000) % 60 === 59) && ages.some((a) => a < 60000 && a > 0))
})
