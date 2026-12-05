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
// straight by a PASS line, a FAIL line or the end of the output, none of which is detail.
const RED = 'PASS  clause 1a — ok\nFAIL  clause 2w — the control typed nothing\n        {"typed":[]}\nPASS  clause 3a — ok\n  FAIL  clause 9 — indented\n        detail nine\n'
const ADJ = 'FAIL  clause 4 — first\nPASS  clause 5 — next\nFAIL  clause 6 — second\nFAIL  clause 7 — third\n'
const RED_LINES = ['FAIL  clause 2w — the control typed nothing', '{"typed":[]}', 'FAIL  clause 9 — indented', 'detail nine']
// FAIL lines followed by an indented FAIL line, an indented PASS line and a whitespace-only line, none of them detail.
const ADJ_INDENTED = 'FAIL  one\n  FAIL  two\n  PASS  next\nFAIL  three\n   \nafter blank\n'
// A lone rerun's output, different from RED, so its lines can be told from the pool run's.
const SOLO = 'FAIL  clause solo — rerun only\n        detail solo\nFAIL  clause solo2 — second\n        detail two\n'
// Malformed DCTR_SHARD specs, each with the list length it is handed.
const N = 1417
const BAD_SHARDS = {
  'n zero': ['0/0', N], 'k equal to n': ['3/3', N], 'a k past n beside a valid one': ['0,7/6', N], 'a repeated k': ['0,0/2', N],
  'no slash': ['2', N], 'a letter': ['a/2', N], 'two slashes': ['0/2/3', N], 'a negative k': ['-1/2', N], 'a fractional n': ['0/1.5', N],
  'an empty k': [',1/2', N], 'a space': ['0 /2', N], 'a k equal to n beside a valid one': ['0,3/3', 6], 'a shard that selects nothing': ['5/6', 5],
}
// Suite results as the mutation runner builds them: a numeric exit code, or a code that is no exit status.
const RUNS = {
  clean: { code: 0, out: 'PASS  a\n' },
  cleanWithFail: { code: 0, out: 'FAIL  old\n' },
  noticed: { code: 1, out: 'PASS  a\nFAIL  b\n' },
  noticedExit2: { code: 2, out: 'FAIL  two\n' },
  noticedIndented: { code: 1, out: '    FAIL  b\n' },
  silent: { code: 1, out: '' },
  silentMidLine: { code: 1, out: 'xFAIL  b\n' },
  silentNoOut: { code: 2 },
  silentFailure: { code: 1, out: 'FAILURE loading fixture\n' },
  noticedOneSpace: { code: 1, out: 'FAIL x\n' },
  silentBareFail: { code: 1, out: 'FAIL\n' },
  silentTab: { code: 1, out: '\tFAIL x\n' },
  killed: { code: null, signal: 'SIGKILL', out: 'PASS  a\nFAIL  b\n' },
  killedSilent: { code: null, signal: 'SIGKILL', out: '' },
  unspawned: { code: 'ENOENT', out: '' },
  eagain: { code: 'EAGAIN', out: '' },
}
const WANT = {
  clean: 'clean', cleanWithFail: 'clean', noticed: 'noticed', noticedExit2: 'noticed', noticedIndented: 'noticed', silent: 'silent',
  silentMidLine: 'silent', silentNoOut: 'silent', silentFailure: 'silent', noticedOneSpace: 'noticed', silentBareFail: 'silent', silentTab: 'silent', killed: 'error', killedSilent: 'error', unspawned: 'error', eagain: 'error',
}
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

test('poolShortfall counts undefined slots and missing tail slots: 3 of [], 2 of [\'ok\'], 1 of [1,undefined,3], 5 of new Array(5), 0 of [1,2,3], of [0,false,\'\'] and of [null], 0 for a surplus', () => {
  assert.equal(poolShortfall([], 3), 3)
  assert.equal(poolShortfall(['ok'], 3), 2)
  assert.equal(poolShortfall([1, undefined, 3], 3), 1)
  assert.equal(poolShortfall(new Array(5), 5), 5)
  assert.equal(poolShortfall([1, 2, 3], 3), 0)
  assert.equal(poolShortfall([0, false, ''], 3), 0)
  assert.equal(poolShortfall([null], 1), 0)
  assert.equal(poolShortfall([1, 2, 3, 4], 3), 0)
})

