// node:test suite over hooks/dctr-run.mjs: each export tested at its own seam, in process. No child process, no
// herdr, no git: runRoot's repositories are directories this file makes under one temp directory and removes, each
// `.git` a plain directory or file. Every return is compared whole. Then the fixtures proved without the unit: the
// repositories carry the layout their names say, and every reset time the tables want reads the stated wall time (and
// date, where stated) in its zone through Intl: for an undated row it is the first quarter-hour instant after the clock
// that does, found by walking quarter hours, and for a dated row it falls in the first year from the clock's whose date
// is not past; the one row whose time a spring-forward gap skips reads an hour later. Every module-scope table, emptied,
// trips a test. Each title names the inputs its test hands the export and the answer it asserts, and nothing else.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  runRole, launchFlags, launchCommand, runRoot, LANE_LINE, laneOf, laneLogPathRefusal, laneRoles,
  limitKind, resetTime, limitLine, parseLimits, parseWakeLines,
} from './dctr-run.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// A call that throws fails its test on an assertion, never on the thrown error.
const ok = (f) => { try { return f() } catch (e) { assert.fail(`the call threw: ${e?.message}`) } }
// A value as one single-quoted shell word, for expected strings built from host values.
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`
// process.env with `vars` set (undefined deletes) for the length of `f`.
const withEnv = (vars, f) => {
  const was = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]))
  const put = (o) => { for (const [k, v] of Object.entries(o)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } }
  put(vars)
  try { return f() } finally { put(was) }
}

// ---------------------------------------------------------------- runRole (E15-D94)

test('runRole gives orchestrator for DCTR_ROLE orchestrator, lane-a for lane-a, and null for an empty DCTR_ROLE and for none', () => {
  assert.deepEqual([runRole({ DCTR_ROLE: 'orchestrator' }), runRole({ DCTR_ROLE: 'lane-a' }), runRole({ DCTR_ROLE: '' }), runRole({})],
    ['orchestrator', 'lane-a', null, null])
})

test('runRole with no argument reads process.env: lane-b while DCTR_ROLE is lane-b, null while it is empty', () => {
  assert.deepEqual([withEnv({ DCTR_ROLE: 'lane-b' }, () => runRole()), withEnv({ DCTR_ROLE: '' }, () => runRole())], ['lane-b', null])
})

// ---------------------------------------------------------------- launchFlags and launchCommand

test("launchFlags for null is the empty string, and for /c/modes/pane-w1_p2.mode the fragment that cats that file, quoted, compares it with bypassPermissions and on a match echoes --permission-mode bypassPermissions", () => {
  assert.equal(launchFlags(null), '')
  assert.equal(launchFlags('/c/modes/pane-w1_p2.mode'),
    ` $([ "$(cat '/c/modes/pane-w1_p2.mode' 2>/dev/null)" = bypassPermissions ] && echo --permission-mode bypassPermissions)`)
})

test("launchFlags quotes a mode file path holding a single quote and a space, /c/it's here.mode, as one shell word", () => {
  assert.equal(launchFlags("/c/it's here.mode"),
    ` $([ "$(cat '/c/it'\\''s here.mode' 2>/dev/null)" = bypassPermissions ] && echo --permission-mode bypassPermissions)`)
})

// What lane create and the watcher's start pass: a model given as shell text that cats the run's model file, and the
// flags launchFlags gives for a mode file or for null. orchestrate start's quoted model id is the second test's.
const LAUNCH_ENV = { CLAUDE_CONFIG_DIR: '/x/config', PATH: '/p/bin:/usr/bin', TMPDIR: '/t/tmp/' }
const MODEL_TEXT = `"$(cat '/r/run/model/a')"`

test("launchCommand for cwd /w/a, role a, run /r/run, the model as cat of /r/run/model/a and the mode file /c/pane.mode's flags, under CLAUDE_CONFIG_DIR /x/config, PATH /p/bin:/usr/bin and TMPDIR /t/tmp/ (its trailing slash kept): cd to /w/a, then exec env with DCTR_ROLE, DCTR_CALLER and DCTR_RUN, that config dir, PATH and TMPDIR, then claude --model, the model text, the flags and \"$@\"", () => {
  assert.deepEqual(rows(LAUNCH_ENV).map(([k]) => k), ['CLAUDE_CONFIG_DIR', 'PATH', 'TMPDIR'])
  const got = withEnv(LAUNCH_ENV, () => launchCommand({ cwd: '/w/a', role: 'a', run: '/r/run', model: MODEL_TEXT, flags: launchFlags('/c/pane.mode') }))
  assert.equal(got,
    `cd '/w/a' && exec env DCTR_ROLE='a' DCTR_CALLER='a' DCTR_RUN='/r/run' CLAUDE_CONFIG_DIR='/x/config' PATH='/p/bin:/usr/bin' TMPDIR='/t/tmp/' ` +
    `claude --model "$(cat '/r/run/model/a')" $([ "$(cat '/c/pane.mode' 2>/dev/null)" = bypassPermissions ] && echo --permission-mode bypassPermissions) "$@"`)
})

test("launchCommand for the orchestrator in /w/my repo with the quoted model 'claude-opus-5-5' and no mode file (flags ''), with CLAUDE_CONFIG_DIR, PATH and TMPDIR unset: the config dir is ~/.claude, PATH is empty, TMPDIR is os.tmpdir(), and nothing stands between the model and \"$@\"", () => {
  const got = withEnv({ CLAUDE_CONFIG_DIR: undefined, PATH: undefined, TMPDIR: undefined },
    () => ({ line: launchCommand({ cwd: '/w/my repo', role: 'orchestrator', run: '/r/run', model: `'claude-opus-5-5'`, flags: launchFlags(null) }), tmp: os.tmpdir() }))
  assert.equal(got.line,
    `cd '/w/my repo' && exec env DCTR_ROLE='orchestrator' DCTR_CALLER='orchestrator' DCTR_RUN='/r/run' ` +
    `CLAUDE_CONFIG_DIR=${q(path.join(os.homedir(), '.claude'))} PATH='' TMPDIR=${q(got.tmp)} claude --model 'claude-opus-5-5' "$@"`)
})

// ---------------------------------------------------------------- runRoot (E15-D94), over directories under tmp

// The fixture root is made under the first of os.tmpdir() and /tmp that resolves, has no .git at or above it and takes a
// new directory, so the repositories below are the only ones runRoot can find; where neither does, it is made under /tmp
// and the fixture proof below fails.
const ups = (d) => { const out = []; for (let x = d; ; x = path.dirname(x)) { out.push(x); if (path.dirname(x) === x) return out } }
const has = (d) => fs.existsSync(path.join(d, '.git'))
const real = (d) => { try { return fs.realpathSync(path.resolve(d)) } catch { return null } }
const make = (d) => { try { return fs.realpathSync(fs.mkdtempSync(path.join(d, 'dctr-run-'))) } catch { return null } }
const tmp = [os.tmpdir(), '/tmp'].map(real).reduce((got, d) => got ?? (d && !ups(d).some(has) ? make(d) : null), null) ??
  fs.realpathSync(fs.mkdtempSync(path.join(fs.realpathSync('/tmp'), 'dctr-run-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const put = (rel, text) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f }
const dir = (rel) => { const d = path.join(tmp, rel); fs.mkdirSync(d, { recursive: true }); return d }

// own: a repo whose project file names Records .doctrine/records, entered from a subdirectory two levels down.
put('own/.git/HEAD', 'ref: refs/heads/main\n')
put('own/docs/PROJECT.md', '# Project\nRecords: .doctrine/records\n\n## End state\nRecords: wrong\n')
dir('own/src/deep')
// wt: a worktree, its `.git` a file, holding no project file. wt2: a worktree, its `.git` a file, holding one.
put('wt/.git', 'gitdir: /elsewhere/.git/worktrees/wt\n')
dir('wt/sub')
put('wt2/.git', 'gitdir: /elsewhere/.git/worktrees/wt2\n')
put('wt2/docs/PROJECT.md', '# P\nRecords: recs\n')
dir('wt2/sub')
// none: a repo whose Records is none.
put('none/.git/HEAD', 'ref: refs/heads/main\n')
put('none/docs/PROJECT.md', '# P\nRecords: none\n')
// bare: in no repo, holding a project file that names Records.
put('bare/docs/PROJECT.md', '# P\nRecords: records\n')
// empty: Records with an empty value above a plain line a take-the-next-line reader would pick up.
put('empty/.git/HEAD', 'ref: refs/heads/main\n')
put('empty/docs/PROJECT.md', '# P\nRecords:\nnotes\n## End state\n')
// hash: a bare `## ` line above the Records line, which sits above the first named section.
put('hash/.git/HEAD', 'ref: refs/heads/main\n')
put('hash/docs/PROJECT.md', '# P\n## \nRecords: r\n## End state\n')
// noproj: a repo with no project file.
put('noproj/.git/HEAD', 'ref: refs/heads/main\n')

