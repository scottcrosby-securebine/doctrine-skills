// node:test suite over hooks/dctr-project.mjs's exports in process: parseDoc, modelFrom, check and formatFinding on
// fixture projects held as strings (the known-good projects, the per-rule broken variants, the counting table and the
// lifecycle histories ported from dctr-project.history.selftest.mjs), statusLines with injected readers, boardRows
// and boardText, the readers readCodex, readRecords, memberRecords and trackedRoot over a temp directory this file
// makes and removes, and statusFor's throw on a tree whose docs/PROJECT.md is missing or a directory, which it raises
// before any reader runs, called with a tripwire herdr first on PATH that it must leave untouched. It spawns no
// process: the CLI, statusFor's lines beside the CLI's, the git board runs and every child run under the tripwires are
// in dctr-project.integration.test.mjs.
//
// A check result is compared whole, as the full finding list, wherever the selftest it replaces looked for one finding
// in it. The unit calls follow the selftest's order and number, its clause messages' calls included, each before the
// assertion its clause made. Where that selftest caught a throw from the unit and failed on it (its lines2, tryRows,
// answer and try wrappers), the port asserts the call did not throw, the fixture's model built outside it, because not
// throwing was part of that clause; where that clause's
// message made more calls after the caught one, the throw is kept and asserted only after them. The history walk's try
// also held the step's edits and the model's build, so there all three sit inside one doesNotThrow.
// The calls whose throw that selftest caught and ignored, and the second evaluations its clause messages made (boardRows
// of each board fixture but the four-pipe one, boardText of the piped input, readCodex on the healthy and the three
// broken state dirs, memberRecords on its two models, trackedRoot on the relative, absolute and no-Tracks models, statusLines
// of the two T-status 8 projects, and formatFinding over each finding list it printed), are made as it made them: a throw it caught is caught and ignored,
// and one it did not catch is not. Every other unit call is bare, so a crash stays a crash. A per-rule fixture whose
// edits cannot apply fails the selftest's "<case> — fixture builds" assertion, which holds only applying the edits.
// Where that selftest read into a unit's result (a list's members, a length, an index, a string's lines), the port first
// asserts at that point that the result has that shape (a list, a list of objects, an object, a string), so a malformed
// result fails an assertion; where it guarded the result first (?., ?? [], x &&), the port asserts the result is there
// or reads boardRows' as no rows. Where that selftest asserted several things on one call's result (parseDoc of the
// known-good project, readRecords over the records fixture, boardRows of the two-lane board, statusLines in T-status 1
// to 5 and 7), the tests share that one result, made by the first of them to run, and read it at the point the selftest
// did. Where that selftest compared JSON.stringify of a value, the port keeps that comparison beside its deep one.
// Fixture proofs ("[3: ...]") read the fixture text or the disk and call no export, and each holds its fixture to a byte
// frame built from the fixture's declaration, never from the fixture: every file is its declared base's with its
// declared edits applied (a history step's files before and after it, the walk's declared start with every step up to
// it applied), and a tree holds exactly its declared regular files; a proof whose input is itself a declared literal
// (the known-good project's lines, the boardText inputs, the failing readers) frames nothing. A proof that runs after a
// unit call on its tree reads the disk through afterRun, so an error there fails an assertion, while a read before any
// unit call stays bare. Every module-scope table, emptied, trips a test. Titles name the cases each test runs and the
// outcome it asserts.

// A herdr-core terminal running the suite would hand termHost its HC_TERMINAL_ID; kept from the selftest's hygiene.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  parseDoc, modelFrom, check, formatFinding, statusLines, statusFor, boardRows, boardText, readCodex, readRecords, memberRecords,
  trackedRoot, PROJECT_PATH, RECORDS_LABEL,
} from './dctr-project.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// A snapshot row [path, line, rule, message] as the finding object check returns.
const asFindings = (t) => t.map(([path, line, rule, message]) => ({ path, line, rule, message }))
// A null-prototype object, the shape parseDoc gives headers and fields.
const bare = (o) => Object.assign(Object.create(null), o)
// The value fn returns, asserting it does not throw: used only where the selftest clause failed on a throw.
const noThrow = (fn) => { let v; assert.doesNotThrow(() => { v = fn() }); return v }
/** A call whose throw the selftest caught and then read as a failure only after its clause message's calls: attempt
 *  makes the call and keeps its value or error, and held, once those calls are made, asserts it did not throw. */
const attempt = (fn) => { try { return { v: fn() } } catch (e) { return { e } } }
const held = (r) => { assert.doesNotThrow(() => { if ('e' in r) throw r.e }); return r.v }
/** A unit return asserted to be a list (of non-null objects, for objs) before a test reads into it, where the selftest
 *  read into it and would have crashed. */
const arr = (x, what) => { assert.ok(Array.isArray(x), `${what} is not a list`); return x }
const objs = (x, what) => { arr(x, what); assert.ok(x.every((o) => o !== null && typeof o === 'object'), `${what} holds an entry that is not an object`); return x }
const obj = (x, what) => { assert.ok(x !== null && typeof x === 'object', `${what} is not an object`); return x }
/** A read in a fixture proof that runs after a unit call on that tree: any error fails an assertion naming the path, so a
 *  call that removed or locked a fixture fails a test rather than crashing it. A read before any unit call stays bare. */
const afterRun = (read, f) => { try { return read(f) } catch (e) { assert.fail(`${f} cannot be read after the run (${e.code ?? e.message})`) } }
const statAfter = (f) => afterRun(fs.statSync, f), lstatAfter = (f) => afterRun(fs.lstatSync, f), textAfter = (f) => afterRun((p) => fs.readFileSync(p, 'utf8'), f)
/** Every regular file under root, relative and /-joined, a symlink neither listed nor followed. */
const filesUnder = (root, rel = '') => fs.readdirSync(path.join(root, rel), { withFileTypes: true })
  .flatMap((d) => { const r = rel ? `${rel}/${d.name}` : d.name; return d.isDirectory() ? filesUnder(root, r) : d.isFile() ? [r] : [] })
/** Whether a byte frame reads plainly, set only inside beforeRun, which a proof that runs before any unit call on its
 *  tree wraps its frame in, so an error there throws rather than failing an assertion. */
let plainReads = false
const beforeRun = (fn) => { plainReads = true; try { return fn() } finally { plainReads = false } }
/** A tree proof's byte frame, read through afterRun or, inside beforeRun, plainly: the tree holds exactly the declared
 *  regular files, each its declared text byte for byte, so a file substituted, added or left over fails the proof. */
const diskFrame = (root, want) => {
  assert.deepStrictEqual(plainReads ? filesUnder(root).sort() : afterRun((r) => filesUnder(r).sort(), root), Object.keys(want).sort(), `byte frame: ${root} holds other files than its declaration`)
  for (const [rel, body] of Object.entries(want)) assert.ok((plainReads ? fs.readFileSync(path.join(root, rel), 'utf8') : textAfter(path.join(root, rel))) === body, `byte frame: ${rel} under ${root} is not its declared text`)
}
/** A fixture proof test: the proof function run on its fixture, kept a function of the files so it can be run on others. */
const proveTest = (title, files, fn) => test(title, () => fn(files))

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-project-test-'))
after(() => {
  // The records fixture leaves modes a failed test may not have restored.
  for (const p of ['records/recs/sub/locked', 'records/recs/locked1']) try { fs.chmodSync(path.join(tmp, p), 0o755) } catch {}
  try { fs.chmodSync(path.join(tmp, 'records/recs/sealed.md'), 0o644) } catch {}
  fs.rmSync(tmp, { recursive: true, force: true })
})
const writeTree = (root, files) => { for (const [rel, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), body) } }

// ---------------------------------------------------------------- the known-good project
// Done project; E1 Done after a done-means-change with its impact ruling and one obsolete return;
// E2 Superseded by E3, which is Done; ES3 is project-level.
const GOOD = {
  'docs/PROJECT.md': `# Project: sample
State: Done
Current epic: E3
Certification target: abc123
Records: docs/records

## End state
### ES1
- Outcome: the export writes a non-empty file
- Type: T1
- Check: run the export against the fixture corpus
- Control: an empty corpus makes the check fail
- Evidence: tests/export.test.mjs:12
- Coverage: satisfy E1

### ES2
- Outcome: import accepts the v2 schema
- Type: T1
- Check: import the v2 sample
- Control: the v1 sample is rejected
- Evidence: tests/import.test.mjs:4
- Coverage: satisfy E2; contribute E1

### ES3
- Outcome: the owner approves the landing copy
- Type: T4
- Check: owner ruling on revision abc123
- Control: no ruling means no pass
- Evidence: docs/PROJECT.md ruling R2
- Coverage: project-level R2

## Never becomes
- a hosted service

## Epics
| ID | Title | Record |
|---|---|---|
| E1 | Export | docs/epics/E1.md |
| E2 | Import v1 | docs/epics/E2.md |
| E3 | Import v2 | docs/epics/E3.md |

## Open issues
| Issue | Destination |
|---|---|
| #12 | member E1 |
| #13 | out of scope |
| #14 | post-done backlog |

## History
- docs/old-plan.md

## Rulings and returns
### R1 ruling, 2026-09-01T10:00:00Z
Kind: baseline
Items: ES1, ES2, ES3
By: owner
> approved

### R2 ruling, 2026-09-02T10:00:00Z
Kind: project-level
Items: ES3
By: owner
> checked at project level

### X1 return, 2026-09-10T10:00:00Z
Baseline: R1
Revision: abc123
Seat: reviewer-a
- ES1: PASS, evidence: tests/export.test.mjs:12
- ES2: PASS, evidence: tests/import.test.mjs:4
- ES3: PASS, evidence: docs/PROJECT.md:78
`,
  'docs/epics/E1.md': `# Epic E1: Export
State: Done
Certification target: def456
Combined check: node tests/export-all.mjs ; pass when it exits 0

## What this is
The export.

## Done means
### D1
- Outcome: the export writes a non-empty file
- Type: T1
- Check: run the export
- Control: an empty corpus fails
- Evidence: tests/export.test.mjs:12
- Coverage: p1: satisfy, p2: preserve

## Members
- phase p1: docs/records/p1.md
- phase p2
- issue #12

## Rulings and returns
### R1 ruling, 2026-09-01T10:00:00Z
Kind: baseline
Items: D1
By: owner
> approved: the combined check is node tests/export-all.mjs ; pass when it exits 0.

### Y0 return, 2026-09-03T10:00:00Z
Baseline: R1
Revision: 000aaa
Seat: reviewer-b
Combined check result: PASS, evidence: tests/export.test.mjs:12
- D1: PASS, evidence: tests/export.test.mjs:12

### R2 ruling, 2026-09-04T10:00:00Z
Kind: done-means-change
Items: D1
By: owner
> tighten D1

### R3 ruling, 2026-09-04T11:00:00Z
Kind: impact
Items: D1
By: owner
> p1 needs fresh evidence

### Y1 return, 2026-09-05T10:00:00Z
Baseline: R2
Revision: def456
Seat: reviewer-b
Combined check result: PASS, evidence: tests/export.test.mjs:12
- D1: PASS, evidence: tests/export.test.mjs:12
`,
  'docs/epics/E2.md': `# Epic E2: Import v1
State: Superseded
Certification target: none
Combined check: none

## What this is
The first import.

## Done means
### D2
- Outcome: import accepts v1
- Type: T1
- Check: import the v1 sample
- Control: a corrupt sample fails
- Evidence: tests/import.test.mjs:1
- Coverage: p3: contribute

## Members
- issue #9

## Rulings and returns
### R1 ruling, 2026-09-01T10:00:00Z
Kind: supersede
Successor: E3
By: owner
> replaced by v2
`,
  'docs/epics/E3.md': `# Epic E3: Import v2
State: Done
Certification target: 777bbb
Combined check: node tests/import-all.mjs ; pass when it exits 0

## What this is
The v2 import.

## Done means
### D3
- Outcome: import accepts v2
- Type: T1
- Check: import the v2 sample
- Control: the v1 sample is rejected
- Evidence: tests/import.test.mjs:4
- Coverage: p3: satisfy

## Members
- phase p3: docs/records/p3.md

## Rulings and returns
### R1 ruling, 2026-09-06T10:00:00Z
Kind: baseline
Items: D3
By: owner
> approved: the combined check is node tests/import-all.mjs ; pass when it exits 0.

### Z1 return, 2026-09-08T10:00:00Z
Baseline: R1
Revision: 777bbb
Seat: reviewer-c
Combined check result: PASS, evidence: tests/import.test.mjs:4
- D3: PASS, evidence: tests/import.test.mjs:4
`,
}

// A file whose value is null exists but cannot be read.
const build = (files) => modelFrom(files[PROJECT_PATH], (rel) => (Object.hasOwn(files, rel) ? files[rel] : null))
const existsIn = (files) => (rel) => Object.hasOwn(files, rel)
const run = (files) => check(build(files), existsIn(files))

/** One broken variant: each [file, from, to] must occur exactly once, so a fixture can never silently
 *  equal the good project because its anchor moved. */
const mutate = (edits, base = GOOD) => {
  const files = { ...base }
  for (const [file, from, to] of edits) {
    const hits = files[file].split(from).length - 1
    if (hits !== 1) throw new Error(`fixture anchor ${JSON.stringify(from)} occurs ${hits} times in ${file}`)
    files[file] = files[file].replace(from, to)
  }
  return files
}
/** The selftest's clause message printed each finding of a list through formatFinding before the clause read it: the same
 *  calls, their text unread, made only on a list (where the selftest's would have thrown, the assertion after fails). */
const printed = (found) => { if (Array.isArray(found)) found.map(formatFinding) }
/** A fixture proof's frame: the fixture holds its base's paths and no other, and every file its edits do not name is the
 *  base's, byte for byte, so the defect a proof reads in the named files sits on the base it names. */
const restIsBase = (files, base, named) => {
  assert.deepStrictEqual(Object.keys(files).sort(), Object.keys(base).sort(), 'the fixture holds other paths than its base')
  for (const k of Object.keys(base)) if (!named.includes(k)) assert.ok(files[k] === base[k], `${k} is not its base's`)
}
/** The files a fixture declares, built from its declared base and declared changes alone, never from the fixture: each
 *  [file, from, to] edit replaces its one occurrence literally, then the removed paths go, the put ones are written and
 *  the nullified ones read as unreadable. */
const declared = (base, { edits = [], remove = [], put = {}, nullify = [] } = {}) => {
  const want = { ...base }
  for (const [file, from, to] of edits) {
    const parts = String(want[file]).split(from)
    assert.equal(parts.length, 2, `byte frame: the declared edit ${JSON.stringify(from)} does not occur once in ${file}`)
    want[file] = parts[0] + to + parts[1]
  }
  for (const k of remove) delete want[k]
  Object.assign(want, put)
  for (const k of nullify) want[k] = null
  return want
}
/** A fixture proof's byte frame: the fixture holds exactly the declared paths, and each file is its declared text byte
 *  for byte, so a file substituted or inherited from another fixture fails the proof. */
const frame = (files, want) => {
  assert.ok(files !== null && typeof files === 'object', 'byte frame: the fixture is not a set of files')
  assert.deepStrictEqual(Object.keys(files).sort(), Object.keys(want).sort(), 'byte frame: the fixture holds other paths than its declaration')
  for (const k of Object.keys(want)) assert.ok(files[k] === want[k], `byte frame: ${k} is not its declared text`)
}

// ---------------------------------------------------------------- parseDoc (T-parse)

const F = (value, line) => ({ value, line })
/** The 1-based line of the first fixture line exactly s, as the selftest's lineOf read it; 0 when none is. */
const lineOf = (s) => GOOD['docs/PROJECT.md'].split('\n').findIndex((l) => l === s) + 1
/** The one parseDoc result of the known-good project file that T-parse 1 to 4 all read, as the selftest's one p: computed by the first of them to run. */
let goodP, goodParsed = false
const parsedGood = () => {
  if (!goodParsed) { goodParsed = true; goodP = parseDoc(GOOD['docs/PROJECT.md']) }
  return obj(goodP, 'parseDoc\'s result')
}

test('T-parse 1: parseDoc on the known-good project file returns the title and the four headers State, Current epic, Certification target and Records, each with its value and line', () => {
  const p = parsedGood()
  assert.deepStrictEqual(p.title, { text: 'Project: sample', line: 1 })
  assert.deepStrictEqual(p.headers, bare({ State: F('Done', 2), 'Current epic': F('E3', 3), 'Certification target': F('abc123', 4), Records: F('docs/records', 5) }))
})

test('T-parse 2: parseDoc on the known-good project file returns items ES1, ES2 and ES3, each with its heading line and its six fields with their own lines', () => {
  const p = parsedGood()
  const item = (id, line, [o, ch, ctl, ev, cov], type = 'T1') => ({ id, line, fields: bare({ Outcome: F(o, line + 1), Type: F(type, line + 2), Check: F(ch, line + 3), Control: F(ctl, line + 4), Evidence: F(ev, line + 5), Coverage: F(cov, line + 6) }) })
  assert.deepStrictEqual(p.items, [
    item('ES1', 8, ['the export writes a non-empty file', 'run the export against the fixture corpus', 'an empty corpus makes the check fail', 'tests/export.test.mjs:12', 'satisfy E1']),
    item('ES2', 16, ['import accepts the v2 schema', 'import the v2 sample', 'the v1 sample is rejected', 'tests/import.test.mjs:4', 'satisfy E2; contribute E1']),
    item('ES3', 24, ['the owner approves the landing copy', 'owner ruling on revision abc123', 'no ruling means no pass', 'docs/PROJECT.md ruling R2', 'project-level R2'], 'T4'),
  ])
  assert.equal(p.items[0].line, lineOf('### ES1'))
  assert.equal(p.items[1].fields.Coverage.line, lineOf('- Coverage: satisfy E2; contribute E1'))
})

test('T-parse 2 [3: the line numbers it expects are where the fixture text has ### ES1, ### ES2, ### ES3 and the ES2 Coverage line]', () => {
  const lines = GOOD['docs/PROJECT.md'].split('\n')
  assert.deepStrictEqual([lines[7], lines[15], lines[23], lines[21]], ['### ES1', '### ES2', '### ES3', '- Coverage: satisfy E2; contribute E1'])
})

test('T-parse 3: parseDoc on the known-good project file returns the three roster rows and three issue rows with their lines, the header and separator rows skipped', () => {
  const p = parsedGood()
  assert.deepStrictEqual(p.roster, [
    { id: 'E1', record: 'docs/epics/E1.md', line: 38 }, { id: 'E2', record: 'docs/epics/E2.md', line: 39 }, { id: 'E3', record: 'docs/epics/E3.md', line: 40 }])
  assert.deepStrictEqual(p.issues, [
    { issue: '#12', destination: 'member E1', line: 45 }, { issue: '#13', destination: 'out of scope', line: 46 }, { issue: '#14', destination: 'post-done backlog', line: 47 }])
  assert.equal(p.roster[2].line, lineOf('| E3 | Import v2 | docs/epics/E3.md |'))
  assert.equal(p.issues[1].line, lineOf('| #13 | out of scope |'))
})

test('T-parse 3 [3: lines 38 to 40 and 45 to 47 of the fixture are the roster and issue rows, under a header and separator row each]', () => {
  const lines = GOOD['docs/PROJECT.md'].split('\n')
  assert.deepStrictEqual(lines.slice(35, 40), ['| ID | Title | Record |', '|---|---|---|', '| E1 | Export | docs/epics/E1.md |', '| E2 | Import v1 | docs/epics/E2.md |', '| E3 | Import v2 | docs/epics/E3.md |'])
  assert.deepStrictEqual(lines.slice(42, 47), ['| Issue | Destination |', '|---|---|', '| #12 | member E1 |', '| #13 | out of scope |', '| #14 | post-done backlog |'])
})

test('T-parse 4: parseDoc on the known-good project file returns entries R1 and R2 (rulings) and X1 (a return with three results and their evidence), each field and result with its line, and no malformed line or phase', () => {
  const p = parsedGood()
  assert.deepStrictEqual(p.entries, [
    { id: 'R1', type: 'ruling', line: 53, fields: bare({ Kind: F('baseline', 54), Items: F('ES1, ES2, ES3', 55), By: F('owner', 56) }), results: [] },
    { id: 'R2', type: 'ruling', line: 59, fields: bare({ Kind: F('project-level', 60), Items: F('ES3', 61), By: F('owner', 62) }), results: [] },
    { id: 'X1', type: 'return', line: 65, fields: bare({ Baseline: F('R1', 66), Revision: F('abc123', 67), Seat: F('reviewer-a', 68) }), results: [
      { item: 'ES1', result: 'PASS', evidence: 'tests/export.test.mjs:12', line: 69 },
      { item: 'ES2', result: 'PASS', evidence: 'tests/import.test.mjs:4', line: 70 },
      { item: 'ES3', result: 'PASS', evidence: 'docs/PROJECT.md:78', line: 71 }] },
  ])
  assert.deepStrictEqual(p.malformed, [])
  assert.deepStrictEqual(p.phases, [])
  assert.equal(p.entries[2].line, lineOf('### X1 return, 2026-09-10T10:00:00Z'))
  assert.equal(p.entries[2].results[0].line, lineOf('- ES1: PASS, evidence: tests/export.test.mjs:12'))
})

test('T-parse 4 [3: lines 53, 59 and 65 of the fixture are the R1, R2 and X1 headings and lines 69 to 71 the ES1, ES2 and ES3 results, each exactly]', () => {
  const lines = GOOD['docs/PROJECT.md'].split('\n')
  assert.deepStrictEqual([lines[52], lines[58], lines[64], lines[68], lines[69], lines[70]], ['### R1 ruling, 2026-09-01T10:00:00Z', '### R2 ruling, 2026-09-02T10:00:00Z', '### X1 return, 2026-09-10T10:00:00Z',
    '- ES1: PASS, evidence: tests/export.test.mjs:12', '- ES2: PASS, evidence: tests/import.test.mjs:4', '- ES3: PASS, evidence: docs/PROJECT.md:78'])
})

test('T-parse 5: parseDoc on epic E1 returns its heading and phases p1 (with record path) and p2 (without), each with its line', () => {
  const e = parseDoc(GOOD['docs/epics/E1.md'])
  obj(e, 'parseDoc\'s result')
  assert.deepStrictEqual(e.title, { text: 'Epic E1: Export', line: 1 })
  assert.deepStrictEqual(e.phases, [{ name: 'p1', record: 'docs/records/p1.md', after: null, line: 19 }, { name: 'p2', record: null, after: null, line: 20 }])
  assert.equal(e.phases[1].line, GOOD['docs/epics/E1.md'].split('\n').indexOf('- phase p2') + 1)
})

test('T-parse 5b: parseDoc holds an ordering clause apart from the record path: a (none), b (after a, no path), c (path and after b), d (path, no clause), and nothing malformed', () => {
  const ord = parseDoc('## Members\n- phase a\n- phase b: after a merged\n- phase c: c.md after b merged\n- phase d: d.md\n')
  objs(obj(ord, 'parseDoc\'s result').phases, 'its phases')
  arr(ord.malformed, 'its malformed lines')
  assert.ok(JSON.stringify(ord.phases.map(({ name, record, after }) => [name, record, after])) === JSON.stringify([['a', null, null], ['b', null, 'a'], ['c', 'c.md', 'b'], ['d', 'd.md', null]]) && !ord.malformed.length)
  assert.deepStrictEqual(ord.phases, [
    { name: 'a', record: null, after: null, line: 2 }, { name: 'b', record: null, after: 'a', line: 3 },
    { name: 'c', record: 'c.md', after: 'b', line: 4 }, { name: 'd', record: 'd.md', after: null, line: 5 }])
  assert.deepStrictEqual(ord.malformed, [])
})

// A second known-good base: formats.md's worked example with E1 moved to Done on a counting return.
// Kept apart from GOOD because its item IDs (ES1 in the project, D1 in the epic) are the shape of the
// defect a regression recorded against the end-state item ID used to hide.
const EXAMPLE = {
  'docs/PROJECT.md': `# Project: invoice-export
State: Ruled
Current epic: E1
Certification target: none
Records: .doctrine/records

## End state
### ES1
- Outcome: an accountant downloads last month's invoices as one CSV that their ledger imports without edits
- Type: T1
- Check: run the export on the fixture ledger and import the file
- Control: the import on a CSV with one column removed exits non-zero
- Evidence: the import transcript under .doctrine/records, cited as path:line
- Coverage: satisfy E1

## Epics
| ID | Title | Record |
|---|---|---|
| E1 | CSV export | docs/epics/E1.md |

## Rulings and returns
### P-R1 ruling, 2026-09-13T10:00:00Z
Kind: baseline
By: Dana
> Approve ES1 as the end state, satisfied by E1.
`,
  'docs/epics/E1.md': `# Epic E1: CSV export
State: Done
Certification target: abc123
Combined check: \`npm test -- export\` run against the merged export and CLI phases ; pass when it exits 0 and prints no skipped test

## Done means
### D1
- Outcome: the export command writes a CSV that the ledger accepts for the fixture month
- Type: T1
- Check: run the export then the strict import
- Control: the import rejects the fixture CSV with its date column removed
- Evidence: the import transcript under .doctrine/records, cited as path:line
- Coverage: export-core: satisfy, cli: contribute

## Members
- phase export-core: .doctrine/records/export-core.md
- phase cli

## Rulings and returns
### E1-R1 ruling, 2026-09-13T10:05:00Z
Kind: baseline
By: Dana
> D1 is the Done means for E1. The combined check is \`npm test -- export\` run against the merged export and CLI phases ; pass when it exits 0 and prints no skipped test.

### E1-X1 return, 2026-09-13T11:00:00Z
Baseline: E1-R1
Revision: abc123
Seat: reviewer
Combined check result: PASS, evidence: x
- D1: PASS, evidence: x
`,
}

// Known-good histories: states a correct orchestrator reaches that an earlier revision of check refused.
const E1 = 'docs/epics/E1.md', E3 = 'docs/epics/E3.md'
const laterE1 = (dmcItems, results) => `\n### E1-R2 ruling, 2026-09-13T12:00:00Z\nKind: done-means-change\nItems: ${dmcItems}\nBy: Dana\n> change\n\n### E1-R3 ruling, 2026-09-13T12:01:00Z\nKind: impact\nItems: ${dmcItems}\nBy: Dana\n> impact accepted\n\n### E1-X2 return, 2026-09-13T13:00:00Z\nBaseline: E1-R2\nRevision: abc123\nSeat: reviewer\nCombined check result: PASS, evidence: x\n${results}`
// An item removed by a done-means-change ruling after a return that named it.
const REMOVED_EDITS = [[E1, '- D1: PASS, evidence: x\n', `- D1: PASS, evidence: x\n- D2: FAIL, evidence: y\n${laterE1('D2', '- D1: PASS, evidence: x\n')}`]]
const REMOVED = mutate(REMOVED_EDITS, EXAMPLE)
// An item split by a done-means-change ruling, whose Items name the old ID and both new ones.
const SPLIT_EDITS = [[E1, '### D1\n', '### D1a\n'],
  [E1, '- Coverage: export-core: satisfy, cli: contribute\n', '- Coverage: export-core: satisfy, cli: contribute\n\n### D1b\n- Outcome: o\n- Type: T1\n- Check: c\n- Control: c\n- Evidence: e\n- Coverage: export-core: satisfy\n'],
  [E1, '- D1: PASS, evidence: x\n', '- D1: PASS, evidence: x\n' + laterE1('D1, D1a, D1b', '- D1a: PASS, evidence: x\n- D1b: PASS, evidence: x\n')]]
