// node:test suite driving hooks/dctr-project.mjs as a process: the CLI's check, status and board subcommands over
// fixture trees written under a temp directory this file makes and removes, run through a symlinked hooks directory,
// with no arguments and with malformed ones; statusFor in process beside the status the CLI prints for the same tree,
// and then its throw on an unreadable project in that same process;
// status piped from a 30,000-epic roster; status contained, in herdr-core with leaked HERDR_* variables, and inside
// herdr against an empty snapshot reply; board on a git repo (git check-ignore on the file it writes), and its
// refusals on fixture trees beside that repo; and status reading seats and codex jobs for the Tracks root through a
// herdr stub. herdr, gh and curl on PATH are tripwires that record a call; the Tracks run alone puts a herdr stub on
// PATH in their place. The pure exports, and statusFor's throw on an unreadable project with no call before it, are
// tested in dctr-project.test.mjs.
//
// Every child runs under a timeout that kills it with SIGKILL, and a child that times out or fails to spawn throws its
// error rather than failing an assertion. Tests run in file order and share the tripwire files: a test asserting
// herdr was called zero times covers every run since the test that last cleared that tripwire, as its title says.
// The CLI runs come in the selftest's order and number where a test reads them, and a file a run must write or keep is
// asserted to be readable and a regular file before it is read, so a run that deleted or locked it fails an assertion;
// a listing taken after a run fails an assertion on any error, and a fixture read before any run on its tree is plain.
// The in-process calls the selftest made in the same process as its CLI runs come in its order around them: statusFor
// on each tree before its CLI status run, a throw kept and asserted after that run; and its last in-process board
// calls, on the two lines named dup, before the board run whose file is compared with the two-lane render made after
// it. A unit result is asserted to have the shape a test reads into before it reads into it. Fixture proofs
// ("[3: ...]") hold each tree they prove to a byte frame built from its declaration, never from the tree: the tree
// holds exactly its declared regular files (the board repo, outside .git, its four files and the board.md its run
// wrote), each its declared base's text with its declared edits applied, byte for byte; a proof of an environment
// alone frames nothing. Every module-scope table, emptied, trips a test. Titles name the cases each test runs and the
// outcome it asserts.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { modelFrom, boardRows, boardText, statusFor, PROJECT_PATH, RECORDS_LABEL } from './dctr-project.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }

const script = path.join(import.meta.dirname, 'dctr-project.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-project-int-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
const trip = (name) => path.join(tmp, `${name}-was-called`)
const TRIPWIRES = ['herdr', 'gh', 'curl']
for (const name of TRIPWIRES) {
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\ntouch ${JSON.stringify(trip(name))}\nexit 0\n`)
  fs.chmodSync(path.join(bin, name), 0o755)
}
const home = path.join(tmp, 'home'); fs.mkdirSync(home)
const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, HOME: home, HERDR_ENV: '', HERDR_WORKSPACE_ID: '', HERDR_PANE_ID: '', DCTR_VIEW_REQUEST_DIR: '', CLAUDE_CODE_SESSION_ID: '', CLAUDE_CONFIG_DIR: '' }
/** A child run to completion; a timeout or a failed spawn throws. */
const spawn = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { env, encoding: 'utf8', timeout: 120_000, killSignal: 'SIGKILL', ...opts })
  if (r.error) throw r.error
  return r
}
const cli = (...args) => spawn('node', [script, ...args])
/** A file's text, failing an assertion first when it cannot be read (ENOENT, EACCES or any other error) or is not a
 *  regular file: a run that deleted, never wrote or locked a file it must write or keep fails a test, never crashes it. */
const text = (f) => {
  let st, body, err
  try { st = fs.statSync(f); if (st.isFile()) body = fs.readFileSync(f, 'utf8') } catch (e) { err = e }
  assert.ok(err === undefined, `${f} cannot be read (${err?.code ?? err?.message})`)
  assert.ok(st.isFile(), `${f} is not a regular file`)
  return body
}
/** Whether a path is a regular file, a directory or a symlink: false for any error reading it, so a check after a run fails an assertion, never throws. */
const isFile = (f) => { try { return fs.statSync(f).isFile() } catch { return false } }
const isDir = (f) => { try { return fs.statSync(f).isDirectory() } catch { return false } }
const isLink = (f) => { try { return fs.lstatSync(f).isSymbolicLink() } catch { return false } }
const writeTree = (root, files) => { for (const [rel, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), body) } }
/** A call whose throw the selftest caught and read as a failure only after its clause message's calls: attempt keeps the
 *  value or error, and held, once those calls are made, asserts it did not throw. */
const attempt = (fn) => { try { return { v: fn() } } catch (e) { return { e } } }
const held = (r) => { assert.doesNotThrow(() => { if ('e' in r) throw r.e }); return r.v }
/** A unit return asserted to be a list of non-null objects before a test reads into it. */
const objs = (x, what) => { assert.ok(Array.isArray(x), `${what} is not a list`); assert.ok(x.every((o) => o !== null && typeof o === 'object'), `${what} holds an entry that is not an object`); return x }
/** The files a fixture declares, built from its declared base and declared changes alone, never from the fixture: each
 *  [file, from, to] edit replaces its one occurrence literally, then the put files are written. */
const declared = (base, { edits = [], put = {} } = {}) => {
  const want = { ...base }
  for (const [file, from, to] of edits) {
    const parts = String(want[file]).split(from)
    assert.equal(parts.length, 2, `byte frame: the declared edit ${JSON.stringify(from)} does not occur once in ${file}`)
    want[file] = parts[0] + to + parts[1]
  }
  return Object.assign(want, put)
}
/** Every regular file under root, relative and /-joined, a symlink neither listed nor followed. */
const filesUnder = (root, rel = '') => fs.readdirSync(path.join(root, rel), { withFileTypes: true })
  .flatMap((d) => { const r = rel ? `${rel}/${d.name}` : d.name; return d.isDirectory() ? filesUnder(root, r) : d.isFile() ? [r] : [] })
/** A tree proof's byte frame: the tree holds exactly the declared regular files, each its declared text byte for byte, so
 *  a file substituted, added or left over fails the proof. After a run its reads fail an assertion on any error (the
 *  listing through afterRun, each file through text); before any run on the tree (pre) they are plain and throw. */
const diskFrame = (root, want, { pre = false } = {}) => {
  const list = pre ? filesUnder(root).sort() : afterRun((r) => filesUnder(r).sort(), root)
  assert.deepStrictEqual(list, Object.keys(want).sort(), `byte frame: ${root} holds other files than its declaration`)
  for (const [rel, body] of Object.entries(want)) {
    const got = pre ? fs.readFileSync(path.join(root, rel), 'utf8') : text(path.join(root, rel))
    assert.ok(got === body, `byte frame: ${rel} under ${root} is not its declared text`)
  }
}

test('the tripwire table names herdr, gh and curl, each a script on the PATH children get', () => {
  assert.deepStrictEqual(rows(TRIPWIRES), ['herdr', 'gh', 'curl'])
  for (const name of TRIPWIRES) assert.ok(fs.statSync(path.join(bin, name)).mode & 0o100, name)
  assert.ok(env.PATH.startsWith(`${bin}:`))
})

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

const P = PROJECT_PATH
const OBS_Y0 = '  docs/epics/E1.md Y0: obsolete (baseline R1, revision 000aaa)'
const STATUS_HEAD = ['project: Done', 'end state:', '  ES1: satisfy E1 Done', '  ES2: satisfy E2 Superseded', '  ES3: project-level PASS',
  'epics:', '  E1 Done', '  E2 Superseded', '  E3 Done', 'current epic: E3']

// ---------------------------------------------------------------- the CLI, against a real tree

const good = path.join(tmp, 'good'); writeTree(good, GOOD)
const GOOD_RECORDS = { 'docs/records/p3.md': 'state: Blocked\nnotes\nstate: Open\n', 'docs/records/p1.md': 'state: Open\nstate: Shipped\n', 'docs/records/gate1.out': 'x', 'docs/records/gate2.out': 'y', 'docs/records/gate2.out.result': 'exit=0\n' }
writeTree(good, GOOD_RECORDS)
const broken = path.join(tmp, 'broken'); writeTree(broken, mutate([[P, 'Current epic: E3', 'Current epic: E9']]))
const empty = path.join(tmp, 'empty'); fs.mkdirSync(empty)
const unreadable = path.join(tmp, 'unreadable'); fs.mkdirSync(path.join(unreadable, 'docs/PROJECT.md'), { recursive: true })
const deepM = path.join(tmp, 'deep-member')
const DEEP_EDITS = [['docs/epics/E1.md', '- phase p1: docs/records/p1.md', '- phase p1: docs/records/a/b/p1.md']]
const DEEP_RECORDS = { 'docs/records/a/b/p1.md': '# Phase p1 deep\nstate: Open\n', 'docs/records/a/b/stray.md': '# stray\nwrapper: doctrine-code\nstate: Open\n' }
writeTree(deepM, mutate(DEEP_EDITS))
writeTree(deepM, DEEP_RECORDS)

test('CLI check: the good tree exits 0 and prints nothing on stdout', () => {
  const rGood = cli('check', good)
  assert.equal(rGood.status, 0, rGood.stdout + rGood.stderr)
  assert.equal(rGood.stdout.trim(), '')
  assert.equal(rGood.stdout, '')
})

test('CLI via a symlink (ORC7-1): node on dctr-project.mjs through a symlinked hooks directory, with no arguments, exits 2 printing the usage line', () => {
  const projLink = path.join(tmp, 'linked-hooks'); fs.symlinkSync(import.meta.dirname, projLink)
  assert.ok(fs.lstatSync(projLink).isSymbolicLink())
  const rLink = spawn('node', [path.join(projLink, 'dctr-project.mjs')])
  assert.ok(isLink(projLink), 'the link is still a symlink after the run')
  assert.equal(rLink.status, 2, rLink.stderr)
  assert.ok(rLink.stderr.includes('usage: node dctr-project.mjs check|status|board'))
  assert.equal(rLink.stderr, 'usage: node dctr-project.mjs check|status|board [<repo-root>]\n')
})

test('CLI check: a tree whose Current epic is E9 exits 1 printing the one finding as <path>:<line>: <rule>: <message>', () => {
  const rBroken = cli('check', broken)
  assert.equal(rBroken.status, 1, rBroken.stdout)
  assert.ok(/^docs\/PROJECT\.md:3: pointer: /m.test(rBroken.stdout))
  assert.equal(rBroken.stdout, 'docs/PROJECT.md:3: pointer: Current epic "E9" is neither none nor a roster epic\n')
})

test('CLI check: a tree with no docs/PROJECT.md exits 2', () => {
  assert.equal(cli('check', empty).status, 2)
})
test('CLI check [3: that tree has no PROJECT.md, and holds no regular file at all]', () => {
  assert.ok(!fs.existsSync(path.join(empty, 'docs/PROJECT.md')))
  diskFrame(empty, {})
})
test('CLI check: a docs/PROJECT.md that is a directory exits 2', () => {
  assert.equal(cli('check', unreadable).status, 2)
})

// Malformed argument lists, each exiting 2.
const MALFORMED = [['no subcommand', []], ['an unknown subcommand', ['bogus']], ['two roots', ['check', good, good]], ['a flag', ['status', '--json']]]
test('CLI: malformed arguments exit 2: no subcommand, bogus, check with two roots, status --json', () => {
  for (const [name, args] of rows(MALFORMED)) assert.equal(cli(...args).status, 2, name)
})

test('CLI check: the runs since the file started touched no gh, curl or herdr tripwire', () => {
  for (const name of ['gh', 'curl', 'herdr']) assert.ok(!fs.existsSync(trip(name)), `${name} was called`)
})

test('CLI status on the good tree exits 0 listing p3 (last state Open) and not p1 (last state Shipped) nor the .out files, live seats and codex jobs unknown, and prints the whole expected list', () => {
  const rStatus = cli('status', good), st = rStatus.stdout.split('\n')
  assert.equal(rStatus.status, 0, rStatus.stderr)
  assert.ok(st.includes('  docs/records/p3.md: state: Open'))
  assert.ok(!st.some((l) => l.includes('p1.md')))
  assert.ok(!st.some((l) => l.includes('gate1.out') || l.includes('gate2.out') || /^gates\b/.test(l)))
  // HERDR_ENV empty prints live seats unknown; a HOME with no codex state dir prints codex jobs unknown.
  assert.ok(st.includes('live seats: unknown') && st.includes('codex jobs: unknown'))
  assert.equal(rStatus.stdout, [...STATUS_HEAD, `${RECORDS_LABEL}:`, '  docs/records/p3.md: state: Open', 'obsolete returns:', OBS_Y0, 'live seats: unknown', 'codex jobs: unknown', ''].join('\n'))
})

test('CLI status lists a record an epic Members line names two levels below Records, and not an unnamed wrapped record beside it', () => {
  const stDeep = cli('status', deepM).stdout.split('\n')
  assert.ok(stDeep.includes('  Phase p1 deep: state: Open'))
  assert.ok(!stDeep.some((l) => l.includes('stray')))
})

test('CLI status [3: that record sits two levels below Records, its last state line is state: Open, and only the Members line of the rostered epic E1 names it, and the tree is GOOD with that Members edit and the two deep records, byte for byte]', () => {
  diskFrame(deepM, declared(GOOD, { edits: DEEP_EDITS, put: DEEP_RECORDS }))
  const e1 = text(path.join(deepM, 'docs/epics/E1.md'))
  assert.ok(/^- phase p1: docs\/records\/a\/b\/p1\.md$/m.test(e1))
  assert.ok(fs.existsSync(path.join(deepM, 'docs/records/a/b/p1.md')) && !/a\/b\/stray/.test(e1))
  // The record is a regular file two directories below the Records the project names, and the stray record beside it,
  // which the status test must not list, is there: a wrapped Open record no Members line names.
  assert.ok(/^Records: docs\/records$/m.test(text(path.join(deepM, P))), 'the project does not name docs/records as its Records')
  assert.ok(isFile(path.join(deepM, 'docs/records/a/b/p1.md')), 'the record path is not a regular file')
  assert.ok(/^state: Open$/m.test(text(path.join(deepM, 'docs/records/a/b/p1.md'))))
  // Status reaches that Members line only through the roster: the project lists E1 at docs/epics/E1.md, that record is
  // headed Epic E1, and the deep record's last state line, the one status reads, is state: Open.
  assert.ok(/^\| E1 \| [^|\n]+ \| docs\/epics\/E1\.md \|$/m.test(text(path.join(deepM, P))) && /^# Epic E1: /.test(e1), 'the roster does not give E1 that record')
  assert.equal(text(path.join(deepM, 'docs/records/a/b/p1.md')).split('\n').filter((l) => /^\s*-?\s*\**state:/i.test(l)).at(-1), 'state: Open')
  const stray = text(path.join(deepM, 'docs/records/a/b/stray.md'))
  assert.ok(/^wrapper: /m.test(stray) && /^state: Open$/m.test(stray), 'stray.md is not a wrapped Open record')
  for (const f of [P, 'docs/epics/E1.md', 'docs/epics/E2.md', 'docs/epics/E3.md']) assert.ok(!/stray/.test(text(path.join(deepM, f))), `${f} names stray.md`)
})

test('CLI status [3: after the good-tree and deep-member runs the environment still has no codex state dir under HOME and HERDR_ENV is the empty string]', () => {
  assert.ok(!fs.existsSync(path.join(home, '.claude', 'plugins', 'data', 'codex-openai-codex', 'state')))
  assert.notEqual(env.HERDR_ENV, '1')
  assert.equal(env.HERDR_ENV, '')
})

test('CLI status: the runs since the file started, HERDR_ENV empty, called the tripwire herdr zero times', () => {
  assert.ok(!fs.existsSync(trip('herdr')))
})

// ---------------------------------------------------------------- statusFor (E5-R11, seam S-A)

/** fn's result with the children's environment installed in process.env, which is restored after. */
const withEnv = (fn) => {
  const saved = { ...process.env }; Object.assign(process.env, env)
  try { return fn() } finally { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved) }
}
/** statusFor under the children's environment. */
const asCli = (root) => withEnv(() => statusFor(root))
const SAME_TREES = [['the good tree', good], ['the deep-member tree', deepM]]
for (const [name, root] of rows(SAME_TREES)) {
  test(`statusFor S-A [2: on ${name} it returns exactly the lines the CLI prints, joined as the CLI joins them, not throwing]`, () => {
    // The selftest caught a throw here and ran the CLI before its clause read either.
    const r = attempt(() => withEnv(() => statusFor(root)))
    const printed = cli('status', root)
    const lines = held(r)
    assert.ok(Array.isArray(lines))
    assert.equal(printed.status, 0)
    assert.equal(`${lines.join('\n')}\n`, printed.stdout)
  })
}
test('statusFor S-A [3: two CLI status runs on the good tree print, the first an open record and the second live seats: unknown, so the comparison covers more than a header, and the good tree is GOOD and its records, byte for byte]', () => {
  diskFrame(good, { ...GOOD, ...GOOD_RECORDS })
  // Two runs, as the selftest made them: each conjunct is read from its own.
  assert.ok(cli('status', good).stdout.includes('  docs/records/p3.md: state: Open') && cli('status', good).stdout.includes('live seats: unknown'))
})

const UNREADABLE_TREES = [['no docs/PROJECT.md', empty, 'ENOENT'], ['a docs/PROJECT.md that is a directory', unreadable, 'EISDIR']]
for (const [name, root, code] of rows(UNREADABLE_TREES)) {
  const want = `dctr-project: cannot read docs/PROJECT.md under ${root} (${code})`
  test(`statusFor S-A [1: on ${name}, after the in-process calls above returned lines, statusFor throws an Error whose message is that one line, and CLI status exits 2, printing that line alone on stderr and nothing on stdout]`, () => {
    // In process first, as the selftest called it after its successful calls on the good and deep-member trees, the throw
    // kept until the CLI run, which the selftest made before its clauses read either.
    const r = attempt(() => withEnv(() => statusFor(root)))
    const printed = cli('status', root)
    assert.throws(() => { if ('e' in r) throw r.e }, (e) => e instanceof Error && e.message === want)
    assert.equal(printed.status, 2)
    assert.equal(printed.stderr, `${want}\n`)
    assert.equal(printed.stdout, '')
  })
}
test('statusFor S-A [3: one tree has no docs/PROJECT.md and the other holds a directory there, and neither holds a regular file]', () => {
  diskFrame(empty, {})
  diskFrame(unreadable, {})
  assert.ok(!fs.existsSync(path.join(empty, PROJECT_PATH)) && isDir(path.join(unreadable, PROJECT_PATH)))
})
test('statusFor S-A: the in-process statusFor calls above, HERDR_ENV empty, called the tripwire herdr zero times', () => {
  assert.ok(!fs.existsSync(trip('herdr')))
})

// P1-C1: status piped from a roster far past one pipe buffer prints every byte.
const big = path.join(tmp, 'big-roster'), ROWS = 30000
const BIG_PROJECT = `# Project: big\nState: Ruled\nCurrent epic: E1\nCertification target: none\nRecords: none\n\n## Epics\n| ID | Title | Record |\n|---|---|---|\n${Array.from({ length: ROWS }, (_, i) => `| E${i + 1} | T | docs/epics/E${i + 1}.md |`).join('\n')}\n`
writeTree(big, { [PROJECT_PATH]: BIG_PROJECT })
/** The bytes statusFor returns for the big roster, joined with a final newline: computed once, before the piped run, and read by both tests below. */
let bigWant
test('statusFor S-A: CLI status piped from a 30,000-epic roster exits 0 and prints every byte statusFor returns, newline included', () => {
  const bigLines = asCli(big)
  assert.ok(Array.isArray(bigLines), 'statusFor gave no lines')
  const wantText = bigWant = Buffer.from(`${bigLines.join('\n')}\n`)
  const piped = spawn('node', [script, 'status', big], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 })
  assert.equal(piped.status, 0)
  assert.equal(piped.stdout.length, wantText.length)
  assert.ok(piped.stdout.equals(wantText), 'the piped bytes differ from statusFor\'s lines joined with a final newline')
})
test('statusFor S-A [3: that roster has 30,000 rows, and the reference the piped test compared with is several pipe buffers long, and the tree is that one declared project, byte for byte]', () => {
  diskFrame(big, { [PROJECT_PATH]: BIG_PROJECT })
  assert.equal((text(path.join(big, PROJECT_PATH)).match(/^\| E\d+ \| T \|/gm) ?? []).length, ROWS)
  assert.ok(Buffer.isBuffer(bigWant), 'the piped test computed no reference')
  assert.ok(bigWant.length > 4 * 65536)
})

test('CLI status: a contained session (HERDR_ENV=1, DCTR_VIEW_REQUEST_DIR set) prints live seats: unknown, and herdr has still been called zero times', () => {
  const r = spawn('node', [script, 'status', good], { env: { ...env, HERDR_ENV: '1', DCTR_VIEW_REQUEST_DIR: tmp } })
  assert.ok(r.stdout.split('\n').includes('live seats: unknown'), r.stdout)
  assert.ok(!fs.existsSync(trip('herdr')))
})

// herdr-core, measured 2026-11-21: a core first started from a herdr TUI pane hands that pane's HERDR_* to every terminal it runs.
const CORE = { HC_TERMINAL_ID: 't17', TERM_PROGRAM: 'ghostty', HERDR_ENV: '1', HERDR_PANE_ID: 'w2Z:p1', HERDR_WORKSPACE_ID: 'w2Z' }
test('CLI status: in herdr-core with the leaked HERDR_* variables it exits 0 printing live seats: unknown, and herdr has still been called zero times', () => {
  const r = spawn('node', [script, 'status', good], { env: { ...env, ...CORE } })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.stdout.split('\n').includes('live seats: unknown'))
  assert.ok(!fs.existsSync(trip('herdr')))
})
test('CLI status [3: the herdr-core env carries HC_TERMINAL_ID, a TERM_PROGRAM other than herdr, and the leaked HERDR_ENV=1, pane and workspace]', () => {
  assert.ok(Boolean(CORE.HC_TERMINAL_ID) && CORE.TERM_PROGRAM !== 'herdr' && CORE.HERDR_ENV === '1' && Boolean(CORE.HERDR_PANE_ID) && Boolean(CORE.HERDR_WORKSPACE_ID))
})