const at = (rel) => path.join(tmp, rel)
const ORCH = { DCTR_ROLE: 'orchestrator' }
// Each row: name, env, cwd, the answer wanted.
const RUN_ROOT = [
  ['DCTR_RUN /r/run, no role, in no repo', { DCTR_RUN: '/r/run' }, '/', '/r/run'],
  ['DCTR_RUN /r/run beside role lane-a, in own', { DCTR_RUN: '/r/run', DCTR_ROLE: 'lane-a' }, at('own'), '/r/run'],
  ['orchestrator in own/src/deep', ORCH, at('own/src/deep'), at('own/.doctrine/records/orchestrate')],
  ['orchestrator in own', ORCH, at('own'), at('own/.doctrine/records/orchestrate')],
  ['orchestrator with an empty DCTR_RUN in own', { ...ORCH, DCTR_RUN: '' }, at('own'), at('own/.doctrine/records/orchestrate')],
  ['orchestrator in hash, Records below a bare ## line', ORCH, at('hash'), at('hash/r/orchestrate')],
  ['orchestrator in wt2/sub, a worktree whose .git is a file, holding a project file', ORCH, at('wt2/sub'), at('wt2/recs/orchestrate')],
  ['role lane-a with no DCTR_RUN, in own', { DCTR_ROLE: 'lane-a' }, at('own'), null],
  ['no role and no DCTR_RUN, in own', {}, at('own'), null],
  ['an empty role, in own', { DCTR_ROLE: '' }, at('own'), null],
  ['orchestrator in wt/sub, a worktree holding no project file', ORCH, at('wt/sub'), null],
  ['orchestrator in none, Records none', ORCH, at('none'), null],
  ['orchestrator in bare, in no repo though it holds a project file naming Records', ORCH, at('bare'), null],
  ['orchestrator in empty, Records empty above a plain line', ORCH, at('empty'), null],
  ['orchestrator in noproj, a repo with no project file', ORCH, at('noproj'), null],
]