test('anchorCount returns the literal occurrence count: 2 for a twice in "a b a", 1 for b, 0 for z, 1 for aa in "aaa", 1 for . in "a.b"', () => {
  assert.equal(anchorCount('a b a', 'a'), 2)
  assert.equal(anchorCount('a b a', 'b'), 1)
  assert.equal(anchorCount('a b a', 'z'), 0)
  assert.equal(anchorCount('aaa', 'aa'), 1)
  assert.equal(anchorCount('a.b', '.'), 1)
})

test('anchorVerdict is apply for 1 hit, missing for 0, ambiguous for 2 and for 7', () => {
  assert.equal(anchorVerdict(1), 'apply')
  assert.equal(anchorVerdict(0), 'missing')
  assert.equal(anchorVerdict(2), 'ambiguous')
  assert.equal(anchorVerdict(7), 'ambiguous')
})

test('shardOf: shards k/6 of 1417 hold exactly k, k+6, k+12 and so on and cover every index once, 0,2/4 and 2,0/4 of 8 are [0,2,4,6], 0,1,2/4 of 8 is [0,1,2,4,5,6] in that order, 0,1,2/4 with 3/4 is the whole list, and an unset or empty spec keeps every index in order', () => {
  const seen = new Array(N).fill(0)
  for (let k = 0; k < 6; k++) {
    const got = shardOf(`${k}/6`, N)
    assert.equal(got.length, Math.ceil((N - k) / 6))
    got.forEach((v, j) => assert.equal(v, k + 6 * j))
    for (const i of got) seen[i] += 1
  }
  assert.ok(seen.every((c) => c === 1))
  assert.deepEqual(shardOf('0,2/4', 8), [0, 2, 4, 6])
  assert.deepEqual(shardOf('2,0/4', 8), [0, 2, 4, 6])
  assert.deepEqual(shardOf('0,1,2/4', 8), [0, 1, 2, 4, 5, 6])
  const all = Array.from({ length: N }, (_, i) => i)
  assert.deepEqual([...shardOf('0,1,2/4', N), ...shardOf('3/4', N)].sort((a, b) => a - b), all)
  assert.deepEqual(shardOf(undefined, N), all)
  assert.deepEqual(shardOf('', N), all)
})

test('shardOf throws on each malformed spec: n zero, k equal to n, a k past n beside a valid one, a repeated k, no slash, a letter, two slashes, a negative k, a fractional n, an empty k, a space, a k equal to n beside a valid one (0,3/3 of 6), and a shard that selects no index of a 5-item list', () => {
  for (const [name, [spec, len]] of rows(BAD_SHARDS)) assert.throws(() => shardOf(spec, len), /DCTR_SHARD/, name)
})

test('suiteOutcome: exit 0 is clean even with a FAIL line, a non-zero exit (1 or 2) with "FAIL " at a line start after any leading spaces is noticed, a non-zero exit with no such line (none, mid-line, FAILURE, a bare FAIL, or a tab before FAIL) is silent, and a null code (signal, with or without output) or an errno string (ENOENT, EAGAIN) is error', () => {
  for (const [name, run] of rows(RUNS)) assert.equal(suiteOutcome(run), WANT[name], name)
})

