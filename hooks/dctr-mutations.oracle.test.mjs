// Tests for `dctr-mutations.mjs --file <unit> --tests <test file>...`, each on a copy of hooks/ whose table it writes.
//   1. A break trips it: a missed entry, an unjudged load failure, a bad anchor and a red baseline each exit 1, and
//      each unusable argument exits 2. A test that fails without an assertion failure catches nothing.
//   2. A known-good case stays quiet: test files that catch every selected entry exit 0, each caught line naming
//      its catching test, flagged when that is not the entry's own `test:`.
//   3. Each fixture is proved to carry its defect without the mode: by running `node --test` on a hand-mutated copy, or,
//      for a fixture whose name node reads as a glob, by `node --test` given that name running only the other file.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const UNIT = 'dctr-gate.mjs'
const OTHER = 'dctr-token.mjs'
const UNIT_SRC = 'export const add = (a, b) => a + b\nexport const neg = (a) => -a\n'
const OTHER_SRC = 'export const one = 1\n'
const E = {
  sum: { name: 'add subtracts', file: UNIT, clause: 'add sums', from: 'a + b', to: 'a - b' },
  load: { name: 'neg breaks the parse', file: UNIT, clause: 'neg negates', from: 'export const neg', to: 'export cnst neg' },
  twice: { name: 'an anchor found twice', file: UNIT, clause: 'none', from: 'export const', to: 'export let' },
  other: { name: 'one becomes two', file: OTHER, clause: 'one is one', from: '= 1', to: '= 2' },
  neg: { name: 'neg doubles', file: UNIT, clause: 'neg negates', from: '-a', to: '-a * 2' },
  throws: { name: 'the unit throws on load', file: UNIT, clause: 'inner', from: 'export const neg = (a) => -a', to: 'export const neg = (a) => -a\nthrow new Error("load")' },
  both: { name: 'add and neg both break', file: UNIT, clause: 'neg negates', from: 'a + b\nexport const neg = (a) => -a', to: 'a - b\nexport const neg = (a) => a' },
}
const TESTS = {
  'catching.test.mjs': `import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { add, neg } from './${UNIT}'\nimport { one } from './${OTHER}'\ntest('add sums', () => assert.equal(add(2, 3), 5))\ntest('neg negates', () => assert.equal(neg(2), -2))\ntest('one is one', () => assert.equal(one, 1))\n`,
  'empty.test.mjs': `import test from 'node:test'\nimport './${UNIT}'\ntest('nothing checked', () => {})\n`,
  'red.test.mjs': `import test from 'node:test'\nimport assert from 'node:assert/strict'\ntest('always red', () => assert.equal(1, 2))\n`,
  'skipped.test.mjs': `import test from 'node:test'\ntest('never runs', { skip: true }, () => {})\n`,
  'addonly.test.mjs': `import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { add } from './${UNIT}'\ntest('add sums', () => assert.equal(add(2, 3), 5))\n`,
  'tapname.test.mjs': `import test from 'node:test'\nimport { add } from './${UNIT}'\ntest('stable', () => {})\nif (add(2, 3) !== 5) test('appears', () => { throw new Error('\\nnot ok 1 - stable\\n') })\n`,
  'cancel.test.mjs': `import test, { describe } from 'node:test'\ndescribe('loads the unit', async () => { test('inner', () => {}); await import('./${UNIT}') })\n`,
  'suite.test.mjs': `import test, { describe } from 'node:test'\nimport assert from 'node:assert/strict'\nimport { add } from './${UNIT}'\ndescribe('group', () => { test('old', () => {}); if (add(2, 3) !== 5) test('new', () => assert.fail('new fails')) })\n`,
  'notests.test.mjs': `import './${UNIT}'\n`,
  'throws.test.mjs': `import test from 'node:test'\nimport { add } from './${UNIT}'\ntest('add sums', () => { if (add(2, 3) !== 5) throw new Error('not five') })\n`,
  'fixture.test.mjs': `import test from 'node:test'\nimport fs from 'node:fs'\nimport { add } from './${UNIT}'\ntest('reads its fixture', () => { fs.readFileSync(new URL(add(2, 3) === 5 ? './${UNIT}' : './fixture.json', import.meta.url)) })\n`,
  'mixed.test.mjs': `import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { add } from './${UNIT}'\ntest('throws first', () => { if (add(2, 3) !== 5) throw new Error('not five') })\ntest('add sums', () => assert.equal(add(2, 3), 5))\n`,
  'same.test.mjs': `import test from 'node:test'\nimport { add } from './${UNIT}'\ntest('add sums', () => { add(2, 3) })\n`,
  'late.test.mjs': `import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { add } from './${UNIT}'\ntest('stable', () => {})\nif (add(2, 3) !== 5) test('add sums', () => assert.fail('add sums fails'))\n`,
  'plainerr.test.mjs': `import test from 'node:test'\nimport { add } from './${UNIT}'\ntest('add sums', () => { if (add(2, 3) !== 5) throw Object.assign(new Error('x'), { code: 'ERR_ASSERTION' }) })\n`,
  '[x].test.mjs': `import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { add } from './${UNIT}'\ntest('bracket add sums', () => assert.equal(add(2, 3), 5))\n`,
  '@(x).test.mjs': `import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { add } from './${UNIT}'\ntest('at add sums', () => assert.equal(add(2, 3), 5))\n`,
  '+(y).test.mjs': `import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { add } from './${UNIT}'\ntest('plus add sums', () => assert.equal(add(2, 3), 5))\n`,
  'suitebody.test.mjs': `import test, { describe } from 'node:test'\nimport assert from 'node:assert/strict'\nimport { add } from './${UNIT}'\ntest('top', () => {})\ntest('throws', () => { if (add(2, 3) !== 5) throw new Error('not five') })\ndescribe('body', () => { if (add(2, 3) !== 5) assert.fail('the body fails'); test('inside', () => {}) })\n`,
  'sub/deep.test.mjs': `import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { add } from '../${UNIT}'\ntest('add sums deep', () => assert.equal(add(2, 3), 5))\n`,
}

/** A copy of hooks/ whose table holds `entries`, whose two units are the small modules above, and whose suites each
 *  record that they ran. */