test(`runRoot (env, cwd), as the cycle hook and orchestrate call it, for ${RUN_ROOT.length} cases: DCTR_RUN whenever set and non-empty; for the orchestrator <Records>/orchestrate of the repo above the cwd (own from its top and from own/src/deep, an empty DCTR_RUN, hash, wt2/sub through a .git file); null for a role not orchestrator, no role, an empty role, a worktree with no project file, Records none, a directory in no repo, an empty Records value and a repo with no project file`, () => {
  const got = rows(RUN_ROOT).map(([name, env, cwd]) => [name, ok(() => runRoot(env, cwd))])
  assert.deepEqual(got, RUN_ROOT.map(([name, , , want]) => [name, want]))
})

// The guard's exists, as dctr-writeguard.mjs defines presentStrict: statSync, ENOENT and ENOTDIR read as absent, any
// other error thrown.
const presentStrict = (p) => { try { fs.statSync(p); return true } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return false; throw e } }

test(`runRoot (env, cwd, presentStrict), as the write guard calls it, gives the same ${RUN_ROOT.length} answers`, () => {
  const got = rows(RUN_ROOT).map(([name, env, cwd]) => [name, ok(() => runRoot(env, cwd, presentStrict))])
  assert.deepEqual(got, RUN_ROOT.map(([name, , , want]) => [name, want]))
})

test('runRoot for the orchestrator in own gives null when exists throws on the first .git it tests, and when it reports own/.git present but not own/.git at the repo test, and the DCTR_RUN /r/run whatever exists does', () => {
  const throws = () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }) }
  let n = 0
  const firstOnly = (p) => p === at('own/.git') && n++ === 0
  assert.deepEqual([runRoot(ORCH, at('own'), throws), runRoot(ORCH, at('own'), firstOnly), runRoot({ DCTR_RUN: '/r/run' }, at('own'), throws)],
    [null, null, '/r/run'])
})

test('runRoot with no arguments reads process.env and process.cwd(): /r/env-run while DCTR_RUN is /r/env-run, and own/.doctrine/records/orchestrate for the orchestrator with no DCTR_RUN from own/src/deep', () => {
  const was = process.cwd()
  try {
    const a = withEnv({ DCTR_RUN: '/r/env-run', DCTR_ROLE: 'lane-a' }, () => runRoot())
    process.chdir(at('own/src/deep'))
    const b = withEnv({ DCTR_RUN: undefined, DCTR_ROLE: 'orchestrator' }, () => runRoot())
    assert.deepEqual([a, b], ['/r/env-run', at('own/.doctrine/records/orchestrate')])
  } finally { process.chdir(was) }
})

// ---------------------------------------------------------------- lane.log: LANE_LINE, laneOf, laneRoles (L2, L3)

const LANE_LOG = [
  '2026-11-08T01:00:00Z orchestrator create a w1:p0 /r/.claude/worktrees/a cd /r/.claude/worktrees/a && env X=1 claude',
  '2026-11-08T02:00:00Z orchestrator remove a',
  '2026-11-08T03:00:00Z orchestrator create a w1:p1 /r/.claude/worktrees/a2 cd /r/.claude/worktrees/a2 && claude',
  '2026-11-08T04:00:00Z orchestrator reset a abc',
  '2026-11-08T05:00:00Z orchestrator archive a',
  '2026-11-08T06:00:00Z orchestrator create b w1:p2 /r/.claude/worktrees/b cd /r/.claude/worktrees/b && claude --b',
  '2026-11-08T06:30:00Z orchestrator create a w1:p9 /r/.claude/worktrees/a9',
  '2026-11-08T06:40:00Z orchestrator create a w1:p6',
  '2026-11-08T06:50:00Z orchestrator create a w1:p5  sh /r/run/launch/a.sh',
  '2026-11-08 07:00:00Z orchestrator create a w1:p8 /r/x claude',
  '2026-11-08T07:30:00Z orchestrator recreate a w1:p7 /r/y claude',
  '2026-11-08T08:00:00.123Z merge create merge w2:p0 /r/.claude/worktrees/merge sh /r/run/launch/merge.sh',
  '2026-11-08T09:00:00Z orchestrator remove z',
].join('\n')