test('CLI status: inside herdr (HERDR_ENV=1), the tripwire herdr\'s empty reply prints live seats: unknown, and herdr was called', () => {
  assert.ok(!fs.existsSync(trip('herdr')), 'herdr was already called before this run')
  const r = spawn('node', [script, 'status', good], { env: { ...env, HERDR_ENV: '1' } })
  assert.ok(r.stdout.split('\n').includes('live seats: unknown'), r.stdout)
  assert.ok(fs.existsSync(trip('herdr')))
})

// ---------------------------------------------------------------- board on a real repo (E15-D16, D17, D18; seam B1)

const REC = '.doctrine/records'
const BP = `# Project: board\nState: Ruled\nCurrent epic: E5\nCertification target: none\nRecords: ${REC}\n\n## Epics\n| ID | Title | Record |\n|---|---|---|\n| E5 | Lanes | docs/epics/E5.md |\n`
const BE = `# Epic E5: Lanes\nState: Open\n\n## Members\n- phase lane-a: ${REC}/lane-a.md\n- issue #7\n- phase lane-b: ${REC}/lane-b.md after lane-a merged\n`
const LANE_A = '# Phase lane-a\nstate: Blocked\nround: 1 closed 2026-11-09T01:00:00Z at aaa111 blockers 2 alarm 0\nround: 2 closed 2026-11-09T02:00:00Z at bbb222 blockers 0 alarm 0\n- **State: Open.** limiter phase.\n'
const LANE_B = '# Phase lane-b\nwrapper: doctrine-code\n'
const BOARD = { [P]: BP, 'docs/epics/E5.md': BE, [`${REC}/lane-a.md`]: LANE_A, [`${REC}/lane-b.md`]: LANE_B }
const EPIC = 'docs/epics/E5.md'
const MISHEAD = mutate([[EPIC, '# Epic E5: Lanes', '# Epic E9: Lanes']], BOARD)
const STATE_RE = /^\s*-?\s*\**state:/i
const HEAD = '| phase | record | state | last round |', SEPR = '|---|---|---|---|'
const BOARD_TEXT = `${HEAD}\n${SEPR}\n| lane-a | ${REC}/lane-a.md | Open | r2 at bbb222 |\n| lane-b | ${REC}/lane-b.md | none | none |\n`
/** The tree's root itself, then every path under it, sorted, each with its type, mode, size, mtime, ctime and, for a file, its
 *  text: what a run that writes nothing leaves unchanged. Taken before a run it is a plain read, so a fixture that cannot
 *  be read throws; taken after one, through `listingAfter`, any error fails an assertion. */