const fixture = (t, entries) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-oracle-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.cpSync(HERE, dir, { recursive: true })
  const script = path.join(dir, 'dctr-mutations.mjs')
  const src = fs.readFileSync(script, 'utf8')
  const start = src.indexOf('const MUTATIONS = [\n')
  const end = src.indexOf('\n]\n', start)
  fs.writeFileSync(script, src.slice(0, start) + 'const MUTATIONS = [\n' + entries.map((e) => JSON.stringify(e) + ',').join('\n') + src.slice(end))
  fs.writeFileSync(path.join(dir, UNIT), UNIT_SRC)
  fs.writeFileSync(path.join(dir, OTHER), OTHER_SRC)
  for (const [f, s] of Object.entries(TESTS)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s) }
  const trip = path.join(dir, 'suites-ran.log')
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.selftest.mjs'))) {
    fs.writeFileSync(path.join(dir, f), `import fs from 'node:fs'\nfs.appendFileSync(${JSON.stringify(trip)}, ${JSON.stringify(f + '\n')})\n`)
  }
  return { dir, trip }
}
const run = (dir, args, extra = {}) => {
  const env = { ...process.env, DCTR_JOBS: '2', ...extra }
  delete env.DCTR_SHARD
  return spawnSync('node', [path.join(dir, 'dctr-mutations.mjs'), ...args], { cwd: path.dirname(dir), encoding: 'utf8', env, timeout: 60000 })
}
const lines = (r) => r.stdout.split('\n').filter(Boolean)
const say = (r) => `status ${r.status}\n${r.stdout}${r.stderr}`
const lineFor = (r, name) => lines(r).filter((l) => l.includes(name))
const passes = (r, name) => r.stdout.split('\n').some((l) => /^\s*ok \d+ - /.test(l) && l.trim().endsWith(` - ${name}`))
const fails = (r, name) => r.stdout.split('\n').some((l) => /^\s*not ok \d+ - /.test(l) && l.trim().endsWith(` - ${name}`))
/** The `code:` node's TAP reporter gives a top-level test's failure, inside that test's own block. */
const codeOf = (r, name) => new RegExp(`^not ok \\d+ - ${name}\\n(?:(?!  \\.\\.\\.\\n)[^\\n]*\\n)*?  code: '(\\w+)'`, 'm').exec(r.stdout)?.[1]
/** The caught line for `name`, read the way the companion's evidence/e20/check.mjs reads it. */
const caughtLine = (r, name) => [...r.stdout.matchAll(/^\s+caught\s+(.+)$/gm)].map((m) => m[1]).find((l) => l.startsWith(`${name} — `))
const catcher = (l) => [...(l || '').matchAll(/ — hooks\/(\S+\.test\.mjs): \S/g)].pop()?.[1]
/** `node --test` on one test file in a copy of `dir` with `entry` applied by hand, the mode not involved. */
const byHand = (t, dir, testFile, entry) => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-oracle-hand-'))
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }))
  for (const f of [UNIT, OTHER, testFile]) { fs.mkdirSync(path.dirname(path.join(copy, f)), { recursive: true }); fs.copyFileSync(path.join(dir, f), path.join(copy, f)) }
  if (entry) {
    const target = path.join(copy, entry.file)
    fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replace(entry.from, entry.to))
  }
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  // Relative to the copy, so no part of the temp directory's path reaches node's glob or the file's reported name.
  return spawnSync('node', ['--test', '--test-reporter=tap', testFile], { cwd: copy, encoding: 'utf8', env })
}

test('a test file that catches every selected entry is reported caught and exits 0', (t) => {
  const { dir } = fixture(t, [E.sum])
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'])
  assert.equal(r.status, 0, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /caught/, say(r))
  assert.match(lines(r).at(-1), /1 caught, 0 missed, 0 unjudged/, say(r))
})