test("laneOf on the lane.log fixture gives a's latest create line, w1:p1 and a2 with its launch line whole, past the later reset and archive lines, a create line with a worktree and no launch line, one with a pane only, one whose worktree field is empty (two spaces), a line with a space in its time and a recreate line; b's own fields; merge's line with a fractional-second time; null for role c, for z (named only by a remove line), empty text and null text", () => {
  assert.deepEqual([laneOf(LANE_LOG, 'a'), laneOf(LANE_LOG, 'b'), laneOf(LANE_LOG, 'merge'), laneOf(LANE_LOG, 'c'), laneOf(LANE_LOG, 'z'), laneOf('', 'a'), laneOf(null, 'a')], [
    { time: '2026-11-08T03:00:00Z', caller: 'orchestrator', role: 'a', pane: 'w1:p1', worktree: '/r/.claude/worktrees/a2', launch: 'cd /r/.claude/worktrees/a2 && claude' },
    { time: '2026-11-08T06:00:00Z', caller: 'orchestrator', role: 'b', pane: 'w1:p2', worktree: '/r/.claude/worktrees/b', launch: 'cd /r/.claude/worktrees/b && claude --b' },
    { time: '2026-11-08T08:00:00.123Z', caller: 'merge', role: 'merge', pane: 'w2:p0', worktree: '/r/.claude/worktrees/merge', launch: 'sh /r/run/launch/merge.sh' },
    null, null, null, null,
  ])
})

test('laneOf gives the second create line for a role created twice with nothing between, and null for a log holding only its remove, reset and archive lines', () => {
  const two = '2026-11-08T01:00:00Z o create a w1:p0 /w/a sh one\n2026-11-08T02:00:00Z o create a w1:p1 /w/a sh two'
  const noCreate = '2026-11-08T01:00:00Z o remove a w1:p0 /w/a sh x\n2026-11-08T02:00:00Z o reset a w1:p0 /w/a sh x\n2026-11-08T03:00:00Z o archive a w1:p0 /w/a sh x'
  assert.deepEqual([laneOf(two, 'a'), laneOf(noCreate, 'a')],
    [{ time: '2026-11-08T02:00:00Z', caller: 'o', role: 'a', pane: 'w1:p1', worktree: '/w/a', launch: 'sh two' }, null])
})

test('laneRoles on the lane.log fixture gives a, b and merge in first-seen order, each once, and not z, named only by a remove line; b then a for a log creating b before a; [] for empty and null text', () => {
  const ba = '2026-11-08T01:00:00Z o create b w1:p0 /w/b sh b\n2026-11-08T02:00:00Z o create a w1:p1 /w/a sh a'
  assert.deepEqual([laneRoles(LANE_LOG), laneRoles(ba), laneRoles(''), laneRoles(null)], [['a', 'b', 'merge'], ['b', 'a'], [], []])
})

test('LANE_LINE matches a create, reset, archive and remove line with a whole-second or fractional time, the whole line from index 0 with its input and no named groups, capturing time, caller, subcommand and args, and matches none of a space in the time, a time with no Z, a recreate subcommand, no args and a double space', () => {
  const yes = ['2026-11-08T01:00:00Z o create a p w l', '2026-11-08T01:00:00.5Z o reset a abc', '2026-11-08T01:00:00Z o archive a', '2026-11-08T01:00:00Z o remove a']
  const no = ['2026-11-08 01:00:00Z o create a p w l', '2026-11-08T01:00:00 o create a p w l', '2026-11-08T01:00:00Z o recreate a p w l', '2026-11-08T01:00:00Z o remove', '2026-11-08T01:00:00Z  o create a p w l']
  const whole = (l) => { const m = LANE_LINE.exec(l); return m && { all: [...m], index: m.index, input: m.input, groups: m.groups } }
  assert.deepEqual(yes.map(whole), [
    ['2026-11-08T01:00:00Z', 'o', 'create', 'a p w l'], ['2026-11-08T01:00:00.5Z', 'o', 'reset', 'a abc'],
    ['2026-11-08T01:00:00Z', 'o', 'archive', 'a'], ['2026-11-08T01:00:00Z', 'o', 'remove', 'a']].map((c, i) => ({ all: [yes[i], ...c], index: 0, input: yes[i], groups: undefined })))
  assert.deepEqual(no.map((l) => LANE_LINE.test(l)), [false, false, false, false, false])
})

