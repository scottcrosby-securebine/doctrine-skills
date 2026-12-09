// node:test suite over the decisions hooks/dctr-lane.mjs imports, each called in process with the arguments its call
// sites in dctr-lane.mjs pass: runRole, runRoot, laneOf, LANE_LINE, laneLogPathRefusal, launchFlags and launchCommand
// from dctr-run.mjs; kickoffHandoff and handoffHeader from dctr-kickoff.mjs; RESUME_LINE from dctr-pauses.mjs;
// AGENT_NAME_RE, PREFIX, shq and herdrPane from dctr-naming.mjs; modeFile from dctr-state.mjs; hostFor from
// dctr-host.mjs, whose laneSpace and noSpace create reads; parseDoc from dctr-project.mjs; and tabCreateArgs, termHost
// and isTabNotFound, which create reached directly before it went through the host seam and the seam now calls for it
// (the seam's lane methods are tested in hooks/dctr-host.test.mjs). dctr-lane.mjs exports nothing and runs on import, so it is
// never imported here; hooks/dctr-lane.integration.test.mjs spawns it. No process is spawned and herdr is never
// called; runRoot reads a fixture repo under a temp dir. Every return is compared whole, every table is read through
// rows(), which fails on an empty table, and each table's cases are proved as data without the unit. Titles name the
// inputs their test runs and the outcome it asserts for them, nothing beyond those inputs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runRole, runRoot, laneOf, LANE_LINE, laneLogPathRefusal, launchFlags, launchCommand } from './dctr-run.mjs'
import { kickoffHandoff, handoffHeader } from './dctr-kickoff.mjs'
import { RESUME_LINE } from './dctr-pauses.mjs'
import { AGENT_NAME_RE, PREFIX, tabCreateArgs, shq, herdrPane, termHost } from './dctr-naming.mjs'
import { isTabNotFound, modeFile } from './dctr-state.mjs'
import { parseDoc } from './dctr-project.mjs'
import { hostFor } from './dctr-host.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// Runs fn with process.env holding `vars` (undefined deletes a key), then puts every key back as it was.
const withEnv = (vars, fn) => {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]))
  const set = (o) => { for (const [k, v] of Object.entries(o)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } }
  set(vars)
  try { return fn() } finally { set(saved) }
}
// An object with no prototype holding `o`'s keys, as parseDoc builds its headers and fields.
const bare = (o) => Object.assign(Object.create(null), o)

// ---------------------------------------------------------------- runRole and runRoot, called with no arguments

// DCTR_ROLE values, each with the role runRole() returns.
const ROLES = {
  orchestrator: ['orchestrator', 'orchestrator'],
  'role a': ['a', 'a'],
  'role merge': ['merge', 'merge'],
  'an empty DCTR_ROLE': ['', null],
  'no DCTR_ROLE': [undefined, null],
}
test('runRole() returns orchestrator, a and merge for those DCTR_ROLE values, and null for an empty or unset one', () => {
  for (const [name, [value, want]] of rows(ROLES)) assert.equal(withEnv({ DCTR_ROLE: value }, () => runRole()), want, name)
})
test('the ROLES rows set DCTR_ROLE to orchestrator, a, merge, the empty string and nothing, read as data without runRole', () => {
  assert.deepStrictEqual(rows(ROLES).map(([, [v]]) => v), ['orchestrator', 'a', 'merge', '', undefined])
})

// A repo whose project file names Records .doctrine/records, and one whose Records is none, under a temp dir.
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-lane-fast-')))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
// The outside-any-repo case needs no .git at or above the temp dir: a setup error, not a test failure, where one is.
for (let d = tmp; ; d = path.dirname(d)) {
  if (fs.existsSync(path.join(d, '.git'))) throw new Error(`${path.join(d, '.git')} is at or above the temp dir ${tmp}, so runRoot's outside-any-repo case cannot run there: set TMPDIR outside any git repo`)
  if (path.dirname(d) === d) break
}
const project = (records) => `# Project: fixture\nState: Proposed\nCurrent epic: E1\nRecords: ${records}\n`
for (const [dir, records] of [['repo', '.doctrine/records'], ['none', 'none']]) {
  fs.mkdirSync(path.join(tmp, dir, '.git'), { recursive: true })
  fs.mkdirSync(path.join(tmp, dir, 'docs'))
  fs.mkdirSync(path.join(tmp, dir, 'sub'))
  fs.writeFileSync(path.join(tmp, dir, 'docs/PROJECT.md'), project(records))
}
// Runs fn from `dir`, then returns to this process's cwd.
const inDir = (dir, fn) => { const was = process.cwd(); process.chdir(dir); try { return fn() } finally { process.chdir(was) } }