test('failLines returns each line starting "FAIL " after any leading spaces (not a bare FAIL or a tab), trimmed at both ends, with the one non-blank line under it (indented or not) as its detail, never a PASS or FAIL line (with or without leading spaces) or a whitespace-only line as detail, a FAIL line ending the output with no newline, and nothing for FAILURE lines, output with no FAIL line or none at all', () => {
  assert.deepEqual(failLines(RED), RED_LINES)
  assert.deepEqual(failLines(ADJ), ['FAIL  clause 4 — first', 'FAIL  clause 6 — second', 'FAIL  clause 7 — third'])
  assert.deepEqual(failLines(ADJ_INDENTED), ['FAIL  one', 'FAIL  two', 'FAIL  three'])
  assert.deepEqual(failLines('FAIL  one\nreason\n'), ['FAIL  one', 'reason'])
  assert.deepEqual(failLines('FAIL x\nfirst\nsecond\n'), ['FAIL x', 'first'])
  assert.deepEqual(failLines('  FAIL x  \n  reason  \n'), ['FAIL x', 'reason'])
  assert.deepEqual(failLines('FAIL  a\nPASS b\n'), ['FAIL  a'])
  assert.deepEqual(failLines('FAIL\n\tFAIL x\n'), [])
  assert.deepEqual(failLines('PASS  a\nFAIL  last'), ['FAIL  last'])
  assert.deepEqual(failLines('FAILURE loading fixture\n  FAILED twice\n'), [])
  assert.deepEqual(failLines('PASS  clause 1a — ok\nfailed to FAIL nothing\n'), [])
  assert.deepEqual(failLines(undefined), [])
})

test('baselineReport prints one FAIL line naming the suite it is given and "green alone", "red again alone" or "not rerun alone (EAGAIN)" or the signal, then each FAIL and detail line of the pool run behind a dot, and of a red rerun, never a green one, every one of its own FAIL and detail lines behind "· alone:", the same output as the pool run included', () => {
  const red = { code: 1, out: RED }
  const dotted = RED_LINES.map((l) => `      · ${l}`)
  const head = (end) => `  FAIL baseline s.mjs — every suite must pass before any mutation means anything; ${end}:`
  assert.deepEqual(baselineReport('s.mjs', red, { code: 0, out: 'PASS  x\n' }), [head('green alone'), ...dotted])
  assert.deepEqual(baselineReport('s.mjs', red, { code: 0, out: RED }), [head('green alone'), ...dotted])
  assert.deepEqual(baselineReport('s.mjs', red, { code: 1, out: SOLO }), [head('red again alone'), ...dotted,
    '      · alone: FAIL  clause solo — rerun only', '      · alone: detail solo', '      · alone: FAIL  clause solo2 — second', '      · alone: detail two'])
  assert.deepEqual(baselineReport('s.mjs', red, red), [head('red again alone'), ...dotted, ...RED_LINES.map((l) => `      · alone: ${l}`)])
  assert.equal(baselineReport('seat.mjs', red, { code: 0, out: '' })[0], '  FAIL baseline seat.mjs — every suite must pass before any mutation means anything; green alone:')
  assert.deepEqual(baselineReport('s.mjs', red, { code: 'EAGAIN', out: '' }), [head('not rerun alone (EAGAIN)'), ...dotted])
  assert.deepEqual(baselineReport('s.mjs', red, { code: null, signal: 'SIGKILL', out: '' }), [head('not rerun alone (SIGKILL)'), ...dotted])
  for (const again of [{ code: 0, out: '' }, red, { code: 'EAGAIN', out: '' }]) {
    assert.equal(baselineReport('s.mjs', red, again).filter((l) => /^ *(FAIL|ok|ERROR) /.test(l)).length, 1)
  }
})

test('ELAPSED_MS is 10000', () => {
  assert.equal(ELAPSED_MS, 10000)
})

test('elapsedLabel prints whole seconds under a minute, whole minutes and zero-padded seconds from one minute, and 0s for 0 and negative ages: 999 → 0s, 59999 → 59s, 60000 → 1m00s, 65000 → 1m05s, 90000 → 1m30s, 3599999 → 59m59s, 3671000 → 61m11s, -1 → 0s', () => {
  for (const [ms, want] of rows(ELAPSED)) assert.equal(elapsedLabel('gate', Number(ms)), want, ms)
})