const entry = (f, rel) => {
  const st = fs.lstatSync(f)
  return [rel, st.isFile() ? 'file' : st.isDirectory() ? 'dir' : 'other', st.mode, st.size, st.mtimeMs, st.ctimeMs, st.isFile() ? fs.readFileSync(f, 'utf8') : null]
}
const listing = (root) => [entry(root, '.'), ...fs.readdirSync(root, { recursive: true }).map(String).sort().map((rel) => entry(path.join(root, rel), rel))]
/** A read after a run: any error fails an assertion naming the tree, so a run that removed or locked a path fails a test, never crashes it. */
const afterRun = (read, root) => { try { return read(root) } catch (e) { assert.fail(`${root} cannot be read after the run (${e.code ?? e.message})`) } }
const listingAfter = (root) => afterRun(listing, root)
/** Every board.md under a tree, read after a run. */
const boards = (root) => afterRun((r) => fs.readdirSync(r, { recursive: true }).filter((f) => path.basename(String(f)) === 'board.md'), root)
const refuseTree = (name, edits, prep) => { const d = path.join(tmp, `board-${name}`); writeTree(d, mutate(edits, BOARD)); prep?.(d); return d }

const bt = path.join(tmp, 'board'); writeTree(bt, BOARD)
spawn('git', ['init', '-q', bt])
fs.appendFileSync(path.join(bt, '.git/info/exclude'), `${REC}/\n`)
const boardFile = path.join(bt, REC, 'board.md')
/** The board.md the first board run wrote, as the selftest saved it: the reference the planted-line rerun is compared with. */
let firstBoard
const ci = (rel) => spawn('git', ['-C', bt, 'check-ignore', '-q', rel]).status