test('runRoot() returns DCTR_RUN when it is set, as the orchestrator and as role a', () => {
  for (const role of ['orchestrator', 'a']) assert.equal(withEnv({ DCTR_RUN: '/r/.doctrine/records/orchestrate', DCTR_ROLE: role }, () => runRoot()), '/r/.doctrine/records/orchestrate', role)
})
test('runRoot() with no DCTR_RUN, run from <repo>/sub as the orchestrator, returns <repo>/.doctrine/records/orchestrate from the project file\'s Records', () => {
  assert.equal(withEnv({ DCTR_RUN: undefined, DCTR_ROLE: 'orchestrator' }, () => inDir(path.join(tmp, 'repo/sub'), () => runRoot())), path.join(tmp, 'repo/.doctrine/records/orchestrate'))
})
test('runRoot() with no DCTR_RUN returns null as role a in that repo, as the orchestrator where Records is none, and as the orchestrator outside any repo', () => {
  assert.equal(withEnv({ DCTR_RUN: undefined, DCTR_ROLE: 'a' }, () => inDir(path.join(tmp, 'repo/sub'), () => runRoot())), null)
  assert.equal(withEnv({ DCTR_RUN: undefined, DCTR_ROLE: 'orchestrator' }, () => inDir(path.join(tmp, 'none/sub'), () => runRoot())), null)
  assert.equal(withEnv({ DCTR_RUN: undefined, DCTR_ROLE: 'orchestrator' }, () => inDir(tmp, () => runRoot())), null)
})
test('the runRoot fixture repos repo and none each hold a .git directory, their Records are .doctrine/records and none, and the temp dir above them holds no .git, read without runRoot', () => {
  assert.ok(fs.statSync(path.join(tmp, 'repo/.git')).isDirectory())
  assert.ok(fs.statSync(path.join(tmp, 'none/.git')).isDirectory())
  assert.match(fs.readFileSync(path.join(tmp, 'repo/docs/PROJECT.md'), 'utf8'), /^Records: \.doctrine\/records$/m)
  assert.match(fs.readFileSync(path.join(tmp, 'none/docs/PROJECT.md'), 'utf8'), /^Records: none$/m)
  assert.ok(!fs.existsSync(path.join(tmp, '.git')))
})

// ---------------------------------------------------------------- lane.log: LANE_LINE and laneOf