test('progressLine names the oldest of two items in flight with its elapsed time, from an array or a Map\'s values, each in either order, "none running" for an empty set, and skips null, unstarted and NaN-started entries but not one started at 0', () => {
  const want = '  · 0/252 settled, 2 running, oldest 001 · 2m10s elapsed'
  assert.equal(progressLine(0, 252, TWO, NOW), want)
  assert.equal(progressLine(0, 252, [...TWO].reverse(), NOW), want)
  assert.equal(progressLine(0, 252, new Map(TWO.map((x, i) => [i, x])).values(), NOW), want)
  assert.equal(progressLine(0, 252, new Map([...TWO].reverse().map((x, i) => [i, x])).values(), NOW), want)
  assert.equal(progressLine(47, 252, [], NOW), '  · 47/252 settled, none running')
  assert.equal(progressLine(1, 3, TORN, NOW), '  · 1/3 settled, 1 running, oldest x · 1s elapsed')
  assert.equal(progressLine(1, 3, [null, { label: 'y' }], NOW), '  · 1/3 settled, none running')
  assert.equal(progressLine(0, 1, [{ label: 'z', started: 0 }], 5000), '  · 0/1 settled, 1 running, oldest z · 5s elapsed')
})

test('mapPool over 7 items at limit 3, later items sleeping less, visits each item once with its own index and returns results in input order', async () => {
  const seen = []
  const out = await mapPool([1, 2, 3, 4, 5, 6, 7], 3, async (v, i) => { seen.push([v, i]); await sleep((7 - v) * 2); return v * 10 })
  assert.deepEqual(out, [10, 20, 30, 40, 50, 60, 70])
  assert.deepEqual(seen.slice().sort((a, b) => a[1] - b[1]), [[1, 0], [2, 1], [3, 2], [4, 3], [5, 4], [6, 5], [7, 6]])
})

test('mapPool over 3 items at limit 3 starts all three, in any order, before any is released, and released in the order 2, 0, 1 finishes them in that order and returns results in input order', async () => {
  const gates = [], started = [], done = []
  const flush = () => new Promise((r) => setImmediate(r))
  let allStarted, timer
  const ready = new Promise((r) => { allStarted = r })
  const pool = mapPool(['a', 'b', 'c'], 3, (v, i) => { started.push(i); if (started.length === 3) allStarted(); return new Promise((r) => { gates[i] = r }).then(() => { done.push(i); return v }) })
  const timedOut = await Promise.race([ready.then(() => false), new Promise((r) => { timer = setTimeout(() => r(true), 5000) })])
  clearTimeout(timer)
  assert.equal(timedOut, false, `started only ${JSON.stringify(started)}`)
  assert.deepEqual(started.slice().sort(), [0, 1, 2])
  for (const i of [2, 0, 1]) { gates[i](); await flush() }
  assert.deepEqual(done, [2, 0, 1])
  assert.deepEqual(await pool, ['a', 'b', 'c'])
})

test('mapPool returns results in input order when they do not ascend, and falsy results as fn returns them: [3,1,2] → [3,1,2], and fn mapping [\'x\',\'y\',\'z\'] to 0, false and \'\' → [0,false,\'\'], and [\'x\',\'y\'] to null and undefined → [null,undefined]', async () => {
  assert.deepEqual(await mapPool([3, 1, 2], 2, async (v) => v), [3, 1, 2])
  assert.deepEqual(await mapPool(['x', 'y', 'z'], 2, async (v, i) => [0, false, ''][i]), [0, false, ''])
  assert.deepEqual(await mapPool(['x', 'y'], 2, async (v, i) => [null, undefined][i]), [null, undefined])
})

test('mapPool over 12 items runs at most 4 at once at limit 4 and at most 3 at limit 3, more than 1 at each, and exactly 1 at once at limit 1 and at limit NaN', async () => {
  const peakAt = async (limit) => {
    let active = 0, peak = 0
    await mapPool(Array.from({ length: 12 }, (_, i) => i), limit, async () => { active += 1; peak = Math.max(peak, active); await sleep(5); active -= 1 })
    return peak
  }
  const four = await peakAt(4)
  assert.ok(four <= 4 && four > 1, `peak ${four} at limit 4`)
  const three = await peakAt(3)
  assert.ok(three <= 3 && three > 1, `peak ${three} at limit 3`)
  assert.equal(await peakAt(1), 1)
  assert.equal(await peakAt(NaN), 1)
})

test('mapPool on an empty list returns [] and calls fn zero times', async () => {
  let calls = 0
  assert.deepEqual(await mapPool([], 4, async () => { calls += 1 }), [])
  assert.equal(calls, 0)
})