test('a test file that asserts nothing makes every selected entry missed and exits 1', (t) => {
  const { dir } = fixture(t, [E.sum, E.neg])
  const r = run(dir, ['--file', UNIT, '--tests', 'empty.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(lineFor(r, 'add subtracts')[0] || '', /missed/, say(r))
  assert.match(lineFor(r, 'neg doubles')[0] || '', /missed/, say(r))
  assert.match(lines(r).at(-1), /0 caught, 2 missed, 0 unjudged/, say(r))
})

test('a mutant that makes the test file fail to load is unjudged and never caught', (t) => {
  const { dir } = fixture(t, [E.load])
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'])
  assert.equal(r.status, 1, say(r))
  const l = lineFor(r, E.load.name)
  assert.equal(l.length, 1, say(r))
  assert.match(l[0], /unjudged/, say(r))
  assert.doesNotMatch(l[0], /caught/, say(r))
  assert.match(lines(r).at(-1), /0 caught, 0 missed, 1 unjudged/, say(r))
})

test('an entry whose anchor does not occur exactly once fails the run', (t) => {
  const { dir } = fixture(t, [E.sum, E.twice])
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(lineFor(r, E.twice.name)[0] || '', /unjudged.*anchor occurs 2 times/, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /caught/, say(r))
})

test('a red baseline stops the run with exit 1 before any entry', (t) => {
  const { dir } = fixture(t, [E.sum])
  const r = run(dir, ['--file', UNIT, '--tests', 'red.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(r.stdout, /baseline is red/, say(r))
  assert.equal(lineFor(r, E.sum.name).length, 0, say(r))
})

test('a baseline with no test passed is red', (t) => {
  const { dir } = fixture(t, [E.sum])
  const r = run(dir, ['--file', UNIT, '--tests', 'skipped.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(r.stdout, /baseline is red/, say(r))
})

test('no tests argument, or a tests flag with no file after it, exits 2 with the usage line', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  for (const args of [['--file', UNIT], ['--file', UNIT, '--tests'], ['--tests', '--file', UNIT]]) {
    const r = run(dir, args)
    assert.equal(r.status, 2, `${args.join(' ')}\n${say(r)}`)
    assert.match(r.stdout, /^usage: /m, `${args.join(' ')}\n${say(r)}`)
    assert.equal(fs.existsSync(trip), false, `${args.join(' ')}\n${say(r)}`)
  }
})

test('a tests argument with no file argument exits 2 and starts no full run', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  const r = run(dir, ['--tests', 'catching.test.mjs'])
  assert.equal(r.status, 2, say(r))
  assert.equal(fs.existsSync(trip), false, say(r))
})

test('a test file that is not there exits 2', (t) => {
  const { dir } = fixture(t, [E.sum])
  const r = run(dir, ['--file', UNIT, '--tests', 'absent.test.mjs'])
  assert.equal(r.status, 2, say(r))
})

test('a unit no entry names exits 2', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  const r = run(dir, ['--file', 'dctr-nothing.mjs', '--tests', 'catching.test.mjs'])
  assert.equal(r.status, 2, say(r))
  assert.equal(fs.existsSync(trip), false, say(r))
})

test('the first line is started and the UTC time read when the command ran', (t) => {
  const { dir } = fixture(t, [E.sum])
  const before = Date.now() - 1000
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'])
  const after = Date.now() + 1000
  const m = /^started (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z)$/.exec(lines(r)[0] || '')
  assert.ok(m, say(r))
  const at = Date.parse(m[1])
  assert.ok(at >= before && at <= after, say(r))
})

test('only the named unit entries are applied, in table order', (t) => {
  const { dir } = fixture(t, [E.other, E.sum, E.neg])
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'])
  assert.equal(r.status, 0, say(r))
  assert.equal(lineFor(r, E.other.name).length, 0, say(r))
  const order = lines(r).filter((l) => /^ +(caught|missed|unjudged) /.test(l)).map((l) => l.trim().replace(/^\S+\s+/, '').replace(/ — .*$/, ''))
  assert.deepEqual(order, [E.sum.name, E.neg.name], say(r))
  assert.match(lines(r).at(-1), /2 caught, 0 missed, 0 unjudged/, say(r))
})

test('the table suites are never run', (t) => {
  const { dir, trip } = fixture(t, [E.sum, E.load])
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'])
  assert.notEqual(r.status, null, say(r))
  assert.equal(fs.existsSync(trip), false, fs.existsSync(trip) ? fs.readFileSync(trip, 'utf8') : '')
})

test('the fixtures carry their defects without the mode', (t) => {
  const { dir, trip } = fixture(t, [])
  const clean = byHand(t, dir, 'catching.test.mjs')
  assert.ok(clean.status === 0 && passes(clean, 'add sums') && passes(clean, 'neg negates') && passes(clean, 'one is one'), say(clean))
  const sum = byHand(t, dir, 'catching.test.mjs', E.sum)
  assert.ok(sum.status === 1 && fails(sum, 'add sums'), say(sum))
  const load = byHand(t, dir, 'catching.test.mjs', E.load)
  assert.ok(load.status === 1 && !['add sums', 'neg negates', 'one is one'].some((n) => fails(load, n)) && /^\s*not ok \d+ - \S*catching\.test\.mjs$/m.test(load.stdout), say(load))
  const neg = byHand(t, dir, 'catching.test.mjs', E.neg)
  assert.ok(neg.status === 1 && fails(neg, 'neg negates') && passes(neg, 'add sums'), say(neg))
  const addOnlyNeg = byHand(t, dir, 'addonly.test.mjs', E.neg)
  assert.ok(addOnlyNeg.status === 0 && passes(addOnlyNeg, 'add sums'), say(addOnlyNeg))
  const addOnlySum = byHand(t, dir, 'addonly.test.mjs', E.sum)
  assert.ok(addOnlySum.status === 1 && fails(addOnlySum, 'add sums'), say(addOnlySum))
  const other = byHand(t, dir, 'catching.test.mjs', E.other)
  assert.ok(other.status === 1 && fails(other, 'one is one'), say(other))
  const empty = byHand(t, dir, 'empty.test.mjs', E.sum)
  assert.ok(empty.status === 0 && passes(empty, 'nothing checked'), say(empty))
  const red = byHand(t, dir, 'red.test.mjs')
  assert.ok(red.status === 1 && fails(red, 'always red'), say(red))
  const skipped = byHand(t, dir, 'skipped.test.mjs')
  assert.ok(skipped.status === 0 && /^# pass 0$/m.test(skipped.stdout), say(skipped))
  assert.equal(UNIT_SRC.split(E.twice.from).length - 1, 2)
  assert.ok(fs.readdirSync(dir).filter((f) => f.endsWith('.selftest.mjs')).length > 0 && !fs.existsSync(trip))
})

test('two entries each caught by a different test are judged apart', (t) => {
  const { dir } = fixture(t, [E.sum, E.neg])
  const r = run(dir, ['--file', UNIT, '--tests', 'addonly.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.deepEqual(lineFor(r, E.sum.name).map((l) => l.trim().split(/\s+/)[0]), ['caught'], say(r))
  assert.deepEqual(lineFor(r, E.neg.name).map((l) => l.trim().split(/\s+/)[0]), ['missed'], say(r))
  assert.match(lines(r).at(-1), /1 caught, 1 missed, 0 unjudged/, say(r))
})

test('a tests value that is not a test file under hooks exits 2 and runs nothing', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  const cases = [['dctr-mutations.mjs', /ending in \.test\.mjs/], ['dctr-record.selftest.mjs', /ending in \.test\.mjs/], ['catching.test', /ending in \.test\.mjs/],
    [path.join(dir, 'catching.test.mjs'), /absolute path/], [`hooks/${path.join(fs.realpathSync(dir), 'catching.test.mjs')}`, /absolute path/], ['sub/catching.test.mjs', /no test file at hooks\/sub\/catching\.test\.mjs$/]]
  for (const [tests, why] of cases) {
    const r = run(dir, ['--file', UNIT, '--tests', tests])
    assert.equal(r.status, 2, `${tests}\n${say(r)}`)
    assert.match(lines(r).at(-1) || '', why, `${tests}\n${say(r)}`)
    assert.equal(fs.existsSync(trip), false, `${tests}\n${say(r)}`)
  }
})

test('a tests value with a dot dot segment exits 2, even one that lands back inside hooks', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  for (const tests of [`../${path.basename(dir)}/catching.test.mjs`, 'hooks/../catching.test.mjs', 'sub/../catching.test.mjs']) {
    const r = run(dir, ['--file', UNIT, '--tests', tests])
    assert.equal(r.status, 2, `${tests}\n${say(r)}`)
    assert.match(lines(r).at(-1) || '', /inside hooks\/ with no \.\. segment/, `${tests}\n${say(r)}`)
    assert.equal(fs.existsSync(trip), false, `${tests}\n${say(r)}`)
  }
})

test('the same test file named twice exits 2 and runs nothing', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  for (const tests of [['catching.test.mjs', 'catching.test.mjs'], ['catching.test.mjs', 'hooks/catching.test.mjs'], ['./catching.test.mjs', 'addonly.test.mjs', 'catching.test.mjs']]) {
    const r = run(dir, ['--file', UNIT, '--tests', ...tests])
    assert.equal(r.status, 2, `${tests}\n${say(r)}`)
    assert.match(lines(r).at(-1) || '', /named twice/, `${tests}\n${say(r)}`)
    assert.equal(fs.existsSync(trip), false, `${tests}\n${say(r)}`)
  }
})

test('the equals spellings of the by-file flags exit 2 and start no full run', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  const r = run(dir, [`--file=${UNIT}`, '--tests=catching.test.mjs'])
  assert.equal(r.status, 2, say(r))
  assert.match(r.stdout, /^usage: /m, say(r))
  assert.equal(fs.existsSync(trip), false, say(r))
})

test('a stray extra argument or an unknown flag exits 2 and starts nothing', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  const shapes = [['--file', UNIT, 'extra', '--tests', 'catching.test.mjs'], ['--bogus'], ['--anchors', '--bogus'], ['--file', UNIT, '--file', UNIT],
    ['--tests', 'catching.test.mjs', '--tests', 'addonly.test.mjs', '--file', UNIT], ['--file', '--tests', 'catching.test.mjs'], ['--file', UNIT, '--tests', 'catching.test.mjs', '--bogus']]
  for (const args of shapes) {
    const r = run(dir, args)
    assert.equal(r.status, 2, `${args.join(' ')}\n${say(r)}`)
    assert.match(r.stdout, /^usage: /m, `${args.join(' ')}\n${say(r)}`)
    assert.doesNotMatch(r.stdout, /caught|anchors occur/, `${args.join(' ')}\n${say(r)}`)
    assert.equal(fs.existsSync(trip), false, `${args.join(' ')}\n${say(r)}`)
  }
  // A word after the test files is one more test file, and is refused as one.
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs', 'extra'])
  assert.equal(r.status, 2, say(r))
  assert.match(lines(r).at(-1) || '', /ending in \.test\.mjs, not extra$/, say(r))
  assert.equal(fs.existsSync(trip), false, say(r))
})

test('anchors together with a by-file flag exits 2', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  for (const args of [['--file', UNIT, '--tests', '--anchors'], ['--anchors', '--file', UNIT, '--tests', 'catching.test.mjs']]) {
    const r = run(dir, args)
    assert.equal(r.status, 2, `${args.join(' ')}\n${say(r)}`)
    assert.doesNotMatch(r.stdout, /anchors occur/, `${args.join(' ')}\n${say(r)}`)
    assert.equal(fs.existsSync(trip), false, `${args.join(' ')}\n${say(r)}`)
  }
})