// Lines LANE_LINE.exec reads, each with the groups of the match it returns, or null; the test adds the match's index 0,
// its input and its undefined groups, so the whole match is compared.
const LINES = {
  'a create line with fractional seconds': ['2026-11-08T01:00:00.123Z orchestrator create a p1 /r/.claude/worktrees/a sh \'/r/run/launch/a.sh\'',
    ['2026-11-08T01:00:00.123Z orchestrator create a p1 /r/.claude/worktrees/a sh \'/r/run/launch/a.sh\'', '2026-11-08T01:00:00.123Z', 'orchestrator', 'create', 'a p1 /r/.claude/worktrees/a sh \'/r/run/launch/a.sh\'']],
  'a reset line': ['2026-11-08T02:00:00Z orchestrator reset a abc123', ['2026-11-08T02:00:00Z orchestrator reset a abc123', '2026-11-08T02:00:00Z', 'orchestrator', 'reset', 'a abc123']],
  'an archive line': ['2026-11-08T03:00:00Z orchestrator archive a', ['2026-11-08T03:00:00Z orchestrator archive a', '2026-11-08T03:00:00Z', 'orchestrator', 'archive', 'a']],
  'a remove line': ['2026-11-08T04:00:00Z a remove a', ['2026-11-08T04:00:00Z a remove a', '2026-11-08T04:00:00Z', 'a', 'remove', 'a']],
  'a time with no Z': ['2026-11-08T01:00:00 orchestrator create a p1 /wt sh x', null],
  'an unknown subcommand': ['2026-11-08T01:00:00Z orchestrator move a', null],
  'two spaces after the time': ['2026-11-08T01:00:00Z  orchestrator archive a', null],
  'a subcommand with no args': ['2026-11-08T01:00:00Z orchestrator archive', null],
  'an empty line': ['', null],
}
test('LANE_LINE.exec matches create with fractional seconds, reset, archive and remove lines into time, caller, subcommand and args at index 0 of the line, and null for a time with no Z, an unknown subcommand, two spaces, no args or an empty line', () => {
  for (const [name, [line, want]] of rows(LINES)) assert.deepStrictEqual(LANE_LINE.exec(line), want && Object.assign([...want], { index: 0, input: line, groups: undefined }), name)
})
test('the LINES rows hold four lines that match and five that do not, read as data without LANE_LINE', () => {
  assert.deepStrictEqual(rows(LINES).map(([, [, want]]) => want !== null), [true, true, true, true, false, false, false, false, false])
})

const LOG = ['2026-11-08T01:00:00Z orchestrator create a w1:p0 /r/.claude/worktrees/a cd /r/.claude/worktrees/a && env X=1 claude',
  '2026-11-08T02:00:00Z orchestrator remove a',
  '2026-11-08T03:00:00Z orchestrator create a w1:p1 /r/.claude/worktrees/a2 cd /r/.claude/worktrees/a2 && claude',
  '2026-11-08T04:00:00Z orchestrator reset a abc',
  '2026-11-08T05:00:00Z orchestrator archive a',
  '2026-11-08T06:00:00Z orchestrator create b w1:p2 /r/.claude/worktrees/b cd /r/.claude/worktrees/b && claude --b'].join('\n')
test('laneOf on a log with two create lines for a, then reset and archive, and one for b: a\'s latest create line with the launch line whole, b\'s own fields, null for c (E15-D187, L3)', () => {
  const wantA = { time: '2026-11-08T03:00:00Z', caller: 'orchestrator', role: 'a', pane: 'w1:p1', worktree: '/r/.claude/worktrees/a2', launch: 'cd /r/.claude/worktrees/a2 && claude' }
  const wantB = { time: '2026-11-08T06:00:00Z', caller: 'orchestrator', role: 'b', pane: 'w1:p2', worktree: '/r/.claude/worktrees/b', launch: 'cd /r/.claude/worktrees/b && claude --b' }
  assert.deepStrictEqual(laneOf(LOG, 'a'), wantA)
  assert.equal(JSON.stringify(laneOf(LOG, 'a')), JSON.stringify(wantA))
  assert.deepStrictEqual(laneOf(LOG, 'b'), wantB)
  assert.equal(JSON.stringify(laneOf(LOG, 'b')), JSON.stringify(wantB))
  assert.equal(laneOf(LOG, 'c'), null)
})
test('laneOf on the empty text an absent lane.log reads as returns null for a', () => {
  assert.equal(laneOf('', 'a'), null)
})
test('laneOf on create\'s own line form, `<time> orchestrator create a p1 <worktree> sh \'<launch file>\'`, returns its pane, worktree and launch line; a create line with no launch line is no line', () => {
  const want = { time: '2026-11-08T01:00:00.123Z', caller: 'orchestrator', role: 'a', pane: 'p1', worktree: '/r/.claude/worktrees/a', launch: 'sh \'/r/run/launch/a.sh\'' }
  const got = laneOf('2026-11-08T01:00:00.123Z orchestrator create a p1 /r/.claude/worktrees/a sh \'/r/run/launch/a.sh\'\n', 'a')
  assert.deepStrictEqual(got, want)
  assert.equal(JSON.stringify(got), JSON.stringify(want))
  assert.equal(laneOf('2026-11-08T01:00:00Z orchestrator create a p1 /r/.claude/worktrees/a', 'a'), null)
})