// The selftest's last in-process board calls, on two Members lines with one phase name, came just before its CLI board run
// and the in-process two-lane render the board below is compared with: the same calls here, in this process, first.
const DUPNAME = { ...BOARD, [EPIC]: `# Epic E5: Lanes\nState: Open\n\n## Members\n- phase dup: ${REC}/d1.md\n- phase dup: ${REC}/d2.md\n`, [`${REC}/d1.md`]: 'state: Open\n', [`${REC}/d2.md`]: 'state: Blocked\n' }
const readerOf = (files) => (rel) => (Object.hasOwn(files, rel) ? files[rel] : null)
test('board B2 in process, before the board run below: boardRows on two Members lines with one phase name, dup, gives two rows, each reading its own record, Open then Blocked, not throwing', () => {
  // The model built outside the kept call, as the fast file builds it; the rows read before the clause message's second call.
  const model = build(DUPNAME), r = attempt(() => boardRows(model, readerOf(DUPNAME)))
  const rs = 'e' in r ? [] : (r.v ?? [])
  objs(rs, 'boardRows\'s rows')
  const same = JSON.stringify(rs.map((x) => [x.phase, x.record, x.state])) === JSON.stringify([['dup', `${REC}/d1.md`, 'Open'], ['dup', `${REC}/d2.md`, 'Blocked']])
  try { boardRows(build(DUPNAME), readerOf(DUPNAME)) } catch {}
  held(r)
  assert.ok(same)
  assert.deepStrictEqual(rs, [{ phase: 'dup', record: `${REC}/d1.md`, state: 'Open', round: 'none' }, { phase: 'dup', record: `${REC}/d2.md`, state: 'Blocked', round: 'none' }])
})

test('board E15-D16 and B1 [2]: board on the two-lane git repo, herdr tripwire cleared first, exits 0, writes boardText of boardRows over the same tree, and prints the one wrote line naming the file and 2 rows', () => {
  fs.rmSync(trip('herdr'), { force: true })
  const rB = cli('board', bt), bText = firstBoard = text(boardFile)
  assert.equal(rB.status, 0, rB.stdout + rB.stderr)
  assert.equal(bText.split('\n').filter((l) => /^\| lane-/.test(l)).length, 2)
  assert.ok(/^\| lane-a \|/m.test(bText) && /^\| lane-b \|/m.test(bText))
  // boardText of boardRows over the same tree, evaluated twice as the selftest's clause and its message did.
  const want = boardText(boardRows(build(BOARD), (rel) => (Object.hasOwn(BOARD, rel) ? BOARD[rel] : null)))
  boardText(boardRows(build(BOARD), (rel) => (Object.hasOwn(BOARD, rel) ? BOARD[rel] : null)))
  assert.equal(bText, want)
  assert.equal(bText.split('\n')[0], HEAD)
  assert.equal(bText.split('\n')[1], SEPR)
  assert.equal(bText, BOARD_TEXT)
  assert.equal(rB.stdout, `wrote ${boardFile}: 2 phase row(s)\n`)
})