test('the by-file flags are accepted in either order', (t) => {
  const { dir } = fixture(t, [E.sum])
  const r = run(dir, ['--tests', 'catching.test.mjs', '--file', UNIT])
  assert.equal(r.status, 0, say(r))
  assert.match(lines(r).at(-1), /1 caught, 0 missed, 0 unjudged/, say(r))
})

test('no arguments still starts the full run', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  const r = run(dir, [])
  assert.notEqual(r.status, null, say(r))
  assert.equal(fs.existsSync(trip), true, say(r))
})

test('a result line inside another test diagnostic is not read as a failure', (t) => {
  const { dir } = fixture(t, [E.sum])
  const hand = byHand(t, dir, 'tapname.test.mjs', E.sum)
  assert.ok(hand.status === 1 && /^ok 1 - stable$/m.test(hand.stdout) && /^not ok 2 - appears$/m.test(hand.stdout) && /^ +not ok 1 - stable$/m.test(hand.stdout), say(hand))
  const r = run(dir, ['--file', UNIT, '--tests', 'tapname.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /^ +unjudged /, say(r))
})

test('a test cancelled because the unit threw on load is unjudged and never caught', (t) => {
  const { dir } = fixture(t, [E.throws])
  const clean = byHand(t, dir, 'cancel.test.mjs')
  assert.ok(clean.status === 0 && passes(clean, 'inner'), say(clean))
  const hand = byHand(t, dir, 'cancel.test.mjs', E.throws)
  assert.ok(hand.status === 1 && fails(hand, 'inner') && /failureType: 'cancelledByParent'/.test(hand.stdout), say(hand))
  const r = run(dir, ['--file', UNIT, '--tests', 'cancel.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(lineFor(r, E.throws.name)[0] || '', /^ +unjudged /, say(r))
})

test('a describe group that fails is never the test that catches an entry', (t) => {
  const { dir } = fixture(t, [E.sum])
  const clean = byHand(t, dir, 'suite.test.mjs')
  assert.ok(clean.status === 0 && passes(clean, 'group') && passes(clean, 'old'), say(clean))
  const hand = byHand(t, dir, 'suite.test.mjs', E.sum)
  assert.ok(hand.status === 1 && /^not ok 1 - group\n  ---\n  duration_ms: \S+\n  type: 'suite'$/m.test(hand.stdout) && passes(hand, 'old') && fails(hand, 'new'), say(hand))
  const r = run(dir, ['--file', UNIT, '--tests', 'suite.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /^ +unjudged /, say(r))
})

test('a test file that declares no test is a red baseline', (t) => {
  const { dir } = fixture(t, [E.sum])
  assert.doesNotMatch(TESTS['notests.test.mjs'], /test\(/)
  const hand = byHand(t, dir, 'notests.test.mjs')
  assert.ok(hand.status === 0 && /^ok 1 - \S*notests\.test\.mjs$/m.test(hand.stdout) && /^# pass 1$/m.test(hand.stdout), say(hand))
  const r = run(dir, ['--file', UNIT, '--tests', 'notests.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(r.stdout, /baseline is red/, say(r))
})

const pinned = (opts) => `import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { add } from './${UNIT}'\ntest('pin', ${opts}, () => assert.equal(add(2, 3), 5))\ntest('other', () => {})\n`

test('a todo test with an empty reason that fails under the mutation is missed and exits 1', (t) => {
  const { dir } = fixture(t, [E.sum])
  fs.writeFileSync(path.join(dir, 'todoempty.test.mjs'), pinned("{ todo: '' }"))
  const hand = byHand(t, dir, 'todoempty.test.mjs', E.sum)
  assert.ok(hand.status === 0 && /^not ok \d+ - pin # TODO$/m.test(hand.stdout), say(hand))
  const r = run(dir, ['--file', UNIT, '--tests', 'todoempty.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /^ +missed /, say(r))
})

test('a skipped test with an empty reason that fails under the mutation is missed and exits 1', (t) => {
  const { dir } = fixture(t, [E.sum])
  fs.writeFileSync(path.join(dir, 'skipempty.test.mjs'), pinned("{ skip: '' }"))
  const hand = byHand(t, dir, 'skipempty.test.mjs', E.sum)
  assert.ok(hand.status === 0 && /^not ok \d+ - pin # SKIP$/m.test(hand.stdout), say(hand))
  const r = run(dir, ['--file', UNIT, '--tests', 'skipempty.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /^ +missed /, say(r))
})

test('a baseline whose only passing test is a todo with an empty reason is red', (t) => {
  const { dir } = fixture(t, [E.sum])
  fs.writeFileSync(path.join(dir, 'todoonly.test.mjs'), `import test from 'node:test'\ntest('only', { todo: '' }, () => {})\n`)
  const hand = byHand(t, dir, 'todoonly.test.mjs')
  assert.ok(hand.status === 0 && /^ok \d+ - only # TODO$/m.test(hand.stdout), say(hand))
  const r = run(dir, ['--file', UNIT, '--tests', 'todoonly.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(r.stdout, /baseline is red/, say(r))
})

test('a tests value that is a symbolic link exits 2 and runs nothing', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  fs.writeFileSync(path.join(dir, 'tripwire.mjs'), `import fs from 'node:fs'\nfs.appendFileSync(${JSON.stringify(trip)}, 'link\\n')\n`)
  fs.symlinkSync('tripwire.mjs', path.join(dir, 'linked.test.mjs'))
  const r = run(dir, ['--file', UNIT, '--tests', 'linked.test.mjs'])
  assert.equal(r.status, 2, say(r))
  assert.equal(fs.existsSync(trip), false, say(r))
  spawnSync('node', [path.join(dir, 'linked.test.mjs')])
  assert.equal(fs.existsSync(trip), true)
})

test('a tests path through a folder that is a symbolic link exits 2 and runs nothing', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  fs.symlinkSync('sub', path.join(dir, 'linksub'))
  assert.ok(fs.statSync(path.join(dir, 'linksub', 'deep.test.mjs')).isFile())
  for (const tests of ['linksub/deep.test.mjs', 'hooks/linksub/deep.test.mjs']) {
    const r = run(dir, ['--file', UNIT, '--tests', tests])
    assert.equal(r.status, 2, `${tests}\n${say(r)}`)
    assert.match(lines(r).at(-1) || '', /symbolic link: hooks\/linksub$/, `${tests}\n${say(r)}`)
    assert.equal(fs.existsSync(trip), false, `${tests}\n${say(r)}`)
  }
})

test('a bad tests value or unit exits 2 before any temp directory is made', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  fs.writeFileSync(path.join(dir, 'tripwire.mjs'), '')
  fs.symlinkSync('tripwire.mjs', path.join(dir, 'linked.test.mjs'))
  fs.symlinkSync('sub', path.join(dir, 'linksub'))
  const cases = [[UNIT, 'dctr-mutations.mjs'], [UNIT, 'absent.test.mjs'], [UNIT, 'linked.test.mjs'], ['dctr-nothing.mjs', 'catching.test.mjs'],
    [UNIT, path.join(dir, 'catching.test.mjs')], [UNIT, `hooks/${path.join(fs.realpathSync(dir), 'catching.test.mjs')}`], [UNIT, 'sub/../catching.test.mjs'], [UNIT, 'linksub/deep.test.mjs'], [UNIT, 'catching.test.mjs hooks/catching.test.mjs'], [UNIT, 'catching.test.mjs absent.test.mjs']]
  for (const [unit, tests] of cases) {
    const r = run(dir, ['--file', unit, '--tests', ...tests.split(' ')], { TMPDIR: '/dev/null' })
    assert.equal(r.status, 2, `${tests}\n${say(r)}`)
    assert.match(lines(r)[0] || '', /^started /, `${tests}\n${say(r)}`)
    assert.equal(fs.existsSync(trip), false, `${tests}\n${say(r)}`)
  }
  assert.throws(() => fs.mkdtempSync('/dev/null/x-'))
})

test('a test file whose name starts with a dash is judged like any other', (t) => {
  const { dir } = fixture(t, [E.sum])
  fs.copyFileSync(path.join(dir, 'catching.test.mjs'), path.join(dir, '-dash.test.mjs'))
  const r = run(dir, ['--file', UNIT, '--tests', '-dash.test.mjs'])
  assert.equal(r.status, 0, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /^ +caught /, say(r))
})

test('a temp directory whose name holds a percent sign still judges entries', (t) => {
  const { dir } = fixture(t, [E.sum])
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-oracle-pct%zz-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'], { TMPDIR: tmp })
  assert.equal(r.status, 0, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /^ +caught /, say(r))
})

test('a temp directory whose name holds a glob character judges the requested test file', (t) => {
  const { dir } = fixture(t, [E.sum])
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-oracle-glob-'))
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }))
  const tmp = path.join(parent, '[ab]')
  fs.mkdirSync(tmp)
  // Without the mode: node --test given a path through [ab] runs the sibling a/ file and not the one asked for.
  for (const [at, name] of [[tmp, 'bracket probe'], [path.join(parent, 'a'), 'sibling probe']]) {
    fs.mkdirSync(path.join(at, 'probe'), { recursive: true })
    fs.writeFileSync(path.join(at, 'probe', 'p.test.mjs'), `import test from 'node:test'\ntest(${JSON.stringify(name)}, () => {})\n`)
  }
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  const hand = spawnSync('node', ['--test', '--test-reporter=tap', path.join(tmp, 'probe', 'p.test.mjs')], { cwd: parent, encoding: 'utf8', env })
  assert.ok(hand.status === 0 && passes(hand, 'sibling probe') && !/ - bracket probe$/m.test(hand.stdout), say(hand))
  fs.rmSync(path.join(tmp, 'probe'), { recursive: true })
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'], { TMPDIR: tmp })
  assert.equal(r.status, 0, say(r))
  assert.equal(caughtLine(r, E.sum.name), `${E.sum.name} — hooks/catching.test.mjs: add sums (flagged: the entry names no test)`, say(r))
  assert.match(lines(r).at(-1), /^1 caught, 0 missed, 0 unjudged$/, say(r))
})

test('several test files are judged together, the unit named before or after them', (t) => {
  const { dir } = fixture(t, [E.sum, { ...E.neg, test: 'neg negates' }])
  for (const args of [['--file', UNIT, '--tests', 'addonly.test.mjs', 'catching.test.mjs'], ['--tests', 'addonly.test.mjs', 'hooks/catching.test.mjs', '--file', UNIT]]) {
    const r = run(dir, args)
    assert.equal(r.status, 0, `${args.join(' ')}\n${say(r)}`)
    assert.equal(caughtLine(r, E.neg.name), `${E.neg.name} — hooks/catching.test.mjs: neg negates`, `${args.join(' ')}\n${say(r)}`)
    assert.match(lines(r).at(-1), /^2 caught, 0 missed, 0 unjudged$/, `${args.join(' ')}\n${say(r)}`)
  }
})

test('a test file in a subfolder is judged and named by its path under hooks', (t) => {
  const { dir } = fixture(t, [{ ...E.sum, test: 'add sums deep' }])
  for (const tests of ['hooks/sub/deep.test.mjs', 'sub/deep.test.mjs']) {
    const r = run(dir, ['--file', UNIT, '--tests', tests])
    assert.equal(r.status, 0, `${tests}\n${say(r)}`)
    assert.equal(caughtLine(r, E.sum.name), `${E.sum.name} — hooks/sub/deep.test.mjs: add sums deep`, `${tests}\n${say(r)}`)
    assert.equal(catcher(caughtLine(r, E.sum.name)), 'sub/deep.test.mjs', say(r))
  }
})

test('tests of the same name in two files are told apart', (t) => {
  const { dir } = fixture(t, [{ ...E.sum, test: 'add sums' }])
  const both = run(dir, ['--file', UNIT, '--tests', 'same.test.mjs', 'catching.test.mjs'])
  assert.equal(both.status, 0, say(both))
  assert.equal(caughtLine(both, E.sum.name), `${E.sum.name} — hooks/catching.test.mjs: add sums`, say(both))
  // The failing `add sums` in late.test.mjs exists only under the mutation; the one that passed in the baseline is same.test.mjs's.
  const late = run(dir, ['--file', UNIT, '--tests', 'same.test.mjs', 'late.test.mjs'])
  assert.equal(late.status, 1, say(late))
  assert.match(lineFor(late, E.sum.name)[0] || '', /^ +unjudged /, say(late))
})

test('a test that fails by throwing something other than an assertion catches nothing', (t) => {
  const { dir } = fixture(t, [E.sum])
  const r = run(dir, ['--file', UNIT, '--tests', 'throws.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /^ +unjudged /, say(r))
  assert.match(lines(r).at(-1), /^0 caught, 0 missed, 1 unjudged$/, say(r))
})

test('a test that fails on a missing fixture catches nothing', (t) => {
  const { dir } = fixture(t, [E.sum])
  const r = run(dir, ['--file', UNIT, '--tests', 'fixture.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /^ +unjudged /, say(r))
})

test('an assertion failure beside a throw catches the entry, and the throw is never named', (t) => {
  const { dir } = fixture(t, [E.sum])
  const r = run(dir, ['--file', UNIT, '--tests', 'mixed.test.mjs'])
  assert.equal(r.status, 0, say(r))
  assert.match(caughtLine(r, E.sum.name) || '', /^add subtracts — hooks\/mixed\.test\.mjs: add sums \(flagged: /, say(r))
})

test('a caught entry whose test is among the assertion failures is named and not flagged', (t) => {
  const { dir } = fixture(t, [{ ...E.sum, test: 'add sums' }, { ...E.both, test: 'neg negates' }])
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'])
  assert.equal(r.status, 0, say(r))
  assert.equal(caughtLine(r, E.sum.name), `${E.sum.name} — hooks/catching.test.mjs: add sums`, say(r))
  // Both tests fail under this entry; its own test is named, not the first in the reporter's order.
  assert.equal(caughtLine(r, E.both.name), `${E.both.name} — hooks/catching.test.mjs: neg negates`, say(r))
})

test('a caught entry whose test is another test, or that names no test, is flagged and still exits 0', (t) => {
  const { dir } = fixture(t, [{ ...E.sum, test: 'neg negates' }, E.neg])
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'])
  assert.equal(r.status, 0, say(r))
  assert.equal(caughtLine(r, E.sum.name), `${E.sum.name} — hooks/catching.test.mjs: add sums (flagged: its test "neg negates" is not among the assertion failures)`, say(r))
  assert.equal(caughtLine(r, E.neg.name), `${E.neg.name} — hooks/catching.test.mjs: neg negates (flagged: the entry names no test)`, say(r))
  assert.equal(catcher(caughtLine(r, E.sum.name)), 'catching.test.mjs', say(r))
  assert.match(lines(r).at(-1), /^2 caught, 0 missed, 0 unjudged$/, say(r))
})

test('the output reads with the companion check patterns', (t) => {
  const { dir } = fixture(t, [{ ...E.sum, test: 'add sums deep' }, E.neg])
  const r = run(dir, ['--file', UNIT, '--tests', 'hooks/catching.test.mjs', 'hooks/sub/deep.test.mjs'])
  assert.equal(r.status, 0, say(r))
  const caught = [...r.stdout.matchAll(/^\s+caught\s+(.+)$/gm)].map((m) => m[1])
  assert.deepEqual(caught.map(catcher), ['sub/deep.test.mjs', 'catching.test.mjs'], say(r))
  const sum = [...r.stdout.matchAll(/^(\d+) caught, (\d+) missed, (\d+) unjudged$/gm)]
  assert.deepEqual(sum.map((m) => m.slice(1).map(Number)), [[2, 0, 0]], say(r))
  for (const [name, l] of [[E.sum.name, caught[0]], [E.neg.name, caught[1]]]) assert.ok(l.startsWith(`${name} — `) && /^hooks\/\S+\.test\.mjs: \S/.test(l.slice(name.length + 3)), l)
})

test('the new fixtures carry their defects without the mode', (t) => {
  const { dir } = fixture(t, [])
  const throwsClean = byHand(t, dir, 'throws.test.mjs')
  assert.ok(throwsClean.status === 0 && passes(throwsClean, 'add sums'), say(throwsClean))
  const throws = byHand(t, dir, 'throws.test.mjs', E.sum)
  assert.ok(throws.status === 1 && fails(throws, 'add sums') && codeOf(throws, 'add sums') === 'ERR_TEST_FAILURE', say(throws))
  const fixClean = byHand(t, dir, 'fixture.test.mjs')
  assert.ok(fixClean.status === 0 && passes(fixClean, 'reads its fixture'), say(fixClean))
  const fix = byHand(t, dir, 'fixture.test.mjs', E.sum)
  assert.ok(fix.status === 1 && fails(fix, 'reads its fixture') && codeOf(fix, 'reads its fixture') === 'ENOENT', say(fix))
  const mixed = byHand(t, dir, 'mixed.test.mjs', E.sum)
  assert.ok(mixed.status === 1 && codeOf(mixed, 'throws first') === 'ERR_TEST_FAILURE' && codeOf(mixed, 'add sums') === 'ERR_ASSERTION', say(mixed))
  const deepClean = byHand(t, dir, 'sub/deep.test.mjs')
  assert.ok(deepClean.status === 0 && passes(deepClean, 'add sums deep'), say(deepClean))
  const deep = byHand(t, dir, 'sub/deep.test.mjs', E.sum)
  assert.ok(deep.status === 1 && codeOf(deep, 'add sums deep') === 'ERR_ASSERTION', say(deep))
  const same = byHand(t, dir, 'same.test.mjs', E.sum)
  assert.ok(same.status === 0 && passes(same, 'add sums'), say(same))
  const lateClean = byHand(t, dir, 'late.test.mjs')
  assert.ok(lateClean.status === 0 && passes(lateClean, 'stable') && !/ - add sums$/m.test(lateClean.stdout), say(lateClean))
  const late = byHand(t, dir, 'late.test.mjs', E.sum)
  assert.ok(late.status === 1 && passes(late, 'stable') && codeOf(late, 'add sums') === 'ERR_ASSERTION', say(late))
  const both = byHand(t, dir, 'catching.test.mjs', E.both)
  assert.ok(both.status === 1 && codeOf(both, 'add sums') === 'ERR_ASSERTION' && codeOf(both, 'neg negates') === 'ERR_ASSERTION', say(both))
  const catching = byHand(t, dir, 'catching.test.mjs', E.sum)
  assert.ok(codeOf(catching, 'add sums') === 'ERR_ASSERTION' && passes(catching, 'neg negates'), say(catching))
})

test('a plain error carrying the assertion code catches nothing', (t) => {
  const { dir } = fixture(t, [E.sum])
  const hand = byHand(t, dir, 'plainerr.test.mjs', E.sum)
  assert.ok(hand.status === 1 && fails(hand, 'add sums') && /^  error: 'x'$/m.test(hand.stdout), say(hand))
  const r = run(dir, ['--file', UNIT, '--tests', 'plainerr.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /^ +unjudged /, say(r))
  assert.match(lines(r).at(-1), /^0 caught, 0 missed, 1 unjudged$/, say(r))
})

test('a tests value holding a character outside A-Z a-z 0-9 . _ / - exits 2 before any temp directory is made', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  for (const f of ['[x].test.mjs', '@(x).test.mjs', '+(y).test.mjs']) assert.ok(fs.statSync(path.join(dir, f)).isFile())
  // node --test reads @(x) and +(y) as extended globs that match no file, and runs the other file alone.
  const cases = ['@(x).test.mjs', '+(y).test.mjs', '[x].test.mjs', '*.test.mjs', '?atching.test.mjs', '{catching,addonly}.test.mjs', 'sub/!deep.test.mjs',
    'catching .test.mjs', 'sub\\catching.test.mjs']
  const got = cases.map((tests) => {
    const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs', tests], { TMPDIR: '/dev/null' })
    return [tests, r.status, /made only of A-Z a-z 0-9 \. _ \/ -, not /.test(lines(r).at(-1) || ''), fs.existsSync(trip)]
  })
  assert.deepEqual(got, cases.map((tests) => [tests, 2, true, false]))
  // Without the mode, in a copy whose unit is mutated so each glob-named fixture's own test fails when run.
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-oracle-glob-'))
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }))
  for (const f of [UNIT, 'empty.test.mjs', '[x].test.mjs', '@(x).test.mjs', '+(y).test.mjs']) fs.copyFileSync(path.join(dir, f), path.join(copy, f))
  fs.writeFileSync(path.join(copy, UNIT), UNIT_SRC.replace(E.sum.from, E.sum.to))
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  for (const [f, name] of [['[x].test.mjs', 'bracket add sums'], ['@(x).test.mjs', 'at add sums'], ['+(y).test.mjs', 'plus add sums']]) {
    const direct = spawnSync('node', ['--test-reporter=tap', f], { cwd: copy, encoding: 'utf8', env })
    assert.ok(direct.status === 1 && fails(direct, name), `${f}\n${say(direct)}`)
    const glob = spawnSync('node', ['--test', '--test-reporter=tap', f, 'empty.test.mjs'], { cwd: copy, encoding: 'utf8', env })
    assert.ok(glob.status === 0 && /^# tests 1$/m.test(glob.stdout) && passes(glob, 'nothing checked') && !glob.stdout.includes(name), `${f}\n${say(glob)}`)
  }
  // A legal name in the same arguments is judged.
  const legal = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'])
  assert.equal(legal.status, 0, say(legal))
  assert.match(lines(legal).at(-1), /^1 caught, 0 missed, 0 unjudged$/, say(legal))
})

test('the summary is the last line when the reader of the output pipe is slow', (t) => {
  const many = Array.from({ length: 40 }, (_, i) => ({ ...E.twice, name: `slow reader ${i} ${'x'.repeat(2000)}` }))
  const { dir } = fixture(t, many)
  const status = path.join(dir, 'status')
  const env = { ...process.env, DCTR_JOBS: '2' }
  delete env.DCTR_SHARD
  const r = spawnSync('sh', ['-c', '(node "$1" --file "$2" --tests catching.test.mjs; echo $? > "$3") | (sleep 1; cat)', 'sh', path.join(dir, 'dctr-mutations.mjs'), UNIT, status],
    { cwd: path.dirname(dir), encoding: 'utf8', env, timeout: 60000, maxBuffer: 1 << 24 })
  const tail = `${r.stdout.length} bytes, last line: ${(lines(r).at(-1) || '').slice(0, 80)}`
  assert.equal(lines(r).at(-1), '0 caught, 0 missed, 40 unjudged', tail)
  assert.ok(r.stdout.length > 65536, tail)
  assert.equal(lines(r).filter((l) => /^ +unjudged slow reader /.test(l)).length, 40, tail)
  assert.equal(fs.readFileSync(status, 'utf8').trim(), '1', tail)
})

test('a repeated file flag exits 2 whatever its value, and so does an empty one', (t) => {
  const { dir, trip } = fixture(t, [E.sum])
  for (const args of [['--file', '', '--file', UNIT, '--tests', 'catching.test.mjs'], ['--file', UNIT, '--file', '', '--tests', 'catching.test.mjs'], ['--file', '', '--tests', 'catching.test.mjs']]) {
    const r = run(dir, args)
    assert.equal(r.status, 2, `${JSON.stringify(args)}\n${say(r)}`)
    assert.match(r.stdout, /^usage: /m, `${JSON.stringify(args)}\n${say(r)}`)
    assert.doesNotMatch(r.stdout, /caught/, `${JSON.stringify(args)}\n${say(r)}`)
    assert.equal(fs.existsSync(trip), false, `${JSON.stringify(args)}\n${say(r)}`)
  }
})

test('a test file that declares no test, named beside one that does, is judged over the combined baseline', (t) => {
  const { dir } = fixture(t, [E.sum])
  const r = run(dir, ['--file', UNIT, '--tests', 'notests.test.mjs', 'catching.test.mjs'])
  assert.equal(r.status, 0, say(r))
  assert.match(caughtLine(r, E.sum.name) || '', /^add subtracts — hooks\/catching\.test\.mjs: add sums /, say(r))
  assert.match(lines(r).at(-1), /^1 caught, 0 missed, 0 unjudged$/, say(r))
})

test('an entry with no test whose mutant fails two tests names the first in reporter order, flagged', (t) => {
  const { dir } = fixture(t, [E.both])
  const r = run(dir, ['--file', UNIT, '--tests', 'catching.test.mjs'])
  assert.equal(r.status, 0, say(r))
  assert.equal(caughtLine(r, E.both.name), `${E.both.name} — hooks/catching.test.mjs: add sums (flagged: the entry names no test)`, say(r))
})

test('a describe body that fails on an assertion never catches an entry', (t) => {
  const { dir } = fixture(t, [E.sum])
  const clean = byHand(t, dir, 'suitebody.test.mjs')
  assert.ok(clean.status === 0 && passes(clean, 'top') && passes(clean, 'throws') && passes(clean, 'body') && passes(clean, 'inside'), say(clean))
  // A failed describe body alone leaves node --test at exit 0, so the plain throw beside it makes the run red without an assertion failure.
  const hand = byHand(t, dir, 'suitebody.test.mjs', E.sum)
  assert.ok(hand.status === 1 && passes(hand, 'top') && codeOf(hand, 'throws') === 'ERR_TEST_FAILURE' && /^not ok 3 - body\n  ---\n  duration_ms: \S+\n  type: 'suite'\n(?:(?!  \.\.\.\n)[^\n]*\n)*?  code: 'ERR_ASSERTION'/m.test(hand.stdout) && !/ - inside$/m.test(hand.stdout), say(hand))
  const r = run(dir, ['--file', UNIT, '--tests', 'suitebody.test.mjs'])
  assert.equal(r.status, 1, say(r))
  assert.match(lineFor(r, E.sum.name)[0] || '', /^ +unjudged /, say(r))
})

test('entries carrying a test name pass the anchor check and the shard selection', (t) => {
  const { dir, trip } = fixture(t, [{ ...E.sum, test: 'add sums' }, { ...E.neg, test: 'neg negates' }])
  const a = run(dir, ['--anchors'])
  assert.equal(a.status, 0, say(a))
  assert.equal(lines(a).at(-1), 'all 2 anchors occur exactly once', say(a))
  // The full run's selection, stopped by an unusable TMPDIR before its work tree exists and before any suite runs.
  const env = { ...process.env, DCTR_SHARD: '0/1', TMPDIR: '/dev/null' }
  const s = spawnSync('node', [path.join(dir, 'dctr-mutations.mjs')], { cwd: path.dirname(dir), encoding: 'utf8', env, timeout: 60000 })
  assert.match(s.stdout, /^shard 0\/1: 2 of 2 mutations$/m, say(s))
  assert.match(s.stderr, /ENOTDIR|ENOENT/, say(s))
  assert.equal(fs.existsSync(trip), false, say(s))
})