// ---------------------------------------------------------------- the worktree path, the role name

// Worktree paths, `<repo>/.claude/worktrees/<role>`, each with laneLogPathRefusal's answer.
const PATHS = {
  'a plain path': ['/r/.claude/worktrees/a', null],
  'a path holding a space': ['/r spaced/.claude/worktrees/a', 'the worktree path "/r spaced/.claude/worktrees/a" holds whitespace, which a lane.log line cannot carry'],
  'a path holding a tab': ['/r\tx/.claude/worktrees/a', 'the worktree path "/r\\tx/.claude/worktrees/a" holds whitespace, which a lane.log line cannot carry'],
  'a path ending in a space': ['/r/rec /.claude/worktrees/a', 'the worktree path "/r/rec /.claude/worktrees/a" holds whitespace, which a lane.log line cannot carry'],
}
test('laneLogPathRefusal returns null for a plain worktree path and the whitespace refusal, the path JSON-quoted, for one holding a space, a tab or a directory ending in a space', () => {
  for (const [name, [p, want]] of rows(PATHS)) assert.equal(laneLogPathRefusal(p), want, name)
})
test('the PATHS rows hold one path with no whitespace and three with some, read as data without laneLogPathRefusal', () => {
  assert.deepStrictEqual(rows(PATHS).map(([, [p]]) => /\s/.test(p)), [false, true, true, true])
})

// Role arguments, each with whether AGENT_NAME_RE.test accepts it (create refuses orchestrator on its own test).
const NAMES = {
  a: ['a', true], merge: ['merge', true], 'build-a': ['build-a', true], b_2: ['b_2', true], orchestrator: ['orchestrator', true],
  '32 characters': ['a'.repeat(32), true], '33 characters': ['a'.repeat(33), false], 'A b': ['A b', false], A: ['A', false],
  '../up': ['../up', false], 'the empty string': ['', false], '2a': ['2a', false],
}
test('AGENT_NAME_RE accepts a, merge, build-a, b_2, orchestrator and a 32-character name, and refuses 33 characters, A b, A, ../up, the empty string and 2a', () => {
  for (const [name, [role, want]] of rows(NAMES)) assert.equal(AGENT_NAME_RE.test(role), want, name)
})
test('the NAMES rows hold six accepted and six refused roles, read as data without AGENT_NAME_RE', () => {
  assert.deepStrictEqual(rows(NAMES).map(([, [, ok]]) => ok), [true, true, true, true, true, true, false, false, false, false, false, false])
})

// ---------------------------------------------------------------- the handoff and the kickoff

const handoffText = (record, phase = 'a') => [`phase: \`${phase}\`, state: Open`, ...(record === null ? [] : [`record: \`${record}\``]), 'wrapper: doctrine-code', '', '# First handoff', 'Do the lane.', ''].join('\n')
test('handoffHeader on a handoff naming .doctrine/records/a.md, one naming no record, and one for phase merge naming /abs/a.md returns each whole', () => {
  assert.deepStrictEqual(handoffHeader(handoffText('.doctrine/records/a.md')), { phase: 'a', record: '.doctrine/records/a.md', wrapper: 'doctrine-code' })
  assert.deepStrictEqual(handoffHeader(handoffText(null)), { phase: 'a', record: null, wrapper: 'doctrine-code' })
  assert.deepStrictEqual(handoffHeader(handoffText('/abs/a.md', 'merge')), { phase: 'merge', record: '/abs/a.md', wrapper: 'doctrine-code' })
})