test('board E15-D17 [2]: no line of the written board.md matches the state-line grep, and status names no board.md while it lists the Open lane record', () => {
  const bText = text(boardFile), stB = cli('status', bt).stdout
  assert.notEqual(bText, '')
  assert.ok(!bText.split('\n').some((l) => STATE_RE.test(l)))
  assert.ok(!stB.includes('board.md'))
  assert.ok(stB.includes('Phase lane-a: - **State: Open.** limiter phase.'))
})

test('board E15-D18 [2]: git check-ignore exits 0 on the written board.md, Records being excluded through .git/info/exclude', () => {
  assert.ok(fs.existsSync(boardFile))
  assert.equal(ci(`${REC}/board.md`), 0)
})
test('board E15-D18 [3: the fixture is a git repo whose .git/info/exclude names the Records path, and outside .git it holds the four board files, each its declared text byte for byte, and the board.md the run wrote, the two expected rows\' board text byte for byte]', () => {
  assert.deepStrictEqual(afterRun((r) => filesUnder(r).filter((f) => !f.startsWith('.git/')).sort(), bt), [...Object.keys(BOARD), `${REC}/board.md`].sort(), 'byte frame: the repo holds other files than the board and its board.md')
  for (const k of Object.keys(BOARD)) assert.ok(text(path.join(bt, k)) === BOARD[k], `byte frame: ${k} is not its declared text`)
  assert.ok(text(boardFile) === BOARD_TEXT, 'byte frame: board.md is not the two expected rows\' board text')
  assert.ok(fs.existsSync(path.join(bt, '.git')) && text(path.join(bt, '.git/info/exclude')).split('\n').includes(`${REC}/`))
})

test('board E15-D18 control [1]: the same file written at the repo root, outside Records, is not ignored: git check-ignore exits 1', () => {
  fs.writeFileSync(path.join(bt, 'board.md'), text(boardFile))
  try { assert.equal(ci('board.md'), 1) } finally { fs.rmSync(path.join(bt, 'board.md')) }
})

test('board E15-D17 control [1] and B1 [2]: a State: Open line planted in board.md makes status list it, and a board rerun overwrites the file whole, leaving exactly the bytes the first board run wrote', () => {
  assert.equal(typeof firstBoard, 'string', 'the first board run saved no board')
  const bText = firstBoard
  fs.writeFileSync(boardFile, bText + 'State: Open\n')
  assert.ok(cli('status', bt).stdout.includes(`${REC}/board.md: State: Open`))
  const rB2 = cli('board', bt)
  assert.equal(rB2.status, 0)
  assert.equal(text(boardFile), bText)
})

test('board E15-D16 control [1] and [1]: a third - phase added after the board was written is missing from the stale file, and a rerun writes it with none in record, state and last round', () => {
  fs.appendFileSync(path.join(bt, EPIC), '- phase lane-c\n')
  assert.ok(isFile(boardFile), 'there is no stale board.md')
  assert.ok(!/^\| lane-c \|/m.test(text(boardFile)))
  assert.equal((text(path.join(bt, EPIC)).match(/^- phase /gm) ?? []).length, 3)
  const rB3 = cli('board', bt)
  assert.equal(rB3.status, 0)
  assert.ok(text(boardFile).split('\n').includes('| lane-c | none | none | none |'))
  assert.equal(text(boardFile), BOARD_TEXT + '| lane-c | none | none | none |\n')
})

// Refusals: each writes nothing anywhere under the tree.
const NONE_EDITS = [[P, `Records: ${REC}`, 'Records: none']]
const noneDir = refuseTree('records-none', NONE_EDITS, (d) => fs.mkdirSync(path.join(d, 'none')))
test('board B1 refusal: Records none [1]: board exits 1 naming Records and writes no board.md', () => {
  const before = listing(noneDir), r = cli('board', noneDir)
  assert.deepStrictEqual(listingAfter(noneDir), before)
  assert.equal(r.status, 1)
  assert.ok(/Records/.test(r.stderr))
  assert.equal(r.stderr, 'dctr-project: board refused, nothing written: Records is none\n')
  assert.deepStrictEqual(boards(noneDir), [])
})
test('board B1 refusal: Records none [3: the project says Records: none and a directory named none exists, so a write there would succeed, and the tree is the board with that Records edit, byte for byte]', () => {
  diskFrame(noneDir, declared(BOARD, { edits: NONE_EDITS }))
  assert.ok(/^Records: none$/m.test(text(path.join(noneDir, P))) && isDir(path.join(noneDir, 'none')))
  assert.doesNotThrow(() => fs.accessSync(path.join(noneDir, 'none'), fs.constants.W_OK), 'the directory named none is not writable')
  // Creating board.md there needs search permission on the directory as well as write.
  assert.doesNotThrow(() => fs.accessSync(path.join(noneDir, 'none'), fs.constants.W_OK | fs.constants.X_OK), 'the directory named none cannot be written into')
})