test('laneLogPathRefusal gives null for /w/a and /w/a-b_c.d, and for /w/my repo, /w/my\\ttab and /w/my\\nline the refusal naming the path as JSON and saying a lane.log line cannot carry whitespace', () => {
  assert.deepEqual(['/w/a', '/w/a-b_c.d', '/w/my repo', '/w/my\ttab', '/w/my\nline'].map(laneLogPathRefusal), [null, null,
    'the worktree path "/w/my repo" holds whitespace, which a lane.log line cannot carry',
    'the worktree path "/w/my\\ttab" holds whitespace, which a lane.log line cannot carry',
    'the worktree path "/w/my\\nline" holds whitespace, which a lane.log line cannot carry'])
})

// ---------------------------------------------------------------- the limit line (E15-D114, D228, D237)

const LIMIT_TEXTS = {
  session: "You've hit your session limit · resets 9pm (Asia/Seoul)",
  fiveHour: "You've hit your 5-hour limit · resets 3:30am (Asia/Seoul)",
  weekly: "You've hit your weekly limit · resets Nov 12, 7pm (Asia/Seoul)",
  curly: 'You’ve hit your session limit · resets 9pm (Asia/Seoul)',
  fable: "You've reached your Fable limit. Run /usage-credits to continue or switch models with /model.",
  server: 'The server had an error while processing your request. Sorry about that!',
}

test('limitKind gives account for the session, 5-hour, weekly and curly-apostrophe texts, model for the Fable text, and other for the server text, an empty string, null and undefined', () => {
  const t = rows(LIMIT_TEXTS) && LIMIT_TEXTS
  assert.deepEqual([t.session, t.fiveHour, t.weekly, t.curly, t.fable, t.server, '', null, undefined].map(limitKind),
    ['account', 'account', 'account', 'account', 'model', 'other', 'other', 'other', 'other'])
})

// Each row: label, the limit text, the clock, the reset time wanted. Source: hooks/dctr-cycle.selftest.mjs clause 2y4.
const RESETS = [
  ['9pm at 13:00 KST', "You've hit your session limit · resets 9pm (Asia/Seoul)", '2026-11-09T04:00:00Z', '2026-11-09T12:00:00Z'],
  ['9pm at 22:00 KST, tomorrow', "You've hit your session limit · resets 9pm (Asia/Seoul)", '2026-11-09T13:00:00Z', '2026-11-10T12:00:00Z'],
  ['3:30am at 13:00 KST', "You've hit your 5-hour limit · resets 3:30am (Asia/Seoul)", '2026-11-09T04:00:00Z', '2026-11-09T18:30:00Z'],
  ['Nov 12, 7pm on Nov 9', "You've hit your weekly limit · resets Nov 12, 7pm (Asia/Seoul)", '2026-11-09T04:00:00Z', '2026-11-12T10:00:00Z'],
  ['12pm UTC at 13:00 UTC, tomorrow noon', "You've hit your session limit · resets 12pm (UTC)", '2026-11-09T13:00:00Z', '2026-11-10T12:00:00Z'],
  ['12am UTC at 13:00 UTC, the coming midnight', "You've hit your session limit · resets 12am (UTC)", '2026-11-09T13:00:00Z', '2026-11-10T00:00:00Z'],
  ['1pm at exactly 13:00 KST, tomorrow', "You've hit your session limit · resets 1pm (Asia/Seoul)", '2026-11-09T04:00:00Z', '2026-11-10T04:00:00Z'],
  ['Jan 2, 7pm on Nov 9, next year', "You've hit your weekly limit · resets Jan 2, 7pm (Asia/Seoul)", '2026-11-09T04:00:00Z', '2027-01-02T10:00:00Z'],
  ['1:30am New York before the fall-back hour, its first occurrence', "You've hit your session limit · resets 1:30am (America/New_York)", '2026-11-01T05:15:00Z', '2026-11-01T05:30:00Z'],
  ['1:30am New York in the fall-back hour, its second occurrence', "You've hit your session limit · resets 1:30am (America/New_York)", '2026-11-01T06:15:00Z', '2026-11-01T06:30:00Z'],
  ['2:30am New York, a time the spring-forward gap skips, the offset before the gap', "You've hit your session limit · resets 2:30am (America/New_York)", '2027-03-14T05:00:00Z', '2027-03-14T07:30:00Z'],
  ['Feb 29 from 2026, in 2028', "You've hit your weekly limit · resets Feb 29, 7pm (UTC)", '2026-11-09T04:00:00Z', '2028-02-29T19:00:00Z'],
  ['Feb 29 from after Feb 29 2028, four years on in 2032', "You've hit your weekly limit · resets Feb 29, 7pm (UTC)", '2028-03-01T04:00:00Z', '2032-02-29T19:00:00Z'],
  ['2:30am Auckland before its April fall-back, its first occurrence', "You've hit your session limit · resets 2:30am (Pacific/Auckland)", '2027-04-03T12:30:00Z', '2027-04-03T13:30:00Z'],
  ['the curly apostrophe, 9pm at 13:00 KST', 'You’ve hit your session limit · resets 9pm (Asia/Seoul)', '2026-11-09T04:00:00Z', '2026-11-09T12:00:00Z'],
]
// Each row: label, the limit text; the clock is 2026-11-09T04:00:00Z and the answer unknown.
const UNKNOWN_RESETS = [
  ['an unparseable time', "You've hit your session limit · resets whenever it likes"],
  ['Feb 31, a date no year holds', "You've hit your weekly limit · resets Feb 31, 7pm (Asia/Seoul)"],
  ['13pm', "You've hit your session limit · resets 13pm (UTC)"],
  ['0am', "You've hit your session limit · resets 0am (UTC)"],
  ['9:75pm', "You've hit your session limit · resets 9:75pm (UTC)"],
  ['a zone Intl does not know', "You've hit your session limit · resets 9pm (Mars/Base)"],
  ['a month no calendar has, Foo 3', "You've hit your weekly limit · resets Foo 3, 7pm (UTC)"],
  ['the model text', "You've reached your Fable limit. Run /usage-credits to continue or switch models with /model."],
]
const NOW = Date.parse('2026-11-09T04:00:00Z')