// create's kickoff lines for a handoff name, `['## Next Session Kickoff', 'handoff: docs/handoffs/<name> | state: open']`.
const kickoff = (name) => ['## Next Session Kickoff', `handoff: ${path.posix.join('docs/handoffs', name)} | state: open`].join('\n')
const KICKOFFS = { 'a.md': ['a.md', 'docs/handoffs/a.md'], 'a b.md': ['a b.md', null], 'a|b.md': ['a|b.md', null] }
test('kickoffHandoff on create\'s kickoff lines reads back docs/handoffs/a.md, and null for a b.md and a|b.md', () => {
  for (const [name, [file, want]] of rows(KICKOFFS)) assert.equal(kickoffHandoff(kickoff(file)), want, name)
})
test('the KICKOFFS rows hold one name the kickoff line carries and two it does not, read as data without kickoffHandoff', () => {
  assert.deepStrictEqual(rows(KICKOFFS).map(([, [, want]]) => want !== null), [true, false, false])
})
test('kickoffHandoff on the memory file texts laneFiles reads: create\'s rewritten memory file gives docs/handoffs/a.md; handoff: none and the empty text of an absent file give null', () => {
  const MEMORY = '# Session memory\n\n## Next Session Kickoff\nhandoff: none | state: none\n\n## Notes\nkept\n'
  const written = ['# Session memory', '', '## Next Session Kickoff', 'handoff: docs/handoffs/a.md | state: open', '', '## Notes', 'kept', ''].join('\n')
  assert.equal(kickoffHandoff(written), 'docs/handoffs/a.md')
  assert.equal(kickoffHandoff(MEMORY), null)
  assert.equal(kickoffHandoff(''), null)
})

test('RESUME_LINE, the third line create types, is /doctrine:doctrine-resume (typed by doctrine auto-cycle, not a ruling)', () => {
  assert.equal(RESUME_LINE, '/doctrine:doctrine-resume (typed by doctrine auto-cycle, not a ruling)')
})

// ---------------------------------------------------------------- the host, the tab, the launch command