const SPLIT = mutate(SPLIT_EDITS, EXAMPLE)
// A return recorded after that split, graded on the baseline it was briefed on (E1-R1) or on the split itself (E1-R2).
const lateEdits = (baseline) => [[E1, '- D1b: PASS, evidence: x\n', `- D1b: PASS, evidence: x\n\n### E1-X3 return, 2026-09-13T14:00:00Z\nBaseline: ${baseline}\nRevision: abc123\nSeat: reviewer\nCombined check result: PASS, evidence: x\n- D1: FAIL, evidence: x\n`]]
const lateReturn = (baseline) => mutate(lateEdits(baseline), SPLIT)
const lateReturnShape = (baseline) => (f) => { const x = f[E1].indexOf('### E1-X3 return'), t = f[E1].slice(Math.max(0, x)); return x > f[E1].indexOf('### E1-R2 ruling') && t.includes(`\nBaseline: ${baseline}\n`) && /^- D1: FAIL/m.test(t) && !/^### D1$/m.test(f[E1]) }
// A failed project pass on an item whose satisfy epic E2 is Superseded by the Done E3: the owner first
// rules E3 as ES2's satisfy epic, then E3 is reopened by a regression (SKILL.md, exit passes step 5).
const failedPass = [[PROJECT_PATH, 'State: Done\nCurrent', 'State: Ruled\nCurrent'],
  [PROJECT_PATH, '- ES3: PASS, evidence: docs/PROJECT.md:78\n', '- ES3: PASS, evidence: docs/PROJECT.md:78\n\n### X2 return, 2026-09-11T10:00:00Z\nBaseline: R1\nRevision: abc123\nSeat: reviewer-z\n- ES1: PASS, evidence: a:1\n- ES2: FAIL, evidence: b:1\n- ES3: PASS, evidence: c:1\n'],
  [E3, 'State: Done', 'State: Open'],
  [E3, '- D3: PASS, evidence: tests/import.test.mjs:4\n', '- D3: PASS, evidence: tests/import.test.mjs:4\n\n### G1 regression, 2026-09-11T12:00:00Z\nItem: D3\nFound by: project pass X2\n> ES2 failed\n']]
const REOPENED_EDITS = [...failedPass,
  [PROJECT_PATH, '- Coverage: satisfy E2; contribute E1', '- Coverage: satisfy E3; contribute E1'],
  [PROJECT_PATH, '- ES3: PASS, evidence: c:1\n', '- ES3: PASS, evidence: c:1\n\n### R3 ruling, 2026-09-11T11:00:00Z\nKind: coverage\nItems: ES2\nBy: owner\n> E3 is the satisfy epic for ES2\n']]
const REOPENED_RULED = mutate(REOPENED_EDITS)
// Table rows in the other GFM forms: no leading or closing pipe, and up to three leading spaces.
const GFM_EDITS = [[PROJECT_PATH, '| E1 | Export | docs/epics/E1.md |', 'E1 | Export | docs/epics/E1.md'],
  [PROJECT_PATH, '| E2 | Import v1 | docs/epics/E2.md |', '   | E2 | Import v1 | docs/epics/E2.md'],
  [PROJECT_PATH, '| #12 | member E1 |', '  #12 | member E1 |']]
const GFM_ROWS = mutate(GFM_EDITS)
/** A known-good row: its fixture built from its declared edits on its base, the edits kept for its proof's byte frame. */
const known = (name, edits, shape, base, named, more) => [name, mutate(edits, base), shape, base, named, more, edits]
const KNOWN_GOOD = [
  known('an item removed by a done-means-change ruling after a return that named it', REMOVED_EDITS,
    (f) => !/^### D2$/m.test(f[E1]) && /^- D2: FAIL/m.test(f[E1]) && /Kind: done-means-change\nItems: D2$/m.test(f[E1]) && f[E1].indexOf('- D2: FAIL') < f[E1].indexOf('### E1-R2 ruling'), EXAMPLE, [E1]),
  known('an item split by a done-means-change ruling after a return that named it', SPLIT_EDITS,
    (f) => !/^### D1$/m.test(f[E1]) && /^### D1a$/m.test(f[E1]) && /^### D1b$/m.test(f[E1]) && f[E1].indexOf('- D1: PASS') < f[E1].indexOf('### E1-R2 ruling') && /Items: D1, D1a, D1b$/m.test(f[E1]), EXAMPLE, [E1],
    // EXAMPLE's epic, split, with no return after E1-X2.
    (f) => f[E1].startsWith('# Epic E1: CSV export\n') && !/^### E1-X3 /m.test(f[E1]) && /^### E1-X2 return/m.test(f[E1])),
  known('a return recorded after that split, on the baseline written before it, naming the retired ID', [...SPLIT_EDITS, ...lateEdits('E1-R1')], lateReturnShape('E1-R1'), EXAMPLE, [E1]),
  known('a Superseded satisfy epic\'s chain end reopened after the owner ruled it the satisfy epic', REOPENED_EDITS,
    (f) => /^- Coverage: satisfy E3; contribute E1$/m.test(f[PROJECT_PATH]) && /^State: Open$/m.test(f[E3]) && /^Item: D3$/m.test(f[E3]) && /^State: Superseded$/m.test(f['docs/epics/E2.md']), GOOD, [PROJECT_PATH, E3],
    // E2's supersede ruling names E3, so E3 is the chain end the owner ruled.
    (f) => /^Kind: supersede\nSuccessor: E3$/m.test(f['docs/epics/E2.md'])),
  known('table rows with no leading or closing pipe and up to three leading spaces', GFM_EDITS,
    (f) => /^E1 \| Export \| docs\/epics\/E1\.md$/m.test(f[PROJECT_PATH]) && /^ {3}\| E2 \| Import v1 \| docs\/epics\/E2\.md$/m.test(f[PROJECT_PATH]) && /^ {2}#12 \| member E1 \|$/m.test(f[PROJECT_PATH]), GOOD, [PROJECT_PATH]),
  known('a roster row whose Title cell carries an escaped pipe', [[PROJECT_PATH, '| E1 | Export | docs/epics/E1.md |', '| E1 | Export \\| CSV | docs/epics/E1.md |']],
    (f) => f[PROJECT_PATH].includes('| E1 | Export \\| CSV | docs/epics/E1.md |'), GOOD, [PROJECT_PATH]),
  // A `note` ruling after the counting return of a Done epic: legal, and it voids nothing. Written as
  // a `baseline` ruling the same decision would become the current baseline and stop that return
  // counting, which is the defect the Kind exists to prevent, so the epic staying Done with zero
  // findings is the whole claim.
  // Three boundaries a red team found unpinned: the rule reaches only returns that COUNT, it decides
  // only in Done, and a note ruling may name items.
  known('an obsolete return with no Combined check result line, under a counting one that has it', [[E1,
    '### Y0 return, 2026-09-03T10:00:00Z\nBaseline: R1\nRevision: 000aaa\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n',
    '### Y0 return, 2026-09-03T10:00:00Z\nBaseline: R1\nRevision: 000aaa\nSeat: reviewer-b\n']],
    (f) => { const t = f[E1], y0 = t.slice(t.indexOf('### Y0 return'), t.indexOf('### R2 ruling')); return !/Combined check result:/.test(y0) && /^Certification target: def456$/m.test(t) && /Combined check result: PASS/.test(t.slice(t.indexOf('### Y1 return'))) }, GOOD, [E1]),
  known('an Open epic whose counting return records a FAILED combined check', [[PROJECT_PATH, 'State: Done', 'State: Ruled'], [E1, 'State: Done', 'State: Open'],
    [E1, 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS,', 'Revision: def456\nSeat: reviewer-b\nCombined check result: FAIL,']],
    (f) => /^State: Open$/m.test(f[E1]) && /^State: Ruled$/m.test(f[PROJECT_PATH]) && /^Combined check result: FAIL, evidence: \S/m.test(f[E1]), GOOD, [PROJECT_PATH, E1],
    // The project file is GOOD's but for its State line, Ruled.
    (f) => /^State: Ruled$/m.test(f[PROJECT_PATH]) && f[PROJECT_PATH].replace(/^State: .*$/m, '') === GOOD[PROJECT_PATH].replace(/^State: .*$/m, '')),
  // Two more boundaries, each a SIBLING of one already pinned: the fixtures above varied one thing at
  // a time, so an implementation wrong in a neighbouring way passed them. Here a return stops counting
  // by REGRESSION alone, with its Baseline and Revision both still current, and a return that never
  // counted sits AFTER the one that does.
  known('a return obsolete by a later regression alone, with no Combined check result line', [
    [PROJECT_PATH, 'State: Done', 'State: Ruled'], [E1, 'State: Done', 'State: Open'],
    [E1, 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n', 'Revision: def456\nSeat: reviewer-b\n'],
    [E1, 'Revision: def456\nSeat: reviewer-b\n- D1: PASS, evidence: tests/export.test.mjs:12\n', 'Revision: def456\nSeat: reviewer-b\n- D1: PASS, evidence: tests/export.test.mjs:12\n\n### G9 regression, 2026-09-07T10:00:00Z\nItem: D1\nFound by: exit pass\n> seam broke\n']],
    (f) => { const t = f[E1], y1 = t.slice(t.indexOf('### Y1 return')); return /^State: Open$/m.test(t) && !/Combined check result:/.test(y1) && /^Baseline: R2$/m.test(y1) && /^Revision: def456$/m.test(y1) && /^Certification target: def456$/m.test(t) && t.indexOf('### G9 regression') > t.indexOf('### Y1 return') }, GOOD, [PROJECT_PATH, E1],
    // The project file is GOOD's but for its State line, Ruled.
    (f) => /^State: Ruled$/m.test(f[PROJECT_PATH]) && f[PROJECT_PATH].replace(/^State: .*$/m, '') === GOOD[PROJECT_PATH].replace(/^State: .*$/m, '')),
  // The FOURTH condition of `counts`, its `!target || target === 'none'` guard, isolated: an epic with
  // no `Certification target:` header at all and a return with no `Revision:` field. Without the guard
  // those two undefineds compare equal, the return counts, and its missing combined line is reported —
  // a finding nothing can clear, which is what the guard exists to prevent. Every other condition here
  // is satisfied, so the guard is the only thing holding it.
  known('a return whose epic has no certification target, with no Combined check result line', [[
    'docs/epics/E2.md', 'State: Superseded\nCertification target: none\n', 'State: Superseded\n'],
    ['docs/epics/E2.md', '> replaced by v2\n', '> replaced by v2\n\n### R2 ruling, 2026-09-02T10:00:00Z\nKind: baseline\nItems: D2\nBy: owner\n> approved: the combined check is none.\n\n### Z9 return, 2026-09-03T10:00:00Z\nBaseline: R2\nSeat: reviewer-g\n- D2: PASS, evidence: tests/import.test.mjs:1\n']],
    (f) => { const t = f['docs/epics/E2.md'], z9 = t.slice(t.indexOf('### Z9 return')); return !/^Certification target:/m.test(t) && /^Baseline: R2$/m.test(z9) && !/^Revision:/m.test(z9) && !/Combined check result:/.test(z9) && /### R2 ruling[^\n]*\nKind: baseline/.test(t) }, GOOD, ['docs/epics/E2.md']),
  // All four of `counts`'s conditions have a fixture isolating them, so no implementation dropping any
  // one of them passes this suite, and `T-counts` below catches a narrowing of any
  // other shape. This one: the Revision is the current target and no
  // regression follows, and only the stale Baseline takes the return out of the rule's reach.
  known('a return obsolete by baseline alone, with no Combined check result line', [[E1,
    'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n',
    'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n\n### Y4 return, 2026-09-09T12:00:00Z\nBaseline: R1\nRevision: def456\nSeat: reviewer-f\n- D1: PASS, evidence: tests/export.test.mjs:12\n']],
    (f) => { const t = f[E1], y4 = t.slice(t.indexOf('### Y4 return')); const later = t.slice(t.indexOf('### R1 ruling'))
      // R1 is NOT the current baseline, which is the whole property this fixture isolates: a later
      // done-means-change ruling stands after it, so `currentBaseline` is R2 and Y4's Baseline is stale.
      const stale = /### R2 ruling[^]*?Kind: done-means-change/.test(later) && later.indexOf('### R2 ruling') > later.indexOf('### R1 ruling')
      return /^State: Done$/m.test(t) && /^Certification target: def456$/m.test(t) && /^Baseline: R1$/m.test(y4) && /^Revision: def456$/m.test(y4) && stale && !/Combined check result:/.test(y4) && !/ regression,/.test(t) }, GOOD, [E1]),
  // The third way a return stops counting, isolated like the other two: its Baseline is still current
  // and no regression follows it, but a pass has opened on a NEWER revision. A skip condition missing
  // the revision test alone passes every other fixture here.
  known('a return obsolete by revision alone, with no Combined check result line', [
    [PROJECT_PATH, 'State: Done', 'State: Ruled'], [E1, 'State: Done', 'State: Open'],
    [E1, 'Certification target: def456', 'Certification target: 999zzz'],
    [E1, 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n', 'Revision: def456\nSeat: reviewer-b\n']],
    (f) => { const t = f[E1], y1 = t.slice(t.indexOf('### Y1 return')); return /^State: Open$/m.test(t) && /^Certification target: 999zzz$/m.test(t) && /^Baseline: R2$/m.test(y1) && /^Revision: def456$/m.test(y1) && !/Combined check result:/.test(y1) && !/ regression,/.test(t) }, GOOD, [PROJECT_PATH, E1],
    // The project file is GOOD's but for its State line, Ruled.
    (f) => /^State: Ruled$/m.test(f[PROJECT_PATH]) && f[PROJECT_PATH].replace(/^State: .*$/m, '') === GOOD[PROJECT_PATH].replace(/^State: .*$/m, '')),
  known('a later return that does not count, carrying a FAILED combined check, under a Done epic', [[E1,
    'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n',
    'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n\n### Y3 return, 2026-09-09T10:00:00Z\nBaseline: R1\nRevision: 000aaa\nSeat: reviewer-e\nCombined check result: FAIL, evidence: tests/seam.test.mjs:3\n- D1: PASS, evidence: tests/export.test.mjs:12\n']],
    (f) => { const t = f[E1]; return /^State: Done$/m.test(t) && t.indexOf('### Y3 return') > t.indexOf('### Y1 return') && /^Combined check result: FAIL/m.test(t) && /^Certification target: def456$/m.test(t) && /### Y3 return[\s\S]*?^Revision: 000aaa$/m.test(t) }, GOOD, [E1]),
  known('ordering clauses with and without a record path, and two phases after one predecessor', [
    [E1, '- Coverage: p1: satisfy, p2: preserve', '- Coverage: p1: satisfy, p2: preserve, p3: preserve'],
    [E1, '- phase p1: docs/records/p1.md\n- phase p2\n', '- phase p1: docs/records/p1.md\n- phase p2: docs/records/p2.md after p1 merged\n- phase p3: after p1 merged\n']],
    (f) => /^- phase p2: \S+ after p1 merged$/m.test(f[E1]) && /^- phase p3: after p1 merged$/m.test(f[E1]), GOOD, [E1]),
  known('a note ruling whose Items name a live item', [[E1,
    'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n',
    'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n\n### R5 ruling, 2026-09-06T13:00:00Z\nKind: note\nItems: D1\nBy: owner\n> the slow-path finding on D1 is closed\n']],
    (f) => /Kind: note\nItems: D1\n/.test(f[E1]) && /^### D1$/m.test(f[E1]), GOOD, [E1],
    // The done-means-change ruling R2 is still answered by its impact ruling.
    (f) => /^Kind: impact\nItems: D1$/m.test(f[E1])),
  known('a note ruling written after the counting return of a Done epic', [[E1,
    'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n',
    'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n\n### R4 ruling, 2026-09-06T12:00:00Z\nKind: note\nBy: owner\n> shipped at the alarm with the slow-path defect open\n']],
    (f) => /Kind: note\n/.test(f[E1]) && f[E1].indexOf('Kind: note') > f[E1].indexOf('### Y1 return') && /^State: Done$/m.test(f[E1]), GOOD, [E1]),
]

// ---------------------------------------------------------------- check on the known-good projects (clause 2)

test('T-check good: check on the known-good project (Done, a Done epic, a Superseded epic with a Done successor, a project-level item) returns no finding', () => {
  const found = run(GOOD)
  printed(found)
  assert.deepStrictEqual(found, [])
})

test('T-check good: check on the Done worked example (end-state item ES1, Done means item D1) returns no finding', () => {
  const found = run(EXAMPLE)
  printed(found)
  assert.deepStrictEqual(found, [])
})

/** A known-good row's proof on the files given: the byte frame against its base with its declared edits, then its shape. */
const knownProof = ([, , shape, base, named, more, edits], files) => {
  frame(files, declared(base, { edits }))
  restIsBase(files, base, named)
  assert.ok(shape(files))
  if (more) assert.ok(more(files), 'the fixture lacks the rest of that shape')
}
test('known good: the fixtures of the removed-item, reopened-chain-end and GFM-rows rows are the REMOVED, REOPENED_RULED and GFM_ROWS tables, byte for byte', () => {
  for (const [edits, table] of [[REMOVED_EDITS, REMOVED], [REOPENED_EDITS, REOPENED_RULED], [GFM_EDITS, GFM_ROWS]]) {
    const row = KNOWN_GOOD.find((r) => r[6] === edits)
    assert.ok(row, 'no known-good row is built from those edits')
    assert.deepStrictEqual(row[1], table)
  }
})
for (const row of rows(KNOWN_GOOD)) {
  const [name, files] = row
  test(`known good: ${name} [3: the fixture has that shape, and each of its files is its base's with its declared edits applied, byte for byte]`, () => {
    knownProof(row, files)
  })
  test(`known good: ${name} [2: check returns no finding]`, () => {
    const found = run(files)
    printed(found)
    assert.deepStrictEqual(found, [])
  })
}

// ---------------------------------------------------------------- T-check, clauses 1 and 3 per rule
// Each case: the edits, the rule and a message fragment only that branch prints, the path the
// finding must name, and a proof on the fixture TEXT (clause 3) that uses no checker code.
const P = 'docs/PROJECT.md'
/** A fixture file's text; a file the fixture lacks or cannot read throws, so a proof never passes on its absence. */
const txt = (files, f) => { const t = files[f]; if (typeof t !== 'string') throw new Error(`the fixture has no readable ${f}`); return t }
/** The project's ## End state section, from its heading to the next ## heading; empty where it has none. */
const endState = (t) => { const i = t.indexOf('\n## End state\n'); if (i < 0) return ''; const j = t.indexOf('\n## ', i + 1); return t.slice(i, j < 0 ? undefined : j) }
/** The text of one entry, from its heading to the next ### heading. */
const entryOf = (t, heading) => { const i = t.indexOf(heading); if (i < 0) return ''; const j = t.indexOf('\n### ', i + heading.length); return t.slice(i, j < 0 ? undefined : j) }
const LONG = 'R2' + 'a'.repeat(25)
/** The project's roster has the row `| id | <title> | file |` and that record is headed Epic id, so check reads the file as id's. */
const rostered = (f, id, file) => new RegExp(`^\\| ${id} \\| [^|\\n]+ \\| ${file.replace(/\./g, '\\.')} \\|$`, 'm').test(txt(f, P)) && txt(f, file).startsWith(`# Epic ${id}:`)
/** GOOD with one more ruling, R3, after the project return. */
const addRuling = (body) => [[P, '- ES3: PASS, evidence: docs/PROJECT.md:78\n', `- ES3: PASS, evidence: docs/PROJECT.md:78\n\n### R3 ruling, 2026-09-11T10:00:00Z\n${body}By: owner\n> ruled\n`]]
const CASES = [
  { name: 'state — a project State outside Proposed, Ruled, Done', rule: 'state', frag: 'project State', at: P,
    edits: [[P, 'State: Done\nCurrent', 'State: Archived\nCurrent']],
    defect: (f) => /^State: Archived$/m.test(txt(f, P)) && !['Proposed', 'Ruled', 'Done'].includes('Archived') },
  { name: 'state — an epic State outside the six', rule: 'state', frag: 'epic State', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', 'State: Done', 'State: Unverified']],
    defect: (f) => /^State: Unverified$/m.test(txt(f, 'docs/epics/E3.md')) },
  { name: 'evidence — an epic Done with no baseline ruling', rule: 'evidence', frag: 'no baseline ruling', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', 'Kind: baseline', 'Kind: note']],
    was: (f) => !/^Kind: baseline$/m.test(txt(f, 'docs/epics/E3.md')),
    defect: (f) => /^State: Done$/m.test(txt(f, 'docs/epics/E3.md')) && !/^Kind: baseline$/m.test(txt(f, 'docs/epics/E3.md')) },
  { name: 'evidence — an epic Open or Done with no phase member', rule: 'evidence', frag: 'no phase member', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', '- phase p3: docs/records/p3.md', '- issue #40']],
    was: (f) => !/^- phase /m.test(txt(f, 'docs/epics/E3.md')),
    defect: (f) => /^State: (Open|Done)$/m.test(txt(f, 'docs/epics/E3.md')) && /^## Members$/m.test(txt(f, 'docs/epics/E3.md')) && !/^- phase /m.test(txt(f, 'docs/epics/E3.md')) },
  { name: 'evidence — an epic Done with Combined check none (W1)', rule: 'evidence', frag: 'Combined check none', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', 'Combined check: node tests/import-all.mjs ; pass when it exits 0', 'Combined check: none']],
    was: (f) => /^Combined check: none$/m.test(txt(f, 'docs/epics/E3.md')),
    defect: (f) => /^State: Done$/m.test(txt(f, 'docs/epics/E3.md')) && /^Combined check: none$/m.test(txt(f, 'docs/epics/E3.md')) },
  { name: 'evidence — an epic Not started with Combined check absent (W1)', rule: 'evidence', frag: 'Combined check absent', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', 'State: Done', 'State: Not started'], ['docs/epics/E3.md', 'Combined check: node tests/import-all.mjs ; pass when it exits 0\n', '']],
    was: (f) => !/^Combined check:/m.test(txt(f, 'docs/epics/E3.md')),
    defect: (f) => /^State: Not started$/m.test(txt(f, 'docs/epics/E3.md')) && !/^Combined check:/m.test(txt(f, 'docs/epics/E3.md')) },
  { name: 'evidence — an epic Done whose only return is on a stale revision', rule: 'evidence', frag: 'counting return', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', 'Revision: 777bbb', 'Revision: 666ccc']],
    defect: (f) => /^Certification target: 777bbb$/m.test(txt(f, 'docs/epics/E3.md')) && /^Revision: 666ccc$/m.test(txt(f, 'docs/epics/E3.md')) },
  { name: 'evidence — an epic Done whose return is on a superseded baseline', rule: 'evidence', frag: 'counting return', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', 'Baseline: R2', 'Baseline: R1']],
    was: (f) => (txt(f, 'docs/epics/E1.md').match(/^Baseline: R1$/gm) || []).length === 2 && /Kind: done-means-change/.test(txt(f, 'docs/epics/E1.md')),
    defect: (f) => (txt(f, 'docs/epics/E1.md').match(/^Baseline: R1$/gm) || []).length === 2 && /Kind: done-means-change/.test(txt(f, 'docs/epics/E1.md')) && !/^Baseline: (?!R1$)/m.test(txt(f, 'docs/epics/E1.md')) && /^State: Done$/m.test(txt(f, 'docs/epics/E1.md')) },
  { name: 'evidence — a regression after the return voids it (Done to Open)', rule: 'evidence', frag: 'counting return', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', '- D3: PASS, evidence: tests/import.test.mjs:4\n', '- D3: PASS, evidence: tests/import.test.mjs:4\n\n### G1 regression, 2026-09-09T10:00:00Z\nItem: D3\nFound by: project pass\n> v2 sample rejected\n']],
    was: (f) => { const t = txt(f, 'docs/epics/E3.md'); return t.indexOf('### G1 regression') > t.indexOf('### Z1 return') && /^Item: D3$/m.test(t) },
    defect: (f) => { const t = txt(f, 'docs/epics/E3.md'); return t.indexOf('### G1 regression') > t.indexOf('### Z1 return') && /^Item: D3$/m.test(t) && /^State: Done$/m.test(t) } },
  { name: 'evidence — a PASS with an empty evidence reference counts as UNVERIFIED', rule: 'evidence', frag: 'counting return', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', '- D3: PASS, evidence: tests/import.test.mjs:4', '- D3: PASS, evidence:']],
    defect: (f) => /^- D3: PASS, evidence:$/m.test(txt(f, 'docs/epics/E3.md')) },
  { name: 'evidence — an epic Dropped without a drop ruling', rule: 'evidence', frag: 'no drop ruling', at: 'docs/epics/E2.md',
    edits: [['docs/epics/E2.md', 'State: Superseded', 'State: Dropped'], [P, 'satisfy E2; contribute E1', 'satisfy E3']],
    was: (f) => /^State: Dropped$/m.test(txt(f, 'docs/epics/E2.md')) && !/^Kind: drop$/m.test(txt(f, 'docs/epics/E2.md')),
    defect: (f) => /^State: Dropped$/m.test(txt(f, 'docs/epics/E2.md')) && !/^Kind: drop$/m.test(txt(f, 'docs/epics/E2.md')) && rostered(f, 'E2', 'docs/epics/E2.md') },
  { name: 'evidence — an epic Superseded whose Successor is not on the roster', rule: 'evidence', frag: 'Successor', at: 'docs/epics/E2.md',
    edits: [['docs/epics/E2.md', 'Successor: E3', 'Successor: E9'], [P, 'satisfy E2; contribute E1', 'satisfy E3']],
    was: (f) => /^Successor: E9$/m.test(txt(f, 'docs/epics/E2.md')) && !/^\| E9 \|/m.test(txt(f, P)),
    defect: (f) => /^Successor: E9$/m.test(txt(f, 'docs/epics/E2.md')) && !/^\| E9 \|/m.test(txt(f, P)) && rostered(f, 'E2', 'docs/epics/E2.md') },
  { name: 'evidence — a project with no end-state item', rule: 'evidence', frag: 'no end-state item', at: P,
    edits: [[P, '## End state\n', '## End state\n\n## Parked\n']],
    defect: (f) => { const t = txt(f, P); const s = t.slice(t.indexOf('## End state'), t.indexOf('## Parked')); return !/^### /m.test(s) } },
  { name: 'evidence — a project Ruled or Done with no baseline ruling', rule: 'evidence', frag: 'no baseline ruling', at: P,
    edits: [[P, 'Kind: baseline', 'Kind: note']],
    was: (f) => !/^Kind: baseline$/m.test(txt(f, P)),
    defect: (f) => /^State: (Ruled|Done)$/m.test(txt(f, P)) && !/^Kind: baseline$/m.test(txt(f, P)) },
  { name: 'evidence — a project Done while a roster epic is Open', rule: 'evidence', frag: 'not Done, Dropped or Superseded', at: P,
    edits: [['docs/epics/E1.md', 'State: Done', 'State: Open']],
    defect: (f) => /^State: Done$/m.test(txt(f, P)) && /^State: Open$/m.test(txt(f, 'docs/epics/E1.md')) },
  { name: 'evidence — a project Done without a PASS for every end-state item', rule: 'evidence', frag: 'counting project return', at: P,
    edits: [[P, '- ES3: PASS, evidence: docs/PROJECT.md:78', '- ES3: FAIL, evidence: docs/PROJECT.md:78']],
    was: (f) => /^- ES3: FAIL/m.test(txt(f, P)),
    defect: (f) => /^- ES3: FAIL/m.test(txt(f, P)) && /^State: Done$/m.test(txt(f, P)) && /^- ES3: FAIL/m.test(entryOf(txt(f, P), '### X1 return')) && !/^- ES3: PASS/m.test(entryOf(txt(f, P), '### X1 return')) && !/^### X2 /m.test(txt(f, P)) },
  { name: 'roster — a Record path that does not resolve', rule: 'roster', frag: 'does not resolve', at: P,
    edits: [[P, '| E1 | Export | docs/epics/E1.md |', '| E1 | Export | docs/epics/missing.md |']],
    defect: (f) => /docs\/epics\/missing\.md/.test(txt(f, P)) && !('docs/epics/missing.md' in f) },
  { name: 'roster — a record whose heading names a different ID', rule: 'roster', frag: 'headed', at: P,
    edits: [['docs/epics/E3.md', '# Epic E3: Import v2', '# Epic E4: Import v2']],
    defect: (f) => /^# Epic E4:/m.test(txt(f, 'docs/epics/E3.md')) && /\| E3 \| Import v2 \| docs\/epics\/E3\.md \|/.test(txt(f, P)) },
  { name: 'roster — a duplicate ID', rule: 'roster', frag: 'duplicate', at: P,
    edits: [[P, '| E3 | Import v2 | docs/epics/E3.md |', '| E3 | Import v2 | docs/epics/E3.md |\n| E1 | Export again | docs/epics/E1.md |']],
    defect: (f) => (txt(f, P).match(/^\| E1 \|/gm) || []).length === 2 },
  { name: 'coverage — an end-state item with no satisfy and no project-level', rule: 'coverage', frag: 'no satisfy epic and no project-level', at: P,
    edits: [[P, '- Coverage: satisfy E1\n', '- Coverage: contribute E1\n']],
    was: (f) => /^- Coverage: contribute E1$/m.test(txt(f, P)),
    defect: (f) => /^- Coverage: contribute E1$/m.test(txt(f, P)) && /^- Coverage: contribute E1$/m.test(endState(txt(f, P))) },
  { name: 'coverage — more than one satisfy epic (ER2)', rule: 'coverage', frag: 'more than one satisfy', at: P,
    edits: [[P, '- Coverage: satisfy E1\n', '- Coverage: satisfy E1; satisfy E3\n']],
    was: (f) => /^- Coverage: satisfy E1; satisfy E3$/m.test(txt(f, P)),
    defect: (f) => /^- Coverage: satisfy E1; satisfy E3$/m.test(txt(f, P)) && /^- Coverage: satisfy E1; satisfy E3$/m.test(endState(txt(f, P))) },
  { name: 'coverage — a satisfy epic not on the roster', rule: 'coverage', frag: 'not on the roster', at: P,
    edits: [[P, '- Coverage: satisfy E1\n', '- Coverage: satisfy E9\n']],
    was: (f) => /^- Coverage: satisfy E9$/m.test(txt(f, P)) && !/^\| E9 \|/m.test(txt(f, P)),
    defect: (f) => /^- Coverage: satisfy E9$/m.test(txt(f, P)) && !/^\| E9 \|/m.test(txt(f, P)) && /^- Coverage: satisfy E9$/m.test(endState(txt(f, P))) },
  { name: 'coverage — a satisfy epic that is Dropped', rule: 'coverage', frag: 'is Dropped', at: P,
    edits: [['docs/epics/E2.md', 'State: Superseded', 'State: Dropped'], ['docs/epics/E2.md', 'Kind: supersede', 'Kind: drop']],
    was: (f) => /^State: Dropped$/m.test(txt(f, 'docs/epics/E2.md')) && /satisfy E2/.test(txt(f, P)),
    defect: (f) => /^State: Dropped$/m.test(txt(f, 'docs/epics/E2.md')) && /satisfy E2/.test(txt(f, P)) && /^- Coverage: satisfy E2\b/m.test(endState(txt(f, P))) },
  { name: 'coverage — a Superseded satisfy epic whose successor is not Done (ER3)', rule: 'coverage', frag: 'successor chain does not end at a Done epic; the fix is a coverage ruling naming E3, the Open epic at the end of the chain, as this item\'s satisfy epic', at: P,
    edits: [['docs/epics/E3.md', 'State: Done', 'State: Open'], [P, 'State: Done\nCurrent', 'State: Ruled\nCurrent']],
    was: (f) => /^State: Superseded$/m.test(txt(f, 'docs/epics/E2.md')) && /^Successor: E3$/m.test(txt(f, 'docs/epics/E2.md')) && /^State: Open$/m.test(txt(f, 'docs/epics/E3.md')),
    defect: (f) => /^State: Superseded$/m.test(txt(f, 'docs/epics/E2.md')) && /^Successor: E3$/m.test(txt(f, 'docs/epics/E2.md')) && /^State: Open$/m.test(txt(f, 'docs/epics/E3.md')) && /^- Coverage: satisfy E2; contribute E1$/m.test(txt(f, P)) && /^- Coverage: satisfy E2; contribute E1$/m.test(endState(txt(f, P))) },
  { name: 'coverage — a Superseded chain that loops never reaches Done', rule: 'coverage', frag: 'it loops back to E2, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it', at: P,
    edits: [['docs/epics/E3.md', 'State: Done', 'State: Superseded'], ['docs/epics/E3.md', 'Kind: baseline', 'Kind: supersede\nSuccessor: E2'], [P, 'State: Done\nCurrent', 'State: Proposed\nCurrent']],
    was: (f) => /^Successor: E2$/m.test(txt(f, 'docs/epics/E3.md')) && /^Successor: E3$/m.test(txt(f, 'docs/epics/E2.md')),
    defect: (f) => /^Successor: E2$/m.test(txt(f, 'docs/epics/E3.md')) && /^Successor: E3$/m.test(txt(f, 'docs/epics/E2.md')) && /^State: Superseded$/m.test(txt(f, 'docs/epics/E2.md')) && /^State: Superseded$/m.test(txt(f, 'docs/epics/E3.md'))
      && /^- Coverage: satisfy E2; contribute E1$/m.test(endState(txt(f, P))) && rostered(f, 'E2', 'docs/epics/E2.md') && rostered(f, 'E3', 'docs/epics/E3.md') },
  { name: 'coverage — project-level naming no project-level ruling that lists the item', rule: 'coverage', frag: 'project-level ruling', at: P,
    edits: [[P, '- Coverage: project-level R2', '- Coverage: project-level R1']],
    was: (f) => /^- Coverage: project-level R1$/m.test(txt(f, P)) && /### R1 ruling[^\n]*\nKind: baseline/.test(txt(f, P)),
    defect: (f) => /^- Coverage: project-level R1$/m.test(txt(f, P)) && /### R1 ruling[^\n]*\nKind: baseline/.test(txt(f, P)) && /^- Coverage: project-level R1$/m.test(endState(txt(f, P))) },
  { name: 'coverage — an epic item with an empty Coverage', rule: 'coverage', frag: 'empty Coverage', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', '- Coverage: p1: satisfy, p2: preserve', '- Coverage:']],
    defect: (f) => /^- Coverage:$/m.test(txt(f, 'docs/epics/E1.md')) },
  { name: 'coverage — one phase given two obligations for one item (W2)', rule: 'coverage', frag: 'two obligations', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', '- Coverage: p1: satisfy, p2: preserve', '- Coverage: p1: satisfy, p1: preserve']],
    defect: (f) => (txt(f, 'docs/epics/E1.md').match(/p1: /g) || []).length >= 2 && /- Coverage: p1: satisfy, p1: preserve/.test(txt(f, 'docs/epics/E1.md')) },
  { name: 'item — an item missing one of the seven fields', rule: 'item', frag: 'missing Control', at: P,
    edits: [[P, '- Control: an empty corpus makes the check fail\n', '']],
    was: (f) => { const t = txt(f, P); const s = t.slice(t.indexOf('### ES1'), t.indexOf('### ES2')); return !/^- Control:/m.test(s) },
    defect: (f) => { const t = txt(f, P); const s = entryOf(t, '\n### ES1\n'); return !/^- Control:/m.test(t.slice(t.indexOf('### ES1'), t.indexOf('### ES2'))) && /^### ES1$/m.test(t) && /^### ES2$/m.test(t) && s.length > 0 && !/^- Control:/m.test(s) } },
  { name: 'item — a Type outside T1 to T4', rule: 'item', frag: 'Type', at: P,
    edits: [[P, '- Type: T4', '- Type: T5']],
    defect: (f) => /^- Type: T5$/m.test(txt(f, P)) },
  { name: 'impact — a done-means-change with no later impact ruling (W3, ER7)', rule: 'impact', frag: 'impact', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', 'Kind: impact', 'Kind: note']],
    defect: (f) => /Kind: done-means-change/.test(txt(f, 'docs/epics/E1.md')) && !/Kind: impact/.test(txt(f, 'docs/epics/E1.md')) },
  { name: 'issues — a Destination outside the three forms', rule: 'issues', frag: 'Destination', at: P,
    edits: [[P, '| #13 | out of scope |', '| #13 | wontfix |']],
    defect: (f) => /\| #13 \| wontfix \|/.test(txt(f, P)) },
  { name: 'issues — member naming an epic not on the roster', rule: 'issues', frag: 'not on the roster', at: P,
    edits: [[P, '| #12 | member E1 |', '| #12 | member E9 |']],
    defect: (f) => /\| #12 \| member E9 \|/.test(txt(f, P)) && !/^\| E9 \|/m.test(txt(f, P)) },
  { name: 'pointer — Current epic neither none nor a roster epic (ER5)', rule: 'pointer', frag: 'Current epic', at: P,
    edits: [[P, 'Current epic: E3', 'Current epic: E9']],
    defect: (f) => /^Current epic: E9$/m.test(txt(f, P)) && !/^\| E9 \|/m.test(txt(f, P)) },
  { name: 'id — a phase name outside the pattern', rule: 'id', frag: 'phase name', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', '- phase p2\n', '- phase p.2\n']],
    defect: (f) => /^- phase p\.2$/m.test(txt(f, 'docs/epics/E1.md')) && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test('p.2') },
  { name: 'id — an entry ID longer than 24 characters', rule: 'id', frag: 'entry ID', at: P,
    edits: [[P, '### R2 ruling', `### ${LONG} ruling`], [P, '- Coverage: project-level R2', `- Coverage: project-level ${LONG}`]],
    defect: (f) => new RegExp(`^### ${LONG} ruling`, 'm').test(txt(f, P)) && LONG.length > 24 },
  { name: 'id — a duplicate item ID within one file', rule: 'id', frag: 'duplicate item ID', at: P,
    edits: [[P, '### ES2\n', '### ES1\n']],
    defect: (f) => (txt(f, P).match(/^### ES1$/gm) || []).length === 2 },
  { name: 'id — a duplicate entry ID within one file', rule: 'id', frag: 'duplicate entry ID', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', '### Z1 return', '### R1 return']],
    defect: (f) => (txt(f, 'docs/epics/E3.md').match(/^### R1 /gm) || []).length === 2 },
  { name: 'evidence — an epic Done with no Done means item', rule: 'evidence', frag: 'no Done means item', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', '## Done means\n', '## Done means\n\n## Parked\n']],
    defect: (f) => { const t = txt(f, 'docs/epics/E3.md'); return /^State: Done$/m.test(t) && !/^### /m.test(t.slice(t.indexOf('## Done means'), t.indexOf('## Parked'))) } },
  { name: 'reference — a regression recorded against the end-state item ID in the satisfy epic record', rule: 'reference', frag: 'regression E1-G1 Item names "ES1"', at: 'docs/epics/E1.md', base: EXAMPLE,
    edits: [['docs/epics/E1.md', '- D1: PASS, evidence: x\n', '- D1: PASS, evidence: x\n\n### E1-G1 regression, 2026-09-13T12:00:00Z\nItem: ES1\nFound by: project pass\n> import failed\n']],
    defect: (f) => { const t = txt(f, 'docs/epics/E1.md'); return /^Item: ES1$/m.test(t) && !/^### ES1$/m.test(t) && t.indexOf('### E1-G1 regression') > t.indexOf('### E1-X1 return') } },
  { name: 'reference — a return result for an item its file does not define', rule: 'reference', frag: 'return Z1 result names "D9"', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', '- D3: PASS, evidence: tests/import.test.mjs:4', '- D3: PASS, evidence: tests/import.test.mjs:4\n- D9: FAIL, evidence: x']],
    defect: (f) => /^- D9: FAIL/m.test(txt(f, 'docs/epics/E3.md')) && !/^### D9$/m.test(txt(f, 'docs/epics/E3.md')) },
  { name: 'reference — a ruling Items naming an item its file does not define', rule: 'reference', frag: 'impact ruling R3 Items names "D7"', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', 'Kind: impact\nItems: D1', 'Kind: impact\nItems: D1, D7']],
    defect: (f) => /^Items: D1, D7$/m.test(txt(f, 'docs/epics/E1.md')) && !/^### D7$/m.test(txt(f, 'docs/epics/E1.md')) },
  { name: 'reference — a done-means-change ruling with no Items', rule: 'reference', frag: 'has no Items', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', 'Kind: done-means-change\nItems: D1\n', 'Kind: done-means-change\nItems:\n']],
    defect: (f) => /Kind: done-means-change\nItems:\n/.test(txt(f, 'docs/epics/E1.md')) },
  // The epic exit pass runs the epic's combined check and the return carries the result (owner ruling,
  // 2026-09-14). Three branches: the line absent, the line unreadable, and a Done epic decided by a
  // return that did not pass it.
  { name: 'entry — an epic return with no Combined check result line', rule: 'entry', frag: 'return Y1 has no Combined check result line', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n', 'Revision: def456\nSeat: reviewer-b\n']],
    was: (f) => { const t = txt(f, 'docs/epics/E1.md'), y1 = t.slice(t.indexOf('### Y1 return')); return y1.length > 0 && !/^Combined check result:/m.test(y1) && /^- D1: PASS/m.test(y1) },
    defect: (f) => { const t = txt(f, 'docs/epics/E1.md'), y1 = entryOf(t, '### Y1 return'), toEnd = t.slice(t.indexOf('### Y1 return')); return toEnd.length > 0 && !/^Combined check result:/m.test(toEnd) && /^- D1: PASS/m.test(toEnd) && y1.length > 0 && !/^Combined check result:/m.test(y1) && /^- D1: PASS/m.test(y1) && /^Certification target: def456$/m.test(t) && /^Revision: def456$/m.test(y1) && /^Baseline: R2$/m.test(y1) && !/ regression,/.test(t) } },
  { name: 'entry — an epic return whose Combined check result is outside PASS, FAIL, UNVERIFIED', rule: 'entry', frag: 'Combined check result is "PASSED"', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS,', 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASSED,']],
    defect: (f) => /^Combined check result: PASSED, evidence: \S/m.test(txt(f, 'docs/epics/E1.md')) },
  { name: 'evidence — a Done epic whose counting return did not pass the combined check', rule: 'evidence', frag: 'has Combined check result FAIL, not PASS', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS,', 'Revision: def456\nSeat: reviewer-b\nCombined check result: FAIL,']],
    was: (f) => { const t = txt(f, 'docs/epics/E1.md'); return /^State: Done$/m.test(t) && /^Certification target: def456$/m.test(t) && /^Combined check result: FAIL, evidence: \S/m.test(t) && /^- D1: PASS/m.test(t) },
    defect: (f) => { const t = txt(f, 'docs/epics/E1.md'), y1 = entryOf(t, '### Y1 return'); return /^State: Done$/m.test(t) && /^Certification target: def456$/m.test(t) && /^Combined check result: FAIL, evidence: \S/m.test(t) && /^- D1: PASS/m.test(t) && /^Combined check result: FAIL, evidence: \S/m.test(y1) && /^- D1: PASS/m.test(y1) && /^Revision: def456$/m.test(y1) && /^Baseline: R2$/m.test(y1) && !/ regression,/.test(t) } },
  // A LIVE pass, on an epic that is not Done: the missing-line and bad-result cases above both sat on
  // a Done epic, so a validator narrowed to Done epics passed every one of them.
  { name: 'entry — an OPEN epic\'s counting return with no Combined check result line', rule: 'entry', frag: 'return Y1 has no Combined check result line', at: 'docs/epics/E1.md',
    edits: [[P, 'State: Done', 'State: Ruled'], ['docs/epics/E1.md', 'State: Done', 'State: Open'],
      ['docs/epics/E1.md', 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n', 'Revision: def456\nSeat: reviewer-b\n']],
    was: (f) => { const t = txt(f, 'docs/epics/E1.md'), y1 = t.slice(t.indexOf('### Y1 return')); return /^State: Open$/m.test(t) && !/^Combined check result:/m.test(y1) && /^Certification target: def456$/m.test(t) && /^Revision: def456$/m.test(y1) },
    defect: (f) => { const t = txt(f, 'docs/epics/E1.md'), y1 = entryOf(t, '### Y1 return'), toEnd = t.slice(t.indexOf('### Y1 return')); return /^State: Open$/m.test(t) && !/^Combined check result:/m.test(toEnd) && /^Certification target: def456$/m.test(t) && /^Revision: def456$/m.test(toEnd) && y1.length > 0 && !/^Combined check result:/m.test(y1) && /^Certification target: def456$/m.test(t) && /^Revision: def456$/m.test(y1) && /^Baseline: R2$/m.test(y1) && !/ regression,/.test(t) && rostered(f, 'E1', 'docs/epics/E1.md') } },
  { name: 'reference — a note ruling whose Items name an item its file does not define', rule: 'reference', frag: 'note ruling R5 Items names "D9"', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', '### R3 ruling, 2026-09-04T11:00:00Z', '### R5 ruling, 2026-09-04T10:30:00Z\nKind: note\nItems: D9\nBy: owner\n> a finding ruled closed\n\n### R3 ruling, 2026-09-04T11:00:00Z']],
    defect: (f) => /Kind: note\nItems: D9\n/.test(txt(f, 'docs/epics/E1.md')) && !/^### D9$/m.test(txt(f, 'docs/epics/E1.md')) },
  // Two returns that both count, the later one failing the combined check. Without this the fixture
  // had a single counting return, where "the latest counting return decides" and "any counting return
  // decides" are the same sentence and a swap between them is invisible.
  { name: 'evidence — a later counting return whose combined check FAILED decides, though an earlier counting one passed it', rule: 'evidence', frag: 'counting return Y2 has Combined check result FAIL, not PASS', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n', 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n\n### Y2 return, 2026-09-05T11:00:00Z\nBaseline: R2\nRevision: def456\nSeat: reviewer-d\nCombined check result: FAIL, evidence: tests/seam.test.mjs:3\n- D1: PASS, evidence: tests/export.test.mjs:12\n']],
    defect: (f) => { const t = txt(f, 'docs/epics/E1.md'); return t.indexOf('### Y2 return') > t.indexOf('### Y1 return') && (t.match(/^Baseline: R2$/gm) || []).length === 2 && (t.match(/^Revision: def456$/gm) || []).length === 2 && /^Combined check result: FAIL, evidence: \S/m.test(t) && !/ regression,/.test(t) && /^State: Done$/m.test(t) } },
  { name: 'evidence — a Done epic whose combined check PASS carries no evidence reference', rule: 'evidence', frag: 'has Combined check result UNVERIFIED, not PASS', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n', 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence:\n']],
    defect: (f) => { const t = txt(f, 'docs/epics/E1.md'); return /^State: Done$/m.test(t) && /^Combined check result: PASS, evidence:$/m.test(t) && !/^Combined check result: PASS, evidence: \S/m.test(t.slice(t.indexOf('### Y1 return'))) } },
  { name: 'reference — a return Baseline naming a ruling that is not a baseline or done-means-change', rule: 'reference', frag: 'Baseline R3', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', 'Baseline: R1', 'Baseline: R3']],
    defect: (f) => /^Baseline: R3$/m.test(txt(f, 'docs/epics/E1.md')) && /### R3 ruling[^\n]*\nKind: impact/.test(txt(f, 'docs/epics/E1.md')) },
  { name: 'evidence — a later counting project return with a FAIL decides, though an earlier one passed every item', rule: 'evidence', frag: 'counting project return', at: P,
    edits: [[P, '- ES3: PASS, evidence: docs/PROJECT.md:78\n', '- ES3: PASS, evidence: docs/PROJECT.md:78\n\n### X2 return, 2026-09-11T10:00:00Z\nBaseline: R1\nRevision: abc123\nSeat: reviewer-z\n- ES1: FAIL, evidence: tests/export.test.mjs:12\n- ES2: PASS, evidence: tests/import.test.mjs:4\n- ES3: PASS, evidence: docs/PROJECT.md:78\n']],
    defect: (f) => { const t = txt(f, P); return t.indexOf('### X2 return') > t.indexOf('### X1 return') && (t.match(/^Baseline: R1$/gm) || []).length === 2 && (t.match(/^Revision: abc123$/gm) || []).length === 2 && /^Certification target: abc123$/m.test(t) && /^- ES1: FAIL/m.test(t) && !/ regression,/.test(t) && !/Kind: done-means-change/.test(t) } },
  { name: 'item — an epic Coverage obligation outside satisfy, contribute, preserve (W2)', rule: 'item', frag: 'Coverage part "p2: none"', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', '- Coverage: p1: satisfy, p2: preserve', '- Coverage: p1: satisfy, p2: none']],
    defect: (f) => /^- Coverage: p1: satisfy, p2: none$/m.test(txt(f, 'docs/epics/E1.md')) && !['satisfy', 'contribute', 'preserve'].includes('none') },
  { name: 'coverage — a project Coverage part whose keyword is outside the four', rule: 'coverage', frag: 'Coverage part "contibute E1"', at: P,
    edits: [[P, '- Coverage: satisfy E2; contribute E1', '- Coverage: satisfy E2; contibute E1']],
    was: (f) => /^- Coverage: satisfy E2; contibute E1$/m.test(txt(f, P)),
    defect: (f) => /^- Coverage: satisfy E2; contibute E1$/m.test(txt(f, P)) && /^- Coverage: satisfy E2; contibute E1$/m.test(endState(txt(f, P))) },
  { name: 'entry — a ruling Kind outside the eleven', rule: 'entry', frag: 'Kind "impacts"', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', 'Kind: impact', 'Kind: impacts']],
    defect: (f) => /^Kind: impacts$/m.test(txt(f, 'docs/epics/E1.md')) && !['baseline', 'done-means-change', 'impact', 'drop', 'supersede', 'project-level', 'coverage', 'destination', 'cutover', 'scope', 'note'].includes('impacts') },
  { name: 'entry — a return result outside PASS, FAIL, UNVERIFIED', rule: 'entry', frag: 'is "PASSED"', at: 'docs/epics/E3.md',
    edits: [['docs/epics/E3.md', '- D3: PASS, evidence: tests/import.test.mjs:4', '- D3: PASSED, evidence: tests/import.test.mjs:4']],
    defect: (f) => /^- D3: PASSED, /m.test(txt(f, 'docs/epics/E3.md')) },
  { name: 'entry — a heading in Rulings and returns that is not <entry ID> ruling|return|regression, <time>', rule: 'entry', frag: 'heading of R3', at: 'docs/epics/E1.md',
    edits: [['docs/epics/E1.md', '### R3 ruling, 2026-09-04T11:00:00Z', '### R3 rulling, 2026-09-04T11:00:00Z']],
    defect: (f) => /^### R3 rulling, /m.test(txt(f, 'docs/epics/E1.md')) },
  { name: 'roster — a record that exists and cannot be read', rule: 'roster', frag: 'could not be read', at: P, edits: [], nullify: ['docs/epics/E3.md'],
    defect: (f) => Object.hasOwn(f, 'docs/epics/E3.md') && f['docs/epics/E3.md'] === null && /\| E3 \| Import v2 \| docs\/epics\/E3\.md \|/.test(f[P]) },
  // Repairs of 2026-09-13, third round.
  { name: 'reference — a regression Item naming the end-state ID, in an epic record whose done-means-change ruling names other items', rule: 'reference', frag: 'regression G2 Item names "ES1"', at: E1,
    edits: [[E1, 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n', 'Revision: def456\nSeat: reviewer-b\nCombined check result: PASS, evidence: tests/export.test.mjs:12\n- D1: PASS, evidence: tests/export.test.mjs:12\n\n### G2 regression, 2026-09-06T10:00:00Z\nItem: ES1\nFound by: project pass\n> export empty\n']],
    defect: (f) => { const t = txt(f, E1); return /^Item: ES1$/m.test(t) && !/^### ES1$/m.test(t) && /Kind: done-means-change\nItems: D1\n/.test(t) && !/^Items: .*\bES1\b/m.test(t) } },
  { name: 'coverage — a Superseded satisfy epic\'s chain end reopened by a regression before the owner ruled it the satisfy epic', rule: 'coverage', frag: 'the fix is a coverage ruling naming E3', at: P, edits: failedPass,
    was: (f) => /^- Coverage: satisfy E2; contribute E1$/m.test(txt(f, P)) && /^Successor: E3$/m.test(txt(f, 'docs/epics/E2.md')) && /^State: Open$/m.test(txt(f, E3)) && /^Item: D3$/m.test(txt(f, E3)),
    defect: (f) => /^- Coverage: satisfy E2; contribute E1$/m.test(txt(f, P)) && /^Successor: E3$/m.test(txt(f, 'docs/epics/E2.md')) && /^State: Open$/m.test(txt(f, E3)) && /^Item: D3$/m.test(txt(f, E3)) && /^State: Superseded$/m.test(txt(f, 'docs/epics/E2.md')) && /^- Coverage: satisfy E2; contribute E1$/m.test(endState(txt(f, P))) },
  { name: 'evidence — a roster row with no closing pipe is read (a Done project with an Open epic)', rule: 'evidence', frag: 'epic E1 is Open', at: P,
    edits: [[P, '| E1 | Export | docs/epics/E1.md |', '| E1 | Export | docs/epics/E1.md'], [E1, 'State: Done', 'State: Open']],
    defect: (f) => /^\| E1 \| Export \| docs\/epics\/E1\.md$/m.test(txt(f, P)) && /^State: Done$/m.test(txt(f, P)) && /^State: Open$/m.test(txt(f, E1)) },
  { name: 'evidence — an indented roster row is read (a Done project with an Open epic)', rule: 'evidence', frag: 'epic E1 is Open', at: P,
    edits: [[P, '| E1 | Export | docs/epics/E1.md |', '  | E1 | Export | docs/epics/E1.md |'], [E1, 'State: Done', 'State: Open']],
    defect: (f) => /^ {2}\| E1 \| Export \| docs\/epics\/E1\.md \|$/m.test(txt(f, P)) && /^State: Done$/m.test(txt(f, P)) && /^State: Open$/m.test(txt(f, E1)) },
  { name: 'issues — an issue row with no closing pipe is read', rule: 'issues', frag: 'issue #13 has Destination "wontfix"', at: P,
    edits: [[P, '| #13 | out of scope |', '| #13 | wontfix']],
    defect: (f) => /^\| #13 \| wontfix$/m.test(txt(f, P)) },
  { name: 'roster — a line in ## Epics that is not a table row', rule: 'roster', frag: '## Epics line "E4 Export docs/epics/E4.md"', at: P,
    edits: [[P, '| E3 | Import v2 | docs/epics/E3.md |\n', '| E3 | Import v2 | docs/epics/E3.md |\nE4 Export docs/epics/E4.md\n']],
    defect: (f) => /^E4 Export docs\/epics\/E4\.md$/m.test(txt(f, P)) && !/^E4 .*\|/m.test(txt(f, P)) },
  { name: 'issues — a line in ## Open issues that is not a table row', rule: 'issues', frag: '## Open issues line "    | #15 | wontfix |"', at: P,
    edits: [[P, '| #14 | post-done backlog |\n', '| #14 | post-done backlog |\n    | #15 | wontfix |\n']],
    defect: (f) => /^ {4}\| #15 \| wontfix \|$/m.test(txt(f, P)) },
  { name: 'item — an indented field line in ## End state', rule: 'item', frag: '## End state line "  - Coverage: satisfy E9"', at: P,
    edits: [[P, '- Coverage: satisfy E1\n', '- Coverage: satisfy E1\n  - Coverage: satisfy E9\n']],
    defect: (f) => /^ {2}- Coverage: satisfy E9$/m.test(txt(f, P)) },
  { name: 'item — a field outside the six in ## End state', rule: 'item', frag: '## End state line "- Note: x"', at: P,
    edits: [[P, '- Coverage: satisfy E1\n', '- Coverage: satisfy E1\n- Note: x\n']],
    defect: (f) => /^- Note: x$/m.test(txt(f, P)) && !['Outcome', 'Type', 'Check', 'Control', 'Evidence', 'Coverage'].includes('Note') },
  { name: 'members — a line in ## Members that is not a phase or an issue', rule: 'members', frag: '## Members line "-phase p9"', at: E1,
    edits: [[E1, '- phase p2\n', '- phase p2\n-phase p9\n']],
    defect: (f) => /^-phase p9$/m.test(txt(f, E1)) },
  { name: 'members — an ordering clause naming a phase that is not a member of the epic', rule: 'members', frag: 'phase p2 of epic E1 is ordered after zzz, which is not a - phase member', at: E1,
    edits: [[E1, '- phase p2\n', '- phase p2: after zzz merged\n']],
    defect: (f) => /^- phase p2: after zzz merged$/m.test(txt(f, E1)) && !/^- phase zzz/m.test(txt(f, E1)) },
  { name: 'members — a phase ordered after itself', rule: 'members', frag: 'phase p2 of epic E1 is ordered after itself, which closes a cycle', at: E1,
    edits: [[E1, '- phase p2\n', '- phase p2: after p2 merged\n']],
    defect: (f) => /^- phase p2: after p2 merged$/m.test(txt(f, E1)) },
  { name: 'members — a two-phase ordering cycle', rule: 'members', frag: 'phase p2 of epic E1 is ordered after p1, which closes a cycle', at: E1,
    edits: [[E1, '- phase p1: docs/records/p1.md\n- phase p2\n', '- phase p1: docs/records/p1.md after p2 merged\n- phase p2: after p1 merged\n']],
    defect: (f) => /^- phase p1: \S+ after p2 merged$/m.test(txt(f, E1)) && /^- phase p2: after p1 merged$/m.test(txt(f, E1)) },
  { name: 'members — a three-phase ordering cycle', rule: 'members', frag: 'phase p3 of epic E1 is ordered after p1, which closes a cycle', at: E1,
    edits: [[E1, '- phase p1: docs/records/p1.md\n- phase p2\n', '- phase p1: docs/records/p1.md after p2 merged\n- phase p2: after p3 merged\n- phase p3: after p1 merged\n']],
    defect: (f) => /^- phase p1: \S+ after p2 merged$/m.test(txt(f, E1)) && /^- phase p2: after p3 merged$/m.test(txt(f, E1)) && /^- phase p3: after p1 merged$/m.test(txt(f, E1)) },
  { name: 'members — an ordering clause with no merged', rule: 'members', frag: '## Members line "- phase p2: after p1"', at: E1,
    edits: [[E1, '- phase p2\n', '- phase p2: after p1\n']],
    defect: (f) => /^- phase p2: after p1$/m.test(txt(f, E1)) },
  { name: 'members — two ordering clauses on one line', rule: 'members', frag: '## Members line "- phase p2: after p1 merged after p3 merged"', at: E1,
    edits: [[E1, '- phase p2\n', '- phase p2: after p1 merged after p3 merged\n']],
    defect: (f) => /^- phase p2: after p1 merged after p3 merged$/m.test(txt(f, E1)) },
  ...['After p1 merged', 'afer p1 merged', 'after: p1 merged', 'x.md,after p1 merged', 'after', 'After', 'AFTER after p1 merged'].map((clause) => (
    { name: `members — a misspelt ordering clause, ${clause}`, rule: 'members', frag: `## Members line "- phase p2: ${clause}"`, at: E1,
      edits: [[E1, '- phase p2\n', `- phase p2: ${clause}\n`]], defect: (f) => txt(f, E1).split('\n').includes(`- phase p2: ${clause}`) })),
  { name: 'id — an ordering clause with no colon is not an ordering clause', rule: 'id', frag: 'phase name', at: E1,
    edits: [[E1, '- phase p2\n', '- phase p2 after p1 merged\n']],
    defect: (f) => /^- phase p2 after p1 merged$/m.test(txt(f, E1)) },
  { name: 'entry — an indented result line in a return', rule: 'entry', frag: '## Rulings and returns line "  - D3: FAIL, evidence: x"', at: E3,
    edits: [[E3, '- D3: PASS, evidence: tests/import.test.mjs:4\n', '- D3: PASS, evidence: tests/import.test.mjs:4\n  - D3: FAIL, evidence: x\n']],
    defect: (f) => /^ {2}- D3: FAIL, evidence: x$/m.test(txt(f, E3)) },
  { name: 'entry — two results for one item in one return', rule: 'entry', frag: 'return X1 gives ES3 more than one result', at: P,
    edits: [[P, '- ES3: PASS, evidence: docs/PROJECT.md:78\n', '- ES3: PASS, evidence: docs/PROJECT.md:78\n- ES3: FAIL, evidence: fail:1\n']],
    was: (f) => (txt(f, P).slice(txt(f, P).indexOf('### X1 return')).match(/^- ES3: /gm) || []).length === 2,
    defect: (f) => (txt(f, P).slice(txt(f, P).indexOf('### X1 return')).match(/^- ES3: /gm) || []).length === 2 && (entryOf(txt(f, P), '### X1 return').match(/^- ES3: /gm) || []).length === 2 },
  { name: 'coverage — a Coverage giving both a satisfy epic and a project-level ruling', rule: 'coverage', frag: 'project-level stands alone', at: P,
    edits: [[P, '- Coverage: project-level R2', '- Coverage: satisfy E3; project-level R2']],
    was: (f) => /^- Coverage: satisfy E3; project-level R2$/m.test(txt(f, P)),
    defect: (f) => /^- Coverage: satisfy E3; project-level R2$/m.test(txt(f, P)) && /^- Coverage: satisfy E3; project-level R2$/m.test(endState(txt(f, P))) },
  { name: 'coverage — a contribute epic not on the roster', rule: 'coverage', frag: 'contribute or preserve epic E99 is not on the roster', at: P,
    edits: [[P, '- Coverage: satisfy E2; contribute E1', '- Coverage: satisfy E2; contribute E99']],
    was: (f) => /^- Coverage: satisfy E2; contribute E99$/m.test(txt(f, P)) && !/^\| E99 \|/m.test(txt(f, P)),
    defect: (f) => /^- Coverage: satisfy E2; contribute E99$/m.test(txt(f, P)) && !/^\| E99 \|/m.test(txt(f, P)) && /^- Coverage: satisfy E2; contribute E99$/m.test(endState(txt(f, P))) },
  { name: 'entry — a heading with no time after the comma', rule: 'entry', frag: 'heading of Z1', at: E3,
    edits: [[E3, '### Z1 return, 2026-09-08T10:00:00Z', '### Z1 return,']],
    defect: (f) => /^### Z1 return,$/m.test(txt(f, E3)) },
  { name: 'reference — a return on the done-means-change baseline naming the ID that ruling retired', rule: 'reference', frag: 'return E1-X3 result names "D1"', at: E1, base: SPLIT,
    edits: [[E1, '- D1b: PASS, evidence: x\n', '- D1b: PASS, evidence: x\n\n### E1-X3 return, 2026-09-13T14:00:00Z\nBaseline: E1-R2\nRevision: abc123\nSeat: reviewer\nCombined check result: PASS, evidence: x\n- D1: FAIL, evidence: x\n']],
    defect: lateReturnShape('E1-R2') },
  { name: 'reference — an impact ruling with no Items', rule: 'reference', frag: 'impact ruling R3 has no Items', at: E1,
    edits: [[E1, 'Kind: impact\nItems: D1\n', 'Kind: impact\nItems:\n']],
    defect: (f) => /Kind: impact\nItems:\n/.test(txt(f, E1)) },
  // Repairs of 2026-09-13, sixth round (DP1, DP2, DP17): each adds one ruling or changes one line of GOOD.
  { name: 'reference — a destination ruling with no Issues', rule: 'reference', frag: 'destination ruling R3 has no Issues', at: P,
    edits: addRuling('Kind: destination\nTo: member E1\n'), was: (f) => /Kind: destination\nTo: member E1\nBy:/.test(txt(f, P)),
    defect: (f) => /Kind: destination\nTo: member E1\nBy:/.test(txt(f, P)) && /### R3 ruling[^\n]*\nKind: destination\nTo: member E1\nBy:/.test(txt(f, P)) },
  { name: 'reference — a destination ruling with no To', rule: 'reference', frag: 'destination ruling R3 has no To', at: P,
    edits: addRuling('Kind: destination\nIssues: #12\n'), was: (f) => /Kind: destination\nIssues: #12\nBy:/.test(txt(f, P)),
    defect: (f) => /Kind: destination\nIssues: #12\nBy:/.test(txt(f, P)) && /### R3 ruling[^\n]*\nKind: destination\nIssues: #12\nBy:/.test(txt(f, P)) },
  { name: 'reference — a cutover ruling with no Edit', rule: 'reference', frag: 'cutover ruling R3 has no Edit', at: P,
    edits: addRuling('Kind: cutover\n'), was: (f) => /Kind: cutover\nBy:/.test(txt(f, P)),
    defect: (f) => /Kind: cutover\nBy:/.test(txt(f, P)) && /### R3 ruling[^\n]*\nKind: cutover\nBy:/.test(txt(f, P)) },
  { name: 'reference — a scope ruling with no Entries', rule: 'reference', frag: 'scope ruling R3 has no Entries', at: P,
    edits: addRuling('Kind: scope\n'), was: (f) => /Kind: scope\nBy:/.test(txt(f, P)),
    defect: (f) => /Kind: scope\nBy:/.test(txt(f, P)) && /### R3 ruling[^\n]*\nKind: scope\nBy:/.test(txt(f, P)) },
  { name: 'issues — a destination ruling naming an issue that is not a row in Open issues', rule: 'issues', frag: 'destination ruling R3 names #99, which is not a row', at: P,
    edits: addRuling('Kind: destination\nIssues: #99\nTo: out of scope\n'), defect: (f) => /^Issues: #99$/m.test(txt(f, P)) && !/^\| #99 \|/m.test(txt(f, P)) },
  { name: 'issues — a destination ruling whose To is not the Destination its row carries', rule: 'issues', frag: 'destination ruling R3 gives #13 To "member E1"', at: P,
    edits: addRuling('Kind: destination\nIssues: #13\nTo: member E1\n'), defect: (f) => /^Issues: #13\nTo: member E1$/m.test(txt(f, P)) && /^\| #13 \| out of scope \|$/m.test(txt(f, P)) },
  { name: 'coverage — a Done epic whose Coverage names a phase that is not a phase member (DP2)', rule: 'coverage', frag: 'Done means item D1 Coverage names phase p2, which is not a - phase member of Done epic E1', at: E1,
    edits: [[E1, '- phase p2\n', '']], defect: (f) => /^- Coverage: p1: satisfy, p2: preserve$/m.test(txt(f, E1)) && !/^- phase p2/m.test(txt(f, E1)) && /^State: Done$/m.test(txt(f, E1)) },
  { name: 'coverage — a Done epic with a phase member no Coverage names (DP2)', rule: 'coverage', frag: 'phase member p4 of Done epic E3 is named in no', at: E3,
    edits: [[E3, '- phase p3: docs/records/p3.md\n', '- phase p3: docs/records/p3.md\n- phase p4\n']], defect: (f) => /^- phase p4$/m.test(txt(f, E3)) && !/p4: /.test(txt(f, E3)) && /^State: Done$/m.test(txt(f, E3)) },
  { name: 'evidence — a Done epic whose Combined check has no pass rule (DP17)', rule: 'evidence', frag: 'has no ; pass when', at: E3,
    edits: [[E3, 'Combined check: node tests/import-all.mjs ; pass when it exits 0', 'Combined check: node tests/import-all.mjs']],
    defect: (f) => /^Combined check: node tests\/import-all\.mjs$/m.test(txt(f, E3)) && !/^Combined check:.*; pass when /m.test(txt(f, E3)) },
]

// The whole finding list check returns on each broken variant, as [path, line, rule, message]. Recorded from the unit at
// 27d4333 and read against each case's rule, path and fragment, which the case's own test also asserts.
const FINDINGS = {
  "state — a project State outside Proposed, Ruled, Done": [
    ["docs/PROJECT.md",2,"state","project State \"Archived\" is not one of Proposed, Ruled, Done"],
  ],
  "state — an epic State outside the six": [
    ["docs/PROJECT.md",22,"coverage","end-state item ES2 satisfy epic E2 is Superseded and its successor chain does not end at a Done epic; it ends at E3, which is Unverified, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it as this item's satisfy epic"],
    ["docs/PROJECT.md",40,"evidence","project is Done while epic E3 is Unverified, not Done, Dropped or Superseded"],
    ["docs/epics/E3.md",2,"state","epic State \"Unverified\" is not one of Proposed, Not started, Open, Done, Dropped, Superseded"],
  ],
  "evidence — an epic Done with no baseline ruling": [
    ["docs/epics/E3.md",2,"evidence","epic E3 is Done with no baseline ruling"],
    ["docs/epics/E3.md",2,"evidence","epic E3 is Done without a counting return that has PASS for every Done means item"],
    ["docs/epics/E3.md",29,"reference","return Z1 Baseline R1 is not a baseline or done-means-change ruling in this file"],
  ],
  "evidence — an epic Open or Done with no phase member": [
    ["docs/epics/E3.md",2,"evidence","epic E3 is Done with no phase member"],
    ["docs/epics/E3.md",16,"coverage","Done means item D3 Coverage names phase p3, which is not a - phase member of Done epic E3"],
  ],
  "evidence — an epic Done with Combined check none (W1)": [
    ["docs/epics/E3.md",2,"evidence","epic E3 is Done with Combined check none (W1)"],
  ],
  "evidence — an epic Not started with Combined check absent (W1)": [
    ["docs/PROJECT.md",22,"coverage","end-state item ES2 satisfy epic E2 is Superseded and its successor chain does not end at a Done epic; the fix is a coverage ruling naming E3, the Not started epic at the end of the chain, as this item's satisfy epic"],
    ["docs/PROJECT.md",40,"evidence","project is Done while epic E3 is Not started, not Done, Dropped or Superseded"],
    ["docs/epics/E3.md",2,"evidence","epic E3 is Not started with Combined check absent (W1)"],
  ],
  "evidence — an epic Done whose only return is on a stale revision": [
    ["docs/epics/E3.md",2,"evidence","epic E3 is Done without a counting return that has PASS for every Done means item"],
  ],
  "evidence — an epic Done whose return is on a superseded baseline": [
    ["docs/epics/E1.md",2,"evidence","epic E1 is Done without a counting return that has PASS for every Done means item"],
  ],
  "evidence — a regression after the return voids it (Done to Open)": [
    ["docs/epics/E3.md",2,"evidence","epic E3 is Done without a counting return that has PASS for every Done means item"],
  ],
  "evidence — a PASS with an empty evidence reference counts as UNVERIFIED": [
    ["docs/epics/E3.md",2,"evidence","epic E3 is Done without a counting return that has PASS for every Done means item"],
  ],
  "evidence — an epic Dropped without a drop ruling": [
    ["docs/epics/E2.md",2,"evidence","epic E2 is Dropped with no drop ruling"],
  ],
  "evidence — an epic Superseded whose Successor is not on the roster": [
    ["docs/epics/E2.md",2,"evidence","epic E2 is Superseded without a supersede ruling naming a Successor on the roster"],
  ],
  "evidence — a project with no end-state item": [
    ["docs/PROJECT.md",2,"evidence","project is Done with no end-state item"],
    ["docs/PROJECT.md",63,"reference","project-level ruling R2 Items names \"ES3\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
    ["docs/PROJECT.md",71,"reference","return X1 result names \"ES1\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
    ["docs/PROJECT.md",72,"reference","return X1 result names \"ES2\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
    ["docs/PROJECT.md",73,"reference","return X1 result names \"ES3\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
  ],
  "evidence — a project Ruled or Done with no baseline ruling": [
    ["docs/PROJECT.md",2,"evidence","project is Done with no baseline ruling"],
    ["docs/PROJECT.md",2,"evidence","project is Done without a counting project return that has PASS for every end-state item"],
    ["docs/PROJECT.md",66,"reference","return X1 Baseline R1 is not a baseline or done-means-change ruling in this file"],
  ],
  "evidence — a project Done while a roster epic is Open": [
    ["docs/PROJECT.md",38,"evidence","project is Done while epic E1 is Open, not Done, Dropped or Superseded"],
  ],
  "evidence — a project Done without a PASS for every end-state item": [
    ["docs/PROJECT.md",2,"evidence","project is Done without a counting project return that has PASS for every end-state item"],
  ],
  "roster — a Record path that does not resolve": [
    ["docs/PROJECT.md",38,"roster","record docs/epics/missing.md for E1 does not resolve"],
    ["docs/PROJECT.md",38,"evidence","project is Done while epic E1 is unreadable, not Done, Dropped or Superseded"],
  ],
  "roster — a record whose heading names a different ID": [
    ["docs/PROJECT.md",22,"coverage","end-state item ES2 satisfy epic E2 is Superseded and its successor chain does not end at a Done epic; it ends at E3, which is not a readable roster epic, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it as this item's satisfy epic"],
    ["docs/PROJECT.md",40,"roster","record docs/epics/E3.md is headed Epic E4, not E3"],
    ["docs/PROJECT.md",40,"evidence","project is Done while epic E3 is unreadable, not Done, Dropped or Superseded"],
  ],
  "roster — a duplicate ID": [
    ["docs/PROJECT.md",41,"roster","duplicate epic ID E1"],
  ],
  "coverage — an end-state item with no satisfy and no project-level": [
    ["docs/PROJECT.md",14,"coverage","end-state item ES1 has no satisfy epic and no project-level ruling"],
  ],
  "coverage — more than one satisfy epic (ER2)": [
    ["docs/PROJECT.md",14,"coverage","end-state item ES1 has more than one satisfy epic (E1, E3)"],
  ],
  "coverage — a satisfy epic not on the roster": [
    ["docs/PROJECT.md",14,"coverage","end-state item ES1 satisfy epic E9 is not on the roster"],
  ],
  "coverage — a satisfy epic that is Dropped": [
    ["docs/PROJECT.md",22,"coverage","end-state item ES2 satisfy epic E2 is Dropped"],
  ],
  "coverage — a Superseded satisfy epic whose successor is not Done (ER3)": [
    ["docs/PROJECT.md",22,"coverage","end-state item ES2 satisfy epic E2 is Superseded and its successor chain does not end at a Done epic; the fix is a coverage ruling naming E3, the Open epic at the end of the chain, as this item's satisfy epic"],
  ],
  "coverage — a Superseded chain that loops never reaches Done": [
    ["docs/PROJECT.md",22,"coverage","end-state item ES2 satisfy epic E2 is Superseded and its successor chain does not end at a Done epic; it loops back to E2, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it as this item's satisfy epic"],
    ["docs/epics/E3.md",30,"reference","return Z1 Baseline R1 is not a baseline or done-means-change ruling in this file"],
  ],
  "coverage — project-level naming no project-level ruling that lists the item": [
    ["docs/PROJECT.md",30,"coverage","end-state item ES3 names R1, which is not a project-level ruling listing it"],
  ],
  "coverage — an epic item with an empty Coverage": [
    ["docs/epics/E1.md",16,"coverage","Done means item D1 has an empty Coverage"],
    ["docs/epics/E1.md",19,"coverage","phase member p1 of Done epic E1 is named in no Done means item's Coverage"],
    ["docs/epics/E1.md",20,"coverage","phase member p2 of Done epic E1 is named in no Done means item's Coverage"],
  ],
  "coverage — one phase given two obligations for one item (W2)": [
    ["docs/epics/E1.md",16,"coverage","Done means item D1 gives phase p1 two obligations (W2)"],
    ["docs/epics/E1.md",20,"coverage","phase member p2 of Done epic E1 is named in no Done means item's Coverage"],
  ],
  "item — an item missing one of the seven fields": [
    ["docs/PROJECT.md",8,"item","end-state item ES1 is missing Control"],
  ],
  "item — a Type outside T1 to T4": [
    ["docs/PROJECT.md",26,"item","end-state item ES3 has Type T5, not T1 to T4"],
  ],
  "impact — a done-means-change with no later impact ruling (W3, ER7)": [
    ["docs/epics/E1.md",37,"impact","done-means-change R2 has no later impact ruling listing D1"],
  ],
  "issues — a Destination outside the three forms": [
    ["docs/PROJECT.md",46,"issues","issue #13 has Destination \"wontfix\", not member <epic ID>, out of scope or post-done backlog"],
  ],
  "issues — member naming an epic not on the roster": [
    ["docs/PROJECT.md",45,"issues","issue #12 is a member of E9, which is not on the roster"],
  ],
  "pointer — Current epic neither none nor a roster epic (ER5)": [
    ["docs/PROJECT.md",3,"pointer","Current epic \"E9\" is neither none nor a roster epic"],
  ],
  "id — a phase name outside the pattern": [
    ["docs/epics/E1.md",16,"coverage","Done means item D1 Coverage names phase p2, which is not a - phase member of Done epic E1"],
    ["docs/epics/E1.md",20,"id","phase name \"p.2\" is outside [A-Za-z0-9][A-Za-z0-9_-]{0,23}"],
    ["docs/epics/E1.md",20,"coverage","phase member p.2 of Done epic E1 is named in no Done means item's Coverage"],
  ],
  "id — an entry ID longer than 24 characters": [
    ["docs/PROJECT.md",59,"id","entry ID \"R2aaaaaaaaaaaaaaaaaaaaaaaaa\" is outside [A-Za-z0-9][A-Za-z0-9_-]{0,23}"],
  ],
  "id — a duplicate item ID within one file": [
    ["docs/PROJECT.md",16,"id","duplicate item ID ES1"],
    ["docs/PROJECT.md",70,"reference","return X1 result names \"ES2\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
  ],
  "id — a duplicate entry ID within one file": [
    ["docs/epics/E3.md",28,"id","duplicate entry ID R1"],
  ],
  "evidence — an epic Done with no Done means item": [
    ["docs/epics/E3.md",2,"evidence","epic E3 is Done with no Done means item"],
    ["docs/epics/E3.md",21,"coverage","phase member p3 of Done epic E3 is named in no Done means item's Coverage"],
    ["docs/epics/E3.md",35,"reference","return Z1 result names \"D3\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
  ],
  "reference — a regression recorded against the end-state item ID in the satisfy epic record": [
    ["docs/epics/E1.md",33,"reference","regression E1-G1 Item names \"ES1\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
  ],
  "reference — a return result for an item its file does not define": [
    ["docs/epics/E3.md",34,"reference","return Z1 result names \"D9\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
  ],
  "reference — a ruling Items naming an item its file does not define": [
    ["docs/epics/E1.md",45,"reference","impact ruling R3 Items names \"D7\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
  ],
  "reference — a done-means-change ruling with no Items": [
    ["docs/epics/E1.md",39,"reference","done-means-change ruling R2 has no Items"],
  ],
  "entry — an epic return with no Combined check result line": [
    ["docs/epics/E1.md",49,"entry","return Y1 has no Combined check result line"],
    ["docs/epics/E1.md",49,"evidence","epic E1 is Done and its counting return Y1 has Combined check result (none), not PASS"],
  ],
  "entry — an epic return whose Combined check result is outside PASS, FAIL, UNVERIFIED": [
    ["docs/epics/E1.md",53,"entry","return Y1 Combined check result is \"PASSED\", not PASS, FAIL, UNVERIFIED"],
    ["docs/epics/E1.md",53,"evidence","epic E1 is Done and its counting return Y1 has Combined check result PASSED, not PASS"],
  ],
  "evidence — a Done epic whose counting return did not pass the combined check": [
    ["docs/epics/E1.md",53,"evidence","epic E1 is Done and its counting return Y1 has Combined check result FAIL, not PASS"],
  ],
  "entry — an OPEN epic's counting return with no Combined check result line": [
    ["docs/epics/E1.md",49,"entry","return Y1 has no Combined check result line"],
  ],
  "reference — a note ruling whose Items name an item its file does not define": [
    ["docs/epics/E1.md",45,"reference","note ruling R5 Items names \"D9\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
  ],
  "evidence — a later counting return whose combined check FAILED decides, though an earlier counting one passed it": [
    ["docs/epics/E1.md",60,"evidence","epic E1 is Done and its counting return Y2 has Combined check result FAIL, not PASS"],
  ],
  "evidence — a Done epic whose combined check PASS carries no evidence reference": [
    ["docs/epics/E1.md",53,"evidence","epic E1 is Done and its counting return Y1 has Combined check result UNVERIFIED, not PASS"],
  ],
  "reference — a return Baseline naming a ruling that is not a baseline or done-means-change": [
    ["docs/epics/E1.md",31,"reference","return Y0 Baseline R3 is not a baseline or done-means-change ruling in this file"],
  ],
  "evidence — a later counting project return with a FAIL decides, though an earlier one passed every item": [
    ["docs/PROJECT.md",2,"evidence","project is Done without a counting project return that has PASS for every end-state item"],
  ],
  "item — an epic Coverage obligation outside satisfy, contribute, preserve (W2)": [
    ["docs/epics/E1.md",16,"item","Done means item D1 Coverage part \"p2: none\" is not <phase name>: satisfy, contribute or preserve (W2)"],
  ],
  "coverage — a project Coverage part whose keyword is outside the four": [
    ["docs/PROJECT.md",22,"coverage","end-state item ES2 Coverage part \"contibute E1\" is not satisfy, contribute or preserve <epic IDs>, or project-level <ruling ID>"],
  ],
  "entry — a ruling Kind outside the eleven": [
    ["docs/epics/E1.md",37,"impact","done-means-change R2 has no later impact ruling listing D1"],
    ["docs/epics/E1.md",44,"entry","ruling R3 Kind \"impacts\" is not one of baseline, done-means-change, impact, drop, supersede, project-level, coverage, destination, cutover, scope, note"],
  ],
  "entry — a return result outside PASS, FAIL, UNVERIFIED": [
    ["docs/epics/E3.md",2,"evidence","epic E3 is Done without a counting return that has PASS for every Done means item"],
    ["docs/epics/E3.md",33,"entry","return Z1 result for D3 is \"PASSED\", not PASS, FAIL, UNVERIFIED"],
  ],
  "entry — a heading in Rulings and returns that is not <entry ID> ruling|return|regression, <time>": [
    ["docs/epics/E1.md",37,"impact","done-means-change R2 has no later impact ruling listing D1"],
    ["docs/epics/E1.md",43,"entry","heading of R3 is not <entry ID> ruling|return|regression, <time>"],
  ],
  "roster — a record that exists and cannot be read": [
    ["docs/PROJECT.md",22,"coverage","end-state item ES2 satisfy epic E2 is Superseded and its successor chain does not end at a Done epic; it ends at E3, which is not a readable roster epic, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it as this item's satisfy epic"],
    ["docs/PROJECT.md",40,"roster","record docs/epics/E3.md for E3 could not be read"],
    ["docs/PROJECT.md",40,"evidence","project is Done while epic E3 is unreadable, not Done, Dropped or Superseded"],
  ],
  "reference — a regression Item naming the end-state ID, in an epic record whose done-means-change ruling names other items": [
    ["docs/epics/E1.md",57,"reference","regression G2 Item names \"ES1\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
  ],
  "coverage — a Superseded satisfy epic's chain end reopened by a regression before the owner ruled it the satisfy epic": [
    ["docs/PROJECT.md",22,"coverage","end-state item ES2 satisfy epic E2 is Superseded and its successor chain does not end at a Done epic; the fix is a coverage ruling naming E3, the Open epic at the end of the chain, as this item's satisfy epic"],
  ],
  "evidence — a roster row with no closing pipe is read (a Done project with an Open epic)": [
    ["docs/PROJECT.md",38,"evidence","project is Done while epic E1 is Open, not Done, Dropped or Superseded"],
  ],
  "evidence — an indented roster row is read (a Done project with an Open epic)": [
    ["docs/PROJECT.md",38,"evidence","project is Done while epic E1 is Open, not Done, Dropped or Superseded"],
  ],
  "issues — an issue row with no closing pipe is read": [
    ["docs/PROJECT.md",46,"issues","issue #13 has Destination \"wontfix\", not member <epic ID>, out of scope or post-done backlog"],
  ],
  "roster — a line in ## Epics that is not a table row": [
    ["docs/PROJECT.md",41,"roster","## Epics line \"E4 Export docs/epics/E4.md\" is not a table row"],
  ],
  "issues — a line in ## Open issues that is not a table row": [
    ["docs/PROJECT.md",48,"issues","## Open issues line \"    | #15 | wontfix |\" is not a table row"],
  ],
  "item — an indented field line in ## End state": [
    ["docs/PROJECT.md",15,"item","## End state line \"  - Coverage: satisfy E9\" is not ### <item ID> or, under an item, - <Outcome|Type|Check|Control|Evidence|Coverage>: <value>"],
  ],
  "item — a field outside the six in ## End state": [
    ["docs/PROJECT.md",15,"item","## End state line \"- Note: x\" is not ### <item ID> or, under an item, - <Outcome|Type|Check|Control|Evidence|Coverage>: <value>"],
  ],
  "members — a line in ## Members that is not a phase or an issue": [
    ["docs/epics/E1.md",21,"members","## Members line \"-phase p9\" is not - phase <phase name>[: [<record path> ][after <phase> merged]] or - issue <tracker id>"],
  ],
  "members — an ordering clause naming a phase that is not a member of the epic": [
    ["docs/epics/E1.md",20,"members","phase p2 of epic E1 is ordered after zzz, which is not a - phase member of that epic"],
  ],
  "members — a phase ordered after itself": [
    ["docs/epics/E1.md",20,"members","phase p2 of epic E1 is ordered after itself, which closes a cycle"],
  ],
  "members — a two-phase ordering cycle": [
    ["docs/epics/E1.md",19,"members","phase p1 of epic E1 is ordered after p2, which closes a cycle"],
    ["docs/epics/E1.md",20,"members","phase p2 of epic E1 is ordered after p1, which closes a cycle"],
  ],
  "members — a three-phase ordering cycle": [
    ["docs/epics/E1.md",19,"members","phase p1 of epic E1 is ordered after p2, which closes a cycle"],
    ["docs/epics/E1.md",20,"members","phase p2 of epic E1 is ordered after p3, which closes a cycle"],
    ["docs/epics/E1.md",21,"members","phase p3 of epic E1 is ordered after p1, which closes a cycle"],
    ["docs/epics/E1.md",21,"coverage","phase member p3 of Done epic E1 is named in no Done means item's Coverage"],
  ],
  "members — an ordering clause with no merged": [
    ["docs/epics/E1.md",20,"members","## Members line \"- phase p2: after p1\" is not - phase <phase name>[: [<record path> ][after <phase> merged]] or - issue <tracker id>"],
  ],
  "members — two ordering clauses on one line": [
    ["docs/epics/E1.md",20,"members","## Members line \"- phase p2: after p1 merged after p3 merged\" is not - phase <phase name>[: [<record path> ][after <phase> merged]] or - issue <tracker id>"],
    ["docs/epics/E1.md",20,"members","phase p2 of epic E1 is ordered after p3, which is not a - phase member of that epic"],
  ],
  "members — a misspelt ordering clause, After p1 merged": [
    ["docs/epics/E1.md",20,"members","## Members line \"- phase p2: After p1 merged\" is not - phase <phase name>[: [<record path> ][after <phase> merged]] or - issue <tracker id>"],
  ],
  "members — a misspelt ordering clause, afer p1 merged": [
    ["docs/epics/E1.md",20,"members","## Members line \"- phase p2: afer p1 merged\" is not - phase <phase name>[: [<record path> ][after <phase> merged]] or - issue <tracker id>"],
  ],
  "members — a misspelt ordering clause, after: p1 merged": [
    ["docs/epics/E1.md",20,"members","## Members line \"- phase p2: after: p1 merged\" is not - phase <phase name>[: [<record path> ][after <phase> merged]] or - issue <tracker id>"],
  ],
  "members — a misspelt ordering clause, x.md,after p1 merged": [
    ["docs/epics/E1.md",20,"members","## Members line \"- phase p2: x.md,after p1 merged\" is not - phase <phase name>[: [<record path> ][after <phase> merged]] or - issue <tracker id>"],
  ],
  "members — a misspelt ordering clause, after": [
    ["docs/epics/E1.md",20,"members","## Members line \"- phase p2: after\" is not - phase <phase name>[: [<record path> ][after <phase> merged]] or - issue <tracker id>"],
  ],
  "members — a misspelt ordering clause, After": [
    ["docs/epics/E1.md",20,"members","## Members line \"- phase p2: After\" is not - phase <phase name>[: [<record path> ][after <phase> merged]] or - issue <tracker id>"],
  ],
  "members — a misspelt ordering clause, AFTER after p1 merged": [
    ["docs/epics/E1.md",20,"members","## Members line \"- phase p2: AFTER after p1 merged\" is not - phase <phase name>[: [<record path> ][after <phase> merged]] or - issue <tracker id>"],
  ],
  "id — an ordering clause with no colon is not an ordering clause": [
    ["docs/epics/E1.md",16,"coverage","Done means item D1 Coverage names phase p2, which is not a - phase member of Done epic E1"],
    ["docs/epics/E1.md",20,"id","phase name \"p2 after p1 merged\" is outside [A-Za-z0-9][A-Za-z0-9_-]{0,23}"],
    ["docs/epics/E1.md",20,"coverage","phase member p2 after p1 merged of Done epic E1 is named in no Done means item's Coverage"],
  ],
  "entry — an indented result line in a return": [
    ["docs/epics/E3.md",34,"entry","## Rulings and returns line \"  - D3: FAIL, evidence: x\" is not an entry heading, or under one a <Key>: <value> field, a > quoted line or a return result"],
  ],
  "entry — two results for one item in one return": [
    ["docs/PROJECT.md",72,"entry","return X1 gives ES3 more than one result"],
  ],
  "coverage — a Coverage giving both a satisfy epic and a project-level ruling": [
    ["docs/PROJECT.md",30,"coverage","end-state item ES3 Coverage gives project-level with another part; project-level stands alone"],
  ],
  "coverage — a contribute epic not on the roster": [
    ["docs/PROJECT.md",22,"coverage","end-state item ES2 contribute or preserve epic E99 is not on the roster"],
  ],
  "entry — a heading with no time after the comma": [
    ["docs/epics/E3.md",2,"evidence","epic E3 is Done without a counting return that has PASS for every Done means item"],
    ["docs/epics/E3.md",28,"entry","heading of Z1 is not <entry ID> ruling|return|regression, <time>"],
    ["docs/epics/E3.md",33,"entry","## Rulings and returns line \"- D3: PASS, evidence: tests/import.test.mjs:4\" is not an entry heading, or under one a <Key>: <value> field, a > quoted line or a return result"],
  ],
  "reference — a return on the done-means-change baseline naming the ID that ruling retired": [
    ["docs/epics/E1.md",2,"evidence","epic E1 is Done without a counting return that has PASS for every Done means item"],
    ["docs/epics/E1.md",65,"reference","return E1-X3 result names \"D1\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
  ],
  "reference — an impact ruling with no Items": [
    ["docs/epics/E1.md",37,"impact","done-means-change R2 has no later impact ruling listing D1"],
    ["docs/epics/E1.md",45,"reference","impact ruling R3 has no Items"],
  ],
  "reference — a destination ruling with no Issues": [
    ["docs/PROJECT.md",73,"reference","destination ruling R3 has no Issues"],
  ],
  "reference — a destination ruling with no To": [
    ["docs/PROJECT.md",73,"reference","destination ruling R3 has no To"],
  ],
  "reference — a cutover ruling with no Edit": [
    ["docs/PROJECT.md",73,"reference","cutover ruling R3 has no Edit"],
  ],
  "reference — a scope ruling with no Entries": [
    ["docs/PROJECT.md",73,"reference","scope ruling R3 has no Entries"],
  ],
  "issues — a destination ruling naming an issue that is not a row in Open issues": [
    ["docs/PROJECT.md",75,"issues","destination ruling R3 names #99, which is not a row in ## Open issues"],
  ],
  "issues — a destination ruling whose To is not the Destination its row carries": [
    ["docs/PROJECT.md",75,"issues","destination ruling R3 gives #13 To \"member E1\", but its ## Open issues row says \"out of scope\""],
  ],
  "coverage — a Done epic whose Coverage names a phase that is not a phase member (DP2)": [
    ["docs/epics/E1.md",16,"coverage","Done means item D1 Coverage names phase p2, which is not a - phase member of Done epic E1"],
  ],
  "coverage — a Done epic with a phase member no Coverage names (DP2)": [
    ["docs/epics/E3.md",20,"coverage","phase member p4 of Done epic E3 is named in no Done means item's Coverage"],
  ],
  "evidence — a Done epic whose Combined check has no pass rule (DP17)": [
    ["docs/epics/E3.md",2,"evidence","epic E3 is Done and its Combined check has no ; pass when <rule> part (W1)"],
  ],
}

test('CASES and FINDINGS name the same cases, once each', () => {
  const names = rows(CASES).map((c) => c.name)
  assert.equal(new Set(names).size, names.length)
  assert.deepStrictEqual([...names].sort(), rows(FINDINGS).map(([k]) => k).sort())
})

/** A case's files: its edits on its base, and the files it nullifies present but unreadable. */
const caseFiles = (c) => { const files = mutate(c.edits, c.base ?? GOOD); for (const n of c.nullify ?? []) files[n] = null; return files }
/** A case's files, an edit that cannot apply failing the selftest's own "<case> — fixture builds" assertion, not throwing. */
const builtFiles = (c) => {
  let files
  // Only applying the edits sits inside the assertion, as the selftest's own try held only that; nullifying runs after it.
  assert.doesNotThrow(() => { files = mutate(c.edits, c.base ?? GOOD) }, `${c.name} — fixture builds`)
  for (const n of c.nullify ?? []) files[n] = null
  return files
}
/** A case's proof on the files given: the byte frame against its base with its declared edits and nullified paths, then
 *  the defect it carries and its base does not. */
const caseProof = (c, files) => {
  frame(files, declared(c.base ?? GOOD, { edits: c.edits, nullify: c.nullify }))
  restIsBase(files, c.base ?? GOOD, [...c.edits.map(([f]) => f), ...(c.nullify ?? [])])
  assert.ok(c.defect(files), 'the fixture text does not carry the defect')
  assert.ok(!c.defect(c.base ?? GOOD), 'the base already carries the defect')
  if (c.was) assert.ok(c.was(files) && !c.was(c.base ?? GOOD), 'the selftest\'s own predicate: the fixture does not carry the defect, or its base does')
}

for (const c of rows(CASES)) {
  test(`${c.name} [3: the fixture carries the defect and its base does not, and each of its files is the base's with its declared edits applied, byte for byte]`, () => {
    caseProof(c, builtFiles(c))
  })
  test(`${c.name} [1: check returns a ${c.rule} finding on ${c.at} holding ${JSON.stringify(c.frag)} at a real line, and its whole finding list is the recorded one]`, () => {
    const files = builtFiles(c)
    const found = run(files)
    objs(found, 'check\'s finding list')
    const hit = found.filter((f) => f.rule === c.rule && f.path === c.at && f.message.includes(c.frag))
    assert.ok(hit.length > 0, `wanted ${c.rule} on ${c.at} containing ${JSON.stringify(c.frag)}; got ${found.map(formatFinding).join(' | ') || 'nothing'}`)
    const lines = (files[c.at] || '').split('\n').length
    for (const f of hit) assert.ok(Number.isInteger(f.line) && f.line >= 1 && f.line <= lines, JSON.stringify(f))
    assert.deepStrictEqual(found, asFindings(FINDINGS[c.name]))
  })
}

// ---------------------------------------------------------------- IDs that are also header words or Object.prototype names
// The roster and issue tables skip their header row by position, and every lookup keyed by an ID is a
// Map, so `ID`, `Issue` and `constructor` are ordinary epic IDs: GOOD renamed stays clean and prints.
const renameE1 = (to) => Object.fromEntries(Object.entries(GOOD).map(([k, v]) => [k === 'docs/epics/E1.md' ? `docs/epics/${to}.md` : k, v.replace(/\bE1\b/g, to)]))

test('formatFinding writes a finding as <path>:<line>: <rule>: <message>', () => {
  assert.equal(formatFinding({ path: 'docs/PROJECT.md', line: 3, rule: 'pointer', message: 'm' }), 'docs/PROJECT.md:3: pointer: m')
})

// ---------------------------------------------------------------- status lines of the known-good project

/** statusLines over the files' model, asserting only that call does not throw: the model is built before it. */
const linesNoThrow = (files, readers) => { const m = build(files); return noThrow(() => statusLines(m, readers)) }
const OBS_Y0 = (e1 = 'E1') => `  docs/epics/${e1}.md Y0: obsolete (baseline R1, revision 000aaa)`
/** The lines statusLines prints for GOOD before the records block: E1 may be renamed, its state and the result of ES3 changed. */
const STATUS_HEAD = ({ e1 = 'E1', s1 = 'Done', s2 = 'Superseded', es3 = 'PASS' } = {}) => [
  'project: Done', 'end state:', `  ES1: satisfy ${e1} ${s1}`, `  ES2: satisfy E2 ${s2}`, `  ES3: project-level ${es3}`,
  'epics:', `  ${e1} ${s1}`, `  E2 ${s2}`, '  E3 Done', 'current epic: E3']
/** What every reader answering unknown adds after STATUS_HEAD, the obsolete list read. */
const ALL_UNKNOWN = (e1) => ['open records: unknown', 'obsolete returns:', OBS_Y0(e1), 'live seats: unknown', 'codex jobs: unknown']

// IDs that are also header words or Object.prototype names: GOOD with E1 renamed stays clean and prints.
const RENAMES = ['ID', 'Issue', 'constructor']
for (const to of rows(RENAMES)) {
  test(`id: epic E1 renamed ${to} [3: the fixture carries ${to} as a roster ID, a satisfy epic and a member destination, and no E1, and each of its files is GOOD's with every whole-word E1 written ${to} and E1's record at docs/epics/${to}.md, byte for byte]`, () => {
    const files = renameE1(to)
    frame(files, declared(GOOD, { remove: ['docs/epics/E1.md'], put: Object.fromEntries(Object.keys(GOOD).map((k) => [k === 'docs/epics/E1.md' ? `docs/epics/${to}.md` : k, GOOD[k].split(/\bE1\b/).join(to)])) }))
    assert.ok(files[P].includes(`| ${to} | Export | docs/epics/${to}.md |`))
    assert.ok(files[P].includes(`- Coverage: satisfy ${to}`))
    assert.ok(files[P].includes(`| #12 | member ${to} |`))
    assert.ok(files[`docs/epics/${to}.md`].startsWith(`# Epic ${to}: Export`))
    assert.ok(!/\bE1\b/.test(Object.values(files).join('\n')))
    assert.ok(to !== 'constructor' || to in {})
  })
  test(`id: epic E1 renamed ${to} [1/2: check returns no finding, and statusLines with null readers prints ${to} Done in the roster and for ES1, neither throwing]`, () => {
    const files = renameE1(to)
    const model = build(files), exists = existsIn(files), found = noThrow(() => check(model, exists))
    const lines = linesNoThrow(files, { records: () => null, seats: () => null, codex: () => null })
    // The selftest read found after statusLines returned, so a finding added to it later is still seen, and its clause
    // message printed found first.
    printed(found)
    arr(found, 'check\'s finding list')
    assert.ok(found.length === 0)
    assert.deepStrictEqual(found, [])
    arr(lines, 'statusLines\'s lines')
    assert.ok(lines.includes(`  ${to} Done`))
    assert.ok(lines.includes(`  ES1: satisfy ${to} Done`))
    assert.deepStrictEqual(lines, [...STATUS_HEAD({ e1: to }), ...ALL_UNKNOWN(to)])
  })
}

// ---------------------------------------------------------------- statusLines (T-status)

const READERS = {
  records: () => ({ open: [{ name: 'docs/records/p3.md', line: 'state: Open' }], unknown: ['docs/records/gone.md'] }),
  seats: () => ['wA9:p56 working general-purpose · 1'],
  codex: () => ['job-7 running'],
}
const FAILING = { records: () => { throw new Error('EACCES') }, seats: () => null, codex: () => { throw new Error('ENOENT') } }
const LINES = [...STATUS_HEAD(),
  `${RECORDS_LABEL}:`, '  docs/records/p3.md: state: Open', '  docs/records/gone.md: unknown',
  'obsolete returns:', OBS_Y0(),
  'live seats:', '  wA9:p56 working general-purpose · 1',
  'codex jobs (low confidence: the ownership test cannot separate concurrent sessions):', '  job-7 running']

/** The selftest's one model of the known-good project, which T-status 1 to 6b all read, and the lines T-status 1 to 5
 *  printed from it, which T-status 7b reads again: each made by the first test that needs it. */
let tsModel, tsBuilt = false, tsLines
const tsModelOf = () => { if (!tsBuilt) { tsBuilt = true; tsModel = build(GOOD) } return tsModel }

test('T-status 1 to 5: statusLines on the known-good project with readers answering one open record, one unknown record, one seat and one codex job prints the whole expected list', () => {
  const lines = tsLines = statusLines(tsModelOf(), READERS)
  arr(lines, 'statusLines\'s lines')
  const at = (s) => lines.findIndex((l) => l.includes(s))
  // T-status 1: project State, then each end-state item with its satisfy epic State or its project-level result.
  assert.equal(lines[0], 'project: Done')
  for (const l of ['  ES1: satisfy E1 Done', '  ES2: satisfy E2 Superseded', '  ES3: project-level PASS']) assert.ok(lines.includes(l), l)
  // T-status 2: the roster with each State, then the current epic, in spec order.
  assert.ok(lines.includes('  E3 Done'))
  assert.ok(at('current epic: E3') > at('  E3 Done') && at('  E3 Done') > at('  ES3:'))
  // T-status 3: open records under the label naming what was searched, after the current epic; an unread record is unknown; no gates block.
  assert.ok(at('docs/records/p3.md: state: Open') > at('current epic'))
  assert.equal(lines[at('docs/records/p3.md') - 1], `${RECORDS_LABEL}:`)
  assert.ok(lines.includes('  docs/records/gone.md: unknown'))
  assert.ok(!lines.some((l) => /^gates\b|\.out\b/.test(l)))
  // T-status 4: a return that does not count is labelled obsolete with its baseline and revision (ER9), a counting one is not.
  assert.ok(lines.includes(OBS_Y0()))
  assert.ok(!lines.some((l) => l.includes(' Y1:')) && !lines.some((l) => l.includes(' X1:')))
  // T-status 5: live seats and codex jobs from their readers, codex marked low confidence.
  assert.ok(lines.includes('live seats:') && lines.includes('  wA9:p56 working general-purpose · 1'))
  assert.ok(lines.some((l) => /^codex jobs \(low confidence/.test(l)) && lines.includes('  job-7 running'))
  assert.deepStrictEqual(lines, LINES)
})

test('T-status 3: RECORDS_LABEL names the three searched places', () => {
  assert.equal(RECORDS_LABEL, 'open records (searched: Records depth 0, depth 1 with a wrapper: line, and Members records)')
})

test('T-status 6: statusLines with the records and codex readers throwing and the seats reader returning null prints unknown for all three and no (none), not throwing', () => {
  const m = tsModelOf(), down = noThrow(() => statusLines(m, FAILING))
  arr(down, 'statusLines\'s lines')
  for (const l of ['open records: unknown', 'live seats: unknown', 'codex jobs: unknown']) assert.ok(down.includes(l), l)
  assert.ok(!down.some((l) => /\(none\)/.test(l) && /seats|codex|records|gates/.test(l)))
  assert.deepStrictEqual(down, [...STATUS_HEAD(), ...ALL_UNKNOWN()])
})

test('T-status 6 [3: FAILING\'s records and codex readers throw and its seats reader returns null]', () => {
  assert.throws(FAILING.records, { message: 'EACCES' })
  assert.equal(FAILING.seats(), null)
  assert.throws(FAILING.codex, { message: 'ENOENT' })
})

test('T-status 6b: statusLines with readers answering empty lists prints (none) for seats and jobs and the searched-paths row for open records, not unknown', () => {
  const m = tsModelOf(), nothing = noThrow(() => statusLines(m, { records: () => ({ open: [], unknown: [] }), seats: () => [], codex: () => [] }))
  arr(nothing, 'statusLines\'s lines')
  assert.equal(nothing.filter((l) => l === '  (none)').length, 2)
  assert.equal(nothing[nothing.indexOf(`${RECORDS_LABEL}:`) + 1], '  none found in the searched paths')
  assert.deepStrictEqual(nothing, [...STATUS_HEAD(), `${RECORDS_LABEL}:`, '  none found in the searched paths', 'obsolete returns:', OBS_Y0(),
    'live seats:', '  (none)', 'codex jobs (low confidence: the ownership test cannot separate concurrent sessions):', '  (none)'])
})

const MISSING_E2 = (() => { const f = { ...GOOD }; delete f['docs/epics/E2.md']; return f })()
const MISHEADED_EDITS = [['docs/epics/E1.md', '# Epic E1: Export', '# Epic E9: Export']]
const MISHEADED_E1 = mutate(MISHEADED_EDITS)

/** The lines T-status 7 printed for the project missing E2's record, which T-status 7b reads again after its own run. */
let tsM2

test('T-status 7 and 7b: statusLines on the project with E2\'s record missing prints E2 unknown in the roster and for ES2, and obsolete returns: unknown', () => {
  const m2 = tsM2 = linesNoThrow(MISSING_E2, FAILING)
  arr(m2, 'statusLines\'s lines')
  assert.ok(m2.includes('  E2 unknown') && m2.includes('  ES2: satisfy E2 unknown'))
  assert.ok(m2.includes('obsolete returns: unknown'))
  assert.deepStrictEqual(m2, [...STATUS_HEAD({ s2: 'unknown' }), 'open records: unknown', 'obsolete returns: unknown', 'live seats: unknown', 'codex jobs: unknown'])
})

test('T-status 7 [3: that fixture lacks the E2 record and the roster names it, and is GOOD without it, byte for byte]', () => {
  frame(MISSING_E2, declared(GOOD, { remove: ['docs/epics/E2.md'] }))
  assert.ok(!('docs/epics/E2.md' in MISSING_E2) && /docs\/epics\/E2\.md/.test(MISSING_E2[P]))
})

test('T-status 7b: statusLines on the project whose E1 record is headed E9 prints obsolete returns: unknown, the lines T-status 7 printed for the project missing E2\'s record still hold obsolete returns: unknown after it, and the lines T-status 1 to 5 printed for the known-good project hold the list', () => {
  const m3 = linesNoThrow(MISHEADED_E1, FAILING)
  arr(m3, 'statusLines\'s lines')
  // The selftest read T-status 7's lines again after this run, as here.
  assert.ok(Array.isArray(tsM2), 'T-status 7 printed no lines')
  assert.ok(tsM2.includes('obsolete returns: unknown'))
  assert.ok(m3.includes('obsolete returns: unknown'))
  assert.deepStrictEqual(m3, [...STATUS_HEAD({ s1: 'unknown' }), 'open records: unknown', 'obsolete returns: unknown', 'live seats: unknown', 'codex jobs: unknown'])
  assert.ok(Array.isArray(tsLines), 'T-status 1 to 5 printed no lines')
  assert.ok(tsLines.includes('obsolete returns:') && !tsLines.includes('obsolete returns: unknown'))
})

test('T-status 7b [3: the misheaded fixture names E9 in a record the roster calls E1, and is GOOD with that heading edit, byte for byte]', () => {
  frame(MISHEADED_E1, declared(GOOD, { edits: MISHEADED_EDITS }))
  assert.ok(/^# Epic E9:/m.test(MISHEADED_E1['docs/epics/E1.md']) && MISHEADED_E1[P].includes('| E1 | Export | docs/epics/E1.md |'))
})

// The latest counting project return decides a project-level item, never an earlier one.
const laterX2Edits = (body) => [[P, '- ES3: PASS, evidence: docs/PROJECT.md:78\n', `- ES3: PASS, evidence: docs/PROJECT.md:78\n\n### X2 return, 2026-09-11T10:00:00Z\nBaseline: R1\nRevision: abc123\nSeat: reviewer-z\n${body}`]]
const laterX2 = (body) => mutate(laterX2Edits(body))
const X2_FAILED_BODY = '- ES1: PASS, evidence: a:1\n- ES2: PASS, evidence: b:1\n- ES3: FAIL, evidence: c:1\n', X2_OMITTED_BODY = '- ES1: PASS, evidence: a:1\n- ES2: PASS, evidence: b:1\n'
const X2_FAILED = laterX2(X2_FAILED_BODY)
const X2_OMITTED = laterX2(X2_OMITTED_BODY)

test('T-status 8: a later counting return failing ES3 prints ES3 project-level FAIL, and one with no ES3 result prints no result in the latest counting return', () => {
  // The selftest's clause built and printed the failed project, then, where that held FAIL, the omitted one; its message
  // built and printed both again, each throw caught: all before the assertions, each throw kept until then.
  const linesOf = (f) => { const m = build(f); return attempt(() => statusLines(m, FAILING)) }
  const rF = linesOf(X2_FAILED)
  const rO = Array.isArray(rF.v) && rF.v.includes('  ES3: project-level FAIL') ? linesOf(X2_OMITTED) : null
  linesOf(X2_FAILED); linesOf(X2_OMITTED)
  const failed = held(rF)
  arr(failed, 'statusLines\'s lines')
  assert.ok(failed.includes('  ES3: project-level FAIL'))
  const omitted = held(rO)
  arr(omitted, 'statusLines\'s lines')
  assert.ok(omitted.includes('  ES3: project-level no result in the latest counting return'))
  assert.deepStrictEqual(failed, [...STATUS_HEAD({ es3: 'FAIL' }), ...ALL_UNKNOWN()])
  assert.deepStrictEqual(omitted, [...STATUS_HEAD({ es3: 'no result in the latest counting return' }), ...ALL_UNKNOWN()])
})

test('T-status 8 [3: both fixtures add a later return on the same baseline and revision, one failing ES3 and one without it, each GOOD with that return added, byte for byte]', () => {
  frame(X2_FAILED, declared(GOOD, { edits: laterX2Edits(X2_FAILED_BODY) }))
  frame(X2_OMITTED, declared(GOOD, { edits: laterX2Edits(X2_OMITTED_BODY) }))
  for (const f of [X2_FAILED, X2_OMITTED]) {
    assert.ok(f[P].indexOf('### X2 return') > f[P].indexOf('### X1 return'))
    assert.equal((f[P].match(/^Revision: abc123$/gm) || []).length, 2)
  }
  assert.ok(/^- ES3: FAIL/m.test(X2_FAILED[P]))
  assert.equal(X2_OMITTED[P].slice(X2_OMITTED[P].indexOf('### X2 return')).indexOf('- ES3:'), -1)
})

// ---------------------------------------------------------------- statusFor on an unreadable project (E5-R11, seam S-A)
// statusFor reads docs/PROJECT.md before it builds a reader, so on these two trees it throws without spawning anything.
// Each call runs with a tripwire herdr first on PATH, HERDR_ENV empty and HOME a bare directory, the environment the
// selftest called it in: writing that script spawns nothing, and only a statusFor that ran herdr would touch its marker.
const tripBin = path.join(tmp, 'trip-bin'), tripHerdr = path.join(tmp, 'herdr-was-called'), tripHome = path.join(tmp, 'trip-home')
fs.mkdirSync(tripBin); fs.mkdirSync(tripHome)
fs.writeFileSync(path.join(tripBin, 'herdr'), `#!/bin/sh\ntouch ${JSON.stringify(tripHerdr)}\nexit 0\n`); fs.chmodSync(path.join(tripBin, 'herdr'), 0o755)
const TRIP_ENV = { PATH: `${tripBin}:${process.env.PATH}`, HOME: tripHome, HERDR_ENV: '', HERDR_WORKSPACE_ID: '', HERDR_PANE_ID: '', DCTR_VIEW_REQUEST_DIR: '', CLAUDE_CODE_SESSION_ID: '', CLAUDE_CONFIG_DIR: '' }
/** fn's result with TRIP_ENV installed in process.env, which is restored after. */
const withTripEnv = (fn) => {
  const saved = { ...process.env }; Object.assign(process.env, TRIP_ENV)
  try { return fn() } finally { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved) }
}

const noProject = path.join(tmp, 'no-project'); fs.mkdirSync(noProject)
const dirProject = path.join(tmp, 'dir-project'); fs.mkdirSync(path.join(dirProject, PROJECT_PATH), { recursive: true })
const UNREADABLE_TREES = [['no docs/PROJECT.md', noProject, 'ENOENT'], ['a docs/PROJECT.md that is a directory', dirProject, 'EISDIR']]
for (const [name, root, code] of rows(UNREADABLE_TREES)) {
  test(`statusFor S-A [1: ${name} throws an Error whose message is the one line naming ${code}]`, () => {
    withTripEnv(() => assert.throws(() => statusFor(root), (e) => e instanceof Error && e.message === `dctr-project: cannot read docs/PROJECT.md under ${root} (${code})`))
  })
}
// The selftest's own two trees, under the names it gave them, each called as it called them.
const empty = path.join(tmp, 'empty'); fs.mkdirSync(empty)
const unreadable = path.join(tmp, 'unreadable'); fs.mkdirSync(path.join(unreadable, PROJECT_PATH), { recursive: true })
test('statusFor S-A [1: on the root named empty (no docs/PROJECT.md) and then the root named unreadable (a directory there) it throws an Error whose message is the one line naming ENOENT and EISDIR]', () => {
  for (const [root, code] of [[empty, 'ENOENT'], [unreadable, 'EISDIR']]) {
    withTripEnv(() => assert.throws(() => statusFor(root), (e) => e instanceof Error && e.message === `dctr-project: cannot read docs/PROJECT.md under ${root} (${code})`), code)
  }
})
test('statusFor S-A: the four throwing calls above, HERDR_ENV empty and a tripwire herdr first on PATH, called it zero times', () => {
  assert.ok(rows(TRIP_ENV).length > 0 && TRIP_ENV.PATH.startsWith(`${tripBin}:`) && TRIP_ENV.HERDR_ENV === '')
  assert.ok(statAfter(path.join(tripBin, 'herdr')).mode & 0o100)
  assert.ok(!fs.existsSync(tripHerdr), 'herdr was called')
})
test('statusFor S-A [3: of this file\'s four trees, no-project and empty have no docs/PROJECT.md and dir-project and unreadable hold a directory there, and none of the four holds a regular file]', () => {
  for (const root of [noProject, dirProject, empty, unreadable]) diskFrame(root, {})
  assert.ok(!fs.existsSync(path.join(noProject, PROJECT_PATH)) && statAfter(path.join(dirProject, PROJECT_PATH)).isDirectory())
  assert.ok(!fs.existsSync(path.join(empty, PROJECT_PATH)) && statAfter(path.join(unreadable, PROJECT_PATH)).isDirectory())
  assert.deepStrictEqual([path.basename(empty), path.basename(unreadable)], ['empty', 'unreadable'])
})

// ---------------------------------------------------------------- boardRows and boardText (B2 to B4)

const REC = '.doctrine/records'
const BP = `# Project: board\nState: Ruled\nCurrent epic: E5\nCertification target: none\nRecords: ${REC}\n\n## Epics\n| ID | Title | Record |\n|---|---|---|\n| E5 | Lanes | docs/epics/E5.md |\n`
const BE = `# Epic E5: Lanes\nState: Open\n\n## Members\n- phase lane-a: ${REC}/lane-a.md\n- issue #7\n- phase lane-b: ${REC}/lane-b.md after lane-a merged\n`
const LANE_A = '# Phase lane-a\nstate: Blocked\nround: 1 closed 2026-11-09T01:00:00Z at aaa111 blockers 2 alarm 0\nround: 2 closed 2026-11-09T02:00:00Z at bbb222 blockers 0 alarm 0\n- **State: Open.** limiter phase.\n'
const LANE_B = '# Phase lane-b\nwrapper: doctrine-code\n'
const BOARD = { [P]: BP, 'docs/epics/E5.md': BE, [`${REC}/lane-a.md`]: LANE_A, [`${REC}/lane-b.md`]: LANE_B }
const EPIC = 'docs/epics/E5.md'
/** The two-lane board's declaration, from its four texts: the base every board proof's byte frame starts from. */
const boardBase = () => ({ [P]: BP, [EPIC]: BE, [`${REC}/lane-a.md`]: LANE_A, [`${REC}/lane-b.md`]: LANE_B })
// The reader the CLI passes: the file's text, or null for one it cannot read.
const readerOf = (files) => (rel) => (Object.hasOwn(files, rel) ? files[rel] : null)
/** boardRows over the files, its model built first and the call's throw kept rather than raised, as the selftest's
 *  tryRows caught it: a throw fails rowsHeld only after the clause message's second call. */
const rowsTry = (files) => { const m = build(files); return attempt(() => boardRows(m, readerOf(files))) }
/** A returned value asserted to be a list of row objects (null or undefined reading as no rows, as the selftest's
 *  `rows ?? []` read them), at the point the selftest read into it; a throw is left to rowsHeld. */
const rowsShape = (r) => { if (!('e' in r)) objs(r.v ?? [], 'boardRows\'s rows') }
/** The rows of a rowsTry: asserting it did not throw, null or undefined as no rows, and the rows a list of row objects. */
const rowsHeld = (r) => objs(held(r) ?? [], 'boardRows\'s rows')
/** boardRows over the files once more, its model built inside the same try, every throw caught and ignored: the second
 *  evaluation the selftest's clause message made, whose result it only printed. */
const rowsAgain = (files) => { try { boardRows(build(files), readerOf(files)) } catch {} }
/** Rows compared whole and as the selftest compared them, serialised, so the key order counts too. */
const sameRows = (got, want) => { assert.deepStrictEqual(got, want); assert.equal(JSON.stringify(got), JSON.stringify(want)) }
/** The selftest's own comparison: the one row named, serialised alone, so a row's toJSON is called as it called it. */
const sameRow = (rs, name, want) => assert.ok(JSON.stringify(rs.find((r) => r.phase === name)) === JSON.stringify(want), name)
const STATE_RE = /^\s*-?\s*\**state:/i
const ROW_A = { phase: 'lane-a', record: `${REC}/lane-a.md`, state: 'Open', round: 'r2 at bbb222' }
const ROW_B = { phase: 'lane-b', record: `${REC}/lane-b.md`, state: 'none', round: 'none' }
const SOLO_EPIC = `# Epic E5: Lanes\nState: Open\n\n## Members\n- phase solo: ${REC}/solo.md\n`
const solo = (recText) => ({ ...BOARD, [EPIC]: SOLO_EPIC, [`${REC}/solo.md`]: recText })

/** The selftest's one boardRows result for the two-lane board, which its B2, B3 and B4 clauses all read: made by the test below. */
let boardRowsFirst

test('board B2 and B3: boardRows on the two-lane board gives lane-a (Open, r2 at bbb222) then lane-b (none, none), and the issue member no row, read after a second boardRows call on that board', () => {
  const r = rowsTry(BOARD)
  // The selftest read into those rows before its clause message's call.
  rowsShape(r)
  // The selftest evaluated boardRows on the board again here (its clause message, a throw caught and ignored), then read the first rows.
  rowsAgain(BOARD)
  const rs = boardRowsFirst = rowsHeld(r)
  assert.ok(JSON.stringify(rs.map((r) => r.phase)) === '["lane-a","lane-b"]')
  assert.deepStrictEqual(rs.map((r) => r.phase), ['lane-a', 'lane-b'])
  sameRow(rs, 'lane-a', ROW_A)
  sameRow(rs, 'lane-b', ROW_B)
  sameRows(rs, [ROW_A, ROW_B])
})

proveTest('board B2 [3: the fixture epic has two - phase lines with an - issue line between them, and the board is its four declared texts, byte for byte]', BOARD, (f) => {
  frame(f, declared(boardBase()))
  assert.equal((BE.match(/^- phase /gm) ?? []).length, 2)
  assert.ok(/^- phase lane-a.*\n- issue #7\n- phase lane-b/m.test(BE))
  // The board under test, not only its template: its epic record is a string with that shape.
  const epic = f[EPIC]
  assert.equal(typeof epic, 'string')
  assert.equal((epic.match(/^- phase /gm) ?? []).length, 2)
  assert.ok(/^- phase lane-a.*\n- issue #7\n- phase lane-b/m.test(epic))
})

proveTest('board B3 [3: lane-a carries an earlier Blocked state line, a last bold state line ending in a period with prose after it, and two round lines, and the board is its four declared texts, byte for byte]', BOARD, (f) => {
  frame(f, declared(boardBase()))
  assert.ok(/^state: Blocked$/m.test(LANE_A))
  assert.ok(/^- \*\*State: Open\.\*\* limiter phase\.$/m.test(LANE_A.trimEnd().split('\n').at(-1)))
  assert.equal((LANE_A.match(/^round: /gm) ?? []).length, 2)
  const laneA = f[`${REC}/lane-a.md`]
  assert.equal(typeof laneA, 'string')
  assert.ok(/^state: Blocked$/m.test(laneA) && /^- \*\*State: Open\.\*\* limiter phase\.$/m.test(laneA.trimEnd().split('\n').at(-1)) && (laneA.match(/^round: /gm) ?? []).length === 2)
})

proveTest('board B3 [3: lane-b is readable and has no state and no round line, and the board is its four declared texts, byte for byte]', BOARD, (f) => {
  frame(f, declared(boardBase()))
  assert.ok(!/state:/i.test(LANE_B) && !/round:/i.test(LANE_B))
  const laneB = f[`${REC}/lane-b.md`]
  assert.equal(typeof laneB, 'string')
  assert.ok(/^# Phase lane-b$/m.test(laneB) && !/state:/i.test(laneB) && !/round:/i.test(laneB))
})

const NOREC_EDITS = [[EPIC, '- issue #7\n', '- issue #7\n- phase lane-c\n']]
const NOREC = mutate(NOREC_EDITS, BOARD)
test('board B3: a phase whose Members line names no record (lane-c) gets none in record, state and last round', () => {
  const r = rowsTry(NOREC)
  // The selftest read into those rows before its clause message's call.
  rowsShape(r)
  // The selftest's clause message evaluated boardRows on this fixture again, a throw caught and ignored.
  rowsAgain(NOREC)
  const rs = rowsHeld(r)
  sameRow(rs, 'lane-c', { phase: 'lane-c', record: 'none', state: 'none', round: 'none' })
  sameRows(rs, [ROW_A, { phase: 'lane-c', record: 'none', state: 'none', round: 'none' }, ROW_B])
})
proveTest('board B3 [3: that fixture has a - phase line with no record path, and is the board with that line added, byte for byte]', NOREC, (f) => {
  frame(f, declared(boardBase(), { edits: NOREC_EDITS }))
  assert.ok(/^- phase lane-c$/m.test(f[EPIC]))
})

const UNREAD = (() => { const f = { ...BOARD }; delete f[`${REC}/lane-b.md`]; return f })()
test('board B3: a record the reader returns null for (lane-b) gets unknown in state and last round', () => {
  const r = rowsTry(UNREAD)
  // The selftest read into those rows before its clause message's call.
  rowsShape(r)
  // The selftest's clause message evaluated boardRows on this fixture again, a throw caught and ignored.
  rowsAgain(UNREAD)
  const rs = rowsHeld(r)
  sameRow(rs, 'lane-b', { phase: 'lane-b', record: `${REC}/lane-b.md`, state: 'unknown', round: 'unknown' })
  sameRows(rs, [ROW_A, { phase: 'lane-b', record: `${REC}/lane-b.md`, state: 'unknown', round: 'unknown' }])
})
proveTest('board B3 [3: that fixture names lane-b\'s record and does not hold it, and is the board without it, byte for byte]', UNREAD, (f) => {
  frame(f, declared(boardBase(), { remove: [`${REC}/lane-b.md`] }))
  assert.ok(f[EPIC].includes(`${REC}/lane-b.md`) && !Object.hasOwn(f, `${REC}/lane-b.md`))
})

// A roster whose FIRST epic is not the current one, with phases of its own, and a current epic whose
// Members order is not alphabetical: one record with a state line and no round line, one the reverse.
const multiFiles = () => ({
  [P]: BP.replace('| E5 | Lanes | docs/epics/E5.md |', '| E4 | Other | docs/epics/E4.md |\n| E5 | Lanes | docs/epics/E5.md |'),
  'docs/epics/E4.md': `# Epic E4: Other\nState: Open\n\n## Members\n- phase other-x: ${REC}/other-x.md\n`,
  [EPIC]: `# Epic E5: Lanes\nState: Open\n\n## Members\n- phase lane-z: ${REC}/lane-z.md\n- phase lane-y: ${REC}/lane-y.md\n`,
  [`${REC}/other-x.md`]: '# x\nstate: Open\n',
  [`${REC}/lane-z.md`]: '# z\nstate: Open\n',
  [`${REC}/lane-y.md`]: '# y\nround: 3 closed 2026-11-09T03:00:00Z at ccc333 blockers 0 alarm 0\n',
})
const MULTI = multiFiles()
const ROWS_ZY = [{ phase: 'lane-z', record: `${REC}/lane-z.md`, state: 'Open', round: 'none' }, { phase: 'lane-y', record: `${REC}/lane-y.md`, state: 'none', round: 'r3 at ccc333' }]

test('board B2 and B3: with E4 (its own phase) first on the roster and E5 current, boardRows gives only E5\'s lane-z (Open, none) then lane-y (none, r3 at ccc333), in Members order', () => {
  const r = rowsTry(MULTI)
  // The selftest read into those rows before its clause message's call.
  rowsShape(r)
  // The selftest's clause message evaluated boardRows on this fixture again, a throw caught and ignored.
  rowsAgain(MULTI)
  const mrows = rowsHeld(r)
  assert.equal(mrows.length, 2)
  assert.ok(!mrows.some((r) => r.phase === 'other-x'))
  assert.ok(JSON.stringify(mrows.map((r) => r.phase)) === '["lane-z","lane-y"]')
  assert.deepStrictEqual(mrows.map((r) => r.phase), ['lane-z', 'lane-y'])
  sameRow(mrows, 'lane-z', ROWS_ZY[0])
  sameRow(mrows, 'lane-y', ROWS_ZY[1])
  sameRows(mrows, ROWS_ZY)
})

proveTest('board B2/B3 [3: the roster lists E4, with its own phase, before the current E5; E5\'s Members order is not sorted; lane-z has a state and no round line, lane-y the reverse; and the fixture is its six declared texts, byte for byte]', MULTI, (f) => {
  frame(f, declared(multiFiles()))
  assert.ok(/^\| E4 [^\n]*\n\| E5 /m.test(f[P]) && /^Current epic: E5$/m.test(f[P]) && /^- phase other-x/m.test(f['docs/epics/E4.md']))
  assert.notEqual(['lane-z', 'lane-y'].join(), ['lane-z', 'lane-y'].sort().join())
  assert.ok(/^- phase lane-z[^\n]*\n- phase lane-y/m.test(f[EPIC]))
  assert.ok(/state:/.test(f[`${REC}/lane-z.md`]) && !/round:/.test(f[`${REC}/lane-z.md`]))
  assert.ok(/^round: 3 /m.test(f[`${REC}/lane-y.md`]) && !/state:/i.test(f[`${REC}/lane-y.md`]))
})

// Each refusal: the fixture, the exact message boardRows throws, a shape the fixture carries and BOARD does not, and the
// fixture's declared change to the board.
const REFUSALS = [
  ['Current epic: none', mutate([[P, 'Current epic: E5', 'Current epic: none']], BOARD), 'no current epic: Current epic is none', (f) => /^Current epic: none$/m.test(f[P]), { edits: [[P, 'Current epic: E5', 'Current epic: none']] }],
  ['no Current epic line', mutate([[P, 'Current epic: E5\n', '']], BOARD), 'no current epic: Current epic is absent', (f) => typeof f[P] === 'string' && /^# Project: /m.test(f[P]) && !/^Current epic:/m.test(f[P]), { edits: [[P, 'Current epic: E5\n', '']] }],
  ['a Current epic not on the roster', mutate([[P, 'Current epic: E5', 'Current epic: E9']], BOARD), 'current epic E9 does not resolve to a readable roster record headed Epic E9', (f) => /^Current epic: E9$/m.test(f[P]) && !/^\| E9 /m.test(f[P]), { edits: [[P, 'Current epic: E5', 'Current epic: E9']] }],
  ['a Current epic whose record cannot be read', (() => { const f = { ...BOARD }; delete f[EPIC]; return f })(), 'current epic E5 does not resolve to a readable roster record headed Epic E5', (f) => !Object.hasOwn(f, EPIC) && f[P].includes(EPIC), { remove: [EPIC] }],
]
/** A board refusal's tests: boardRows throws its message, and its proof. */
const refusalTests = ([name, files, message, shape, change]) => {
  test(`board B2 refusal: ${name} [1: boardRows throws ${JSON.stringify(message)}]`, () => {
    const model = build(files)
    assert.throws(() => boardRows(model, readerOf(files)), { message })
  })
  proveTest(`board B2 refusal: ${name} [3: the fixture carries that defect and the board fixture does not, and is the board with its declared change, byte for byte]`, files, (f) => {
    frame(f, declared(boardBase(), change))
    assert.ok(shape(f) && !shape(BOARD))
  })
}
for (const row of rows(REFUSALS)) refusalTests(row)

const HEAD = '| phase | record | state | last round |', SEPR = '|---|---|---|---|'
test('board B4: boardText of the rows boardRows gave for the two-lane board is the header, the separator and one four-cell row each, phase, record, state and last round, with no state or wrapper line', () => {
  assert.ok(Array.isArray(boardRowsFirst), 'boardRows gave the two-lane board no rows')
  const text = boardText(boardRowsFirst)
  assert.equal(typeof text, 'string', 'boardText gave no text')
  const lines = text.split('\n').filter(Boolean)
  assert.equal(lines.length, 4)
  assert.ok(lines.every((l) => l.startsWith('|') && !STATE_RE.test(l) && !/^\s*-?\s*\**wrapper:/i.test(l)))
  assert.ok(lines.slice(2).every((l) => l.split(/(?<!\\)\|/).length === 6))
  assert.ok(lines.includes(`| lane-a | ${REC}/lane-a.md | Open | r2 at bbb222 |`) && lines.includes(`| lane-b | ${REC}/lane-b.md | none | none |`))
  assert.equal(lines[0], HEAD)
  assert.equal(lines[1], SEPR)
  assert.equal(text, `${HEAD}\n${SEPR}\n| lane-a | ${REC}/lane-a.md | Open | r2 at bbb222 |\n| lane-b | ${REC}/lane-b.md | none | none |\n`)
})

test('board B4 [3: the expected header names the four cells in B3 order and the separator has four --- cells]', () => {
  assert.equal(HEAD.split('|').slice(1, -1).map((c) => c.trim()).join(), 'phase,record,state,last round')
  assert.ok(SEPR.split('|').slice(1, -1).every((c) => c === '---') && SEPR.split('|').length === 6)
})

const PIPED = [{ phase: 'a|b', record: 'x|y.md', state: 'none', round: 'none' }]
test('board B4: boardText escapes a | in the phase and in the record cell as \\|, keeping four cells', () => {
  const t = boardText(PIPED)
  assert.equal(typeof t, 'string', 'boardText gave no text')
  // The selftest's clause message called boardText on that input again.
  boardText(PIPED)
  assert.ok(t.split('\n').includes('| a\\|b | x\\|y.md | none | none |'))
  assert.equal(t, `${HEAD}\n${SEPR}\n| a\\|b | x\\|y.md | none | none |\n`)
})
test('board B4 [3: that input carries a raw | in two cells]', () => {
  assert.ok(PIPED[0].phase.includes('|') && !PIPED[0].phase.includes('\\|') && PIPED[0].record.includes('|'))
})

// The state cell over the words a record really ends on, each in a one-phase fixture.
const STATE_CASES = [
  ['an Exited state with prose after it', 'state: Exited (round 3 clean at abc)\n', 'Exited', /^state: Exited \(/m],
  ['a bold Shipped state ending in a period', '- **State: Shipped.**\n', 'Shipped', /^- \*\*State: Shipped\.\*\*$/m],
  ['a tab between the state word and its prose', 'state: Paused\tby owner\n', 'Paused', /^state: Paused\tby owner$/m],
  ['a state word with a period inside it and one after it', 'state: v1.2. tagged\n', 'v1.2', /^state: v1\.2\. tagged$/m],
  ['a state word ending in two periods', 'state: Held.. pending\n', 'Held.', /^state: Held\.\. pending$/m],
  ['a state line with no value', 'state:\n', 'none', /^state:$/m],
  ['an empty record file', '', 'none', /^$/],
]
/** A one-phase board's byte frame: the board with its epic naming phase solo and the solo record the text given. */
const soloFrame = (f, recText) => frame(f, declared(boardBase(), { put: { [EPIC]: SOLO_EPIC, [`${REC}/solo.md`]: recText } }))
for (const [name, recText, want, shape] of rows(STATE_CASES)) {
  test(`board B3 state: ${name} [1: boardRows gives the one row with state ${want} and last round none]`, () => {
    const files = solo(recText), r = rowsTry(files)
    // The selftest's clause message evaluated boardRows on this fixture again, a throw caught and ignored.
    rowsAgain(files)
    const rs = rowsHeld(r)
    assert.ok(JSON.stringify(rs[0]) === JSON.stringify({ phase: 'solo', record: `${REC}/solo.md`, state: want, round: 'none' }))
    sameRows(rs, [{ phase: 'solo', record: `${REC}/solo.md`, state: want, round: 'none' }])
  })
  proveTest(`board B3 state: ${name} [3: the record text carries that shape and no round line, and the fixture is the board with the solo epic and that record, byte for byte]`, solo(recText), (f) => {
    soloFrame(f, recText)
    assert.ok(shape.test(recText) && !/round:/i.test(recText) && (recText === '' ? recText.length === 0 : /state:/i.test(recText)))
  })
}

// After the solo boards, as the selftest ran it: boardText of an input holding two | in one cell.
const PIPED2 = [{ phase: 'p', record: 'x|y|z.md', state: 'none', round: 'none' }]
test('board B4: boardText escapes both | in a cell holding two, keeping four cells', () => {
  const t2 = boardText(PIPED2)
  assert.equal(typeof t2, 'string', 'boardText gave no text')
  const p2line = t2.split('\n')[2]
  assert.equal(p2line, '| p | x\\|y\\|z.md | none | none |')
  assert.equal(p2line.split(/(?<!\\)\|/).length, 6)
})
test('board B4 [3: that input holds at least two raw | in one cell]', () => {
  assert.ok((PIPED2[0].record.match(/\|/g) ?? []).length >= 2 && !PIPED2[0].record.includes('\\'))
})

// After the solo boards and that input, as the selftest ran it: the current epic's readable record headed for another epic.
refusalTests(['a current epic whose readable record is headed for another epic', mutate([[EPIC, '# Epic E5: Lanes', '# Epic E9: Lanes']], BOARD), 'current epic E5 does not resolve to a readable roster record headed Epic E5',
  (f) => /^Current epic: E5$/m.test(f[P]) && /^\| E5 \| Lanes \| docs\/epics\/E5\.md \|$/m.test(f[P]) && Object.hasOwn(f, EPIC) && /^# Epic E9: /m.test(f[EPIC]), { edits: [[EPIC, '# Epic E5: Lanes', '# Epic E9: Lanes']] }])

// The record a row reads is the one its Members line declares, never one guessed from Records and the phase name.
const DECLARED_PUT = { [EPIC]: `# Epic E5: Lanes\nState: Open\n\n## Members\n- phase lane-a: archive/custom.md\n`, 'archive/custom.md': 'state: Blocked\n' }
const DECLARED = { ...BOARD, ...DECLARED_PUT }
test('board B3: a row reads the record its Members line declares (archive/custom.md, Blocked), not <Records>/lane-a.md beside it', () => {
  const r = rowsTry(DECLARED)
  // The selftest's clause message evaluated boardRows on this fixture again, a throw caught and ignored.
  rowsAgain(DECLARED)
  const rs = rowsHeld(r)
  assert.ok(JSON.stringify(rs) === JSON.stringify([{ phase: 'lane-a', record: 'archive/custom.md', state: 'Blocked', round: 'none' }]))
  sameRows(rs, [{ phase: 'lane-a', record: 'archive/custom.md', state: 'Blocked', round: 'none' }])
})
/** The declared-record proof on a board fixture: its byte frame, then the shape read from the fixture alone, its own
 *  Records header naming <Records>. */
const declaredProof = (f) => {
  frame(f, declared(boardBase(), { put: DECLARED_PUT }))
  assert.ok(/^- phase lane-a: archive\/custom\.md$/m.test(f[EPIC]) && /^state: Blocked$/m.test(f['archive/custom.md']))
  assert.ok(Object.hasOwn(f, `${REC}/lane-a.md`) && !/Blocked\n?$/.test(f[`${REC}/lane-a.md`]) && !Object.hasOwn(f, `${REC}/custom.md`))
  // The project makes E5, at docs/epics/E5.md, the current epic, and its own Records header is the <Records> those paths sit under.
  const project = f[P]
  assert.equal(typeof project, 'string')
  assert.ok(/^Current epic: E5$/m.test(project) && /^\| E5 \| [^|\n]+ \| docs\/epics\/E5\.md \|$/m.test(project) && /^# Epic E5: /.test(f[EPIC]))
  const records = project.match(/^Records: (.*)$/m)?.[1]
  assert.equal(typeof records, 'string', 'the project has no Records line')
  assert.ok(Object.hasOwn(f, `${records}/lane-a.md`) && !Object.hasOwn(f, `${records}/custom.md`), `<Records> is ${records}`)
  // The two records end on different states, so reading the conventional one would give another row: each is a string,
  // the declared one's last state line is state: Blocked and the conventional one's last state line names no Blocked.
  const declaredRec = f['archive/custom.md'], conventional = f[`${records}/lane-a.md`]
  assert.equal(typeof declaredRec, 'string')
  assert.equal(typeof conventional, 'string')
  const lastState = (t) => t.split('\n').filter((l) => STATE_RE.test(l)).at(-1)
  assert.equal(lastState(declaredRec), 'state: Blocked')
  assert.equal(typeof lastState(conventional), 'string', 'the conventional record has no state line')
  assert.ok(!/Blocked/i.test(lastState(conventional)), 'the conventional record also ends Blocked')
}
proveTest('board B3 [3: with E5 current at docs/epics/E5.md, lane-a declares archive/custom.md (state Blocked) while a different <Records>/lane-a.md, <Records> read from the project\'s Records line, sits beside it and no <Records>/custom.md exists, and the fixture is the board with that epic and record, byte for byte]', DECLARED, declaredProof)

// The current epic found by its roster row: not last on the roster, at a non-canonical path, and with a
// record for another roster ID headed for it listed first.
const E4DOC = `# Epic E4: Other\nState: Open\n\n## Members\n- phase other-x: ${REC}/other-x.md\n`
const EPICS = [
  ['the current epic is first and another epic last on the roster', { ...MULTI, [P]: MULTI[P].replace('| E4 | Other | docs/epics/E4.md |\n| E5 | Lanes | docs/epics/E5.md |', '| E5 | Lanes | docs/epics/E5.md |\n| E4 | Other | docs/epics/E4.md |') },
    (f) => /^\| E5 [^\n]*\n\| E4 /m.test(f[P]) && /^- phase other-x/m.test(f['docs/epics/E4.md']),
    { edits: [[P, '| E4 | Other | docs/epics/E4.md |\n| E5 | Lanes | docs/epics/E5.md |', '| E5 | Lanes | docs/epics/E5.md |\n| E4 | Other | docs/epics/E4.md |']] }],
  ['the current epic\'s record is at a non-canonical path', (() => { const f = { ...MULTI, [P]: MULTI[P].replace('| E5 | Lanes | docs/epics/E5.md |', '| E5 | Lanes | docs/epics/custom.md |'), 'docs/epics/custom.md': MULTI[EPIC] }; delete f[EPIC]; return f })(),
    (f) => /^\| E5 \| Lanes \| docs\/epics\/custom\.md \|$/m.test(f[P]) && /^# Epic E5: /m.test(f['docs/epics/custom.md']) && !Object.hasOwn(f, EPIC),
    { edits: [[P, '| E5 | Lanes | docs/epics/E5.md |', '| E5 | Lanes | docs/epics/custom.md |']], remove: [EPIC], put: { 'docs/epics/custom.md': multiFiles()[EPIC] } }],
  ['a record for another roster ID, headed for the current epic, is listed first', { ...MULTI, 'docs/epics/E4.md': E4DOC.replace('# Epic E4: Other', '# Epic E5: Decoy') },
    (f) => /^\| E4 \| Other \| docs\/epics\/E4\.md \|\n\| E5 /m.test(f[P]) && /^# Epic E5: Decoy/m.test(f['docs/epics/E4.md']) && /^# Epic E5: Lanes/m.test(f[EPIC]),
    { edits: [['docs/epics/E4.md', '# Epic E4: Other', '# Epic E5: Decoy']] }],
]
for (const [name, files, shape, change] of rows(EPICS)) {
  test(`board B2: ${name} [1: boardRows gives the current epic's own rows, lane-z then lane-y]`, () => {
    const r = rowsTry(files)
    // The selftest read into those rows before its clause message's call.
    rowsShape(r)
    // The selftest's clause message evaluated boardRows on this fixture again, a throw caught and ignored.
    rowsAgain(files)
    const rs = rowsHeld(r)
    assert.ok(JSON.stringify(rs.map((r) => r.phase)) === '["lane-z","lane-y"]')
    assert.deepStrictEqual(rs.map((r) => r.phase), ['lane-z', 'lane-y'])
    sameRows(rs, ROWS_ZY)
  })
  proveTest(`board B2: ${name} [3: the fixture has that shape and Current epic E5, and is the E4-first board with its declared change, byte for byte]`, files, (f) => {
    frame(f, declared(multiFiles(), change))
    assert.ok(shape(f) && /^Current epic: E5$/m.test(f[P]))
  })
}

// The last round line, whatever its number, time or result.
const ROUNDS = [
  ['round lines not ascending, an earlier round 9 at a later time and a last round 2', 'round: 9 closed 2026-11-09T09:00:00Z at nine99 blockers 0 alarm 0\nround: 2 closed 2026-11-09T02:00:00Z at two222 blockers 0 alarm 0\n', 'r2 at two222',
    (t) => /^round: 9 closed 2026-11-09T09[^\n]*\nround: 2 closed 2026-11-09T02/m.test(t)],
  ['a last round with a blocker', 'round: 1 closed 2026-11-09T01:00:00Z at one111 blockers 0 alarm 0\nround: 2 closed 2026-11-09T02:00:00Z at two222 blockers 1 alarm 1\n', 'r2 at two222',
    (t) => /\nround: 2 closed \S+ at two222 blockers 1 alarm 1\n$/.test(t)],
]
for (const [name, recText, want, shape] of rows(ROUNDS)) {
  test(`board B3 round: ${name} [1: boardRows gives the one row with state none and last round ${want}]`, () => {
    const files = solo(recText), r = rowsTry(files)
    // The selftest's clause message evaluated boardRows on this fixture again, a throw caught and ignored.
    rowsAgain(files)
    const rs = rowsHeld(r)
    assert.equal(rs[0]?.round, want)
    sameRows(rs, [{ phase: 'solo', record: `${REC}/solo.md`, state: 'none', round: want }])
  })
  proveTest(`board B3 round: ${name} [3: the record text has that shape, and the fixture is the board with the solo epic and that record, byte for byte]`, solo(recText), (f) => {
    soloFrame(f, recText)
    assert.ok(shape(recText))
  })
}

// A | in all four cells, reaching state and last round through boardRows from the record's own lines.
const PIPES_PUT = { [EPIC]: `# Epic E5: Lanes\nState: Open\n\n## Members\n- phase p|q: rec|x.md\n`, 'rec|x.md': 'State: Held|owner.\nround: 1 closed 2026-11-09T01:00:00Z at abc|def blockers 0 alarm 0\n' }
const PIPES = { ...BOARD, ...PIPES_PUT }
test('board B4: a | in the phase, the record, the state word and the round revision is escaped in every column of the row boardText writes from boardRows', () => {
  // The selftest called boardRows on this fixture once and passed its rows, or none where it threw, straight to boardText.
  const r = rowsTry(PIPES)
  const pt = boardText('e' in r ? [] : (r.v ?? []))
  const rs = rowsHeld(r)
  sameRows(rs, [{ phase: 'p|q', record: 'rec|x.md', state: 'Held|owner', round: 'r1 at abc|def' }])
  assert.equal(typeof pt, 'string', 'boardText gave no text')
  const pipeLine = pt.split('\n')[2]
  assert.equal(pipeLine, '| p\\|q | rec\\|x.md | Held\\|owner | r1 at abc\\|def |')
  assert.equal(pipeLine.split(/(?<!\\)\|/).length, 6)
})
proveTest('board B4 [3: the Members line puts a | in the phase and record, and the record puts one in its state word and its round revision, and the fixture is the board with that epic and record, byte for byte]', PIPES, (f) => {
  frame(f, declared(boardBase(), { put: PIPES_PUT }))
  assert.ok(/^- phase p\|q: rec\|x\.md$/m.test(f[EPIC]) && /^State: Held\|owner\.$/m.test(f['rec|x.md']) && /^round: 1 \S+ \S+ at abc\|def /m.test(f['rec|x.md']))
})

// One row per Members line, whatever the lines share.
const DUPS_PUT = { [EPIC]: `# Epic E5: Lanes\nState: Open\n\n## Members\n- phase ghost-b: after twin-a merged\n- phase ghost-a\n- phase twin-b: ${REC}/shared.md\n- phase twin-a: ${REC}/shared.md\n`, [`${REC}/shared.md`]: 'state: Open\n' }
const DUPS = { ...BOARD, ...DUPS_PUT }
test('board B2: two recordless phases and two phases declaring one record give four rows, one per Members line, in Members order', () => {
  const r = rowsTry(DUPS)
  // The selftest read into those rows before its clause message's call.
  rowsShape(r)
  // The selftest's clause message evaluated boardRows on this fixture again, a throw caught and ignored.
  rowsAgain(DUPS)
  const rs = rowsHeld(r)
  assert.ok(JSON.stringify(rs.map((r) => [r.phase, r.record, r.state])) ===
    JSON.stringify([['ghost-b', 'none', 'none'], ['ghost-a', 'none', 'none'], ['twin-b', `${REC}/shared.md`, 'Open'], ['twin-a', `${REC}/shared.md`, 'Open']]))
  sameRows(rs, [
    { phase: 'ghost-b', record: 'none', state: 'none', round: 'none' }, { phase: 'ghost-a', record: 'none', state: 'none', round: 'none' },
    { phase: 'twin-b', record: `${REC}/shared.md`, state: 'Open', round: 'none' }, { phase: 'twin-a', record: `${REC}/shared.md`, state: 'Open', round: 'none' }])
})
proveTest('board B2 [3: that epic has four - phase lines, the first ordered and recordless, the second recordless, the last two declaring one record, none sorted, and the fixture is the board with that epic and record, byte for byte]', DUPS, (f) => {
  frame(f, declared(boardBase(), { put: DUPS_PUT }))
  assert.ok(/^- phase ghost-b: after twin-a merged\n- phase ghost-a\n- phase twin-b: (\S+)\n- phase twin-a: \1\n/m.test(f[EPIC]))
  assert.notEqual(['ghost-b', 'ghost-a'].join(), ['ghost-b', 'ghost-a'].sort().join())
  assert.notEqual(['twin-b', 'twin-a'].join(), ['twin-b', 'twin-a'].sort().join())
})

const DUPNAME_PUT = { [EPIC]: `# Epic E5: Lanes\nState: Open\n\n## Members\n- phase dup: ${REC}/d1.md\n- phase dup: ${REC}/d2.md\n`, [`${REC}/d1.md`]: 'state: Open\n', [`${REC}/d2.md`]: 'state: Blocked\n' }
const DUPNAME = { ...BOARD, ...DUPNAME_PUT }
test('board B2: two Members lines with one phase name give two rows, each reading its own record, Open then Blocked', () => {
  const r = rowsTry(DUPNAME)
  // The selftest read into those rows before its clause message's call.
  rowsShape(r)
  // The selftest's clause message evaluated boardRows on this fixture again, a throw caught and ignored.
  rowsAgain(DUPNAME)
  const rs = rowsHeld(r)
  assert.ok(JSON.stringify(rs.map((r) => [r.phase, r.record, r.state])) === JSON.stringify([['dup', `${REC}/d1.md`, 'Open'], ['dup', `${REC}/d2.md`, 'Blocked']]))
  sameRows(rs, [
    { phase: 'dup', record: `${REC}/d1.md`, state: 'Open', round: 'none' }, { phase: 'dup', record: `${REC}/d2.md`, state: 'Blocked', round: 'none' }])
})
proveTest('board B2 [3: that epic has two - phase dup lines naming different records, Open and Blocked, and the fixture is the board with that epic and those records, byte for byte]', DUPNAME, (f) => {
  frame(f, declared(boardBase(), { put: DUPNAME_PUT }))
  assert.ok(/^- phase dup: (\S+)\n- phase dup: (?!\1\n)\S+\n/m.test(f[EPIC]) && /^state: Open$/m.test(f[`${REC}/d1.md`] ?? '') && /^state: Blocked$/m.test(f[`${REC}/d2.md`] ?? ''))
})

// ---------------------------------------------------------------- readCodex: unknown whenever anything could not be read

const good = path.join(tmp, 'good'); writeTree(good, GOOD)
// The selftest's good tree, which also holds docs/records, as its readers ran on it.
const GOOD_RECORDS = { 'docs/records/p3.md': 'state: Blocked\nnotes\nstate: Open\n', 'docs/records/p1.md': 'state: Open\nstate: Shipped\n', 'docs/records/gate1.out': 'x', 'docs/records/gate2.out': 'y', 'docs/records/gate2.out.result': 'exit=0\n' }
writeTree(good, GOOD_RECORDS)
const stateDir = (name, make) => { const sd = path.join(tmp, `codex-${name}`); fs.mkdirSync(sd); make(sd); return sd }
const jobsDir = (sd, d = 'good-1') => { const j = path.join(sd, d, 'jobs'); fs.mkdirSync(j, { recursive: true }); return j }
const job = (j, f, body) => fs.writeFileSync(path.join(j, f), typeof body === 'string' ? body : JSON.stringify(body))
// Each state dir's files as written: a job object is written as its JSON text.
const HEALTHY_JOBS = {
  'good-1/jobs/a.json': { id: 'job-1', status: 'running', workspaceRoot: good },
  'good-1/jobs/b.json': { id: 'job-2', status: 'completed', workspaceRoot: good },
  'good-1/jobs/c.json': { id: 'job-3', status: 'running', workspaceRoot: '/elsewhere' },
  'other-1/jobs/x.json': '{',                                                    // another workspace's broken record
}
const MID_WRITE = '{"id": "job-1", "status": "runn'
const jobText = (body) => (typeof body === 'string' ? body : JSON.stringify(body))
const healthy = stateDir('healthy', (sd) => {
  const j = jobsDir(sd)
  job(j, 'a.json', HEALTHY_JOBS['good-1/jobs/a.json'])
  job(j, 'b.json', HEALTHY_JOBS['good-1/jobs/b.json'])
  job(j, 'c.json', HEALTHY_JOBS['good-1/jobs/c.json'])
  fs.mkdirSync(path.join(sd, 'good-2'))                                          // a matching directory with no jobs yet
  job(jobsDir(sd, 'other-1'), 'x.json', HEALTHY_JOBS['other-1/jobs/x.json'])
})
const jobsIsFile = stateDir('jobs-file', (sd) => { fs.mkdirSync(path.join(sd, 'good-1')); fs.writeFileSync(path.join(sd, 'good-1', 'jobs'), '') })
const jobIsDir = stateDir('job-dir', (sd) => { fs.mkdirSync(path.join(jobsDir(sd), 'a.json')) })
const midWrite = stateDir('mid-write', (sd) => job(jobsDir(sd), 'a.json', MID_WRITE))

test('codex [2]: readCodex on a state dir holding a running, a completed and another workspace\'s job, a matching directory with no jobs and another workspace\'s broken record returns [job-1 running], not throwing', () => {
  const r = attempt(() => readCodex(good, healthy))
  // The selftest read the healthy state dir again here (its clause message, a throw caught and ignored), before any broken one.
  try { readCodex(good, healthy) } catch {}
  const jobs = held(r)
  assert.ok(JSON.stringify(jobs) === JSON.stringify(['job-1 running']))
  assert.deepStrictEqual(jobs, ['job-1 running'])
})

// Each state dir readCodex must throw on, and the error it throws.
const CODEX_THROWS = [
  ['a jobs path that is a file', jobsIsFile, { code: 'ENOTDIR' }],
  ['a job file that is a directory', jobIsDir, { code: 'EISDIR' }],
  ['a job file cut off mid-write', midWrite, { name: 'SyntaxError' }],
]
test('codex [1]: readCodex throws on a jobs path that is a file (ENOTDIR), a job file that is a directory (EISDIR) and a job file that does not parse (SyntaxError)', () => {
  // The selftest read the state dirs in order, each throw caught, and stopped at the first answer that was not a throw or
  // a string; its clause message then read each state dir a second time (a throw caught and ignored), so the status test
  // below reads the jobs-path-is-a-file dir for the third time, as the selftest's did.
  const first = []
  for (const [name, sd, err] of rows(CODEX_THROWS)) {
    const r = attempt(() => readCodex(good, sd))
    first.push([name, r, err])
    if (!('e' in r) && typeof r.v !== 'string') break
  }
  for (const [, sd] of CODEX_THROWS) try { readCodex(good, sd) } catch {}
  for (const [name, r, err] of first) assert.throws(() => { if ('e' in r) throw r.e }, err, name)
  assert.equal(first.length, CODEX_THROWS.length)
})

test('codex [3: the fixtures carry their defects on disk, and each state dir holds exactly its declared job files, byte for byte]', () => {
  diskFrame(healthy, Object.fromEntries(Object.entries(HEALTHY_JOBS).map(([k, v]) => [k, jobText(v)])))
  diskFrame(jobsIsFile, { 'good-1/jobs': '' })
  diskFrame(jobIsDir, {})
  diskFrame(midWrite, { 'good-1/jobs/a.json': MID_WRITE })
  assert.ok(statAfter(path.join(jobsIsFile, 'good-1', 'jobs')).isFile())
  assert.ok(statAfter(path.join(jobIsDir, 'good-1', 'jobs', 'a.json')).isDirectory())
  assert.throws(() => JSON.parse(fs.readFileSync(path.join(midWrite, 'good-1', 'jobs', 'a.json'), 'utf8')))
  assert.ok(statAfter(path.join(midWrite, 'good-1', 'jobs', 'a.json')).isFile())
  const cut = textAfter(path.join(midWrite, 'good-1', 'jobs', 'a.json'))
  assert.throws(() => JSON.parse(cut), SyntaxError)
  assert.ok(statAfter(path.join(healthy, 'good-2')).isDirectory(), 'the matching directory good-2 is not there')
  assert.ok(!fs.existsSync(path.join(healthy, 'good-2', 'jobs')))
  assert.equal(path.basename(good), 'good')
})

test('codex [1]: statusLines with readCodex on a jobs path that is a file as its codex reader prints codex jobs: unknown', () => {
  const sl = statusLines(build(GOOD), { records: () => null, seats: () => null, codex: () => readCodex(good, jobsIsFile) })
  arr(sl, 'statusLines\'s lines')
  assert.ok(sl.includes('codex jobs: unknown'))
  assert.deepStrictEqual(sl, [...STATUS_HEAD(), ...ALL_UNKNOWN()])
})

// ---------------------------------------------------------------- readRecords: headings, both state-line forms, the depth bound, Members records

const recRoot = path.join(tmp, 'records'), rel = 'recs'
const REC_FILES = {
  'recs/alpha.md': '    # an indented line is not a heading\n# Phase alpha\n\nState: Blocked\nnotes\n## Later heading\nState: Open\n-State: Exited\n',
  'recs/beta.md': '# Phase beta\n\n- **State: Open.** waiting on a ruling\n',
  'recs/done.md': '# Phase done\n\n- **State: Open.**\n- **State: Exited.** certified\n',
  'recs/bare.md': 'state: Open\n',
  'recs/blocked.md': '# Phase blocked\n\nState: Open\nState: Blocked\n',
  'recs/boldkey.md': '# Phase boldkey\n\n**State:** Blocked. Q1 is unanswered.\n',
  'recs/g-pending.out': 'x', 'recs/g-red.out': 'y',
  'recs/sub/wrapped.md': '# Phase wrapped\nwrapper: doctrine-code\n- State: Open\n',
  'recs/sub/unwrapped.md': '# Copy unwrapped\n- State: Open\n',
  'recs/sub/wrapped-done.md': '# Phase wrapped done\nwrapper: doctrine-code\n- State: Open\n- State: Exited\n',
  'recs/sub/deep/wrapped.md': '# Deep wrapped\nwrapper: doctrine-code\n- State: Open\n',
  'recs/sub/deep/member.md': '# Phase member deep\n- State: Blocked. Q2 open\n',
}
const REC_ELSEWHERE = { 'elsewhere/linked.md': '# Phase linked\nState: Open\n', 'elsewhere/dir/wrapped.md': '# Phase linked dir\nwrapper: doctrine-code\nState: Blocked\n' }
const SEALED = '# Phase sealed\nState: Open\n'
writeTree(recRoot, REC_FILES)
fs.mkdirSync(path.join(recRoot, 'recs/g-red.out.result'))
fs.mkdirSync(path.join(recRoot, 'recs/sub/locked')); fs.chmodSync(path.join(recRoot, 'recs/sub/locked'), 0o000)
fs.mkdirSync(path.join(recRoot, 'recs/locked1')); fs.chmodSync(path.join(recRoot, 'recs/locked1'), 0o000)
writeTree(recRoot, REC_ELSEWHERE)
fs.symlinkSync('../elsewhere/linked.md', path.join(recRoot, 'recs/link.md')); fs.symlinkSync('../elsewhere/dir', path.join(recRoot, 'recs/linkdir'))
fs.symlinkSync('../elsewhere/gone.md', path.join(recRoot, 'recs/dangling.md')); fs.symlinkSync('../elsewhere/gone', path.join(recRoot, 'recs/danglingdir'))
fs.writeFileSync(path.join(recRoot, 'recs/sealed.md'), SEALED); fs.chmodSync(path.join(recRoot, 'recs/sealed.md'), 0o000)
const recMembers = [path.join(rel, 'sub/deep/member.md'), path.join(rel, 'beta.md'), path.join(rel, 'sub/deep/missing.md')]
const recMembers2 = [path.join(rel, 'dangling.md')]
const readRec = () => readRecords(recRoot, rel, recMembers)
/** The one readRecords result over recMembers that every records test below reads, as the selftest's one rec: the first records test makes the call. */
let recFirst
const firstRec = () => {
  assert.ok(recFirst, 'the first readRecords call returned nothing')
  assert.ok(Array.isArray(recFirst.open) && Array.isArray(recFirst.unknown), 'the first readRecords result has no open or no unknown list')
  return recFirst
}
/** The open rows as <name>: <line>, failing an assertion first when the result holds no list of row objects. */
const openOf = (rec) => {
  assert.ok(Array.isArray(rec.open) && rec.open.every((r) => r !== null && typeof r === 'object'), 'readRecords gave no list of open rows')
  return rec.open.map((r) => `${r.name}: ${r.line}`)
}
const REC_WHOLE = {
  open: [
    { name: 'Phase member deep', line: '- State: Blocked. Q2 open' },
    { name: 'Phase beta', line: '- **State: Open.** waiting on a ruling' },
    { name: 'Phase alpha', line: 'State: Open' },
    { name: path.join(rel, 'bare.md'), line: 'state: Open' },
    { name: 'Phase blocked', line: 'State: Blocked' },
    { name: 'Phase boldkey', line: '**State:** Blocked. Q1 is unanswered.' },
    { name: 'Phase linked', line: 'State: Open' },
    { name: 'Phase linked dir', line: 'State: Blocked' },
    { name: 'Phase wrapped', line: '- State: Open' },
  ],
  unknown: [path.join(rel, 'dangling.md'), path.join(rel, 'danglingdir'), path.join(rel, 'locked1', path.sep), path.join(rel, 'sealed.md'), path.join(rel, 'sub/deep/missing.md')],
}

test('records [1]: readRecords over the fixture Records, with three Members paths, does not throw though a directory two down and the one depth-1 directory cannot be listed and a result path is a directory, and returns no gates key and the whole expected value on that first read', () => {
  const rec = recFirst = noThrow(readRec)
  assert.ok(rec, 'readRecords returned nothing')
  obj(rec, 'readRecords\'s result')
  assert.ok(!('gates' in rec))
  assert.deepStrictEqual(Object.keys(rec), ['open', 'unknown'])
  assert.deepStrictEqual(rec, REC_WHOLE)
})

test('records [1]: an open record is named by its first heading, not an indented # line; the bold list form of a state line is read; a dash with no space is not a state line', () => {
  const open = openOf(firstRec())
  assert.ok(open.includes('Phase alpha: State: Open'))
  assert.ok(open.includes('Phase beta: - **State: Open.** waiting on a ruling'))
})

test('records [2]: a record whose last state line is Exited (bold form too) is not open, one ending Blocked is, and one with no heading keeps its path', () => {
  const open = openOf(firstRec())
  assert.ok(!open.some((l) => l.includes('Phase done')))
  assert.ok(open.includes('Phase blocked: State: Blocked'))
  assert.ok(open.includes(`${path.join(rel, 'bare.md')}: state: Open`))
})

test('records [2]: a state line with only its key in bold (**State:** Blocked.) is read, so that record is open', () => {
  assert.ok(openOf(firstRec()).includes('Phase boldkey: **State:** Blocked. Q1 is unanswered.'))
})

test('records [1]: one directory down a wrapped record is listed and an unwrapped copy is not', () => {
  const open = openOf(firstRec())
  assert.ok(open.includes('Phase wrapped: - State: Open'))
  assert.ok(!open.some((l) => l.includes('Copy unwrapped')))
})

test('records [2]: one directory down a wrapped record whose last state is Exited is not open', () => {
  assert.ok(!openOf(firstRec()).some((l) => l.includes('Phase wrapped done')))
})

test('records [1]: two directories down a wrapped record is not read, and an unwrapped one a Members line names is listed', () => {
  const open = openOf(firstRec())
  assert.ok(!open.some((l) => l.includes('Deep wrapped')))
  assert.ok(open.includes('Phase member deep: - State: Blocked. Q2 open'))
})

test('records [1]: a Members record the walk also finds (beta) is listed once, and a Members path that does not exist is unknown', () => {
  const rec = firstRec()
  assert.equal(openOf(rec).filter((l) => l.startsWith('Phase beta')).length, 1)
  assert.ok(rec.unknown.includes(path.join(rel, 'sub/deep/missing.md')))
})

test('records [1]: a depth-0 record it cannot read and a depth-1 directory it cannot list are unknown, five unknown rows in all', () => {
  const rec = firstRec()
  assert.ok(rec.unknown.includes(path.join(rel, 'sealed.md')))
  assert.ok(rec.unknown.includes(path.join(rel, 'locked1', path.sep)))
  assert.equal(rec.unknown.length, 5)
})

test('records [1]: a symlinked record at depth 0 and a symlinked directory holding a wrapped record are followed and listed', () => {
  const open = openOf(firstRec())
  assert.ok(open.includes('Phase linked: State: Open'))
  assert.ok(open.includes('Phase linked dir: State: Blocked'))
})

test('records [1]: a dangling link named .md and a dangling link at depth 0 are unknown', () => {
  const rec = firstRec()
  assert.ok(rec.unknown.includes(path.join(rel, 'dangling.md')))
  assert.ok(rec.unknown.includes(path.join(rel, 'danglingdir')))
})

test('records [1]: a dangling link the walk finds and a Members line also names is unknown once', () => {
  assert.deepStrictEqual(rows(recMembers2), [path.join(rel, 'dangling.md')])
  const rec2 = noThrow(() => readRecords(recRoot, rel, recMembers2))
  assert.ok(rec2, 'the second readRecords call returned nothing')
  assert.ok(Array.isArray(rec2.unknown), 'the second readRecords result has no unknown list')
  assert.equal(rec2.unknown.filter((u) => u === path.join(rel, 'dangling.md')).length, 1)
  assert.deepStrictEqual(rec2.unknown, REC_WHOLE.unknown.filter((u) => u !== path.join(rel, 'sub/deep/missing.md')))
})

test('records [1]: unknown rows come out sorted, the Members path that cannot be read among the ones the walk found', () => {
  const rec = firstRec()
  assert.ok(JSON.stringify(rec.unknown) === JSON.stringify([...rec.unknown].sort()))
  assert.deepStrictEqual(rec.unknown, [...rec.unknown].sort())
})

test('records [1/2]: after the second Members read, the first readRecords result still has no gates key and is the whole expected value: Members records first in Members order, then the walk\'s in path order, and the five unknown rows sorted', () => {
  const rec = firstRec()
  // The selftest asked 'gates' in rec after the second read, as here; in sees a key Object.keys does not.
  assert.ok(!('gates' in rec))
  assert.deepStrictEqual(rec, REC_WHOLE)
})

const cannot = (read) => { try { read(); return false } catch { return true } }
test('records [3: the sealed record, a file, and the depth-1 directory and the directory two down, directories, are there and refuse their read with EACCES; the modes are then restored, and the sealed record is its declared text, and the tree holds exactly its declared regular files, byte for byte]', () => {
  assert.ok(cannot(() => fs.readFileSync(path.join(recRoot, 'recs/sealed.md'))))
  assert.ok(cannot(() => fs.readdirSync(path.join(recRoot, 'recs/locked1'))))
  assert.ok(cannot(() => fs.readdirSync(path.join(recRoot, 'recs/sub/locked'))))
  // Each is there with its type and refuses with EACCES, so a path that is missing or of another type proves nothing.
  assert.ok(lstatAfter(path.join(recRoot, 'recs/sealed.md')).isFile(), 'sealed.md is not a file')
  assert.ok(lstatAfter(path.join(recRoot, 'recs/locked1')).isDirectory() && lstatAfter(path.join(recRoot, 'recs/sub/locked')).isDirectory(), 'a locked directory is not a directory')
  assert.throws(() => fs.readFileSync(path.join(recRoot, 'recs/sealed.md')), { code: 'EACCES' })
  assert.throws(() => fs.readdirSync(path.join(recRoot, 'recs/locked1')), { code: 'EACCES' })
  assert.throws(() => fs.readdirSync(path.join(recRoot, 'recs/sub/locked')), { code: 'EACCES' })
  fs.chmodSync(path.join(recRoot, 'recs/sub/locked'), 0o755); fs.chmodSync(path.join(recRoot, 'recs/locked1'), 0o755); fs.chmodSync(path.join(recRoot, 'recs/sealed.md'), 0o644)
  // Its modes restored, the sealed record is its declared text, byte for byte.
  assert.ok(textAfter(path.join(recRoot, 'recs/sealed.md')) === SEALED, 'byte frame: recs/sealed.md is not its declared text')
  diskFrame(recRoot, { ...REC_FILES, ...REC_ELSEWHERE, 'recs/sealed.md': SEALED })
})

test('records [3: the fixture carries both state-line forms, a closed record, the depth-1 and depth-2 cases, a result path that is a directory, and the linked, linked-directory and dangling symlinks, and its tree holds exactly its declared regular files, byte for byte]', () => {
  diskFrame(recRoot, { ...REC_FILES, ...REC_ELSEWHERE, 'recs/sealed.md': SEALED })
  const read = (r) => textAfter(path.join(recRoot, r))
  assert.ok(/^- \*\*State: Open\.\*\*/m.test(read('recs/beta.md')))
  assert.ok(/^ +# /.test(read('recs/alpha.md')) && read('recs/alpha.md').trimEnd().endsWith('-State: Exited'))
  assert.ok(read('recs/done.md').trimEnd().endsWith('certified'))
  assert.ok(/^wrapper: /m.test(read('recs/sub/wrapped.md')) && !/wrapper:/.test(read('recs/sub/unwrapped.md')))
  assert.ok(/^wrapper: /m.test(read('recs/sub/deep/wrapped.md')) && !/wrapper:/.test(read('recs/sub/deep/member.md')))
  assert.ok(!fs.existsSync(path.join(recRoot, 'recs/sub/deep/missing.md')) && statAfter(path.join(recRoot, 'recs/g-red.out.result')).isDirectory())
  for (const l of ['recs/link.md', 'recs/linkdir', 'recs/dangling.md', 'recs/danglingdir']) assert.ok(lstatAfter(path.join(recRoot, l)).isSymbolicLink(), l)
  assert.ok(!fs.existsSync(path.join(recRoot, 'recs/dangling.md')) && !fs.existsSync(path.join(recRoot, 'recs/danglingdir')))
  assert.ok(/^wrapper: /m.test(read('elsewhere/dir/wrapped.md')))
  // The links resolve to what they claim: link.md to a file, linkdir to a directory holding the wrapped record.
  assert.ok(statAfter(path.join(recRoot, 'recs/link.md')).isFile(), 'link.md does not resolve to a file')
  assert.ok(statAfter(path.join(recRoot, 'recs/linkdir')).isDirectory(), 'linkdir does not resolve to a directory')
  assert.ok(statAfter(path.join(recRoot, 'recs/linkdir/wrapped.md')).isFile() && /^wrapper: /m.test(read('recs/linkdir/wrapped.md')))
})

test('records [1]: readRecords throws on a Records directory that does not exist', () => {
  assert.throws(() => readRecords(recRoot, 'nope'))
})

// ---------------------------------------------------------------- memberRecords and ordering cycles

test('records [1]: memberRecords returns p1\'s declared two-deep path docs/records/x/y/p1.md, p9\'s docs/records/p1.md and E3\'s p3, and none for the pathless p2', () => {
  const model = build(mutate([['docs/epics/E1.md', '- phase p1: docs/records/p1.md', '- phase p1: docs/records/x/y/p1.md\n- phase p9: docs/records/p1.md']]))
  const got = memberRecords(model)
  // The selftest sorted that result and compared it before its clause message's call.
  const paths = arr(got, 'memberRecords\'s paths').sort()
  const same = JSON.stringify(paths) === JSON.stringify(['docs/records/p1.md', 'docs/records/p3.md', 'docs/records/x/y/p1.md'])
  // The selftest's clause message called memberRecords on that model again; its result is not read.
  memberRecords(model)
  assert.ok(same)
  assert.deepStrictEqual(paths, ['docs/records/p1.md', 'docs/records/p3.md', 'docs/records/x/y/p1.md'])
})

test('members [1]: with p1 and p2 ordered after each other and p3 after p1, check reports p1 and p2 as ordered on a cycle and not p3, and the whole finding list is those two and p3 named in no Coverage', () => {
  const leadIn = run(mutate([[E1, '- phase p1: docs/records/p1.md\n- phase p2\n', '- phase p1: after p2 merged\n- phase p2: after p1 merged\n- phase p3: after p1 merged\n']]))
  // The selftest read into that list before its clause message printed it.
  objs(leadIn, 'check\'s finding list')
  printed(leadIn)
  for (const n of ['p1', 'p2']) assert.ok(leadIn.some((f) => f.message.startsWith(`phase ${n} of epic E1 is ordered after`)), n)
  assert.ok(!leadIn.some((f) => f.message.startsWith('phase p3 of epic E1 is ordered after')))
  assert.deepStrictEqual(leadIn, [
    { path: E1, line: 19, rule: 'members', message: 'phase p1 of epic E1 is ordered after p2, which closes a cycle' },
    { path: E1, line: 20, rule: 'members', message: 'phase p2 of epic E1 is ordered after p1, which closes a cycle' },
    { path: E1, line: 21, rule: 'coverage', message: 'phase member p3 of Done epic E1 is named in no Done means item\'s Coverage' }])
})

test('members [1]: memberRecords keeps p2\'s record path without its ordering clause, and the clauses of p4, p5 and p6 read as no path', () => {
  const joint = build(mutate([[E1, '- phase p2\n', '- phase p2: docs/records/p2.md after p1 merged\n- phase p4: after p1 merged\n- phase p5: after p1\n- phase p6: After p1 merged\n']]))
  const got = memberRecords(joint)
  // The selftest sorted that result and compared it before its clause message's call.
  const paths = arr(got, 'memberRecords\'s paths').sort()
  const same = JSON.stringify(paths) === JSON.stringify(['docs/records/p1.md', 'docs/records/p2.md', 'docs/records/p3.md'])
  // The selftest's clause message called memberRecords on that model again; its result is not read.
  memberRecords(joint)
  assert.ok(same)
  assert.deepStrictEqual(paths, ['docs/records/p1.md', 'docs/records/p2.md', 'docs/records/p3.md'])
})

// After the selftest's own memberRecords reads above, the deep p1 and then the joint model: here a phase p8 declares the
// deep path beside p1 and p9.
test('records [1]: memberRecords returns every record path an epic Members line names, once each (p1 and p9 share one), and none for a phase with no path', () => {
  const model = build(mutate([['docs/epics/E1.md', '- phase p1: docs/records/p1.md', '- phase p1: docs/records/p1.md\n- phase p8: docs/records/x/y/p1.md\n- phase p9: docs/records/p1.md']]))
  assert.deepStrictEqual(arr(memberRecords(model), 'memberRecords\'s paths').sort(), ['docs/records/p1.md', 'docs/records/p3.md', 'docs/records/x/y/p1.md'])
})

// ---------------------------------------------------------------- trackedRoot: seats and codex jobs are read for the repo the project tracks

const withTracks = (v) => build(mutate([[P, 'Records: docs/records', `Records: docs/records\nTracks: ${v}`]]))
const realTmp = fs.realpathSync(tmp), code = path.join(realTmp, 'code'); fs.mkdirSync(code); fs.symlinkSync(code, path.join(realTmp, 'codelink'))
// The tracking root's real path, saved before any trackedRoot call as the selftest saved it.
const goodReal = fs.realpathSync(good)
/** What the selftest's answer made of a trackedRoot call: its root, or `threw <code or name>` for a throw. */
const answerOf = (r) => ('e' in r ? `threw ${r.e?.code || r.e?.name}` : r.v)

/** The selftest's resolve clause on a tracking root: each model built just before its call, the calls stopping at the
 *  first answer that is not the code root, then its clause message's evaluations of the relative and absolute cases,
 *  each throw caught and ignored, and only then the assertions. */
const tracksResolve = (root) => {
  const got = []
  for (const v of ['../code', code, '../codelink']) { const m = withTracks(v), r = attempt(() => trackedRoot(root, m)); got.push(r); if (answerOf(r) !== code) break }
  { const m = withTracks('../code'); try { trackedRoot(root, m) } catch {} }
  { const m = withTracks(code); try { trackedRoot(root, m) } catch {} }
  for (const r of got) assert.equal(held(r), code)
  assert.equal(got.length, 3)
}
/** The selftest's no-Tracks clause on a tracking root: the call, its clause message's second evaluation (a throw caught
 *  and ignored), then the root's real path saved before any call, and the real path read after. */
const tracksNone = (root, realRoot) => {
  const model = build(GOOD), r = attempt(() => trackedRoot(root, model))
  { const m = build(GOOD); try { trackedRoot(root, m) } catch {} }
  const got = held(r)
  assert.equal(got, realRoot)
  assert.equal(got, afterRun(fs.realpathSync, root))
}
/** The selftest's codex clause on a tracking root: readCodex on what its answer made of trackedRoot, then, only where
 *  that listed the code-root job, readCodex on the tracking root, and only then the assertions. */
const tracksCodex = (root, sd) => {
  const m = withTracks('../code'), r = attempt(() => trackedRoot(root, m))
  const jobs = readCodex(answerOf(r), sd)
  const listed = JSON.stringify(jobs) === JSON.stringify(['job-code queued'])
  const none = listed ? readCodex(root, sd) : undefined
  held(r)
  assert.ok(listed)
  assert.deepStrictEqual(jobs, ['job-code queued'])
  arr(none, 'readCodex\'s jobs for the tracking root')
  assert.ok(none.length === 0)
  assert.deepStrictEqual(none, [])
}

/** The selftest's missing-or-file clause on a tracking root: both calls, each model built just before its call and each
 *  throw caught, then the selftest's predicate on both answers, then each throw's code or message. */
const tracksBad = (root) => {
  const nowhere = withTracks('../nowhere'), rn = attempt(() => trackedRoot(root, nowhere))
  const file = withTracks(P), rf = attempt(() => trackedRoot(root, file))
  assert.ok([rn, rf].map((r) => String(answerOf(r))).every((a) => a.startsWith('threw')))
  assert.throws(() => { if ('e' in rn) throw rn.e }, { code: 'ENOENT' })
  assert.throws(() => { if ('e' in rf) throw rf.e }, { message: `${P} is not a directory` })
}

test('tracks [1]: trackedRoot resolves a relative Tracks path against the tracking root, keeps an absolute one, and resolves a symlinked one to its real path', () => {
  tracksResolve(good)
})

test('tracks [2]: with no Tracks line trackedRoot returns the tracking root\'s real path', () => {
  tracksNone(good, goodReal)
})

test('tracks [1]: trackedRoot throws on a Tracks path that does not exist (ENOENT) and on one that is a file', () => {
  tracksBad(good)
})

test('tracks [3: code is a directory, codelink a symlink whose real path is code\'s, nowhere absent, the project file a file, GOOD has no Tracks line, and the tracking root good holds docs/records with p3.md, its regular files GOOD\'s and its records\' declared texts, byte for byte, and code none]', () => {
  assert.ok(statAfter(code).isDirectory() && lstatAfter(path.join(realTmp, 'codelink')).isSymbolicLink())
  assert.equal(afterRun(fs.realpathSync, path.join(realTmp, 'codelink')), afterRun(fs.realpathSync, code))
  assert.ok(!fs.existsSync(path.join(tmp, 'nowhere')) && statAfter(path.join(good, P)).isFile() && !/^Tracks:/m.test(GOOD[P]))
  assert.equal(path.basename(good), 'good')
  assert.ok(statAfter(path.join(good, 'docs/records')).isDirectory() && statAfter(path.join(good, 'docs/records/p3.md')).isFile())
  diskFrame(good, { ...GOOD, ...GOOD_RECORDS })
  diskFrame(code, {})
})

test('tracks [1]: readCodex lists a job whose workspaceRoot is the code root for the tracked root, and none for the tracking root', () => {
  const sd = path.join(tmp, 'codex-tracks'), j = path.join(sd, 'code-1', 'jobs'); fs.mkdirSync(j, { recursive: true })
  fs.writeFileSync(path.join(j, 'a.json'), JSON.stringify({ id: 'job-code', status: 'queued', workspaceRoot: code }))
  tracksCodex(good, sd)
})

// The selftest ran every tracks clause on the CLI's good tree, which also holds docs/records: the same clauses on a copy of that tree.
const goodRec = path.join(tmp, 'good-records'); writeTree(goodRec, GOOD)
writeTree(goodRec, GOOD_RECORDS)
const goodRecReal = fs.realpathSync(goodRec)

test('tracks [1] on a tracking root holding docs/records: trackedRoot resolves a relative Tracks path against that root, keeps an absolute one, and resolves a symlinked one to its real path', () => {
  tracksResolve(goodRec)
})

test('tracks [2] on a tracking root holding docs/records: with no Tracks line trackedRoot returns that root\'s real path, not its docs/records', () => {
  tracksNone(goodRec, goodRecReal)
})

test('tracks [1] on a tracking root holding docs/records: trackedRoot throws on a Tracks path that does not exist (ENOENT) and on one that is a file', () => {
  tracksBad(goodRec)
})

test('tracks [1] on a tracking root holding docs/records: readCodex lists the code-root job for the tracked root, and none for that tracking root', () => {
  const sd = path.join(tmp, 'codex-tracks-records'), j = path.join(sd, 'code-1', 'jobs'); fs.mkdirSync(j, { recursive: true })
  fs.writeFileSync(path.join(j, 'a.json'), JSON.stringify({ id: 'job-code', status: 'queued', workspaceRoot: code }))
  tracksCodex(goodRec, sd)
})

test('tracks [3: the tracking root holding docs/records has its project file a file and docs/records a directory holding p3.md, and nowhere beside it is absent, and its regular files are GOOD\'s and its records\' declared texts, byte for byte]', () => {
  assert.ok(statAfter(path.join(goodRec, P)).isFile())
  assert.ok(statAfter(path.join(goodRec, 'docs/records')).isDirectory() && statAfter(path.join(goodRec, 'docs/records/p3.md')).isFile())
  assert.ok(!fs.existsSync(path.join(tmp, 'nowhere')))
  diskFrame(goodRec, { ...GOOD, ...GOOD_RECORDS })
})

// ---------------------------------------------------------------- T-counts, the counting table
{
  const epic = ({ target = 'Certification target: aaa111\n', rulings = '', ret = '', extra = '', state = 'Open', check = 'Combined check: npm test ; pass when it exits 0\n' }) =>
    `# Epic E9: T-counts\nState: ${state}\n${target}${check}\n## What this is\nt.\n\n## Done means\n### D9\n- Outcome: o\n- Type: T1\n- Check: c\n- Control: k\n- Evidence: e\n- Coverage: p9: satisfy\n\n### D8\n- Outcome: o\n- Type: T1\n- Check: c\n- Control: k\n- Evidence: e\n- Coverage: p9: satisfy\n\n## Members\n- phase p9\n\n## Rulings and returns\n### E9-R1 ruling, 2026-09-14T10:00:00Z\nKind: baseline\nItems: D9\nBy: owner\n> approved: the combined check is npm test ; pass when it exits 0.\n${rulings}${ret}${extra}`
  const RET = (fields, results = '- D9: PASS, evidence: e\n') => `\n### E9-X1 return, 2026-09-14T11:00:00Z\n${fields}Seat: reviewer\n${results}`
  const PROJ = `# Project: t\nState: Ruled\nCurrent epic: E9\nCertification target: none\nRecords: .doctrine/records\n\n## End state\n### ES9\n- Outcome: o\n- Type: T1\n- Check: c\n- Control: k\n- Evidence: e\n- Coverage: satisfy E9\n\n## Never becomes\n- nothing\n\n## Epics\n| ID | Title | Record |\n|---|---|---|\n| E9 | T-counts | docs/epics/E9.md |\n\n## Open issues\n| Issue | Destination |\n|---|---|\n\n## History\n- none\n\n## Rulings and returns\n### P-R1 ruling, 2026-09-14T09:00:00Z\nKind: baseline\nItems: ES9\nBy: owner\n> approved\n`
  const DMC = '\n### E9-R2 ruling, 2026-09-14T10:30:00Z\nKind: done-means-change\nItems: D9\nBy: owner\n> changed\n\n### E9-R3 ruling, 2026-09-14T10:31:00Z\nKind: impact\nItems: D9\nBy: owner\n> impact accepted\n'
  const REG = (item, id = 'E9-G1') => `\n### ${id} regression, 2026-09-14T12:00:00Z\nItem: ${item}\nFound by: exit pass\n> broke\n`
  const findingsOf = (files) => {
    const model = modelFrom(files[PROJECT_PATH], (rel) => (Object.hasOwn(files, rel) ? files[rel] : null))
    return check(model, (rel) => Object.hasOwn(files, rel))
  }
  /** Whether a finding list reports the return's missing Combined check result line, which it does only for a counting return. */
  const counted = (found) => found.some((f) => f.message.includes('has no Combined check result line'))
  // Each row: what it changes from the row above's baseline shape, and whether the return counts.
  const ROWS = [
    ['target aaa111, baseline current, revision aaa111, no regression', {}, true],
    // Row 2 does not pin the `!target` half on its own: with no target, the revision test would reject
    // this return anyway. The known-good fixture 'a return whose epic has no certification target' is
    // what pins it, and row 3 is what pins `=== 'none'`.
    ['no Certification target header at all', { target: '' }, false],
    ['Certification target: none, revision none', { target: 'Certification target: none\n', ret: RET('Baseline: E9-R1\nRevision: none\n') }, false],
    ['revision does not equal the target', { ret: RET('Baseline: E9-R1\nRevision: zzz999\n') }, false],
    ['no Revision field at all', { ret: RET('Baseline: E9-R1\n') }, false],
    ['baseline is not the current one, the done-means-change E9-R2 and its impact ruling E9-R3 after it', { rulings: DMC, ret: RET('Baseline: E9-R1\nRevision: aaa111\n') }, false],
    ['baseline IS the current one, the done-means-change E9-R2, with its impact ruling E9-R3 after it', { rulings: DMC, ret: RET('Baseline: E9-R2\nRevision: aaa111\n') }, true],
    ['a regression against the return\'s item comes after it', { extra: REG('D9') }, false],
    ['a regression against the return\'s item comes BEFORE it', { rulings: REG('D9'), ret: RET('Baseline: E9-R1\nRevision: aaa111\n') }, true],
    ['a later regression names an item the return does not', { extra: REG('D8') }, true],
    ['two later regressions, only the FIRST against the return\'s item', { extra: REG('D9') + REG('D8', 'E9-G2') }, false],
    ['the return grades two items and a later regression names one', { ret: RET('Baseline: E9-R1\nRevision: aaa111\n', '- D9: PASS, evidence: e\n- D8: PASS, evidence: e\n'), extra: REG('D9') }, false],
    ['the return grades no item at all', { ret: RET('Baseline: E9-R1\nRevision: aaa111\n', '') }, true],
    // Counting turns on those four conditions and on NOTHING ELSE the record carries, so every other
    // header gets a row that must not move the answer. Without these, a narrowing keyed on a field the
    // table does not vary passes it, which is how a red team broke the previous guard twice, both times
    // by reading `State`.
    ['epic State Done, everything else unchanged', { state: 'Done' }, true],
    ['epic State Dropped, everything else unchanged', { state: 'Dropped' }, true],
    ['epic State Superseded, everything else unchanged', { state: 'Superseded' }, true],
    ['epic State Not started, everything else unchanged', { state: 'Not started' }, true],
    ['Combined check: none, everything else unchanged', { check: 'Combined check: none\n' }, true],
  ]
  // The whole finding list check returns on each row's record, as [path, line, rule, message], recorded from the unit at 27d4333.
  const COUNTS_FINDINGS = {
    "target aaa111, baseline current, revision aaa111, no regression": [
      ["docs/epics/E9.md",36,"entry","return E9-X1 has no Combined check result line"],
    ],
    "no Certification target header at all": [
    ],
    "Certification target: none, revision none": [
    ],
    "revision does not equal the target": [
    ],
    "no Revision field at all": [
    ],
    "baseline is not the current one, the done-means-change E9-R2 and its impact ruling E9-R3 after it": [
    ],
    "baseline IS the current one, the done-means-change E9-R2, with its impact ruling E9-R3 after it": [
      ["docs/epics/E9.md",48,"entry","return E9-X1 has no Combined check result line"],
    ],
    "a regression against the return's item comes after it": [
    ],
    "a regression against the return's item comes BEFORE it": [
      ["docs/epics/E9.md",41,"entry","return E9-X1 has no Combined check result line"],
    ],
    "a later regression names an item the return does not": [
      ["docs/epics/E9.md",36,"entry","return E9-X1 has no Combined check result line"],
    ],
    "two later regressions, only the FIRST against the return's item": [
    ],
    "the return grades two items and a later regression names one": [
    ],
    "the return grades no item at all": [
      ["docs/epics/E9.md",36,"entry","return E9-X1 has no Combined check result line"],
    ],
    "epic State Done, everything else unchanged": [
      ["docs/epics/E9.md",2,"evidence","epic E9 is Done without a counting return that has PASS for every Done means item"],
      ["docs/epics/E9.md",36,"entry","return E9-X1 has no Combined check result line"],
      ["docs/epics/E9.md",36,"evidence","epic E9 is Done and its counting return E9-X1 has Combined check result (none), not PASS"],
    ],
    "epic State Dropped, everything else unchanged": [
      ["docs/PROJECT.md",14,"coverage","end-state item ES9 satisfy epic E9 is Dropped"],
      ["docs/epics/E9.md",2,"evidence","epic E9 is Dropped with no drop ruling"],
      ["docs/epics/E9.md",36,"entry","return E9-X1 has no Combined check result line"],
    ],
    "epic State Superseded, everything else unchanged": [
      ["docs/PROJECT.md",14,"coverage","end-state item ES9 satisfy epic E9 is Superseded and its successor chain does not end at a Done epic; it ends at (no Successor), which is not a readable roster epic, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it as this item's satisfy epic"],
      ["docs/epics/E9.md",2,"evidence","epic E9 is Superseded without a supersede ruling naming a Successor on the roster"],
      ["docs/epics/E9.md",36,"entry","return E9-X1 has no Combined check result line"],
    ],
    "epic State Not started, everything else unchanged": [
      ["docs/epics/E9.md",36,"entry","return E9-X1 has no Combined check result line"],
    ],
    "Combined check: none, everything else unchanged": [
      ["docs/epics/E9.md",2,"evidence","epic E9 is Open with Combined check none (W1)"],
      ["docs/epics/E9.md",36,"entry","return E9-X1 has no Combined check result line"],
    ],
  }
  const recordOf = (over) => epic({ ret: RET('Baseline: E9-R1\nRevision: aaa111\n'), ...over })
  const filesOf = (over) => ({ [PROJECT_PATH]: PROJ, 'docs/epics/E9.md': recordOf(over) })
  test('T-counts: ROWS and COUNTS_FINDINGS name the same rows, once each', () => {
    const names = rows(ROWS).map(([n]) => n)
    assert.equal(new Set(names).size, names.length)
    assert.deepStrictEqual([...names].sort(), rows(COUNTS_FINDINGS).map(([k]) => k).sort())
  })
  for (const [name, over, want] of rows(ROWS)) {
    test(`clause 1ct T-counts: ${name}: the return ${want ? 'counts' : 'does not count'}, read as check ${want ? 'reporting' : 'not reporting'} its missing Combined check result line, and the whole finding list is the recorded one`, () => {
      const found = findingsOf(filesOf(over))
      objs(found, 'check\'s finding list')
      assert.equal(counted(found), want)
      assert.deepStrictEqual(found, asFindings(COUNTS_FINDINGS[name]))
    })
  }
  test('clause 2ct T-counts: the table holds both counting and non-counting rows, and at least 12 rows', () => {
    assert.ok(ROWS.some(([, , w]) => w) && ROWS.some(([, , w]) => !w))
    assert.ok(ROWS.length >= 12)
  })
  // Each row's record PARSES as the row's name says, read with parseDoc and not with check. Parsed by the first test
  // that reads it, after the counting tests above have run, as the selftest parsed them after its counting clauses.
  let parsedRows
  const parsedOf = () => (parsedRows ??= ROWS.map(([name, over]) => {
    const d = obj(parseDoc(recordOf(over)), 'parseDoc\'s result')
    objs(d.entries, 'its entries')
    return { name, regs: d.entries.filter((e) => e.type === 'regression').length, rets: d.entries.filter((e) => e.type === 'return').length, ids: new Set(d.entries.map((e) => e.id)).size, entries: d.entries.length }
  }))
  const named = (n) => parsedOf().find((r) => r.name === n)
  test('clause 3ct T-counts: every row parses to one return and to entries with distinct IDs', () => {
    const badParse = parsedOf().filter((r) => r.rets !== 1 || r.ids !== r.entries)
    assert.ok(badParse.length === 0)
    assert.deepStrictEqual(badParse.map((r) => r.name), [])
  })
  test('clause 4ct T-counts: the rows naming a regression after, before, and two later regressions parse to 1, 1 and 2 regressions, and the base row to 0', () => {
    assert.equal(named('a regression against the return\'s item comes after it').regs, 1)
    assert.equal(named('a regression against the return\'s item comes BEFORE it').regs, 1)
    assert.equal(named('two later regressions, only the FIRST against the return\'s item').regs, 2)
    assert.equal(named('target aaa111, baseline current, revision aaa111, no regression').regs, 0)
  })
  test('clause 5ct T-counts: each row builds a distinct record', () => {
    assert.equal(new Set(ROWS.map(([, over]) => recordOf(over))).size, ROWS.length)
  })
}

// ---------------------------------------------------------------- lifecycle histories (ported from dctr-project.history.selftest.mjs)
{
const P = PROJECT_PATH, E1 = 'docs/epics/E1.md', E2 = 'docs/epics/E2.md', E3 = 'docs/epics/E3.md'
const TIME = '2026-09-13T10:00:00Z'
/** A Combined check with its pass rule, as formats.md writes the header (DP17). */
const PASS_RULE = 'npm test ; pass when every item check exits 0'
/** An owner's words that CONTAIN the line they rule, which is the containment test formats.md states
 *  for every baseline ruling that rules a Combined check line. The lead-in is free prose. */
const RULED = (line) => `the Done means above, and the combined check is ${line}.`

// ---------------------------------------------------------------- edits, each files -> new files
const sub = (file, from, to) => (f) => {
  const hits = f[file].split(from).length - 1
  if (hits !== 1) throw new Error(`anchor ${JSON.stringify(from)} occurs ${hits} times in ${file}`)
  return { ...f, [file]: f[file].replace(from, to) }
}
const hdr = (file, key, value) => (f) => {
  const re = new RegExp(`^${key}: .*$`, 'gm'), hits = (f[file].match(re) || []).length
  if (hits !== 1) throw new Error(`header ${key} occurs ${hits} times in ${file}`)
  return { ...f, [file]: f[file].replace(re, `${key}: ${value}`) }
}
const state = (file, s) => hdr(file, 'State', s)
const put = (file, text) => (f) => ({ ...f, [file]: text })
const app = (file, text) => (f) => ({ ...f, [file]: f[file] + text })
// `quote` is the owner's words. EVERY baseline ruling that rules an epic's Combined check line must
// CONTAIN that line, the FIRST one included: formats.md's containment test says "either way". So each
// step that rules a line passes it here, and a specimen quoted "ruled" beside a Combined check line
// would teach a maintainer to write a line no ruling approves.
const rule = (file, id, kind, rest = '', quote = 'ruled') => app(file, `\n### ${id} ruling, ${TIME}\nKind: ${kind}\n${rest}By: owner\n> ${quote}\n`)
// An EPIC return carries the combined check's result and a project return does not: the project file
// has no combined check. `combined` lets a step record a return whose seam check did not pass.
const ret = (file, id, baseline, rev, results, combined = 'PASS') => app(file, `\n### ${id} return, ${TIME}\nBaseline: ${baseline}\nRevision: ${rev}\nSeat: reviewer\n${file === P ? '' : `Combined check result: ${combined}, evidence: path:1\n`}${results.map((r) => `- ${r}, evidence: path:1\n`).join('')}`)
const reg = (file, id, item) => app(file, `\n### ${id} regression, ${TIME}\nItem: ${item}\nFound by: exit pass\n> failed\n`)
const member = (file, name) => sub(file, '## Members\n', `## Members\n- phase ${name}\n`)
const row = (id) => sub(P, '\n\n## Rulings and returns', `\n| ${id} | t | docs/epics/${id}.md |\n\n## Rulings and returns`)
const item = (id, coverage) => `### ${id}\n- Outcome: o\n- Type: T1\n- Check: c\n- Control: k\n- Evidence: path:line\n- Coverage: ${coverage}\n\n`
const epic = (id, items) => `# Epic ${id}: t\nState: Proposed\nCertification target: none\nCombined check: none\n\n## Done means\n${items}## Members\n\n## Rulings and returns\n`
/** A coverage ruling on ES1 and the Coverage line it moves to the new satisfy epic, as the history selftest wrote it. */
const reassign = (from, to, id) => [sub(P, `- Coverage: satisfy ${from}\n`, `- Coverage: satisfy ${to}\n`), rule(P, id, 'coverage', 'Items: ES1\n')]

const PROPOSED = {
  [P]: `# Project: ledger\nState: Proposed\nCurrent epic: none\nCertification target: none\nRecords: .doctrine/records\n\n## End state\n${item('ES1', 'satisfy E1')}## Epics\n| ID | Title | Record |\n|---|---|---|\n| E1 | t | docs/epics/E1.md |\n\n## Rulings and returns\n`,
  [E1]: epic('E1', item('D1', 'p1: satisfy') + item('D2', 'p1: satisfy')),
}
// ---------------------------------------------------------------- the steps, collected without calling check
// Each step's files are built here from the previous step's; a branch step is not carried forward, and its `then`
// steps run from it. Check runs only inside the tests below. A step whose edits throw is kept with that error, which its
// test rethrows inside the same doesNotThrow as the model build and check, and ends its walk as the selftest's did.
const STEPS = []
/** Each top-level walk's own step ops, in the order the walks are written: the non-branch steps', which take it to the
 *  files it returns. Filled by walk from the steps it is given, never from the files it receives. */
const WALKS = []
/** Each top-level walk's declared start, in the order the walks are written: a root fixture by name, or the index in
 *  WALKS of the walk whose returned files it starts from. A step's proof rebuilds its expected files from this, never
 *  from the files the walk received. */
const WALK_FROM = [
  'PROPOSED', // 0 S1, returning S1_OPEN
  0, // 1 S1, returning S1_DONE
  1, // 2 S2
  0, // 3 S3, returning S3_DONE
  3, // 4 S4
  0, // 5 S5, returning S5_BOTH_OPEN
  5, // 6 S5
  5, // 7 S6, returning S6_SUPERSEDED
  7, // 8 S6
  5, // 9 S6b
  7, // 10 S7
  1, // 11 S8
  0, // 12 S9
  'START', // 13 S10, returning S10_NOT_STARTED
  13, // 14 S10
  'ADOPT', // 15 S11
  1, // 16 S12
]
const applyOps = (f, ops) => [ops].flat(2).reduce((g, op) => op(g), f)
const at = (t, s) => t.indexOf(s)
/** Where the file's last return heading starts, -1 with none. */
const lastReturn = (t) => t.search(/^### \S+ return, [^\n]*(?![^]*^### \S+ return, )/m)
function walk(prefix, files, steps, from) {
  const top = !from, at = top ? { walk: WALKS.push([]) - 1, chain: [] } : from
  let chain = at.chain
  for (const s of steps) {
    const name = `${prefix} ${s.name}`
    let next
    try { next = [s.ops].flat(2).reduce((f, op) => op(f), files) } catch (applyErr) { STEPS.push({ name, before: files, step: s, applyErr }); break }
    STEPS.push({ name, before: files, next, step: s, walk: at.walk, chain })
    if (s.then) walk(name + ' >', next, s.then, { walk: at.walk, chain: [...chain, s.ops] })
    if (!s.branch) { files = next; chain = [...chain, s.ops] }
  }
  if (top) WALKS[at.walk] = chain
  return files
}

// ---------------------------------------------------------------- S1 greenfield
const S1_OPEN = walk('S1', PROPOSED, [
  { name: 'project, epic E1 and the coverage map proposed', ops: [] },
  { name: 'illegal: E1 ruled Not started with Combined check none (W1)', branch: true, want: ['evidence', E1, 'Combined check none'],
    ops: [state(E1, 'Not started'), rule(E1, 'E1-R1', 'baseline')], shape: (f) => /^State: Not started$/m.test(f[E1]) && /^Combined check: none$/m.test(f[E1]) },
  { name: 'owner rules both baselines and the coverage map (W1)',
    ops: [state(P, 'Ruled'), rule(P, 'P-R1', 'baseline'), state(E1, 'Not started'), hdr(E1, 'Combined check', PASS_RULE), rule(E1, 'E1-R1', 'baseline', '', RULED(PASS_RULE))] },
  { name: 'the first member phase opens E1 and the pointer moves',
    ops: [member(E1, 'p1: .doctrine/records/p1.md'), state(E1, 'Open'), hdr(P, 'Current epic', 'E1')] },
  { name: 'illegal: E1 moved Done with no return', branch: true, want: ['evidence', E1, 'without a counting return'],
    ops: [state(E1, 'Done')], shape: (f) => /^State: Done$/m.test(f[E1]) && !/ return,/.test(f[E1]) },
  { name: 'epic exit pass opens on a revision and its all-PASS return is recorded',
    ops: [hdr(E1, 'Certification target', 'a1'), ret(E1, 'E1-X1', 'E1-R1', 'a1', ['D1: PASS', 'D2: PASS'])] },
])
const S1_DONE = walk('S1', S1_OPEN, [
  { name: 'E1 moved Done on the counting return', ops: [state(E1, 'Done')] },
  { name: 'illegal: project moved Done with no project return', branch: true, want: ['evidence', P, 'counting project return'],
    ops: [state(P, 'Done')], shape: (f) => /^State: Done$/m.test(f[P]) && !/ return,/.test(f[P]) },
  { name: 'project exit pass returns PASS for every end-state item', ops: [hdr(P, 'Certification target', 'b1'), ret(P, 'P-X1', 'P-R1', 'b1', ['ES1: PASS'])] },
  { name: 'project moved Done', ops: [state(P, 'Done')] },
])

// ---------------------------------------------------------------- S2 regression
walk('S2', S1_DONE, [
  { name: 'a failed project pass is recorded and the project leaves Done', ops: [state(P, 'Ruled'), hdr(P, 'Certification target', 'b2'), ret(P, 'P-X2', 'P-R1', 'b2', ['ES1: FAIL'])] },
  { name: 'illegal: the regression recorded in E1 against the end-state item ID', branch: true, want: ['reference', E1, 'regression E1-G1 Item names "ES1"'],
    ops: [reg(E1, 'E1-G1', 'ES1'), state(E1, 'Open')], was: (f) => /^Item: ES1$/m.test(f[E1]) && !/^### ES1$/m.test(f[E1]), shape: (f) => /^Item: ES1$/m.test(f[E1]) && !/^### ES1$/m.test(f[E1]) && /^### E1-G1 regression[^\n]*\nItem: ES1$/m.test(f[E1]) },
  { name: 'illegal: the regression recorded and E1 left Done', branch: true, want: ['evidence', E1, 'epic E1 is Done without a counting return'],
    ops: [reg(E1, 'E1-G1', 'D1')], was: (f) => /^Item: D1$/m.test(f[E1]) && /^State: Done$/m.test(f[E1]), shape: (f) => /^Item: D1$/m.test(f[E1]) && /^State: Done$/m.test(f[E1]) && at(f[E1], '### E1-G1 regression') > lastReturn(f[E1]) && lastReturn(f[E1]) >= 0 && /^### D1$/m.test(f[E1]) },
  { name: "step 5: a regression against each of E1's own Done means items, E1 reopened, pointer unmoved",
    ops: [reg(E1, 'E1-G1', 'D1'), reg(E1, 'E1-G2', 'D2'), state(E1, 'Open')] },
  { name: 'a new certification target and a passing return', ops: [hdr(E1, 'Certification target', 'a2'), ret(E1, 'E1-X2', 'E1-R1', 'a2', ['D1: PASS', 'D2: PASS'])] },
  { name: 'E1 Done again', ops: [state(E1, 'Done')] },
  { name: 'project return reruns', ops: [hdr(P, 'Certification target', 'b3'), ret(P, 'P-X3', 'P-R1', 'b3', ['ES1: PASS'])] },
  { name: 'project Done again', ops: [state(P, 'Done')] },
])

// ---------------------------------------------------------------- S3 Done means change, S4 retired ID
const S3_DONE = walk('S3', S1_OPEN, [
  { name: 'a done-means-change removes D2, before its impact ruling', want: ['impact', E1, 'done-means-change E1-R2 has no later impact ruling listing D2'],
    ops: [sub(E1, item('D2', 'p1: satisfy'), ''), rule(E1, 'E1-R2', 'done-means-change', 'Items: D2\n')],
    shape: (f) => !/^### D2$/m.test(f[E1]) && /Kind: done-means-change\nItems: D2\n/.test(f[E1]) && !/Kind: impact/.test(f[E1]) },
  { name: 'the impact ruling that finding names (W3, ER7), listing the removed D2', ops: [rule(E1, 'E1-R3', 'impact', 'Items: D2\n')] },
  { name: 'D1 split into D1a and D1b: the ruling names the old ID and both new ones, with its impact ruling',
    ops: [sub(E1, '### D1\n', '### D1a\n'), sub(E1, '## Members\n', item('D1b', 'p1: satisfy') + '## Members\n'),
      rule(E1, 'E1-R4', 'done-means-change', 'Items: D1, D1a, D1b\n'), rule(E1, 'E1-R5', 'impact', 'Items: D1, D1a, D1b\n')] },
  { name: 'illegal: E1 moved Done on the return written before the change', branch: true, want: ['evidence', E1, 'without a counting return'],
    ops: [state(E1, 'Done')], was: (f) => /^State: Done$/m.test(f[E1]) && !/^Baseline: E1-R4$/m.test(f[E1]), shape: (f) => /^State: Done$/m.test(f[E1]) && !/^Baseline: E1-R4$/m.test(f[E1]) && /^### E1-R4 ruling[^\n]*\nKind: done-means-change$/m.test(f[E1]) && lastReturn(f[E1]) < at(f[E1], '### E1-R4 ruling') },
  { name: 'a new pass on the current baseline', ops: [hdr(E1, 'Certification target', 'a3'), ret(E1, 'E1-X2', 'E1-R4', 'a3', ['D1a: PASS', 'D1b: PASS'])] },
  { name: 'E1 Done', ops: [state(E1, 'Done')] },
])
walk('S4', S3_DONE, [
  { name: 'illegal: a regression written after the split against the retired ID D1', branch: true, want: ['reference', E1, 'regression E1-G1 Item names "D1"'],
    ops: [reg(E1, 'E1-G1', 'D1')], shape: (f) => /^Item: D1$/m.test(f[E1]) && !/^### D1$/m.test(f[E1]) && at(f[E1], '### E1-G1 regression') > at(f[E1], '### E1-R4 ruling') },
  { name: 'a regression against the current ID D1a voids the return', want: ['evidence', E1, 'epic E1 is Done without a counting return'],
    ops: [reg(E1, 'E1-G1', 'D1a')], shape: (f) => /^Item: D1a$/m.test(f[E1]) && at(f[E1], '### E1-G1 regression') > at(f[E1], '### E1-X2 return') && /^State: Done$/m.test(f[E1]) },
  { name: 'E1 reopened', ops: [state(E1, 'Open')] },
])

// ---------------------------------------------------------------- S5 supersession, S6 dropped successor
const S5_BOTH_OPEN = walk('S5', S1_OPEN, [
  { name: 'successor E2 proposed on the roster', ops: [row('E2'), put(E2, epic('E2', item('D3', 'p2: satisfy')))] },
  { name: 'owner rules E2 baseline', ops: [state(E2, 'Not started'), hdr(E2, 'Combined check', PASS_RULE), rule(E2, 'E2-R1', 'baseline', '', RULED(PASS_RULE))] },
  { name: 'the first member phase opens E2 and the pointer moves', ops: [member(E2, 'p2'), state(E2, 'Open'), hdr(P, 'Current epic', 'E2')] },
])
walk('S5', S5_BOTH_OPEN, [
  { name: 'owner supersedes satisfy epic E1 by E2 while E2 is Open (ER3)', want: ['coverage', P, 'the fix is a coverage ruling naming E2'],
    ops: [state(E1, 'Superseded'), rule(E1, 'E1-R2', 'supersede', 'Successor: E2\n')],
    was: (f) => /^State: Superseded$/m.test(f[E1]) && /^Successor: E2$/m.test(f[E1]) && /^State: Open$/m.test(f[E2]) && /^- Coverage: satisfy E1$/m.test(f[P]),
    shape: (f) => /^State: Superseded$/m.test(f[E1]) && /^Successor: E2$/m.test(f[E1]) && /^State: Open$/m.test(f[E2]) && /^- Coverage: satisfy E1$/m.test(f[P]) && /^- Coverage: satisfy E1$/m.test(endState(f[P])),
    prior: (f) => typeof f[E1] === 'string' && !/^State: Superseded$/m.test(f[E1]) && /^State: Open$/m.test(f[E2]) },
  { name: 'illegal: a coverage ruling with no Items', branch: true, want: ['reference', P, 'coverage ruling P-R2 has no Items'],
    ops: [sub(P, '- Coverage: satisfy E1\n', '- Coverage: satisfy E2\n'), rule(P, 'P-R2', 'coverage')], shape: (f) => /Kind: coverage\nBy:/.test(f[P]) },
  { name: 'the prescribed fix: a coverage ruling on ES1 and its Coverage moved to E2', ops: reassign('E1', 'E2', 'P-R2') },
  { name: 'E2 exit pass and Done', ops: [hdr(E2, 'Certification target', 'c1'), ret(E2, 'E2-X1', 'E2-R1', 'c1', ['D3: PASS']), state(E2, 'Done')] },
])
const S6_SUPERSEDED = walk('S6', S5_BOTH_OPEN, [
  { name: 'E2 exit pass and Done', ops: [hdr(E2, 'Certification target', 'c1'), ret(E2, 'E2-X1', 'E2-R1', 'c1', ['D3: PASS']), state(E2, 'Done')] },
  { name: 'owner supersedes E1 by the Done E2', ops: [state(E1, 'Superseded'), rule(E1, 'E1-R2', 'supersede', 'Successor: E2\n')] },
])
walk('S6', S6_SUPERSEDED, [
  { name: 'owner drops the Done successor E2 (ER6)', want: ['coverage', P, 'it ends at E2, which is Dropped, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it'],
    ops: [state(E2, 'Dropped'), rule(E2, 'E2-R2', 'drop')],
    was: (f) => /^State: Dropped$/m.test(f[E2]) && /^Successor: E2$/m.test(f[E1]) && /^- Coverage: satisfy E1$/m.test(f[P]),
    shape: (f) => /^State: Dropped$/m.test(f[E2]) && /^Successor: E2$/m.test(f[E1]) && /^- Coverage: satisfy E1$/m.test(f[P]) && /^State: Superseded$/m.test(f[E1]) && /^- Coverage: satisfy E1$/m.test(endState(f[P])) },
  { name: 'illegal: reassigning the item to the Dropped chain end', branch: true, want: ['coverage', P, 'satisfy epic E2 is Dropped'],
    ops: reassign('E1', 'E2', 'P-R2'), shape: (f) => /^- Coverage: satisfy E2$/m.test(f[P]) && /^State: Dropped$/m.test(f[E2]) },
  { name: 'the prescribed fix: new epic E3 on the roster and a coverage ruling on ES1 and its Coverage moved to it',
    ops: [row('E3'), put(E3, epic('E3', item('D4', 'p3: satisfy'))), reassign('E1', 'E3', 'P-R2')] },
])
walk('S6b', S5_BOTH_OPEN, [
  { name: 'owner supersedes E1 by E2 and E2 back by E1', want: ['coverage', P, 'it loops back to E1, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it'],
    ops: [state(E1, 'Superseded'), rule(E1, 'E1-R2', 'supersede', 'Successor: E2\n'), state(E2, 'Superseded'), rule(E2, 'E2-R2', 'supersede', 'Successor: E1\n')],
    was: (f) => /^Successor: E2$/m.test(f[E1]) && /^Successor: E1$/m.test(f[E2]) && /^- Coverage: satisfy E1$/m.test(f[P]),
    shape: (f) => /^Successor: E2$/m.test(f[E1]) && /^Successor: E1$/m.test(f[E2]) && /^- Coverage: satisfy E1$/m.test(f[P]) && /^State: Superseded$/m.test(f[E1]) && /^State: Superseded$/m.test(f[E2]) && /^- Coverage: satisfy E1$/m.test(endState(f[P])) },
  { name: 'illegal: reassigning the item to an epic on the loop', branch: true, want: ['coverage', P, 'satisfy epic E2 is Superseded'],
    ops: reassign('E1', 'E2', 'P-R2'), shape: (f) => /^- Coverage: satisfy E2$/m.test(f[P]) && /^Successor: E1$/m.test(f[E2]) },
  { name: 'the prescribed fix: new epic E3 on the roster and a coverage ruling on ES1 and its Coverage moved to it',
    ops: [row('E3'), put(E3, epic('E3', item('D4', 'p3: satisfy'))), reassign('E1', 'E3', 'P-R2')] },
])

// ---------------------------------------------------------------- S7 failed item on a superseded satisfy epic
walk('S7', S6_SUPERSEDED, [
  { name: 'project return passes and the project moves Done', ops: [hdr(P, 'Certification target', 'b1'), ret(P, 'P-X1', 'P-R1', 'b1', ['ES1: PASS']), state(P, 'Done')] },
  { name: 'a failed project pass is recorded and the project leaves Done', ops: [state(P, 'Ruled'), hdr(P, 'Certification target', 'b2'), ret(P, 'P-X2', 'P-R1', 'b2', ['ES1: FAIL'])] },
  { name: 'illegal: E2 reopened by a regression before the coverage ruling', branch: true, want: ['coverage', P, 'the fix is a coverage ruling naming E2'],
    ops: [reg(E2, 'E2-G1', 'D3'), state(E2, 'Open')], was: (f) => /^State: Open$/m.test(f[E2]) && /^- Coverage: satisfy E1$/m.test(f[P]) && /^Item: D3$/m.test(f[E2]),
    shape: (f) => /^State: Open$/m.test(f[E2]) && /^- Coverage: satisfy E1$/m.test(f[P]) && /^Item: D3$/m.test(f[E2]) && /^State: Superseded$/m.test(f[E1]) && /^Successor: E2$/m.test(f[E1]) && /^- Coverage: satisfy E1$/m.test(endState(f[P])),
    then: [{ name: 'the prescribed fix: a coverage ruling on ES1 and its Coverage moved to E2', ops: reassign('E1', 'E2', 'P-R2') }] },
  { name: 'step 5: the coverage ruling on ES1 first, its Coverage moved to the chain end E2', ops: reassign('E1', 'E2', 'P-R2') },
  { name: "step 5: a regression against E2's Done means item and E2 reopened", ops: [reg(E2, 'E2-G1', 'D3'), state(E2, 'Open')] },
  { name: 'illegal: project Done on a passing return while E2 is reopened', branch: true, want: ['evidence', P, 'epic E2 is Open'],
    ops: [hdr(P, 'Certification target', 'b3'), ret(P, 'P-X3', 'P-R1', 'b3', ['ES1: PASS']), state(P, 'Done')], was: (f) => /^State: Done$/m.test(f[P]) && /^State: Open$/m.test(f[E2]),
    // The passing return is there: the project's last return is P-X3 on b3, the certification target, with ES1: PASS.
    shape: (f) => /^State: Done$/m.test(f[P]) && /^State: Open$/m.test(f[E2]) && lastReturn(f[P]) >= 0 && /^### P-X3 return, [^\n]*\nBaseline: P-R1\nRevision: b3\n[^]*^- ES1: PASS, /m.test(f[P].slice(lastReturn(f[P])))
      && /^Certification target: b3$/m.test(f[P]) && /^- Coverage: satisfy E2$/m.test(endState(f[P])) },
  { name: 'a new pass on E2 and Done', ops: [hdr(E2, 'Certification target', 'c2'), ret(E2, 'E2-X2', 'E2-R1', 'c2', ['D3: PASS']), state(E2, 'Done')] },
  { name: 'project return and Done: the coverage ruling voided no return, so P-R1 is still the baseline', ops: [hdr(P, 'Certification target', 'b3'), ret(P, 'P-X3', 'P-R1', 'b3', ['ES1: PASS']), state(P, 'Done')] },
])

// ---------------------------------------------------------------- S8 project-level item
walk('S8', S1_DONE, [
  { name: 'owner adds end-state item ES2 ruled project-level, and the project leaves Done',
    ops: [state(P, 'Ruled'), sub(P, '## Epics\n', item('ES2', 'project-level P-R3') + '## Epics\n'), rule(P, 'P-R2', 'done-means-change', 'Items: ES2\n'),
      rule(P, 'P-R3', 'project-level', 'Items: ES2\n'), rule(P, 'P-R4', 'impact', 'Items: ES2\n')] },
  { name: 'project pass fails ES2', ops: [hdr(P, 'Certification target', 'b2'), ret(P, 'P-X2', 'P-R2', 'b2', ['ES1: PASS', 'ES2: FAIL'])] },
  { name: 'illegal: project Done on that failing return', branch: true, want: ['evidence', P, 'counting project return'],
    ops: [state(P, 'Done')], was: (f) => /^State: Done$/m.test(f[P]) && /^- ES2: FAIL/m.test(f[P]), shape: (f) => /^State: Done$/m.test(f[P]) && /^- ES2: FAIL/m.test(f[P]) && lastReturn(f[P]) >= 0 && /^- ES2: FAIL/m.test(f[P].slice(lastReturn(f[P]))) },
  { name: 'ER4: the project return reruns on a new target with ES2 passing, no epic record changed', ops: [hdr(P, 'Certification target', 'b3'), ret(P, 'P-X3', 'P-R2', 'b3', ['ES1: PASS', 'ES2: PASS'])] },
  { name: 'project Done', ops: [state(P, 'Done')] },
])

// ---------------------------------------------------------------- S9 a return briefed before a Done means change lands
walk('S9', S1_OPEN, [
  { name: 'exit passes step 1: an epic exit pass opens on revision a2', ops: [hdr(E1, 'Certification target', 'a2')] },
  { name: 'while the seat works, the owner splits D1 into D1a and D1b, with its impact ruling (ER7, W3)',
    ops: [sub(E1, '### D1\n', '### D1a\n'), sub(E1, '## Members\n', item('D1b', 'p1: satisfy') + '## Members\n'),
      rule(E1, 'E1-R2', 'done-means-change', 'Items: D1, D1a, D1b\n'), rule(E1, 'E1-R3', 'impact', 'Items: D1, D1a, D1b\n')] },
  { name: 'exit passes step 4: the return arrives and is recorded as the seat gave it, on the baseline it was briefed on',
    ops: [ret(E1, 'E1-X2', 'E1-R1', 'a2', ['D1: FAIL', 'D2: PASS'])] },
  { name: 'illegal: E1 moved Done on that return', branch: true, want: ['evidence', E1, 'epic E1 is Done without a counting return'],
    ops: [state(E1, 'Done')], was: (f) => /^State: Done$/m.test(f[E1]) && /^Baseline: E1-R1$/m.test(f[E1].slice(Math.max(0, at(f[E1], '### E1-X2 return')))) && !/^Baseline: E1-R2$/m.test(f[E1]), shape: (f) => /^State: Done$/m.test(f[E1]) && /^Baseline: E1-R1$/m.test(f[E1].slice(Math.max(0, at(f[E1], '### E1-X2 return')))) && !/^Baseline: E1-R2$/m.test(f[E1]) && at(f[E1], '### E1-X2 return') > at(f[E1], '### E1-R2 ruling') && /^### E1-R2 ruling[^\n]*\nKind: done-means-change$/m.test(f[E1]) },
  { name: 'illegal: a regression written after the split against the retired ID D1', branch: true, want: ['reference', E1, 'regression E1-G1 Item names "D1"'],
    ops: [reg(E1, 'E1-G1', 'D1')], shape: (f) => /^Item: D1$/m.test(f[E1]) && !/^### D1$/m.test(f[E1]) && at(f[E1], '### E1-G1 regression') > at(f[E1], '### E1-R2 ruling') },
  { name: 'illegal: a return on the new baseline E1-R2 naming the retired ID D1', branch: true, want: ['reference', E1, 'return E1-X3 result names "D1"'],
    ops: [ret(E1, 'E1-X3', 'E1-R2', 'a2', ['D1: PASS', 'D2: PASS'])],
    shape: (f) => { const x = at(f[E1], '### E1-X3 return'), t = f[E1].slice(Math.max(0, x)); return x > at(f[E1], '### E1-R2 ruling') && /^Baseline: E1-R2$/m.test(t) && /^- D1: /m.test(t) && !/^### D1$/m.test(f[E1]) } },
  { name: 'a new pass on the current baseline E1-R2 and revision a2, its return recorded', ops: [ret(E1, 'E1-X3', 'E1-R2', 'a2', ['D1a: PASS', 'D1b: PASS', 'D2: PASS'])] },
  { name: 'E1 moved Done on it', ops: [state(E1, 'Done')] },
])

// ---------------------------------------------------------------- S10 start mode (DP1-DP4, DP17)
const START = {
  [P]: `# Project: ledger\nState: Proposed\nCurrent epic: none\nCertification target: none\nRecords: .doctrine/records\n\n## End state\n${item('ES1', 'satisfy E1')}${item('ES2', 'project-level P-R2')}## Never becomes\n- a hosted service\n- a payment processor\n\n## Epics\n| ID | Title | Record |\n|---|---|---|\n| E1 | t | docs/epics/E1.md |\n\n## Rulings and returns\n`,
  [E1]: epic('E1', item('D1', 'p1: satisfy, p2: contribute') + item('D2', 'p2: satisfy')),
}
const S10_NOT_STARTED = walk('S10', START, [
  { name: 'start: the end state with a project-level item whose ruling is not yet written, never-becomes entries, and E1 with planned phases p1 and p2 proposed (DP3)', ops: [] },
  { name: 'illegal: the project ruled with its project-level ruling never written', branch: true, want: ['coverage', P, 'end-state item ES2 names P-R2, which is not a project-level ruling listing it'],
    ops: [state(P, 'Ruled'), rule(P, 'P-R1', 'baseline')], shape: (f) => /^State: Ruled$/m.test(f[P]) && /^- Coverage: project-level P-R2$/m.test(f[P]) && !/^### P-R2 /m.test(f[P]) },
  { name: 'owner rules the end state, the project-level ruling and the initial coverage map (W1), and strikes one never-becomes entry',
    ops: [state(P, 'Ruled'), rule(P, 'P-R1', 'baseline'), rule(P, 'P-R2', 'project-level', 'Items: ES2\n'), rule(P, 'P-R3', 'coverage', 'Items: ES1, ES2\n'),
      sub(P, '- a payment processor\n', ''), rule(P, 'P-R4', 'scope', 'Entries: a payment processor\n')] },
  { name: 'illegal: a scope ruling with no Entries', branch: true, want: ['reference', P, 'scope ruling P-R5 has no Entries'],
    ops: [rule(P, 'P-R5', 'scope')], was: (f) => /Kind: scope\nBy:/.test(f[P]), shape: (f) => /Kind: scope\nBy:/.test(f[P]) && /^### P-R5 ruling[^\n]*\nKind: scope\nBy:/m.test(f[P]) },
  { name: 'illegal: E1 ruled Not started with a Combined check that has no pass rule', branch: true, want: ['evidence', E1, 'has no ; pass when'],
    ops: [state(E1, 'Not started'), hdr(E1, 'Combined check', 'npm test'), rule(E1, 'E1-R1', 'baseline', '', RULED('npm test')), rule(E1, 'E1-R2', 'coverage', 'Items: D1, D2\n')],
    shape: (f) => /^Combined check: npm test$/m.test(f[E1]) && !/; pass when /.test(f[E1]) },
  { name: 'owner rules E1: its Done means, its coverage map naming planned phases p1 and p2, and its combined check with a pass rule (the start end state)',
    ops: [state(E1, 'Not started'), hdr(E1, 'Combined check', PASS_RULE), rule(E1, 'E1-R1', 'baseline', '', RULED(PASS_RULE)), rule(E1, 'E1-R2', 'coverage', 'Items: D1, D2\n')] },
])
walk('S10', S10_NOT_STARTED, [
  { name: 'illegal: E1 opened with only p1 recorded while its Coverage names planned phase p2', branch: true, want: ['coverage', E1, 'Done means item D1 Coverage names phase p2, which is not a - phase member'],
    ops: [member(E1, 'p1: .doctrine/records/p1.md'), state(E1, 'Open')], shape: (f) => /^State: Open$/m.test(f[E1]) && /^- Coverage: p1: satisfy, p2: contribute$/m.test(f[E1]) && !/^- phase p2/m.test(f[E1]) },
  { name: 'the first phase opens E1 under planned name p1, every planned phase is recorded as a member, and the pointer moves (DP2)',
    ops: [member(E1, 'p2'), member(E1, 'p1: .doctrine/records/p1.md'), state(E1, 'Open'), hdr(P, 'Current epic', 'E1')] },
  { name: 'illegal: phase p3 opened for E1 under a name no Coverage line names', branch: true, want: ['coverage', E1, 'phase member p3 of Open epic E1 is named in no'],
    ops: [member(E1, 'p3')], shape: (f) => /^- phase p3$/m.test(f[E1]) && !/p3: /.test(f[E1]) },
  { name: 'phase p3 added by a coverage ruling: D2 Coverage gains p3, and p3 is recorded as a member',
    ops: [sub(E1, '- Coverage: p2: satisfy\n', '- Coverage: p2: satisfy, p3: contribute\n'), rule(E1, 'E1-R3', 'coverage', 'Items: D2\n'), member(E1, 'p3')] },
  { name: 'illegal: a done-means-change removes D1, the only item p1 serves, and p1 stays a member', branch: true, want: ['coverage', E1, 'phase member p1 of Open epic E1 is named in no'],
    ops: [sub(E1, item('D1', 'p1: satisfy, p2: contribute'), ''), rule(E1, 'E1-R4', 'done-means-change', 'Items: D1\n'), rule(E1, 'E1-R5', 'impact', 'Items: D1\n')],
    shape: (f) => !/^### D1$/m.test(f[E1]) && /^- phase p1: /m.test(f[E1]) && !/p1: (satisfy|contribute|preserve)/.test(f[E1]),
    then: [{ name: 'the matching change to Members: p1 leaves it', ops: sub(E1, '- phase p1: .doctrine/records/p1.md\n', '') }] },
])

// ---------------------------------------------------------------- S11 adoption (DP1, DP4, DP7)
const ADOPT = {
  [P]: `# Project: ledger\nState: Proposed\nCurrent epic: none\nCertification target: none\nRecords: .doctrine/records\n\n## End state\n${item('ES1', 'satisfy E1')}## Epics\n| ID | Title | Record |\n|---|---|---|\n| E1 | t | docs/epics/E1.md |\n\n## Open issues\n| Issue | Destination |\n|---|---|\n| #10 | member E1 |\n| PROGRESS.md:10 | post-done backlog |\n\n## History\n- PROGRESS.md\n\n## Rulings and returns\n`,
  [E1]: epic('E1', item('D1', 'p1: satisfy')),
}
walk('S11', ADOPT, [
  { name: 'adopt: the end state, E1 for live work, and a row for an open issue and for an open markdown tracker item by its path:line (DP7)', ops: [] },
  { name: 'owner rules the end state, the coverage map and E1 (W1)',
    ops: [state(P, 'Ruled'), rule(P, 'P-R1', 'baseline'), rule(P, 'P-R2', 'coverage', 'Items: ES1\n'),
      state(E1, 'Not started'), hdr(E1, 'Combined check', PASS_RULE), rule(E1, 'E1-R1', 'baseline', '', RULED(PASS_RULE)), rule(E1, 'E1-R2', 'coverage', 'Items: D1\n')] },
  { name: 'illegal: a destination ruling with no To', branch: true, want: ['reference', P, 'destination ruling P-R3 has no To'],
    ops: [rule(P, 'P-R3', 'destination', 'Issues: #10\n')], shape: (f) => /Kind: destination\nIssues: #10\nBy:/.test(f[P]) },
  { name: 'illegal: a destination ruling whose To is not the Destination its row carries', branch: true, want: ['issues', P, 'destination ruling P-R3 gives #10 To "out of scope"'],
    ops: [rule(P, 'P-R3', 'destination', 'Issues: #10\nTo: out of scope\n')], was: (f) => /^To: out of scope$/m.test(f[P]) && /^\| #10 \| member E1 \|$/m.test(f[P]), shape: (f) => /^To: out of scope$/m.test(f[P]) && /^\| #10 \| member E1 \|$/m.test(f[P]) && /^Issues: #10\nTo: out of scope$/m.test(f[P]) },
  { name: 'illegal: a destination ruling naming an issue with no row', branch: true, want: ['issues', P, 'destination ruling P-R3 names #11, which is not a row'],
    ops: [rule(P, 'P-R3', 'destination', 'Issues: #11\nTo: out of scope\n')], shape: (f) => /^Issues: #11$/m.test(f[P]) && !/^\| #11 \|/m.test(f[P]) },
  { name: 'owner rules each destination: the open issue, and the markdown tracker item by its path:line (DP1, DP7)',
    ops: [rule(P, 'P-R3', 'destination', 'Issues: #10\nTo: member E1\n'), rule(P, 'P-R4', 'destination', 'Issues: PROGRESS.md:10\nTo: post-done backlog\n')] },
  { name: 'owner moves #10 out of scope by a later destination ruling, and its row follows',
    ops: [sub(P, '| #10 | member E1 |', '| #10 | out of scope |'), rule(P, 'P-R5', 'destination', 'Issues: #10\nTo: out of scope\n')] },
  { name: 'illegal: a cutover ruling with no Edit', branch: true, want: ['reference', P, 'cutover ruling P-R6 has no Edit'],
    ops: [rule(P, 'P-R6', 'cutover')], was: (f) => /Kind: cutover\nBy:/.test(f[P]), shape: (f) => /Kind: cutover\nBy:/.test(f[P]) && /^### P-R6 ruling[^\n]*\nKind: cutover\nBy:/m.test(f[P]) },
  { name: 'owner rules the one cutover edit, removing CLAUDE.md:3 (the adopt end state)',
    ops: [app(P, `\n### P-R6 ruling, ${TIME}\nKind: cutover\nEdit: CLAUDE.md:3\nBy: owner\n> (removed)\n`)] },
])

// ------------------------------------------------- S12 the two Combined check lifecycle steps (P8)
// SKILL.md, "A Combined check change", claims two things no clause pinned: a `baseline` ruling stops
// the epic's own returns counting whatever it was written for, and a repair that leaves what runs and
// the pass rule alone gets no ruling and voids nothing. `check` cannot see WHICH of the two a line
// change was, and does not try to; what it can see, and what these steps hold, is the consequence of
// writing the ruling or not writing it.
const SECOND_RULE = 'npm test && npm run lint ; pass when every item check exits 0'
walk('S12', S1_DONE, [
  { name: 'illegal: a baseline ruling written with the Combined check line unchanged, E1 left Done', branch: true,
    want: ['evidence', E1, 'epic E1 is Done without a counting return'],
    ops: [rule(E1, 'E1-R2', 'baseline')],
    was: (f) => /### E1-R2 ruling/.test(f[E1]) && /Kind: baseline/.test(f[E1].slice(at(f[E1], '### E1-R2 ruling'))) && /^State: Done$/m.test(f[E1]) && at(f[E1], '### E1-R2 ruling') > at(f[E1], '### E1-X1 return'), shape: (f) => /### E1-R2 ruling/.test(f[E1]) && /Kind: baseline/.test(f[E1].slice(at(f[E1], '### E1-R2 ruling'))) && /^State: Done$/m.test(f[E1]) && at(f[E1], '### E1-R2 ruling') > at(f[E1], '### E1-X1 return') && at(f[E1], '### E1-R2 ruling') > lastReturn(f[E1]) && /^### E1-R2 ruling[^\n]*\nKind: baseline$/m.test(f[E1]) && f[E1].split('\n').filter((l) => l.startsWith('Combined check:')).join() === `Combined check: ${PASS_RULE}` },
  { name: 'a real change to what the check runs: the ruling, the new line and E1 back to Open',
    ops: [state(P, 'Ruled'), rule(E1, 'E1-R2', 'baseline', '', `the combined check is now ${SECOND_RULE}.`), hdr(E1, 'Combined check', SECOND_RULE), state(E1, 'Open')] },
  { name: 'illegal: E1 moved Done again on the return written before that ruling', branch: true,
    want: ['evidence', E1, 'epic E1 is Done without a counting return'],
    ops: [state(E1, 'Done')], was: (f) => /^State: Done$/m.test(f[E1]) && !/^Baseline: E1-R2$/m.test(f[E1]), shape: (f) => /^State: Done$/m.test(f[E1]) && !/^Baseline: E1-R2$/m.test(f[E1]) && /^### E1-R2 ruling[^\n]*\nKind: baseline$/m.test(f[E1]) && lastReturn(f[E1]) < at(f[E1], '### E1-R2 ruling') && f[E1].split('\n').filter((l) => l.startsWith('Combined check:')).join() === `Combined check: ${SECOND_RULE}` },
  { name: 'a fresh pass on the new baseline, with the combined check run at that revision',
    ops: [hdr(E1, 'Certification target', 'a9'), ret(E1, 'E1-X9', 'E1-R2', 'a9', ['D1: PASS', 'D2: PASS'])] },
  { name: 'E1 Done on it, and the project exit pass reruns', ops: [state(E1, 'Done'), hdr(P, 'Certification target', 'b9'), ret(P, 'P-X9', 'P-R1', 'b9', ['ES1: PASS']), state(P, 'Done')] },
  { name: 'a repair to the same line that changes neither what runs nor the pass rule: no ruling, nothing voided',
    ops: [hdr(E1, 'Combined check', SECOND_RULE.replace(' ; pass when', '  ; pass when'))],
    shape: (f) => /^State: Done$/m.test(f[E1]) },
  { name: 'illegal: that repair recorded with a baseline ruling anyway, which voids the pass it did not affect',
    branch: true, want: ['evidence', E1, 'epic E1 is Done without a counting return'],
    ops: [rule(E1, 'E1-R3', 'baseline')],
    was: (f) => /### E1-R3 ruling/.test(f[E1]) && /^State: Done$/m.test(f[E1]) && at(f[E1], '### E1-R3 ruling') > at(f[E1], '### E1-X9 return'), shape: (f) => /### E1-R3 ruling/.test(f[E1]) && /^State: Done$/m.test(f[E1]) && at(f[E1], '### E1-R3 ruling') > at(f[E1], '### E1-X9 return') && at(f[E1], '### E1-X9 return') >= 0 && /^### E1-R3 ruling[^\n]*\nKind: baseline$/m.test(f[E1]) },
  { name: 'the same decision recorded as a note ruling instead: the pass stands',
    ops: [rule(E1, 'E1-R3', 'note')], shape: (f) => /^State: Done$/m.test(f[E1]) },
])

  // The whole finding list check returns after each step that wants a finding, as [path, line, rule, message], recorded from the unit at 27d4333.
  const HIST_FINDINGS = {
    "S1 illegal: E1 ruled Not started with Combined check none (W1)": [
      ["docs/epics/E1.md",2,"evidence","epic E1 is Not started with Combined check none (W1)"],
    ],
    "S1 illegal: E1 moved Done with no return": [
      ["docs/epics/E1.md",2,"evidence","epic E1 is Done without a counting return that has PASS for every Done means item"],
    ],
    "S1 illegal: project moved Done with no project return": [
      ["docs/PROJECT.md",2,"evidence","project is Done without a counting project return that has PASS for every end-state item"],
    ],
    "S2 illegal: the regression recorded in E1 against the end-state item ID": [
      ["docs/epics/E1.md",42,"reference","regression E1-G1 Item names \"ES1\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
    ],
    "S2 illegal: the regression recorded and E1 left Done": [
      ["docs/epics/E1.md",2,"evidence","epic E1 is Done without a counting return that has PASS for every Done means item"],
    ],
    "S3 a done-means-change removes D2, before its impact ruling": [
      ["docs/epics/E1.md",33,"impact","done-means-change E1-R2 has no later impact ruling listing D2"],
    ],
    "S3 illegal: E1 moved Done on the return written before the change": [
      ["docs/epics/E1.md",2,"evidence","epic E1 is Done without a counting return that has PASS for every Done means item"],
    ],
    "S4 illegal: a regression written after the split against the retired ID D1": [
      ["docs/epics/E1.md",74,"reference","regression E1-G1 Item names \"D1\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
    ],
    "S4 a regression against the current ID D1a voids the return": [
      ["docs/epics/E1.md",2,"evidence","epic E1 is Done without a counting return that has PASS for every Done means item"],
    ],
    "S5 owner supersedes satisfy epic E1 by E2 while E2 is Open (ER3)": [
      ["docs/PROJECT.md",14,"coverage","end-state item ES1 satisfy epic E1 is Superseded and its successor chain does not end at a Done epic; the fix is a coverage ruling naming E2, the Open epic at the end of the chain, as this item's satisfy epic"],
    ],
    "S5 illegal: a coverage ruling with no Items": [
      ["docs/PROJECT.md",29,"reference","coverage ruling P-R2 has no Items"],
    ],
    "S6 owner drops the Done successor E2 (ER6)": [
      ["docs/PROJECT.md",14,"coverage","end-state item ES1 satisfy epic E1 is Superseded and its successor chain does not end at a Done epic; it ends at E2, which is Dropped, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it as this item's satisfy epic"],
    ],
    "S6 illegal: reassigning the item to the Dropped chain end": [
      ["docs/PROJECT.md",14,"coverage","end-state item ES1 satisfy epic E2 is Dropped"],
    ],
    "S6b owner supersedes E1 by E2 and E2 back by E1": [
      ["docs/PROJECT.md",14,"coverage","end-state item ES1 satisfy epic E1 is Superseded and its successor chain does not end at a Done epic; it loops back to E1, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it as this item's satisfy epic"],
    ],
    "S6b illegal: reassigning the item to an epic on the loop": [
      ["docs/PROJECT.md",14,"coverage","end-state item ES1 satisfy epic E2 is Superseded and its successor chain does not end at a Done epic; it loops back to E2, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it as this item's satisfy epic"],
    ],
    "S7 illegal: E2 reopened by a regression before the coverage ruling": [
      ["docs/PROJECT.md",14,"coverage","end-state item ES1 satisfy epic E1 is Superseded and its successor chain does not end at a Done epic; the fix is a coverage ruling naming E2, the Open epic at the end of the chain, as this item's satisfy epic"],
    ],
    "S7 illegal: project Done on a passing return while E2 is reopened": [
      ["docs/PROJECT.md",20,"evidence","project is Done while epic E2 is Open, not Done, Dropped or Superseded"],
    ],
    "S8 illegal: project Done on that failing return": [
      ["docs/PROJECT.md",2,"evidence","project is Done without a counting project return that has PASS for every end-state item"],
    ],
    "S9 illegal: E1 moved Done on that return": [
      ["docs/epics/E1.md",2,"evidence","epic E1 is Done without a counting return that has PASS for every Done means item"],
    ],
    "S9 illegal: a regression written after the split against the retired ID D1": [
      ["docs/epics/E1.md",70,"reference","regression E1-G1 Item names \"D1\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
    ],
    "S9 illegal: a return on the new baseline E1-R2 naming the retired ID D1": [
      ["docs/epics/E1.md",74,"reference","return E1-X3 result names \"D1\", which is neither an item in this file nor named by a done-means-change ruling at or after that entry"],
    ],
    "S10 illegal: the project ruled with its project-level ruling never written": [
      ["docs/PROJECT.md",22,"coverage","end-state item ES2 names P-R2, which is not a project-level ruling listing it"],
    ],
    "S10 illegal: a scope ruling with no Entries": [
      ["docs/PROJECT.md",57,"reference","scope ruling P-R5 has no Entries"],
    ],
    "S10 illegal: E1 ruled Not started with a Combined check that has no pass rule": [
      ["docs/epics/E1.md",2,"evidence","epic E1 is Not started and its Combined check has no ; pass when <rule> part (W1)"],
    ],
    "S10 illegal: E1 opened with only p1 recorded while its Coverage names planned phase p2": [
      ["docs/epics/E1.md",13,"coverage","Done means item D1 Coverage names phase p2, which is not a - phase member of Open epic E1"],
      ["docs/epics/E1.md",21,"coverage","Done means item D2 Coverage names phase p2, which is not a - phase member of Open epic E1"],
    ],
    "S10 illegal: phase p3 opened for E1 under a name no Coverage line names": [
      ["docs/epics/E1.md",24,"coverage","phase member p3 of Open epic E1 is named in no Done means item's Coverage"],
    ],
    "S10 illegal: a done-means-change removes D1, the only item p1 serves, and p1 stays a member": [
      ["docs/epics/E1.md",17,"coverage","phase member p1 of Open epic E1 is named in no Done means item's Coverage"],
    ],
    "S11 illegal: a destination ruling with no To": [
      ["docs/PROJECT.md",43,"reference","destination ruling P-R3 has no To"],
    ],
    "S11 illegal: a destination ruling whose To is not the Destination its row carries": [
      ["docs/PROJECT.md",45,"issues","destination ruling P-R3 gives #10 To \"out of scope\", but its ## Open issues row says \"member E1\""],
    ],
    "S11 illegal: a destination ruling naming an issue with no row": [
      ["docs/PROJECT.md",45,"issues","destination ruling P-R3 names #11, which is not a row in ## Open issues"],
    ],
    "S11 illegal: a cutover ruling with no Edit": [
      ["docs/PROJECT.md",64,"reference","cutover ruling P-R6 has no Edit"],
    ],
    "S12 illegal: a baseline ruling written with the Combined check line unchanged, E1 left Done": [
      ["docs/epics/E1.md",2,"evidence","epic E1 is Done without a counting return that has PASS for every Done means item"],
    ],
    "S12 illegal: E1 moved Done again on the return written before that ruling": [
      ["docs/epics/E1.md",2,"evidence","epic E1 is Done without a counting return that has PASS for every Done means item"],
    ],
    "S12 illegal: that repair recorded with a baseline ruling anyway, which voids the pass it did not affect": [
      ["docs/epics/E1.md",2,"evidence","epic E1 is Done without a counting return that has PASS for every Done means item"],
    ],
  }
  test('history: the walks collected 93 steps, and HIST_FINDINGS names exactly the steps that want a finding, once each', () => {
    const names = rows(STEPS).map((s) => s.name)
    assert.equal(names.length, 93)
    assert.equal(new Set(names).size, names.length)
    assert.deepStrictEqual(STEPS.filter((s) => s.step.want).map((s) => s.name).sort(), rows(HIST_FINDINGS).map(([k]) => k).sort())
  })
  // The history selftest's walk failed its "the step applies and check runs" clause on a throw from applying the step's
  // edits, building the model or check, so all three sit inside one doesNotThrow here: the edits' error, kept by the walk,
  // is rethrown there.
  /** A step's proof on the files given: the byte frame of the files before the step against the walk's declared start
   *  with every earlier step's ops applied, and of the files after it against those with the step's own ops applied, so
   *  a file substituted or inherited from another history fails; then the defect, read as the port and as the history
   *  selftest read it. */
  /** A walk's declared start rebuilt from WALK_FROM: its root fixture, or the walk it starts from rebuilt the same way
   *  with that walk's own step ops applied. */
  const declaredStart = (w) => { const f = WALK_FROM[w]; assert.ok(Object.hasOwn(WALK_FROM, w) && (typeof f === 'number' ? Array.isArray(WALKS[f]) : ['PROPOSED', 'START', 'ADOPT'].includes(f)), `walk ${w} has no declared start in WALK_FROM`); return typeof f === 'number' ? WALKS[f].reduce(applyOps, declaredStart(f)) : { PROPOSED, START, ADOPT }[f] }
  const stepProof = (st, next = st.next, before = st.before) => {
    const { step } = st
    const wantBefore = st.chain.reduce(applyOps, declaredStart(st.walk))
    frame(before, wantBefore)
    frame(next, applyOps(wantBefore, step.ops))
    assert.ok(step.shape(next), 'the step text does not carry the defect')
    assert.ok(!step.shape(before), 'the files before the step already did')
    // Where the port narrowed a shape, the history selftest's own shape is held too, before and after.
    // Where the step's case is the state it starts from, the files before it are in that state.
    if (step.prior) assert.ok(step.prior(before), 'the files before the step are not in the state the step starts from')
    if (step.was) {
      assert.ok(step.was(next), 'the step text does not carry the defect as the history selftest read it')
      assert.ok(!step.was(before), 'the files before the step already carried it as the history selftest read it')
    }
  }
  const findingsOf = ({ next, applyErr }) => {
    let found
    assert.doesNotThrow(() => { if (applyErr) throw applyErr; found = check(build(next), (rel) => Object.hasOwn(next, rel)) }, 'the step applies and check runs')
    return found
  }
  for (const st of STEPS) {
    const { name, step } = st
    if (step.want) {
      const [rule, file, frag] = step.want
      // A step whose edits did not apply has no files to prove: its [1] test fails on that, as the selftest's walk did.
      if (!st.applyErr) test(`${name} [3: the files carry the defect and the files before the step do not${step.prior ? ', E1 not yet Superseded and E2 Open before it' : ''}, and the files before and after the step are, byte for byte, the walk's declared start with every step up to it applied]`, () => {
        stepProof(st)
      })
      test(`${name} [1: check returns a ${rule} finding on ${file} holding "${frag}", and the whole finding list is the recorded one]`, () => {
        const found = findingsOf(st)
        objs(found, 'check\'s finding list')
        assert.ok(found.some((x) => x.rule === rule && x.path === file && x.message.includes(frag)), found.map(formatFinding).join(' | ') || 'nothing')
        assert.deepStrictEqual(found, asFindings(HIST_FINDINGS[name]))
      })
    } else {
      test(`${name} [2: check returns no finding]`, () => {
        const found = findingsOf(st)
        printed(found)
        assert.deepStrictEqual(found, [])
      })
    }
  }
}

// ---------------------------------------------------------------- behaviours the mutant sweep found unpinned
// Each case: GOOD with edits, a proof on the fixture text, and the whole finding list check returns, recorded from the
// unit at 27d4333 and read against the message and line the case names.
const SWEEP = [
  { name: 'a project with no State line is reported at line 1', edits: [[P, 'State: Done\nCurrent', 'Current']],
    defect: (f) => typeof f[P] === 'string' && /^# Project: /m.test(f[P]) && !/^State:/m.test(f[P]), want: [["docs/PROJECT.md", 1, "state", "project State null is not one of Proposed, Ruled, Done"]] },
  { name: 'a roster record with no Epic heading is reported as headed (no heading)', edits: [[E3, '# Epic E3: Import v2\n', '# Import v2\n']],
    defect: (f) => typeof f[E3] === 'string' && /^\| E3 \| Import v2 \| docs\/epics\/E3\.md \|$/m.test(f[P]) && !/^# Epic /m.test(f[E3]), want: [["docs/PROJECT.md", 22, "coverage", "end-state item ES2 satisfy epic E2 is Superseded and its successor chain does not end at a Done epic; it ends at E3, which is not a readable roster epic, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it as this item's satisfy epic"], ["docs/PROJECT.md", 40, "roster", "record docs/epics/E3.md is headed Epic (no heading), not E3"], ["docs/PROJECT.md", 40, "evidence", "project is Done while epic E3 is unreadable, not Done, Dropped or Superseded"]] },
  { name: 'an epic with no State line, its title on line 2, is reported at its title line', edits: [[E3, '# Epic E3: Import v2\nState: Done\n', '\n# Epic E3: Import v2\n']],
    defect: (f) => f[E3].startsWith('\n# Epic E3:') && !/^State:/m.test(f[E3]), want: [["docs/PROJECT.md", 22, "coverage", "end-state item ES2 satisfy epic E2 is Superseded and its successor chain does not end at a Done epic; it ends at E3, which is not a readable roster epic, so nothing on it can reach Done and the fix is a new epic on the roster and a coverage ruling naming it as this item's satisfy epic"], ["docs/PROJECT.md", 40, "evidence", "project is Done while epic E3 is unreadable, not Done, Dropped or Superseded"], ["docs/epics/E3.md", 2, "state", "epic State null is not one of Proposed, Not started, Open, Done, Dropped, Superseded"]] },
  { name: 'an item field given with an empty value is missing', edits: [[E3, '- Check: import the v2 sample', '- Check:']],
    defect: (f) => /^- Check:$/m.test(f[E3]), want: [["docs/epics/E3.md", 10, "item", "Done means item D3 is missing Check"]] },
  { name: 'a Type with a trailing digit (T12) is not T1 to T4', edits: [[E3, '- Type: T1', '- Type: T12']],
    defect: (f) => /^- Type: T12$/m.test(f[E3]), want: [["docs/epics/E3.md", 12, "item", "Done means item D3 has Type T12, not T1 to T4"]] },
  { name: 'a destination ruling with an empty To is reported on its To line', edits: addRuling('Kind: destination\nIssues: #13\nTo:\n'),
    defect: (f) => /^Issues: #13\nTo:$/m.test(f[P]), want: [["docs/PROJECT.md", 76, "reference", "destination ruling R3 has no To"]] },
  { name: 'a return with no Baseline line names Baseline (none)', edits: [[E1, 'Baseline: R1\nRevision: 000aaa', 'Revision: 000aaa']],
    defect: (f) => /### Y0 return[^\n]*\nRevision: 000aaa/.test(f[E1]), want: [["docs/epics/E1.md", 30, "reference", "return Y0 Baseline (none) is not a baseline or done-means-change ruling in this file"]] },
  { name: 'a done-means-change ruling with no Items needs a later impact ruling listing its items', edits: addRuling('Kind: done-means-change\n'),
    defect: (f) => /Kind: done-means-change\nBy:/.test(f[P]), want: [["docs/PROJECT.md", 2, "evidence", "project is Done without a counting project return that has PASS for every end-state item"], ["docs/PROJECT.md", 73, "reference", "done-means-change ruling R3 has no Items"], ["docs/PROJECT.md", 73, "impact", "done-means-change R3 has no later impact ruling listing its items"]] },
  { name: 'an impact ruling written before the done-means-change does not answer it', edits: [[E1, 'Kind: done-means-change', 'Kind: IMPACT'], [E1, 'Kind: impact', 'Kind: done-means-change'], [E1, 'Kind: IMPACT', 'Kind: impact']],
    defect: (f) => f[E1].indexOf('Kind: impact') >= 0 && f[E1].indexOf('Kind: impact') < f[E1].indexOf('Kind: done-means-change'), want: [["docs/epics/E1.md", 2, "evidence", "epic E1 is Done without a counting return that has PASS for every Done means item"], ["docs/epics/E1.md", 43, "impact", "done-means-change R3 has no later impact ruling listing D1"], ["docs/epics/E1.md", 50, "reference", "return Y1 Baseline R2 is not a baseline or done-means-change ruling in this file"]] },
  { name: 'a Combined check with pass when but no ; before it has no pass rule (W1)', edits: [[E3, 'Combined check: node tests/import-all.mjs ; pass when', 'Combined check: node tests/import-all.mjs pass when']],
    defect: (f) => /^Combined check: node tests\/import-all\.mjs pass when \S/m.test(f[E3]), want: [["docs/epics/E3.md", 2, "evidence", "epic E3 is Done and its Combined check has no ; pass when <rule> part (W1)"]] },
  { name: 'a Combined check result with no recognisable result is quoted raw', edits: [[E3, 'Combined check result: PASS, evidence: tests/import.test.mjs:4', 'Combined check result: passed it']],
    defect: (f) => /^Combined check result: passed it$/m.test(f[E3]), want: [["docs/epics/E3.md", 32, "entry", "return Z1 Combined check result is \"passed it\", not PASS, FAIL, UNVERIFIED"], ["docs/epics/E3.md", 32, "evidence", "epic E3 is Done and its counting return Z1 has Combined check result passed it, not PASS"]] },
  { name: 'an item heading with no space after ### opens the item', edits: [[P, '### ES1\n', '###ES1\n']],
    defect: (f) => /^###ES1$/m.test(f[P]), want: [] },
  { name: 'a phase name after two spaces is trimmed', edits: [[E3, '- phase p3:', '- phase  p3:']],
    defect: (f) => /^- phase {2}p3:/m.test(f[E3]), want: [] },
  { name: 'an item field directly under a repeated section heading attaches to no item', edits: [[P, '- Coverage: project-level R2\n', '- Coverage: project-level R2\n\n## End state\n- Outcome: stray\n']],
    defect: (f) => /^## End state\n- Outcome: stray$/m.test(f[P]), want: [["docs/PROJECT.md", 33, "item", "## End state line \"- Outcome: stray\" is not ### <item ID> or, under an item, - <Outcome|Type|Check|Control|Evidence|Coverage>: <value>"]] },
]
/** A sweep case's proof on the files given: the byte frame against GOOD with its declared edits, then its shape. */
const sweepProof = (c, files) => {
  frame(files, declared(GOOD, { edits: c.edits }))
  restIsBase(files, GOOD, c.edits.map(([f]) => f))
  assert.ok(c.defect(files))
  assert.ok(!c.defect(GOOD))
}
for (const c of rows(SWEEP)) {
  test(`sweep: ${c.name} [3: the fixture carries that shape and GOOD does not, and each of its files is GOOD's with its declared edits applied, byte for byte]`, () => {
    sweepProof(c, mutate(c.edits))
  })
  test(`sweep: ${c.name} [1: check returns the whole recorded finding list]`, () => {
    const found = run(mutate(c.edits))
    assert.deepStrictEqual(found, asFindings(c.want))
  })
}

const BARE_PROJECT = `# Project: bare
Records: r

## End state
### A
- Coverage: satisfy E1; satisfy E2
### B
- Coverage: project-level R9

## Epics
| ID | Title | Record |
|---|---|---|
| E1 | t | docs/epics/E1.md |

## Rulings and returns
### X1 return, 2026-01-01T00:00:00Z
- B: PASS, evidence: x
`
const BARE_E1 = '# Epic E1: t\n'
const bareFiles = { [P]: BARE_PROJECT, 'docs/epics/E1.md': BARE_E1 }
test('sweep [3: the bare project has no State, Current epic or Certification target, A names two satisfy epics, E1 has no State and X1 no Baseline or Revision, and the fixture is the bare project and that E1 record, byte for byte]', () => {
  frame(bareFiles, declared({ [P]: BARE_PROJECT, 'docs/epics/E1.md': BARE_E1 }))
  // The project the status test reads, bareFiles[P], not only its template.
  const proj = bareFiles[P]
  assert.equal(typeof proj, 'string')
  assert.ok(/^# Project: /m.test(proj))
  assert.ok(!/^(State|Current epic|Certification target):/m.test(proj))
  assert.ok(/^- Coverage: satisfy E1; satisfy E2$/m.test(proj) && /^- Coverage: project-level R9$/m.test(proj))
  assert.ok(typeof bareFiles['docs/epics/E1.md'] === 'string' && /^# Epic E1: /.test(bareFiles['docs/epics/E1.md']), 'there is no E1 record')
  assert.ok(!/^State:/m.test(bareFiles['docs/epics/E1.md']) && !/^(Baseline|Revision):/m.test(proj))
})
test('sweep: statusLines on the bare project prints project unknown, A unknown (two satisfy epics), B project-level no counting return, E1 unknown, current epic unknown, and X1 obsolete with baseline none and revision none', () => {
  assert.deepStrictEqual(statusLines(build(bareFiles), { records: () => null, seats: () => null, codex: () => null }), [
    'project: unknown', 'end state:', '  A: unknown', '  B: project-level no counting return', 'epics:', '  E1 unknown', 'current epic: unknown',
    'open records: unknown', 'obsolete returns:', '  docs/PROJECT.md X1: obsolete (baseline none, revision none)', 'live seats: unknown', 'codex jobs: unknown'])
})

const FAIL_NO_EVIDENCE = [[P, '- ES3: PASS, evidence: docs/PROJECT.md:78', '- ES3: FAIL, evidence:']]
test('sweep [3: the counting project return gives ES3 FAIL with an empty evidence reference, and the fixture is GOOD with that edit, byte for byte]', () => {
  const f = mutate(FAIL_NO_EVIDENCE)
  frame(f, declared(GOOD, { edits: FAIL_NO_EVIDENCE }))
  assert.ok(/^- ES3: FAIL, evidence:$/m.test(f[P]))
})
test('sweep: a FAIL with an empty evidence reference stays FAIL, so statusLines prints ES3 project-level FAIL, not UNVERIFIED', () => {
  assert.deepStrictEqual(statusLines(build(mutate(FAIL_NO_EVIDENCE)), READERS), [...STATUS_HEAD({ es3: 'FAIL' }), ...LINES.slice(STATUS_HEAD().length)])
})

test('sweep: parseDoc unescapes \\| inside an issue cell and keeps a closing \\| in the last cell', () => {
  const doc = parseDoc('# Project: p\n\n## Open issues\n| Issue | Destination |\n|---|---|\n| #1\\|2 | out of scope |\n| #3 | post \\|\n')
  obj(doc, 'parseDoc\'s result')
  assert.deepStrictEqual(doc.issues, [{ issue: '#1|2', destination: 'out of scope', line: 6 }, { issue: '#3', destination: 'post |', line: 7 }])
})

const sweepRoot = path.join(tmp, 'sweep')
const SWEEP_TREE = { 'none/a.md': '# A\nState: Open\n', 'recs/b.md': '## Lane two\nState: Open\n' }
writeTree(sweepRoot, SWEEP_TREE)
test('sweep [3: the sweep tree holds an open record in a directory named none, and a record headed ## Lane two, and exactly those two files, byte for byte]', () => {
  beforeRun(() => diskFrame(sweepRoot, SWEEP_TREE))
  assert.ok(fs.readFileSync(path.join(sweepRoot, 'none/a.md'), 'utf8').includes('State: Open'))
  assert.equal(fs.readFileSync(path.join(sweepRoot, 'none/a.md'), 'utf8').split('\n').filter((l) => /^\s*-?\s*\**state:/i.test(l)).at(-1), 'State: Open', 'the last state line of none/a.md is not State: Open')
  assert.ok(fs.readFileSync(path.join(sweepRoot, 'recs/b.md'), 'utf8').startsWith('## Lane two\n'))
})
test('sweep: readRecords throws no Records path for Records none, even where a directory named none exists', () => {
  assert.throws(() => readRecords(sweepRoot, 'none'), { message: 'no Records path' })
})
test('sweep: readRecords names an open record headed ## Lane two as Lane two, every # stripped', () => {
  assert.deepStrictEqual(readRecords(sweepRoot, 'recs'), { open: [{ name: 'Lane two', line: 'State: Open' }], unknown: [] })
})

const MIXED_JOBS = {
  'good-1/jobs/a.json': { id: 'job-a', status: 'running', workspaceRoot: good },
  'good-1/jobs/b.json': { status: 'queued', workspaceRoot: good },                    // no id
  'good-1/jobs/c.json': { id: 'job-c', workspaceRoot: good },                         // no status
  'good-1/jobs/notes.txt': { id: 'job-t', status: 'running', workspaceRoot: good },   // not a .json file
  'goodx-1/jobs/x.json': { id: 'job-x', status: 'running', workspaceRoot: good },
}
const codexMixed = stateDir('mixed', (sd) => {
  const j = jobsDir(sd)
  job(j, 'a.json', MIXED_JOBS['good-1/jobs/a.json'])
  job(j, 'b.json', MIXED_JOBS['good-1/jobs/b.json'])
  job(j, 'c.json', MIXED_JOBS['good-1/jobs/c.json'])
  job(j, 'notes.txt', MIXED_JOBS['good-1/jobs/notes.txt'])
  job(jobsDir(sd, 'goodx-1'), 'x.json', MIXED_JOBS['goodx-1/jobs/x.json'])
})
test('sweep [3: the mixed state dir holds a job with no id, one with no status, a .txt job and a goodx- directory whose job names this workspace, and exactly its declared job files, byte for byte]', () => {
  beforeRun(() => diskFrame(codexMixed, Object.fromEntries(Object.entries(MIXED_JOBS).map(([k, v]) => [k, jobText(v)]))))
  const r = (d, f) => JSON.parse(fs.readFileSync(path.join(codexMixed, d, 'jobs', f), 'utf8'))
  assert.ok(!('id' in r('good-1', 'b.json')) && !('status' in r('good-1', 'c.json')))
  assert.equal(r('good-1', 'notes.txt').workspaceRoot, good)
  assert.equal(r('goodx-1', 'x.json').workspaceRoot, good)
})
test('sweep: readCodex lists jobs in file order, a job with no id by its file name, one with no status as unknown, and reads no .txt file and no goodx- directory', () => {
  assert.deepStrictEqual(readCodex(good, codexMixed), ['job-a running', 'b.json queued', 'job-c unknown'])
})