test(`RESETS holds its ${RESETS.length} rows and UNKNOWN_RESETS its ${UNKNOWN_RESETS.length}, each table non-empty`, () => { rows(RESETS); rows(UNKNOWN_RESETS) })
for (const [label, text, now, want] of RESETS) {
  test(`resetTime gives ${want} for ${label} (clock ${now})`, () => assert.equal(resetTime(text, Date.parse(now)), want))
}
test(`resetTime gives unknown at 2026-11-09T04:00:00Z for ${UNKNOWN_RESETS.map(([l]) => l).join(', ')}, and for an empty string and null`, () => {
  rows(UNKNOWN_RESETS)
  assert.deepEqual([...UNKNOWN_RESETS.map(([, t]) => resetTime(t, NOW)), resetTime('', NOW), resetTime(null, NOW)],
    Array(UNKNOWN_RESETS.length + 2).fill('unknown'))
})

// WB26's table (hooks/dctr-cycle.selftest.mjs clause 2y9): twelve zones, both hemispheres, 30- and 45-minute offsets
// among them, eleven with DST; for every transition in the two years from 2026-11-10, a stated time at each quarter hour
// around it and clocks just before and after it, the wanted reset time found by walking quarter hours through Intl. A stated
// time a spring-forward gap skips is left to the gap row of RESETS above.
const ZONES = ['America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Australia/Sydney', 'Australia/Adelaide',
  'Pacific/Auckland', 'America/Santiago', 'Australia/Lord_Howe', 'Pacific/Chatham', 'America/St_Johns', 'Asia/Kathmandu']
const Q = 900000
const wallOf = (zone) => {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
  return (ms) => { const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, Number(x.value)])); return { day: Date.UTC(p.year, p.month - 1, p.day), min: p.hour * 60 + p.minute } }
}
// The first quarter-hour instant after `now` whose wall clock in `wall`'s zone reads minute-of-day `target`, and whether
// a clock jump skipped `target` on the way.
const firstAfter = (wall, target, now) => {
  let want = null, skipped = false
  for (let t = Math.ceil((now - 86400000) / Q) * Q; t < now + 50 * 3600000 && want === null; t += Q) {
    const a = wall(t - Q), b = wall(t), abs = (w) => w.day / 60000 + w.min
    for (let m = abs(a) + 1; m < abs(b) && abs(b) - abs(a) > 15; m++) if (m % 1440 === target) skipped = true
    if (b.min === target && t > now) want = t
  }
  return { want, skipped }
}
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')