// Environments create runs under, each with termHost's and herdrPane's answer.
const ENVS = {
  'a herdr TUI pane': [{ TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'w1:p3', HC_TERMINAL_ID: '' }, 'herdr', 'w1:p3'],
  'a herdr TUI pane with no pane id': [{ TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1' }, 'herdr', null],
  'HERDR_ENV=1 under another TERM_PROGRAM': [{ TERM_PROGRAM: 'tmux', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p3' }, 'herdr', 'w1:p3'],
  'a herdr-core terminal with leaked HERDR_*': [{ HC_TERMINAL_ID: 't17', TERM_PROGRAM: 'ghostty', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'w1:p3' }, 'herdr-core', null],
  'herdr nested inside herdr-core': [{ HC_TERMINAL_ID: 't17', TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p3' }, 'herdr', 'w1:p3'],
  'no host': [{}, null, null],
}
test('termHost and herdrPane: herdr and w1:p3 for {TERM_PROGRAM herdr, HERDR_ENV 1, HERDR_WORKSPACE_ID w1, HERDR_PANE_ID w1:p3, HC_TERMINAL_ID empty}, {TERM_PROGRAM tmux, HERDR_ENV 1, HERDR_PANE_ID w1:p3} and {HC_TERMINAL_ID t17, TERM_PROGRAM herdr, HERDR_ENV 1, HERDR_PANE_ID w1:p3}; herdr and null for {TERM_PROGRAM herdr, HERDR_ENV 1, HERDR_WORKSPACE_ID w1}; herdr-core and null for {HC_TERMINAL_ID t17, TERM_PROGRAM ghostty, HERDR_ENV 1, HERDR_WORKSPACE_ID w1, HERDR_PANE_ID w1:p3}; null and null for {}', () => {
  for (const [name, [env, host, pane]] of rows(ENVS)) {
    assert.equal(termHost(env), host, name)
    assert.equal(herdrPane(env), pane, name)
  }
})
test('the ENVS rows\' HC_TERMINAL_ID, TERM_PROGRAM and HERDR_ENV, read as data without termHost: empty, herdr, 1; unset, herdr, 1; unset, tmux, 1; t17, ghostty, 1; t17, herdr, 1; unset, unset, unset', () => {
  assert.deepStrictEqual(rows(ENVS).map(([, [env]]) => [env.HC_TERMINAL_ID ?? null, env.TERM_PROGRAM ?? null, env.HERDR_ENV ?? null]),
    [['', 'herdr', '1'], [null, 'herdr', '1'], [null, 'tmux', '1'], ['t17', 'ghostty', '1'], ['t17', 'herdr', '1'], [null, null, null]])
})

test('hostFor as create calls it, on the ENVS rows: the herdr TUI host for every row but the herdr-core terminal with leaked HERDR_*, which gets herdr-core; laneSpace w1 for the rows carrying HERDR_WORKSPACE_ID w1 in the TUI, null for the TUI rows without it, whose noSpace is create\'s refusal', () => {
  const got = rows(ENVS).map(([name, [env]]) => { const h = hostFor(env); return [name, h.name, h.name === 'herdr' ? h.laneSpace() : 'not asked'] })
  assert.deepStrictEqual(got, [
    ['a herdr TUI pane', 'herdr', 'w1'], ['a herdr TUI pane with no pane id', 'herdr', 'w1'], ['HERDR_ENV=1 under another TERM_PROGRAM', 'herdr', null],
    ['a herdr-core terminal with leaked HERDR_*', 'herdr-core', 'not asked'], ['herdr nested inside herdr-core', 'herdr', null], ['no host', 'herdr', null],
  ])
  assert.equal(hostFor({}).noSpace, 'no HERDR_WORKSPACE_ID, so there is no herdr workspace to make the pane in')
})

test('tabCreateArgs(w1, `${PREFIX} · a`, the worktree), as create calls it under HOME /home/t, is tab create in workspace w1 labelled dctr · a, unfocused, with HISTFILE /home/t/.dctr_history and the worktree as cwd', () => {
  assert.equal(PREFIX, 'dctr')
  assert.deepStrictEqual(withEnv({ HOME: '/home/t' }, () => tabCreateArgs('w1', `${PREFIX} · a`, '/r/.claude/worktrees/a')),
    ['tab', 'create', '--workspace', 'w1', '--label', 'dctr · a', '--no-focus', '--env', 'HISTFILE=/home/t/.dctr_history', '--cwd', '/r/.claude/worktrees/a'])
})

test('shq quotes the model and launch file paths create writes: a plain path in single quotes, a path holding a quote with it closed, escaped and reopened', () => {
  assert.equal(shq('/r/.doctrine/records/orchestrate/launch/a.sh'), "'/r/.doctrine/records/orchestrate/launch/a.sh'")
  assert.equal(shq("/r/it's/model/a"), "'/r/it'\\''s/model/a'")
})

test('modeFile(w1:p3) under CLAUDE_CONFIG_DIR /cfg is /cfg/doctrine/modes/pane-w1_p3.mode, and modeFile(orch-pm1) with no CLAUDE_CONFIG_DIR and HOME /home/t is /home/t/.claude/doctrine/modes/pane-orch-pm1.mode', () => {
  assert.equal(withEnv({ CLAUDE_CONFIG_DIR: '/cfg' }, () => modeFile('w1:p3')), '/cfg/doctrine/modes/pane-w1_p3.mode')
  assert.equal(withEnv({ CLAUDE_CONFIG_DIR: undefined, HOME: '/home/t' }, () => modeFile('orch-pm1')), '/home/t/.claude/doctrine/modes/pane-orch-pm1.mode')
})

const BYPASS = (file) => ` $([ "$(cat '${file}' 2>/dev/null)" = bypassPermissions ] && echo --permission-mode bypassPermissions)`
// create's flags expression, launchFlags(herdrPane(env) ? modeFile(herdrPane(env)) : null), under CLAUDE_CONFIG_DIR /cfg.
const flagsFor = (env) => withEnv({ CLAUDE_CONFIG_DIR: '/cfg' }, () => launchFlags(herdrPane(env) ? modeFile(herdrPane(env)) : null))
test('launchFlags as create calls it: the bypassPermissions test on /cfg/doctrine/modes/pane-w1_p3.mode in herdr TUI pane w1:p3, and the empty string with no pane id, in herdr-core with leaked HERDR_PANE_ID and with no host', () => {
  assert.equal(flagsFor(ENVS['a herdr TUI pane'][0]), BYPASS('/cfg/doctrine/modes/pane-w1_p3.mode'))
  assert.equal(flagsFor(ENVS['a herdr TUI pane with no pane id'][0]), '')
  assert.equal(flagsFor(ENVS['a herdr-core terminal with leaked HERDR_*'][0]), '')
  assert.equal(flagsFor(ENVS['no host'][0]), '')
})

test('launchCommand as create calls it, model "$(cat <run>/model/a)", under CLAUDE_CONFIG_DIR /cfg, PATH /bin:/usr/bin and TMPDIR /t: cd to the worktree, exec env with role, caller, run, config dir, PATH and TMPDIR, claude --model, the flags, "$@"', () => {
  const run = '/r/.doctrine/records/orchestrate', wt = '/r/.claude/worktrees/a'
  const model = `"$(cat ${shq(path.join(run, 'model', 'a'))})"`
  const got = (flags) => withEnv({ CLAUDE_CONFIG_DIR: '/cfg', PATH: '/bin:/usr/bin', TMPDIR: '/t' }, () => launchCommand({ cwd: wt, role: 'a', run, model, flags }))
  const head = `cd '/r/.claude/worktrees/a' && exec env DCTR_ROLE='a' DCTR_CALLER='a' DCTR_RUN='/r/.doctrine/records/orchestrate' CLAUDE_CONFIG_DIR='/cfg' PATH='/bin:/usr/bin' TMPDIR='/t' claude --model "$(cat '/r/.doctrine/records/orchestrate/model/a')"`
  assert.equal(got(''), `${head} "$@"`)
  assert.equal(got(BYPASS('/cfg/doctrine/modes/pane-w1_p3.mode')), `${head}${BYPASS('/cfg/doctrine/modes/pane-w1_p3.mode')} "$@"`)
})
test('launchCommand for role merge in a worktree path holding a quote, with no CLAUDE_CONFIG_DIR, HOME /home/t, PATH /bin and TMPDIR /t: the path quoted, the config dir /home/t/.claude', () => {
  const run = '/r/.doctrine/records/orchestrate', wt = "/r/it's/.claude/worktrees/merge"
  const got = withEnv({ CLAUDE_CONFIG_DIR: undefined, HOME: '/home/t', PATH: '/bin', TMPDIR: '/t' }, () => launchCommand({ cwd: wt, role: 'merge', run, model: `"$(cat ${shq(path.join(run, 'model', 'merge'))})"`, flags: '' }))
  assert.equal(got, `cd '/r/it'\\''s/.claude/worktrees/merge' && exec env DCTR_ROLE='merge' DCTR_CALLER='merge' DCTR_RUN='/r/.doctrine/records/orchestrate' CLAUDE_CONFIG_DIR='/home/t/.claude' PATH='/bin' TMPDIR='/t' claude --model "$(cat '/r/.doctrine/records/orchestrate/model/merge')" "$@"`)
})

// ---------------------------------------------------------------- the undo's tab close

// Errors herdr(['tab', 'close', id]) throws, as execFileSync builds them, each with whether isTabNotFound reads it as gone.
const CLOSES = {
  'tab_not_found on stderr': [Object.assign(new Error('Command failed: herdr tab close t1'), { stderr: '{"error":{"code":"tab_not_found","message":"no tab t1"}}\n', stdout: '' }), true],
  'tab_not_found on stdout': [Object.assign(new Error('Command failed: herdr tab close t1'), { stderr: '', stdout: '{"error":{"code":"tab_not_found"}}' }), true],
  'pane_not_found on stderr': [Object.assign(new Error('Command failed: herdr tab close t1'), { stderr: '{"error":{"code":"pane_not_found"}}\n', stdout: '' }), false],
  'a transport failure': [Object.assign(new Error('Command failed: herdr tab close t1'), { stderr: 'transport down\n', stdout: '' }), false],
  'tab_not_found in the message alone': [Object.assign(new Error('{"error":{"code":"tab_not_found"}}'), { stderr: '', stdout: '' }), false],
}
test('isTabNotFound reads tab_not_found on stderr or stdout as gone, and not pane_not_found, a transport failure, or tab_not_found in the message alone', () => {
  for (const [name, [e, want]] of rows(CLOSES)) assert.equal(isTabNotFound(e), want, name)
})
test('the CLOSES rows hold two gone tabs and three other failures, read as data without isTabNotFound', () => {
  assert.deepStrictEqual(rows(CLOSES).map(([, [, want]]) => want), [true, true, false, false, false])
})

// ---------------------------------------------------------------- the project file and the epic archive repoints

const PROJECT = `# Project: fixture
State: Proposed
Current epic: E1
Records: .doctrine/records

## End state
### ES1
- Outcome: lanes run
- Type: T1
- Check: run the lanes
- Control: no lane fails it
- Evidence: none yet
- Coverage: satisfy E1

## Epics
| ID | Title | Record |
|---|---|---|
| E1 | Lanes | docs/epics/E1.md |

## Rulings and returns
`
const EPIC = `# Epic E1: Lanes
State: Not started
Combined check: node run-all.mjs ; pass when it exits 0

## What this is
The lanes.

## Done means
### D1
- Outcome: lane a lands
- Type: T1
- Check: run lane a
- Control: a lane that does not land fails it
- Evidence: none yet
- Coverage: build-a: satisfy

## Members
- phase build-a: .claude/worktrees/a/.doctrine/records/a.md
- phase a: docs/other/a.md

## Rulings and returns
### R1 ruling, 2026-11-08T00:00:00Z
Kind: baseline
Items: D1
By: owner
> approved
`
test('parseDoc on the integration fixtures\' project file returns it whole, its roster one epic E1 at docs/epics/E1.md on line 18', () => {
  assert.deepStrictEqual(parseDoc(PROJECT), {
    title: { text: 'Project: fixture', line: 1 },
    headers: bare({ State: { value: 'Proposed', line: 2 }, 'Current epic': { value: 'E1', line: 3 }, Records: { value: '.doctrine/records', line: 4 } }),
    items: [{ id: 'ES1', line: 7, fields: bare({ Outcome: { value: 'lanes run', line: 8 }, Type: { value: 'T1', line: 9 }, Check: { value: 'run the lanes', line: 10 }, Control: { value: 'no lane fails it', line: 11 }, Evidence: { value: 'none yet', line: 12 }, Coverage: { value: 'satisfy E1', line: 13 } }) }],
    roster: [{ id: 'E1', record: 'docs/epics/E1.md', line: 18 }],
    issues: [], phases: [], entries: [], malformed: [],
  })
})
test('parseDoc on the integration fixtures\' epic returns it whole, its phases build-a naming the worktree record on line 18 and a naming docs/other/a.md on line 19', () => {
  assert.deepStrictEqual(parseDoc(EPIC), {
    title: { text: 'Epic E1: Lanes', line: 1 },
    headers: bare({ State: { value: 'Not started', line: 2 }, 'Combined check': { value: 'node run-all.mjs ; pass when it exits 0', line: 3 } }),
    items: [{ id: 'D1', line: 9, fields: bare({ Outcome: { value: 'lane a lands', line: 10 }, Type: { value: 'T1', line: 11 }, Check: { value: 'run lane a', line: 12 }, Control: { value: 'a lane that does not land fails it', line: 13 }, Evidence: { value: 'none yet', line: 14 }, Coverage: { value: 'build-a: satisfy', line: 15 } }) }],
    roster: [], issues: [],
    phases: [{ name: 'build-a', record: '.claude/worktrees/a/.doctrine/records/a.md', after: null, line: 18 }, { name: 'a', record: 'docs/other/a.md', after: null, line: 19 }],
    entries: [{ id: 'R1', type: 'ruling', line: 22, fields: bare({ Kind: { value: 'baseline', line: 23 }, Items: { value: 'D1', line: 24 }, By: { value: 'owner', line: 25 } }), results: [] }],
    malformed: [],
  })
})
test('the fixture epic\'s lines 18 and 19 are its two - phase member lines, read without parseDoc', () => {
  assert.deepStrictEqual(EPIC.split('\n').slice(17, 19), ['- phase build-a: .claude/worktrees/a/.doctrine/records/a.md', '- phase a: docs/other/a.md'])
})