test('mapPool rejects with the very error object fn rejects with: one item at limit 2 throwing Error("job failed") with code EJOB', async () => {
  const err = Object.assign(new Error('job failed'), { code: 'EJOB' })
  await assert.rejects(mapPool([1], 2, async () => { throw err }), (e) => e === err && e.code === 'EJOB')
})

test('mapPool at limit NaN, undefined, Infinity or 0 runs every item of [1,2,3] and returns [1,2,3]', async () => {
  for (const limit of [NaN, undefined, Infinity, 0]) {
    let ran = 0
    const out = await mapPool([1, 2, 3], limit, async (v) => { ran += 1; return v })
    assert.equal(ran, 3, String(limit))
    assert.deepEqual(out, [1, 2, 3], String(limit))
  }
})

test('the RED, ADJ, ADJ_INDENTED, SOLO, BAD_SHARDS, N, RUNS, NOW, TWO, TORN and ELAPSED fixtures, read without the unit, each hold the shape its name or the tests above claim', () => {
  // Each text fixture's lines, classified as the titles define them: a FAIL or PASS line is "FAIL " or "PASS " after any
  // leading spaces, any other non-blank line is detail, and a blank line is neither.
  // A final newline is optional: the end of the text after it and the end of the text without it are the same end.
  const kinds = (t) => t.split('\n').map((l, i, a) => (/^ *FAIL /.test(l) ? 'FAIL' : /^ *PASS /.test(l) ? 'PASS' : l.trim() ? 'DETAIL' : l === '' && i === a.length - 1 ? 'END' : 'BLANK')).filter((k, i, a) => !(k === 'END' && i === a.length - 1))
  assert.deepEqual(kinds(RED), ['PASS', 'FAIL', 'DETAIL', 'PASS', 'FAIL', 'DETAIL'])
  assert.ok(/^ +FAIL /.test(RED.split('\n')[4]) && /^ +/.test(RED.split('\n')[2]))
  const adjKinds = kinds(ADJ), adjNext = adjKinds.flatMap((k, i) => (k === 'FAIL' ? [adjKinds[i + 1] ?? 'END'] : []))
  assert.ok(adjKinds.every((k) => k === 'FAIL' || k === 'PASS') && ['PASS', 'FAIL', 'END'].every((k) => adjNext.includes(k)), JSON.stringify(adjKinds))
  assert.deepEqual(kinds(ADJ_INDENTED), ['FAIL', 'FAIL', 'PASS', 'FAIL', 'BLANK', 'DETAIL'])
  const ai = ADJ_INDENTED.split('\n')
  assert.ok(/^ +FAIL /.test(ai[1]) && /^ +PASS /.test(ai[2]) && ai[4].length > 0)
  assert.deepEqual(kinds(SOLO), ['FAIL', 'DETAIL', 'FAIL', 'DETAIL'])
  const redLines = RED.split('\n').map((l) => l.trim())
  for (const l of SOLO.split('\n').filter(Boolean)) assert.ok(!redLines.includes(l.trim()), l)
  assert.equal(N, 1417)
  // Each malformed shard row carries the defect its name gives, read off its own text.
  const SHAPE = /^(\d+(?:,\d+)*)\/([1-9]\d*)$/
  const parse = (spec) => { const m = SHAPE.exec(spec); return m ? { ks: m[1].split(',').map(Number), n: Number(m[2]) } : null }
  const DEFECT = {
    'n zero': (s) => s.split('/')[1] === '0',
    'k equal to n': (s) => /^([1-9]\d*)\/\1$/.test(s),
    'a k past n beside a valid one': (s, len) => { const p = parse(s); return !!p && new Set(p.ks).size === p.ks.length && p.ks.some((k) => k > p.n) && p.ks.some((k) => k < p.n && k < len) },
    'a repeated k': (s, len) => { const p = parse(s); return !!p && new Set(p.ks).size < p.ks.length && p.ks.every((k) => k < p.n) && Array.from({ length: len }, (_, i) => i % p.n).some((r) => p.ks.includes(r)) },
    'no slash': (s) => typeof s === 'string' && !s.includes('/'),
    'a letter': (s) => /[a-z]/i.test(s),
    'two slashes': (s) => s.split('/').length === 3,
    'a negative k': (s) => /^-\d/.test(s),
    'a fractional n': (s) => /^\d+\/\d+\.\d+$/.test(s),
    'an empty k': (s) => s.split('/')[0].split(',').includes(''),
    'a space': (s) => s.includes(' '),
    'a k equal to n beside a valid one': (s, len) => s === '0,3/3' && len === 6,
    'a shard that selects nothing': (s, len) => { const p = parse(s); return !!p && len === 5 && new Set(p.ks).size === p.ks.length && p.ks.every((k) => k < p.n) && Array.from({ length: len }, (_, i) => i % p.n).every((r) => !p.ks.includes(r)) },
  }
  assert.deepEqual(Object.keys(DEFECT).sort(), Object.keys(BAD_SHARDS).sort())
  for (const [name, [spec, len]] of rows(BAD_SHARDS)) assert.ok(typeof spec === 'string' && spec !== '' && Number.isInteger(len) && len > 0 && DEFECT[name](spec, len), name)
  // Each suite result carries the shape its name gives, read off its fields.
  const atStart = (o) => /^ *FAIL /m.test(o ?? '')
  const SHAPES = {
    clean: (r) => r.code === 0 && !atStart(r.out),
    cleanWithFail: (r) => r.code === 0 && /^FAIL /m.test(r.out),
    noticed: (r) => r.code === 1 && /^FAIL /m.test(r.out),
    noticedExit2: (r) => r.code === 2 && /^FAIL /m.test(r.out),
    noticedIndented: (r) => r.code === 1 && /^ +FAIL /m.test(r.out) && !/^FAIL /m.test(r.out),
    silent: (r) => r.code === 1 && r.out === '',
    silentMidLine: (r) => r.code === 1 && r.out.includes('FAIL ') && !atStart(r.out),
    silentNoOut: (r) => r.code === 2 && r.out === undefined,
    silentFailure: (r) => r.code === 1 && /^FAILURE /m.test(r.out) && !atStart(r.out),
    noticedOneSpace: (r) => r.code === 1 && /^FAIL [^ ]/m.test(r.out),
    silentBareFail: (r) => r.code === 1 && /^FAIL$/m.test(r.out) && !atStart(r.out),
    silentTab: (r) => r.code === 1 && /^\tFAIL /m.test(r.out) && !atStart(r.out),
    killed: (r) => r.code === null && r.signal === 'SIGKILL' && atStart(r.out),
    killedSilent: (r) => r.code === null && r.signal === 'SIGKILL' && r.out === '',
    unspawned: (r) => r.code === 'ENOENT' && r.signal === undefined,
    eagain: (r) => r.code === 'EAGAIN' && r.signal === undefined,
  }
  assert.deepEqual(Object.keys(SHAPES).sort(), Object.keys(RUNS).sort())
  assert.deepEqual(Object.keys(WANT).sort(), Object.keys(RUNS).sort())
  for (const [name, run] of rows(RUNS)) assert.ok((run.out === undefined || typeof run.out === 'string') && SHAPES[name](run), name)
  assert.ok(Number.isFinite(NOW) && NOW > 130000)
  assert.ok(TWO.length === 2 && TWO[0].started < TWO[1].started && TWO[0].label !== TWO[1].label)
  for (const x of TWO) assert.ok(Number.isFinite(x.started) && x.started < NOW, JSON.stringify(x))
  assert.equal(TORN.filter((x) => x && Number.isFinite(x.started)).length, 1)
  assert.ok(TORN.includes(null) && TORN.some((x) => x && !('started' in x)) && TORN.some((x) => x && Number.isNaN(x.started)))
  for (const ms of [0, 999, 59999, 60000, 65000, 90000, 3599999, 3671000, -1]) assert.ok(String(ms) in ELAPSED, ms)
  for (const [ms, label] of rows(ELAPSED)) {
    assert.equal(typeof label, 'string', ms)
    assert.match(label, Number(ms) < 60000 ? /^gate · ([1-5]?\d)s elapsed$/ : /^gate · [1-9]\d*m[0-5]\ds elapsed$/, ms)
  }
})