test(`resetTime, for each transition in the two years from 2026-11-10 that a scan of ${ZONES.length} zones finds (Asia/Kathmandu has none): for a stated time at every quarter hour from two hours before the transition's wall time to two hours after, from clocks 2h55m before, 14 minutes before and 16 minutes after it, gives the first instant after the clock that the zone's wall clock reads it, a stated time a clock jump skips left out, over at least 40 transitions and 1000 cases`, () => {
  const bad = []
  let cases = 0, transitions = 0
  for (const zone of rows(ZONES)) {
    const wall = wallOf(zone), off = (ms) => { const w = wall(ms); return w.day + w.min * 60000 - ms }
    const marks = []
    for (let t = Date.parse('2026-11-10T00:00:00Z'); t < Date.parse('2028-11-10T00:00:00Z'); t += 3600000) if (off(t) !== off(t + 3600000)) { let u = t; while (off(u) === off(t)) u += Q; marks.push(u) }
    transitions += marks.length
    for (const T of marks) {
      for (const now of [T - 3 * 3600000 + 300000, T - Q + 60000, T + Q + 60000]) {
        for (let k = -8; k <= 8; k++) {
          const target = ((wall(T).min + k * 15) % 1440 + 1440) % 1440, h = Math.floor(target / 60), mi = target % 60
          const { want, skipped } = firstAfter(wall, target, now)
          if (skipped) continue
          cases += 1
          const text = `You've hit your session limit · resets ${(h % 12) || 12}${mi ? `:${String(mi).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'} (${zone})`
          const got = resetTime(text, now)
          if (got !== iso(want)) bad.push(`${zone} clock ${iso(now)} ${h}:${String(mi).padStart(2, '0')} got ${got} want ${iso(want)}`)
        }
      }
    }
  }
  assert.deepEqual(bad.slice(0, 6), [])
  assert.ok(transitions >= 40 && cases >= 1000, JSON.stringify({ transitions, cases }))
})

test('limitLine at 2026-11-09T04:00:00Z for role a: the session text gives an account line naming 2026-11-09T04:00:00.000Z, a and 2026-11-09T12:00:00Z, whatever error the payload carries', () => {
  assert.deepEqual([
    limitLine({ nowMs: NOW, role: 'a', message: LIMIT_TEXTS.session, error: 'rate_limit' }),
    limitLine({ nowMs: NOW, role: 'a', message: LIMIT_TEXTS.session, error: 'server_error' }),
  ], ['2026-11-09T04:00:00.000Z a account 2026-11-09T12:00:00Z', '2026-11-09T04:00:00.000Z a account 2026-11-09T12:00:00Z'])
})

test('limitLine at 2026-11-09T04:00:00Z for role b: the Fable text gives model -, whatever the error; the server text gives other and its error server_error, bad gateway as bad_gateway, a\\ttab\\nnewline as a_tab_newline, no error as unknown and an empty error as unknown; an unparseable account text gives account unknown', () => {
  const L = (message, error) => limitLine({ nowMs: NOW, role: 'b', message, error })
  const t = '2026-11-09T04:00:00.000Z b '
  assert.deepEqual([
    L(LIMIT_TEXTS.fable, 'rate_limit'), L(LIMIT_TEXTS.fable, 'bad gateway'), L(LIMIT_TEXTS.server, 'server_error'), L(LIMIT_TEXTS.server, 'bad gateway'),
    L(LIMIT_TEXTS.server, 'a\ttab\nnewline'), L(LIMIT_TEXTS.server, undefined), L(LIMIT_TEXTS.server, ''), L("You've hit your session limit · resets whenever it likes", 'rate_limit'),
  ], [t + 'model -', t + 'model -', t + 'other server_error', t + 'other bad_gateway', t + 'other a_tab_newline', t + 'other unknown', t + 'other unknown', t + 'account unknown'])
})

// ---------------------------------------------------------------- limits.log and events.log readers

test('parseLimits gives an account, a model and an other line in order as { time, role, kind, field }, and skips a line of five fields, an unknown kind, a time with no Z and an empty line', () => {
  const text = ['2026-11-09T04:00:00.000Z a account 2026-11-09T12:00:00Z', 'junk', '2026-11-09T04:01:00.000Z b model -',
    '2026-11-09T04:02:00.000Z c other server_error', '2026-11-09T04:03:00.000Z c other bad gateway', '2026-11-09T04:04:00.000Z c quota x',
    '2026-11-09T04:05:00.000 c other x', ''].join('\n')
  assert.deepEqual(parseLimits(text), [
    { time: '2026-11-09T04:00:00.000Z', role: 'a', kind: 'account', field: '2026-11-09T12:00:00Z' },
    { time: '2026-11-09T04:01:00.000Z', role: 'b', kind: 'model', field: '-' },
    { time: '2026-11-09T04:02:00.000Z', role: 'c', kind: 'other', field: 'server_error' },
  ])
  assert.deepEqual([parseLimits(''), parseLimits(null)], [[], []])
})

test('parseWakeLines gives each of intent, woken, retry, skip, unfinished and unwoken with its index, a rest after the limit time (no-agent, working, "a b c") or "" with none, and skips a line with another word, a time with no Z and a line short of a limit time', () => {
  const text = ['2026-11-09T05:00:00Z intent x 2026-11-09T04:00:00.000Z', '2026-11-09T05:00:01Z skip x 2026-11-09T04:00:00.000Z no-agent',
    '2026-11-09T05:00:02Z retry y 2026-11-09T04:01:00.000Z working', '2026-11-09T05:00:03Z wake y 2026-11-09T04:01:00.000Z',
    '2026-11-09T05:00:04Z woken y 2026-11-09T04:01:00.000Z a b c', '2026-11-09T05:00:05 woken z 2026-11-09T04:01:00.000Z',
    '2026-11-09T05:00:06Z unfinished z', '2026-11-09T05:00:07Z unfinished z 2026-11-09T04:02:00.000Z',
    '2026-11-09T05:00:08Z unwoken w 2026-11-09T04:03:00.000Z gave up'].join('\n')
  const w = (at, word, role, limit, rest, index) => ({ at, word, role, limit, rest, index })
  assert.deepEqual(parseWakeLines(text), [
    w('2026-11-09T05:00:00Z', 'intent', 'x', '2026-11-09T04:00:00.000Z', '', 0),
    w('2026-11-09T05:00:01Z', 'skip', 'x', '2026-11-09T04:00:00.000Z', 'no-agent', 1),
    w('2026-11-09T05:00:02Z', 'retry', 'y', '2026-11-09T04:01:00.000Z', 'working', 2),
    w('2026-11-09T05:00:04Z', 'woken', 'y', '2026-11-09T04:01:00.000Z', 'a b c', 4),
    w('2026-11-09T05:00:07Z', 'unfinished', 'z', '2026-11-09T04:02:00.000Z', '', 7),
    w('2026-11-09T05:00:08Z', 'unwoken', 'w', '2026-11-09T04:03:00.000Z', 'gave up', 8),
  ])
  assert.deepEqual([parseWakeLines(''), parseWakeLines(null)], [[], []])
})

// ---------------------------------------------------------------- the fixtures, without the unit

test('the runRoot fixtures carry their layout, read without runRoot: no .git at or above tmp; own/src/deep is a real subdirectory of own and only own holds .git on its way up; own\'s project file names Records once above its first section; wt\'s .git is a file and wt holds no project file; none says Records none; bare holds a project file naming Records and no .git; empty\'s Records line is empty above the plain line notes; hash\'s first ## line is bare and sits above Records: r; wt2\'s .git is a file and its project file names Records recs; noproj holds .git and no project file', () => {
  const lines = (r) => fs.readFileSync(at(`${r}/docs/PROJECT.md`), 'utf8').split('\n')
  assert.deepEqual(ups(tmp).filter(has), [])
  assert.ok(fs.statSync(at('own/src/deep')).isDirectory())
  assert.deepEqual(ups(at('own/src/deep')).filter(has), [at('own')])
  assert.deepEqual(lines('own').slice(0, lines('own').findIndex((l) => l.startsWith('## '))).filter((l) => l.startsWith('Records:')), ['Records: .doctrine/records'])
  assert.ok(fs.statSync(at('wt/.git')).isFile() && !fs.existsSync(at('wt/docs/PROJECT.md')) && ups(at('wt/sub')).filter(has).length === 1)
  assert.ok(lines('none').includes('Records: none') && has(at('none')))
  assert.ok(lines('bare').includes('Records: records') && ups(at('bare')).filter(has).length === 0)
  assert.deepEqual(lines('empty').slice(1, 4), ['Records:', 'notes', '## End state'])
  assert.deepEqual(lines('hash').slice(1, 4), ['## ', 'Records: r', '## End state'])
  assert.ok(has(at('noproj')) && !fs.existsSync(at('noproj/docs/PROJECT.md')))
  assert.ok(fs.statSync(at('wt2/.git')).isFile() && lines('wt2').includes('Records: recs') && ups(at('wt2/sub')).filter(has).length === 1)
})

test('every RESETS row\'s wanted time, found without resetTime, reads the stated wall time (and date, where stated) in its zone; an undated row\'s is the first quarter-hour instant after the clock that does, and a dated row\'s falls in the first year from the clock\'s whose date is not past; the spring-forward gap row excepted, which reads one hour later on the wall', () => {
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  const bad = []
  for (const [label, text, now, want] of rows(RESETS)) {
    const m = /resets (?:([A-Za-z]{3}) (\d+), )?(\d+)(?::(\d+))?(am|pm) \((.+)\)$/.exec(text)
    const wall = wallOf(m[6]), target = ((Number(m[3]) % 12) + (m[5] === 'pm' ? 12 : 0)) * 60 + Number(m[4] ?? 0)
    const w = wall(Date.parse(want)), gap = /gap/.test(label)
    const dateOk = !m[1] || (new Date(w.day).getUTCMonth() === MON.indexOf(m[1].toLowerCase()) && new Date(w.day).getUTCDate() === Number(m[2]))
    if (gap) { if (w.min !== target + 60 || !firstAfter(wall, target, Date.parse(now)).skipped) bad.push(label); continue }
    if (w.min !== target || !dateOk) { bad.push(label); continue }
    // The undated rows: no earlier instant after the clock reads the time. The dated rows: none in an earlier year.
    if (!m[1] && iso(firstAfter(wall, target, Date.parse(now)).want) !== want) bad.push(label)
    if (m[1] && new Date(w.day).getUTCFullYear() > new Date(Date.parse(now)).getUTCFullYear() &&
      [...Array(new Date(w.day).getUTCFullYear() - new Date(Date.parse(now)).getUTCFullYear()).keys()].some((k) => {
        const y = new Date(Date.parse(now)).getUTCFullYear() + k, d = new Date(Date.UTC(y, MON.indexOf(m[1].toLowerCase()), Number(m[2])))
        return d.getUTCDate() === Number(m[2]) && d.getTime() + 86400000 > Date.parse(now)
      })) bad.push(label)
  }
  assert.deepEqual(bad, [])
})