// Records absent or empty: [name, the line replacing Records, a test the fixture's project text passes].
const RECORDS_GONE = [['absent', '', (t) => !/^Records:/m.test(t)], ['empty', 'Records:\n', (t) => /^Records:\s*$/m.test(t)]]
for (const [name, edit, shape] of rows(RECORDS_GONE)) {
  const d = refuseTree(`records-${name}`, [[P, `Records: ${REC}\n`, edit]])
  test(`board B1 refusal: Records ${name} [1]: board exits 1 naming Records and writes no board.md`, () => {
    const before = listing(d), r = cli('board', d)
    assert.deepStrictEqual(listingAfter(d), before)
    assert.equal(r.status, 1)
    assert.ok(/Records/.test(r.stderr))
    assert.equal(r.stderr, 'dctr-project: board refused, nothing written: Records is absent or empty\n')
    assert.deepStrictEqual(boards(d), [])
  })
  test(`board B1 refusal: Records ${name} [3: the fixture project, still headed # Project and listing E5 on its roster, has ${name === 'absent' ? 'no Records line' : 'an empty Records line'}, and the tree is the board with that Records edit, byte for byte]`, () => {
    diskFrame(d, declared(BOARD, { edits: [[P, `Records: ${REC}\n`, edit]] }))
    const t = text(path.join(d, P))
    assert.ok(shape(t))
    assert.ok(/^# Project: /m.test(t) && /^\| E5 \| Lanes \| docs\/epics\/E5\.md \|$/m.test(t), 'the project heading or the E5 roster row is gone')
  })
}

// Current epic refusals through the CLI: [tree name, the Current epic line, the exact reason].
const EPIC_REFUSALS = [['no-epic', 'Current epic: none', 'no current epic: Current epic is none'], ['bad-epic', 'Current epic: E9', 'current epic E9 does not resolve to a readable roster record headed Epic E9']]
for (const [name, edit, why] of rows(EPIC_REFUSALS)) {
  const d = refuseTree(name, [[P, 'Current epic: E5', edit]])
  test(`board B2 refusal: CLI ${edit} [1]: board exits 1 printing exactly the one refused line (${why}) and writes no board.md`, () => {
    const before = listing(d), r = cli('board', d)
    assert.deepStrictEqual(listingAfter(d), before)
    assert.equal(r.status, 1)
    assert.equal(r.stderr, `dctr-project: board refused, nothing written: ${why}\n`)
    assert.deepStrictEqual(boards(d), [])
  })
}

test('board B1: the malformed argument lists board with two roots and board --x (run twice) each exit 2 printing the usage line naming board, and board on a tree with no PROJECT.md exits 2 printing the cannot-read line', () => {
  const USAGE = 'usage: node dctr-project.mjs check|status|board [<repo-root>]\n'
  const two = cli('board', bt, bt)
  assert.equal(two.status, 2)
  assert.equal(two.stderr, USAGE)
  // Two runs of board --x, as the selftest made them: it read the first for its exit and the second for its stderr; each run is held to both.
  const flag = cli('board', '--x')
  assert.equal(flag.status, 2)
  assert.equal(flag.stderr, USAGE)
  const flag2 = cli('board', '--x')
  assert.ok(flag2.stderr.includes('check|status|board'))
  assert.equal(flag2.stderr, USAGE)
  assert.equal(flag2.status, 2)
  const none = cli('board', empty)
  assert.equal(none.status, 2)
  assert.equal(none.stderr, `dctr-project: cannot read docs/PROJECT.md under ${empty} (ENOENT)\n`)
})

test('board B1: every board and status run since the board tests cleared it, HERDR_ENV empty, called the tripwire herdr zero times', () => {
  assert.ok(!fs.existsSync(trip('herdr')))
})

const misTree = path.join(tmp, 'board-mishead'); writeTree(misTree, MISHEAD)
test('board B2 refusal: CLI a current epic whose record is headed Epic E9 [1]: board exits 1 naming why (does not resolve) and writes no board.md', () => {
  const before = listing(misTree), r = cli('board', misTree)
  assert.deepStrictEqual(listingAfter(misTree), before)
  assert.equal(r.status, 1)
  assert.equal(r.stderr, 'dctr-project: board refused, nothing written: current epic E5 does not resolve to a readable roster record headed Epic E5\n')
  assert.deepStrictEqual(boards(misTree), [])
})

const MISSING_DIR_EDITS = [[P, `Records: ${REC}`, 'Records: .doctrine/missing']]
const noDir = path.join(tmp, 'board-no-records-dir'); writeTree(noDir, mutate(MISSING_DIR_EDITS, BOARD))
test('board B1 [1]: a Records directory that does not exist exits 1 with exactly the one cannot-write line (ENOENT), never a stack trace, and writes nothing', () => {
  const before = listing(noDir), r = cli('board', noDir)
  assert.deepStrictEqual(listingAfter(noDir), before)
  assert.equal(r.status, 1)
  assert.equal(r.stderr, `dctr-project: cannot write ${path.join(noDir, '.doctrine/missing/board.md')} (ENOENT)\n`)
  assert.deepStrictEqual(boards(noDir), [])
})
test('board B1 [3: that tree names Records .doctrine/missing, which does not exist, and is the board with that Records edit, byte for byte]', () => {
  diskFrame(noDir, declared(BOARD, { edits: MISSING_DIR_EDITS }))
  assert.ok(/^Records: \.doctrine\/missing$/m.test(text(path.join(noDir, P))) && !fs.existsSync(path.join(noDir, '.doctrine/missing')))
})

test('board B2 refusal: CLI [1]: on the Current epic: none tree the refusal is exactly the one refused line on stderr, never a stack trace', () => {
  const r = cli('board', path.join(tmp, 'board-no-epic'))
  assert.equal(r.stderr, 'dctr-project: board refused, nothing written: no current epic: Current epic is none\n')
})

// D16's own command shape: no positional root, run from inside the repo.
const cwdTree = path.join(tmp, 'board-cwd'); writeTree(cwdTree, BOARD)
test('board E15-D16 [1]: board with no root argument, run from the repo, exits 0 and writes the rows under that repo\'s Records', () => {
  assert.ok(fs.existsSync(path.join(cwdTree, P)))
  assert.deepStrictEqual(fs.readdirSync(cwdTree, { recursive: true }).filter((f) => path.basename(String(f)) === 'board.md'), [])
  const r = spawn('node', [script, 'board'], { cwd: cwdTree })
  assert.ok(fs.existsSync(path.join(cwdTree, P)), 'the project file is still there after the run')
  assert.equal(r.status, 0, r.stderr)
  const written = text(path.join(cwdTree, REC, 'board.md'))
  assert.ok(/^\| lane-a \|/m.test(written) && /^\| lane-b \|/m.test(written))
  assert.equal(written, BOARD_TEXT)
})

test('board B1: the board runs since the last check (the mishead and missing-Records-directory refusals, the Current epic: none refusal and the run with no root argument), HERDR_ENV empty, called the tripwire herdr zero times', () => {
  assert.ok(!fs.existsSync(trip('herdr')))
})

// Inside herdr: an env where status's seat reader does call herdr, so a board that called it would trip.
const hEnv = { ...env, HERDR_ENV: '1', HERDR_PANE_ID: 'p1', HERDR_WORKSPACE_ID: 'w1', DCTR_VIEW_REQUEST_DIR: '' }
const hTree = path.join(tmp, 'board-herdr'); writeTree(hTree, BOARD)
test('board B1 [3: in the herdr env, status, run with no herdr marker before it, calls the tripwire herdr, so the env is one where a seat read would trip, and the tree it ran on is the board, byte for byte]', () => {
  assert.ok(!fs.existsSync(trip('herdr')), 'herdr was already called before this run')
  spawn('node', [script, 'status', hTree], { env: hEnv })
  const called = fs.existsSync(trip('herdr'))
  fs.rmSync(trip('herdr'), { force: true })
  assert.ok(called, 'status did not call herdr')
  diskFrame(hTree, BOARD)
})
test('board B1 [1]: inside herdr (HERDR_ENV=1, pane and workspace set, not contained) board exits 0 and calls the tripwire herdr zero times', () => {
  fs.rmSync(trip('herdr'), { force: true })
  const r = spawn('node', [script, 'board', hTree], { env: hEnv })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(!fs.existsSync(trip('herdr')))
})

// A refusal leaves an existing board byte-identical, and calls no herdr inside herdr.
const KEEP_EDITS = [[P, 'Current epic: E5', 'Current epic: none']]
const keepTree = refuseTree('keep', KEEP_EDITS, (d) => fs.writeFileSync(path.join(d, REC, 'board.md'), 'KEEP THIS BOARD\n'))
test('board B1 refusal: an existing board [3: before the run the tree holds that board and says Current epic: none, and is the board with that edit and that board.md, byte for byte]', () => {
  // Before any run on this tree: plain reads, so a fixture that cannot be read throws rather than failing an assertion.
  diskFrame(keepTree, declared(BOARD, { edits: KEEP_EDITS, put: { [`${REC}/board.md`]: 'KEEP THIS BOARD\n' } }), { pre: true })
  assert.equal(fs.readFileSync(path.join(keepTree, REC, 'board.md'), 'utf8'), 'KEEP THIS BOARD\n')
  assert.ok(fs.statSync(path.join(keepTree, REC, 'board.md')).isFile())
  assert.ok(/^Current epic: none$/m.test(fs.readFileSync(path.join(keepTree, P), 'utf8')))
})
test('board B1 refusal: an existing board [1]: a refusal (Current epic: none) exits 1 and leaves the existing board.md byte-identical', () => {
  fs.rmSync(trip('herdr'), { force: true })
  const r = cli('board', keepTree)
  assert.equal(r.status, 1)
  assert.equal(text(path.join(keepTree, REC, 'board.md')), 'KEEP THIS BOARD\n')
})
test('board B1 refusal: an existing board [1]: after that refusal the project still says Current epic: none, and the run called the tripwire herdr zero times', () => {
  assert.ok(/^Current epic: none$/m.test(text(path.join(keepTree, P))))
  assert.ok(!fs.existsSync(trip('herdr')))
})
const hRefuse = refuseTree('herdr-refuse', [[P, 'Current epic: E5', 'Current epic: none']])
test('board B1 refusal: inside herdr [1]: a refusal in the herdr env exits 1 and calls the tripwire herdr zero times', () => {
  fs.rmSync(trip('herdr'), { force: true })
  const r = spawn('node', [script, 'board', hRefuse], { env: hEnv })
  assert.equal(r.status, 1)
  assert.ok(!fs.existsSync(trip('herdr')))
})

// ---------------------------------------------------------------- Tracks: the CLI reads seats and codex jobs for the repo the project tracks

test('tracks [1]: CLI status on a tracking tree whose Tracks names the code root, with a HOME holding a code-root job and a herdr answering a pane in each root, lists the code root\'s pane and job and not the tracking root\'s pane', () => {
  const real = fs.realpathSync(tmp), code = path.join(real, 'code'); fs.mkdirSync(code); fs.symlinkSync(code, path.join(real, 'codelink'))
  const tracking = path.join(tmp, 'tracking'); writeTree(tracking, mutate([[P, 'Records: docs/records', 'Records: docs/records\nTracks: ../codelink']]))
  const home2 = path.join(tmp, 'home2'), j2 = path.join(home2, '.claude', 'plugins', 'data', 'codex-openai-codex', 'state', 'code-1', 'jobs'); fs.mkdirSync(j2, { recursive: true })
  fs.writeFileSync(path.join(j2, 'a.json'), JSON.stringify({ id: 'job-code', status: 'queued', workspaceRoot: code }))
  const bin2 = path.join(tmp, 'bin2'); fs.mkdirSync(bin2)
  const snap = { result: { snapshot: { panes: [{ pane_id: 'w1:pC', cwd: code, agent_status: 'idle', label: 'in-code' }, { pane_id: 'w1:pT', cwd: tracking, agent_status: 'idle', label: 'in-tracking' }] } } }
  fs.writeFileSync(path.join(bin2, 'herdr'), `#!/bin/sh\ncat <<'JSON'\n${JSON.stringify(snap)}\nJSON\n`); fs.chmodSync(path.join(bin2, 'herdr'), 0o755)
  const r = spawn('node', [script, 'status', tracking], { env: { ...env, PATH: `${bin2}:${process.env.PATH}`, HOME: home2, HERDR_ENV: '1' } })
  const out = r.stdout.split('\n')
  assert.ok(out.includes('  w1:pC idle in-code'), r.stdout + r.stderr)
  assert.ok(!out.some((l) => l.includes('w1:pT')))
  assert.ok(out.includes('  job-code queued'))
})

test('every run in this file with the tripwires on PATH, check, status and board alike, called the tripwire gh and the tripwire curl zero times', () => {
  for (const name of ['gh', 'curl']) assert.ok(!fs.existsSync(trip(name)), `${name} was called`)
})
