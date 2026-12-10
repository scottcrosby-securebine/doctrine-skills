// node:test suite driving hooks/dctr-lane.mjs, the lane worktree command, end to end: create, reset, archive and remove
// run as child processes over real git fixture repos under one temp dir, with GIT_CEILING_DIRECTORIES at that dir,
// TMPDIR inside it, a logging herdr shim first on PATH that plays the new pane, and a claude shim the recorded launch
// line starts. The herdr-core cases put hooks/dctr-host.fake.mjs first on PATH as herdr-app and hc instead, and the
// comment above them says what that fake plays and what each case writes in its place. Each case is awaited at module scope, so the cases and the fixture setup between them run in file order:
// refusals that make nothing (and creates failing after the worktree is made, which undo it or, past RESUME_LINE, leave
// it and say so), what each subcommand does, and the fixture proofs, each run without dctr-lane.mjs, that the fixtures
// carry what the other cases rest on. This file's own cases, beyond those ported from the selftest: the fixtures' git
// identity, the inherited-token and child-binary tables, the sizes of the file-kind, mode-change, untouched-twin and
// retargeted-link tables, the list of refuse( calls the coverage check skips, and every case whose title starts "under
// herdr-core", "that herdr-core create" or "without the command, the herdr-core fixture", which replace the selftest's
// case of a create refusing in herdr-core. A case resting on a file named t\xff
// is skipped where the filesystem refuses that name. The decisions dctr-lane.mjs imports, laneOf among them, are tested
// in process in hooks/dctr-lane.test.mjs. Every HERDR_*, DCTR_* and GIT_* variable, HC_TERMINAL_ID, TERM_PROGRAM and
// CLAUDE_PROJECT_DIR is also cleared from this process's own environment, for the decisions it calls in process. The
// resolved system temp dir must match /^[A-Za-z0-9._\/-]+$/ (ASCII letters, digits, . _ / -), else the file stops at
// load before making anything: paths are put in shell and JS quotes unescaped and create refuses whitespace. It must
// also hold none of the tokens the predicates ported from the selftest search stderr, launch files and argv for (undid,
// refused, permission, a-was-, not_found) and no path segment starting with --, so none of those predicates can match
// the root itself. The root is also capped at 120 bytes, so the longest path a launch file, a typed line or a lane.log
// line carries stays well inside herdr's 1,024-byte line limit whatever the root. Every child starts from one
// environment built at load, never from the host's: PATH, the fixed list of node's directory and the directories
// holding git, sh, env, find, chmod, touch and cat (each found once in an absolute host PATH directory holding an
// executable file, each entry at most 128 bytes and held to the same rule, the list at most 600 bytes, so SHORT_PATH,
// the two shim directories in front of it, stays under 1,024 bytes); HOME and XDG_CONFIG_HOME, empty directories under
// the temp dir; TMPDIR, the children's temp dir; LANG and LC_ALL C; GIT_CONFIG_NOSYSTEM 1 and GIT_CONFIG_GLOBAL
// /dev/null; CLAUDE_CONFIG_DIR, a scratch config dir; then GIT_ENV and each case's own variables. A launch line run
// under env -i sees none of the host's variables: only what sh itself sets (such as PWD, OLDPWD and SHLVL, which differ by shell) and what its launch
// file sets: its role, caller and run, a config dir, and the PATH and TMPDIR of the create call, which a case chooses.
// lane.log and the herdr log are compared as bytes. A fixture child (git, a shim, sh) that does not exit on its own
// throws, as does a dctr-lane.mjs call that does not, apart from the one call that sets its own timeout, which hands
// its kill to its test, and that test throws once its read count is judged; two spawns stay raw: the socket fixture's
// node child, whose status its fixture proof judges, and the exit handler's chmod. A read of what the tool made or left
// (git in a worktree it removed, a missing file) gives a value for an assertion, never a throw. A conjunct ported from
// the selftest is kept as it was, any stricter form beside it. Titles state what their assertions check on their own
// inputs, and name the facts of those inputs that decide the answer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { laneOf, LANE_LINE, launchFlags, laneLogPathRefusal } from './dctr-run.mjs'
import { kickoffHandoff, followKickoff } from './dctr-kickoff.mjs'
import { RESUME_LINE } from './dctr-pauses.mjs'
import { shq } from './dctr-naming.mjs'
import { parseDoc } from './dctr-project.mjs'
import { restoreFile, modeFile } from './dctr-state.mjs'
import { hcArgv } from './dctr-host.mjs'

for (const k of Object.keys(process.env)) if (/^(HERDR_|DCTR_|GIT_)/.test(k) || ['HC_TERMINAL_ID', 'TERM_PROGRAM', 'CLAUDE_PROJECT_DIR'].includes(k)) delete process.env[k]

/** spawnSync, throwing a plain Error (never an assertion) when the child did not exit on its own: a spawn error, a
 *  signal, or no status. A test then never reads a killed or missing child as an exit code. */
const spawnOk = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { ...opts, env: opts.env ?? BASE_ENV })
  if (r.error || r.signal || r.status === null) throw new Error(`${cmd} ${JSON.stringify(args)} did not exit: ${r.error?.message ?? `signal ${r.signal}`}`)
  return r
}
const HERE = import.meta.dirname
const LANE = path.join(HERE, 'dctr-lane.mjs')
// The setup rule, checked before anything is made (see the header).
// Tokens the ported predicates search stderr, launch files and argv for; a path holding one would fail them falsely.
const INHERITED_TOKENS = ['undid', 'refused', 'permission', 'a-was-', 'not_found']
/** Why `p` cannot stand in this file's fixtures, or null: outside the ASCII allowlist, holding an inherited token or a
 *  path segment starting with --, or, with `max`, longer than `max` bytes. */
const setupRefusal = (p, max) => {
  if (!/^[A-Za-z0-9._\/-]+$/.test(p)) return 'is outside /^[A-Za-z0-9._\\/-]+$/ (ASCII letters, digits, . _ / -)'
  const hit = INHERITED_TOKENS.find((t) => p.includes(t)) ?? (p.split('/').some((seg) => seg.startsWith('--')) ? 'a path segment starting with --' : null)
  if (hit) return `holds ${JSON.stringify(hit)}, which a predicate ported from the selftest searches for`
  if (max !== undefined && Buffer.byteLength(p) > max) return `is longer than ${max} bytes`
  return null
}
const TMP_ROOT = fs.realpathSync(os.tmpdir()), TMP_MAX = 120
if (setupRefusal(TMP_ROOT, TMP_MAX)) throw new Error(`the temp dir ${JSON.stringify(TMP_ROOT)} ${setupRefusal(TMP_ROOT, TMP_MAX)}: set TMPDIR to a path that passes this file's setup rule`)
// The PATH every child sees: node's directory and the directories of the binaries the tool and the fixtures run,
// located once on the host's PATH (absolute entries only, the first holding an executable file of that name) and then
// fixed, so no other host PATH entry reaches a child or an expectation. Each entry is held to the setup rule and to
// PATH_ENTRY_MAX bytes, and the whole list to PATH_MAX bytes (see the header).
const CHILD_BINS = ['git', 'sh', 'env', 'find', 'chmod', 'touch', 'cat']
const PATH_ENTRY_MAX = 128, PATH_MAX = 600
/** Whether `p` is a file this process may execute. */
const isExec = (p) => { try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile() } catch { return false } }
/** The fixed PATH list for `bins`, read from the host PATH text `hostPath`, or a setup Error. */
const childPath = (bins, hostPath) => {
  const dirs = [path.dirname(process.execPath)]
  for (const b of bins) {
    const d = (hostPath || '').split(':').find((x) => path.isAbsolute(x) && isExec(path.join(x, b)))
    if (!d) throw new Error(`no executable ${b} in an absolute directory on the host's PATH, which this file's fixtures run`)
    if (!dirs.includes(d)) dirs.push(d)
  }
  for (const d of dirs) if (setupRefusal(d, PATH_ENTRY_MAX)) throw new Error(`the PATH entry ${JSON.stringify(d)} ${setupRefusal(d, PATH_ENTRY_MAX)}`)
  if (Buffer.byteLength(dirs.join(':')) > PATH_MAX) throw new Error(`the child PATH ${JSON.stringify(dirs.join(':'))} is longer than ${PATH_MAX} bytes`)
  return dirs
}
const HOST_PATH = process.env.PATH
process.env.PATH = childPath(CHILD_BINS, HOST_PATH).join(':')
await test('the child-binary table lists git, sh, env, find, chmod, touch and cat; with none the child PATH is node\'s directory alone; over a host PATH of one directory holding executable stand-ins for those names, the table adds that directory', () => {
  assert.deepStrictEqual(CHILD_BINS, ['git', 'sh', 'env', 'find', 'chmod', 'touch', 'cat'])
  assert.deepStrictEqual(childPath([], HOST_PATH), [path.dirname(process.execPath)])
  // a directory of its own under the temp root, so node and the tools never share it, as they do on merged-/usr hosts;
  // a generated name that fails the PATH-entry rule is removed and made again, five tries at most, as the temp dir is
  let stand = null
  for (let k = 0; k < 5 && !stand; k++) {
    const t = fs.realpathSync(fs.mkdtempSync(path.join(TMP_ROOT, 'b')))
    if (setupRefusal(t, PATH_ENTRY_MAX)) fs.rmSync(t, { recursive: true, force: true }); else stand = t
  }
  if (!stand) throw new Error(`five stand-in dirs made under ${JSON.stringify(TMP_ROOT)} each failed the PATH-entry rule`)
  try {
    for (const b of CHILD_BINS) { fs.writeFileSync(path.join(stand, b), '#!/bin/sh\n'); fs.chmodSync(path.join(stand, b), 0o755) }
    assert.deepStrictEqual(childPath(CHILD_BINS, stand), [path.dirname(process.execPath), stand])
    assert.notDeepStrictEqual(childPath(CHILD_BINS, stand), childPath([], stand))
  } finally { fs.rmSync(stand, { recursive: true, force: true }) }
})
await test('the inherited-token table lists undid, refused, permission, a-was- and not_found', () => {
  assert.deepStrictEqual(INHERITED_TOKENS, ['undid', 'refused', 'permission', 'a-was-', 'not_found'])
})
// The made temp dir, its generated name included, is held to the setup rule too: a name holding a token is removed and
// made again, five tries at most.
let tmp = null
for (let k = 0; k < 5 && !tmp; k++) {
  const t = fs.realpathSync(fs.mkdtempSync(path.join(TMP_ROOT, 'dctr-lane-')))
  if (setupRefusal(t)) fs.rmSync(t, { recursive: true, force: true }); else tmp = t
}
if (!tmp) throw new Error(`five temp dirs made under ${JSON.stringify(TMP_ROOT)} each failed the setup rule`)
const childTmp = path.join(tmp, 't'); fs.mkdirSync(childTmp)
// Every child that reaches the mode file, and this process's modeFile, resolve under a scratch config dir, never the real one.
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'config')
// The environment every child starts from, built here and nowhere read from the host: the fixed PATH, an empty HOME and
// XDG_CONFIG_HOME under the temp dir, the child TMPDIR, the C locale, git's system and global config off, and the
// scratch config dir.
const HOME_DIR = path.join(tmp, 'home'), XDG_DIR = path.join(tmp, 'xdg'); fs.mkdirSync(HOME_DIR); fs.mkdirSync(XDG_DIR)
const BASE_ENV = {
  PATH: process.env.PATH, HOME: HOME_DIR, XDG_CONFIG_HOME: XDG_DIR, TMPDIR: childTmp, LANG: 'C', LC_ALL: 'C',
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR,
}
// Removed on every ordinary exit, a throw while loading included; the fault cases leave read-only and unsearchable dirs.
process.on('exit', () => { spawnSync('chmod', ['-R', 'u+rwx', tmp], { env: BASE_ENV }); fs.rmSync(tmp, { recursive: true, force: true }) })
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
// The restore file path of each pane id the shim makes, under the children's TMPDIR, where the restore hook writes it.
const RESTORE = (() => {
  const prev = process.env.TMPDIR, m = {}
  process.env.TMPDIR = childTmp
  for (let i = 1; i <= 9; i++) m[`p${i}`] = restoreFile(`p${i}`)
  if (prev === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = prev
  return JSON.stringify(m)
})()
const cbin = path.join(tmp, 'cbin'); fs.mkdirSync(cbin)
// The known-good twin of the long-PATH case: the shim dirs and the fixed child PATH, held under 1,024 bytes (header).
const SYS_PATH = process.env.PATH.split(':') // the fixed list set above
const SHORT_PATH = [cbin, bin, ...SYS_PATH].join(':')
if (Buffer.byteLength(SHORT_PATH) > 1024) throw new Error(`SHORT_PATH is ${Buffer.byteLength(SHORT_PATH)} bytes, over the 1,024 the known-good PATH twin must stay under`)

// The herdr shim: a fresh pane reads agent_status unknown with no agent session; after each typing call it reads
// working for two reads and then idle with a session, s1 from the launch line on. /clear writes the pane's restore
// file (its path from HERDR_SHIM_RESTORE) naming s2 and the pane then holds s2; in mode late-restore the pane reads
// idle under s1 for three reads first, and in mode no-restore it never writes the file and keeps s1. A typed line over
// 1,024 bytes is refused, as herdr refuses it. HERDR_SHIM_MODE changes one answer per fixture, and HERDR_SHIM_CLOSE
// makes tab close fail (`fail`) or answer tab_not_found (`gone`); HERDR_SHIM_NOTAB answers tab create with no tab id;
// HERDR_SHIM_FAILRUN names a line whose pane run types it into the pane and then exits 1; HERDR_SHIM_ONCLOSE, a JSON
// argv, is run on each tab close before it answers, so a fixture can break the undo's next step. A child that does not
// run (a spawn error) or is killed is a fixture fault: the shim logs oncloseFailed and exits 2, and onCloseRan throws.
// Otherwise the close answers as usual and its log entry carries the child's exit status as oncloseStatus, which the
// later-undo cases (the five undoStops rows and the tab_not_found row) assert is 0. Every call is logged with what it answered, a typed line with the pane's session and its restore file's session when it was typed, and
// whether lane.log and the watched files existed at that moment.
fs.writeFileSync(path.join(bin, 'herdr'), `#!/usr/bin/env node
const fs = require('fs'), path = require('path')
const dir = process.env.HERDR_SHIM_DIR, mode = process.env.HERDR_SHIM_MODE || 'normal'
const args = process.argv.slice(2)
const stFile = path.join(dir, 'state.json')
let st = { n: 0, panes: {} }
try { st = JSON.parse(fs.readFileSync(stFile, 'utf8')) } catch {}
let out = '', err = '', code = 0, read = null, session = null, made = null, at = null, oncloseStatus = null
const restoreOf = (id) => JSON.parse(process.env.HERDR_SHIM_RESTORE || '{}')[id]
const restored = (id) => { try { return JSON.parse(fs.readFileSync(restoreOf(id), 'utf8')).session_id } catch { return null } }
const clearTo = (id, p) => { const f = restoreOf(id); if (f) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ session_id: 's2', transcript_path: null })) } p.session = 's2' }
const watch = JSON.parse(process.env.HERDR_SHIM_WATCH || '[]').map((f) => fs.existsSync(f))
if (args[0] === 'tab' && args[1] === 'close' && process.env.HERDR_SHIM_ONCLOSE) {
  const [c, ...a] = JSON.parse(process.env.HERDR_SHIM_ONCLOSE), oc = require('child_process').spawnSync(c, a, { stdio: 'ignore' })
  if (oc.error || oc.signal) { // a child that never ran or was killed is a fixture fault, logged so the case throws
    fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify({ args, oncloseFailed: true, failed: true, watch: [] }) + '\\n')
    process.stderr.write('herdr shim: HERDR_SHIM_ONCLOSE ' + JSON.stringify([c, ...a]) + ' did not run: ' + (oc.error ? oc.error.message : 'signal ' + oc.signal) + '\\n')
    process.exit(2)
  }
  oncloseStatus = oc.status
}
if (args[0] === 'tab' && args[1] === 'create') {
  if (mode === 'tab-fail') { code = 1; err = 'transport down' }
  else { const id = 'p' + (++st.n); st.panes[id] = { typed: 0, busy: 0, session: null, late: 0 }; if (restoreOf(id)) fs.rmSync(restoreOf(id), { force: true }); made = { tab: 't' + st.n, pane: id }; out = JSON.stringify({ result: { ...(process.env.HERDR_SHIM_NOTAB ? {} : { tab: { tab_id: made.tab } }), root_pane: { pane_id: id } } }) }
} else if (args[0] === 'pane' && args[1] === 'get') {
  const p = st.panes[args[2]]
  if (mode === 'get-fail') { code = 1; err = 'transport down' }
  else if (mode === 'get-empty') out = ''
  else if (!p || mode === 'gone') { code = 1; err = JSON.stringify({ error: { code: 'pane_not_found' } }) }
  else {
    let status
    if (p.typed === 0) { status = ['agent-before', 'idle-before'].includes(mode) ? 'idle' : 'unknown'; session = ['agent-before', 'session-before'].includes(mode) ? 'old' : null }
    else if (p.late > 0) { if (--p.late === 0) clearTo(args[2], p); status = 'idle'; session = p.session }
    else if (p.busy > 0) { p.busy--; status = 'working'; session = p.session }
    else { status = mode === 'stuck-after' ? 'working' : 'idle'; session = p.session }
    read = status
    out = JSON.stringify({ result: { pane: { pane_id: args[2], agent_status: status, agent_session: session ? { value: session } : null, focused: false } } })
  }
} else if (args[0] === 'pane' && args[1] === 'run') {
  const p = st.panes[args[2]], bytes = Buffer.byteLength(args[3] || '')
  if (bytes > 1024) { code = 1; err = 'herdr: the line is ' + bytes + ' bytes, over the 1024-byte limit' }
  else {
    if (p) {
      p.typed++; p.busy = 2
      if (p.typed === 1) p.session = 's1'
      if (args[3] === '/clear') { if (mode === 'late-restore') { p.busy = 0; p.late = 4 } else if (mode !== 'no-restore') clearTo(args[2], p) }
      at = { session: p.session, restore: restored(args[2]) }
    }
    if (process.env.HERDR_SHIM_FAILRUN === args[3]) { code = 1; err = 'herdr: timed out waiting for the reply' } // the line reached the pane first
    else out = JSON.stringify({ result: {} })
  }
} else if (args[0] === 'tab' && args[1] === 'close' && process.env.HERDR_SHIM_CLOSE === 'fail') { code = 1; err = 'transport down' }
else if (args[0] === 'tab' && args[1] === 'close' && process.env.HERDR_SHIM_CLOSE === 'gone') { code = 1; err = JSON.stringify({ error: { code: 'tab_not_found' } }) }
else out = JSON.stringify({ result: {} })
fs.writeFileSync(stFile, JSON.stringify(st))
fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify({ args, read, session, made, at, oncloseStatus, failed: code !== 0, laneLog: fs.existsSync(process.env.HERDR_SHIM_LANELOG || '/nonexistent'), watch }) + '\\n')
if (err) process.stderr.write(err + '\\n')
process.stdout.write(out)
process.exit(code)
`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)
// The claude shim for the launch line: logs its argv, working directory and environment.
const claudeLog = path.join(tmp, 'claude.jsonl')
fs.writeFileSync(path.join(cbin, 'claude'), `#!/bin/sh
exec node -e 'require("fs").appendFileSync(process.argv[1], JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), env: process.env }) + "\\n")' ${JSON.stringify(claudeLog)} "$@"
`)
fs.chmodSync(path.join(cbin, 'claude'), 0o755)

const GIT_ENV = { GIT_CEILING_DIRECTORIES: tmp, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' }
// A cwd the tool removed, or never made, is a result an assertion judges, not a fixture fault: no git runs there.
/** Whether `p` is a directory: false where it is missing, a file, or cannot be read. */
const isDir = (p) => { try { return fs.statSync(p).isDirectory() } catch { return false } }
const git = (cwd, ...a) => {
  if (!isDir(cwd)) return { code: null, out: '', err: `no directory ${cwd}` }
  const r = spawnOk('git', a, { cwd, encoding: 'utf8', env: { ...BASE_ENV, ...GIT_ENV } })
  return { code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }
}
/** `p`'s lstat, null where it does not exist, `error:<code>` where it cannot be read: a value for each outcome. */
const statOf = (p) => { try { return fs.lstatSync(p, { throwIfNoEntry: false }) ?? null } catch (e) { return `error:${e.code}` } }
/** chmod `p` where statOf finds it; a path the tool did not make, or one that cannot be read, is left for an assertion. */
const chmodIf = (p, mode) => { const st = p ? statOf(p) : null; if (st && typeof st !== 'string') fs.chmodSync(p, mode) }
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
/** `file`'s text; null where it does not exist (ENOENT); `error:<code>` for any other failed read. */
const read = (file) => { try { return fs.readFileSync(file, 'utf8') } catch (e) { return e.code === 'ENOENT' ? null : `error:${e.code}` } }
/** The selftest's reader, null for any failed read, kept where a ported conjunct's meaning rests on it: the line
 *  readers (a lane.log that is a directory reads as no lines, as there) and the nd/f fixture proof (ENOTDIR as null). */
const readOld = (file) => { try { return fs.readFileSync(file, 'utf8') } catch { return null } }
/** The selftest's sha256 reader, null for any failed read, kept for the conjuncts ported from it. */
const shaOld = (file) => { try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') } catch { return null } }
/** `file`'s sha256; null where it does not exist; `error:<code>` for any other failed read. */
const sha = (file) => { try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') } catch (e) { return e.code === 'ENOENT' ? null : `error:${e.code}` } }
const exists = (f) => fs.existsSync(f)
const append = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.appendFileSync(file, text) }
/** `file`'s bytes; null where it does not exist (ENOENT); `error:<code>` for any other failed read, so a directory
 *  where the file was is not read as its absence. Logs are compared by these. */
const bytesOf = (file) => { try { return fs.readFileSync(file) } catch (e) { return e.code === 'ENOENT' ? null : `error:${e.code}` } }
/** Whether two bytesOf results are the same outcome: equal bytes, or the same absence or error. */
const sameBytes = (a, b) => (Buffer.isBuffer(a) && Buffer.isBuffer(b) ? a.equals(b) : a === b)
/** The selftest's reader, kept for the conjuncts ported from it: bytesOf's bytes, an empty buffer for any failure. */
const readBuf = (file) => { const b = bytesOf(file); return Buffer.isBuffer(b) ? b : Buffer.alloc(0) }
/** Whether `p` is a link, false where it cannot be read; and its target, or null: for paths the tool may have changed. */
const isLink = (p) => { try { return fs.lstatSync(p).isSymbolicLink() } catch { return false } }
const targetOf = (p) => { try { return fs.readlinkSync(p) } catch { return null } }


const handoffText = (record, phase = 'a') => [`phase: \`${phase}\`, state: Open`, ...(record === null ? [] : [`record: \`${record}\``]), 'wrapper: doctrine-code', '', '# First handoff', 'Do the lane.', ''].join('\n')
const MEMORY = '# Session memory\n\n## Next Session Kickoff\nhandoff: none | state: none\n\n## Notes\nkept\n'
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
const OTHER = 'docs/other/a.md'
const EPIC = (member) => `# Epic E1: Lanes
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
- phase build-a: ${member}
- phase a: ${OTHER}

## Rulings and returns
### R1 ruling, 2026-11-08T00:00:00Z
Kind: baseline
Items: D1
By: owner
> approved
`

/** Every stderr dctr-lane.mjs printed to a case, which the refusal-coverage test reads. */
const SAID = []
let fixtureN = 0
/** An orchestrator repo: tracked memory file (unless `memory` is 'untracked' or 'ignored'), a .gitignore excluding
 *  its Records path, a tracked source file, a project file and epic, the first handoffs under docs/handoffs/ (not
 *  tracked), a run under Records with a model file per role. `branch` is the checkout's branch after the base. */
function fixture({ memory = 'tracked', branch = 'main', handoffs = { a: '.doctrine/records/a.md' }, orchRecord = false, rootName = '', runName = 'orchestrate' } = {}) {
  const root = path.join(tmp, `f${++fixtureN}${rootName}`)
  const repo = path.join(root, 'orch')
  fs.mkdirSync(repo, { recursive: true })
  git(repo, 'init', '-q', '-b', 'main')
  write(path.join(repo, '.gitignore'), '.doctrine/records/\n.claude/\n' + (memory === 'ignored' ? 'SESSION_MEMORY.md\n' : ''))
  write(path.join(repo, 'src.txt'), 'source\n')
  write(path.join(repo, OTHER), '# another phase\n\n- State: Open\n')
  write(path.join(repo, 'docs/PROJECT.md'), PROJECT)
  write(path.join(repo, 'docs/epics/E1.md'), EPIC('.claude/worktrees/a/.doctrine/records/a.md'))
  if (memory === 'tracked') write(path.join(repo, 'SESSION_MEMORY.md'), MEMORY)
  git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'base')
  const base = git(repo, 'rev-parse', 'HEAD').out
  if (branch !== 'main') git(repo, 'checkout', '-q', '-b', branch)
  for (const [role, rec] of Object.entries(handoffs)) write(path.join(repo, 'docs/handoffs', `${role}.md`), handoffText(rec, role))
  if (orchRecord) write(path.join(repo, '.doctrine/records/a.md'), '# the orchestrator\'s own a.md\n\n- State: Exited.\n')
  const run = path.join(repo, '.doctrine/records', runName)
  for (const role of ['a', 'b', 'c', 'merge']) write(path.join(run, 'model', role), 'claude-opus-5-5\n')
  const shim = path.join(root, 'shim'); fs.mkdirSync(shim)
  return { root, repo, base, run, shim, wt: (role) => path.join(repo, '.claude/worktrees', role), laneLog: path.join(run, 'lane.log') }
}

const lane = (f, args, { cwd = f.repo, env = {}, unset = [], timeout } = {}) => {
  const e = {
    ...BASE_ENV, ...GIT_ENV, PATH: `${bin}:${process.env.PATH}`, TMPDIR: childTmp, DCTR_ROLE: 'orchestrator', DCTR_RUN: f.run,
    HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HC_TERMINAL_ID: '', HERDR_WORKSPACE_ID: 'w1', HERDR_SHIM_DIR: f.shim, HERDR_SHIM_LANELOG: f.laneLog, CLAUDE_CONFIG_DIR: '/x',
    HERDR_SHIM_RESTORE: RESTORE, DCTR_LANE_TIMES: JSON.stringify({ poll: 5, ready: 1500 }), ...env,
  }
  for (const k of ['DCTR_VIEW_REQUEST_DIR', 'HERDR_PANE_ID', 'CLAUDE_PROJECT_DIR', 'DCTR_CALLER', ...unset]) if (!(k in env) || unset.includes(k)) delete e[k]
  // lane.log as bytesOf reads it (its bytes, null where it does not exist, error:<code> for any other failed read),
  // before and after the call: a refused or failed call compares them whole, since a line count skips a blank line.
  const runLog = path.join(e.DCTR_RUN, 'lane.log'), logBefore = bytesOf(runLog)
  const r = spawnSync('node', [LANE, ...args], { cwd, env: e, encoding: 'utf8', maxBuffer: Infinity, timeout })
  // Only a call that set its own timeout may come back killed by it, as { code: null, signal }; anything else throws.
  const timedOut = timeout !== undefined && r.error?.code === 'ETIMEDOUT'
  if (!timedOut && (r.error || r.signal || r.status === null)) throw new Error(`dctr-lane.mjs ${JSON.stringify(args)} did not exit: ${r.error?.message ?? `signal ${r.signal}`}`)
  SAID.push(r.stderr || '')
  return { code: r.status, signal: r.signal, out: r.stdout || '', err: r.stderr || '', env: e, logBefore, logAfter: bytesOf(runLog) }
}
/** Asserts the call left lane.log's bytes as they were before it. */
const assertLogKept = (r) => assert.deepStrictEqual(r.logAfter, r.logBefore, 'lane.log changed')
/** `text`'s lines, a blank one included; only the '' after a final newline is dropped. Null or '' gives none. */
const rawLines = (text) => { const l = (text || '').split('\n'); if (l.at(-1) === '') l.pop(); return l }
// A blank or broken herdr log line throws, never reads as no call.
const shimLog = (f) => rawLines(readOld(path.join(f.shim, 'log.jsonl'))).map((l) => JSON.parse(l))
const laneLines = (f) => rawLines(readOld(f.laneLog))
const handoffOf = (f, role = 'a') => path.join(f.repo, 'docs/handoffs', `${role}.md`)
const create = (f, role = 'a', opts = {}) => lane(f, ['create', role, f.repo, opts.base ?? f.base, opts.handoff ?? handoffOf(f, role)], opts)
const head = (dir) => git(dir, 'rev-parse', 'HEAD').out
const branches = (repo) => git(repo, 'branch', '--format=%(refname:short) %(objectname)').out.split('\n').filter(Boolean)
const commitIn = (dir, file, text, msg) => { write(path.join(dir, file), text); git(dir, 'add', file); git(dir, 'commit', '-qm', msg); return head(dir) }
/** Asserts `r` refused in one dctr-lane: refused line and made nothing: no worktree, no herdr call, no lane.log line,
 *  no branch for the role. */
const assertMadeNothing = (f, role, r) => {
  assert.notEqual(r.code, 0)
  assert.equal(r.err.trim().split('\n').length, 1, said(r))
  assert.match(r.err, /^[^\n]*\n$/)
  assert.ok(r.err.startsWith('dctr-lane: refused, '), said(r))
  assertLogKept(r)
  assert.ok(!exists(f.wt(role)), f.wt(role))
  assert.equal(shimLog(f).length, 0)
  assert.equal(laneLines(f).length, 0)
  assert.equal(laneLines(f).filter(Boolean).length, 0)
  assert.ok(!branches(f.repo).some((b) => b.startsWith(`${role} `)), JSON.stringify(branches(f.repo)))
}
/** A failure message from `f`: what it returns, or that it threw, so a message never replaces the assertion it explains. */
const detail = (f) => { try { return String(f()) } catch (e) { return `(the message threw: ${e.message})` } }
const said = (r) => JSON.stringify((r.out + r.err).trim().slice(0, 300))

// ---------------------------------------------------------------- create

// The git environment every fixture is made under: without it a commit would carry the host's own identity and config.
{
  const f = fixture()
  await test('a fixture\'s base commit is authored and committed by t <t@t>', () => {
    assert.equal(git(f.repo, 'log', '-1', '--format=%an <%ae>|%cn <%ce>', f.base).out, 't <t@t>|t <t@t>')
  })
}

const A = fixture()
const ra = create(A)
const wtA = A.wt('a')
const status = git(wtA, 'status', '--porcelain', '--untracked-files=all')
await test('create makes <repo>/.claude/worktrees/a on branch a at the base, clean apart from the copied first handoff (E15-D122)', () => {
  assert.equal(ra.code, 0)
  assert.equal(git(wtA, 'symbolic-ref', '--short', 'HEAD').out, 'a')
  assert.equal(head(wtA), A.base)
  assert.equal(status.out, '?? docs/handoffs/a.md')
})
const kick = kickoffHandoff(read(path.join(wtA, 'SESSION_MEMORY.md')))
await test('the worktree holds a byte-identical copy of the first handoff and its memory file kickoff names it (E15-D151)', () => {
  const why = () => detail(() => `kickoff ${kick}; memory ${JSON.stringify(read(path.join(wtA, 'SESSION_MEMORY.md')))}`)
  assert.equal(shaOld(path.join(wtA, 'docs/handoffs/a.md')), shaOld(handoffOf(A)))
  assert.equal(kick, 'docs/handoffs/a.md')
  assert.ok(read(path.join(wtA, 'SESSION_MEMORY.md')).includes('## Notes\nkept'), why())
})
const chainA = followKickoff({ projectDir: wtA, read: (x) => fs.readFileSync(x, 'utf8'), exists })
await test('create writes the role\'s record inside the worktree, holding the phase name and one State: Open line, so the kickoff chain from the worktree reaches it', () => {
  const why = () => detail(() => `chain ${JSON.stringify(chainA.why || chainA.recordPath)}; record ${JSON.stringify(read(path.join(wtA, '.doctrine/records/a.md')))}`)
  assert.equal(chainA.recordPath, path.join(wtA, '.doctrine/records/a.md'))
  assert.equal(chainA.state, 'Open')
  assert.ok(/^# a\b/m.test(read(chainA.recordPath) || ''), why())
  assert.equal((read(chainA.recordPath) || '').split('\n').filter((l) => /state:/i.test(l)).length, 1)
})
await test('create sets skip-worktree on the tracked memory file', () => {
  assert.equal(git(wtA, 'ls-files', '-v', 'SESSION_MEMORY.md').out, 'S SESSION_MEMORY.md')
})

const logA = shimLog(A)
const tabs = logA.filter((e) => e.args[0] === 'tab' && e.args[1] === 'create')
const runs = logA.map((e, i) => ({ ...e, i })).filter((e) => e.args[0] === 'pane' && e.args[1] === 'run')
const launchA = laneOf(read(A.laneLog), 'a')
const lastGet = (i) => logA.slice(0, i).reverse().find((e) => e.args[0] === 'pane' && e.args[1] === 'get')
await test('create makes one pane in its own tab with the worktree as its cwd, then types the launch line, /clear and RESUME_LINE into it in that order, once each (E15-D152, L4)', () => {
  const why = () => detail(() => JSON.stringify(logA.map((e) => e.args)))
  assert.equal(tabs.length, 1)
  assert.ok(tabs[0].args.includes('--workspace'), why())
  assert.equal(tabs[0].args[tabs[0].args.indexOf('--cwd') + 1], wtA)
  assert.equal(runs.length, 3)
  assert.ok(runs.every((e) => e.args[2] === 'p1'), why())
  assert.equal(JSON.stringify(runs.map((e) => e.args[3])), JSON.stringify([launchA?.launch, '/clear', RESUME_LINE]))
})
await test('each typing call follows a pane get of that pane reading it ready: unknown with no agent session before the launch line, idle after it, with a working read between each two typing calls (E15-D152, L7)', () => {
  const why = () => detail(() => JSON.stringify(runs.map((e) => [lastGet(e.i)?.read, lastGet(e.i)?.session])))
  assert.equal(runs.length, 3)
  assert.ok(runs.map((e) => lastGet(e.i)).every((g, k) => g && g.args[2] === 'p1' && (k === 0 ? g.read === 'unknown' && g.session === null : g.read === 'idle')), why())
  assert.ok(logA.some((e) => e.read === 'working'), why())
  for (let k = 1; k < runs.length; k++) assert.ok(logA.slice(runs[k - 1].i, runs[k].i).some((e) => e.read === 'working'), `no working read between typing calls ${k} and ${k + 1}`)
})
await test('create on fixture A makes at least one herdr call, lane.log does not exist at any of them, and lane.log then holds one line (L8)', () => {
  const why = () => detail(() => JSON.stringify(logA.map((e) => [e.watch, e.laneLog])))
  assert.ok(logA.length > 0, why())
  assert.ok(logA.every((e) => e.watch.length === 0 || e.watch.every(Boolean)), why())
  assert.ok(logA.every((e) => e.laneLog === false), why())
  assert.equal(laneLines(A).length, 1)
  assert.equal(laneLines(A).filter(Boolean).length, 1)
})
const lineA = laneLines(A)[0] || ''
await test('the create line is `<time> <caller> create <role> <pane> <worktree> <launch line>`, and laneOf reads the pane and worktree back (L2, L3)', () => {
  const why = () => detail(() => JSON.stringify(lineA))
  assert.ok(LANE_LINE.test(lineA), why())
  assert.ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z orchestrator create a p1 /.test(lineA), why())
  assert.equal(launchA?.pane, 'p1')
  assert.equal(launchA.worktree, wtA)
  assert.equal(launchA.caller, 'orchestrator')
  assert.ok(lineA.endsWith(` ${launchA.launch}`), why())
  assert.equal(launchA.launch, `sh ${shq(path.join(A.run, 'launch/a.sh'))}`)
})

// The watch list for later creates: every git and file step's product, which the shim checks at its first call.
const WATCH = (f, role, rec = '.doctrine/records/a.md') => JSON.stringify([path.join(f.wt(role), 'docs/handoffs', `${role}.md`), path.join(f.wt(role), rec), path.join(f.wt(role), 'SESSION_MEMORY.md')])
const A2 = fixture()
create(A2, 'a', { env: { HERDR_SHIM_WATCH: WATCH(A2, 'a') } })
const log2 = shimLog(A2)
await test('at create\'s first herdr call the copied handoff, the record and the memory file all exist in the worktree (L8)', () => {
  const why = () => detail(() => JSON.stringify(log2[0]))
  assert.ok(log2.length > 0, why())
  assert.equal(log2[0].watch.length, 3)
  assert.ok(log2[0].watch.every(Boolean), why())
})

// ---------------------------------------------------------------- the launch line (E15-D126)

{
  const L = fixture()
  const pathVar = `${cbin}:${bin}:${process.env.PATH}`
  const r = create(L, 'a', { env: { PATH: pathVar, CLAUDE_CONFIG_DIR: '/x' } })
  const line = laneOf(read(L.laneLog), 'a')?.launch
  fs.rmSync(claudeLog, { force: true })
  spawnOk('env', ['-i', 'sh', '-c', line || 'false'], { encoding: 'utf8' })
  write(path.join(L.run, 'model/a'), 'claude-sonnet-5\n')
  spawnOk('env', ['-i', 'sh', '-c', line || 'false'], { encoding: 'utf8' })
  const entries = rawLines(readOld(claudeLog)).map((l) => JSON.parse(l))
  const [e1, e2] = entries
  const argv = (e) => JSON.stringify(e?.argv)
  const shown = `exit ${r.code} ${said(r)}; line ${JSON.stringify(line)}; entries ${JSON.stringify(entries.map((e) => [e.argv, e.cwd, e.env.DCTR_ROLE, e.env.DCTR_CALLER, e.env.DCTR_RUN, e.env.CLAUDE_CONFIG_DIR, e.env.TMPDIR]))}`
  await test('the recorded launch line, run under env -i, starts claude in the worktree with its role, caller, run, config dir /x, and the create call\'s PATH and TMPDIR (E15-D126)', () => {
    const why = () => detail(() => shown)
    assert.equal(r.code, 0)
    assert.ok(entries.length >= 1, why())
    assert.equal(fs.realpathSync(e1.cwd), L.wt('a'))
    assert.equal(e1.env.DCTR_ROLE, 'a')
    assert.equal(e1.env.DCTR_CALLER, 'a')
    assert.equal(e1.env.DCTR_RUN, L.run)
    assert.equal(e1.env.CLAUDE_CONFIG_DIR, '/x')
    assert.equal(e1.env.PATH, pathVar)
    assert.equal(e1.env.TMPDIR, childTmp)
  })
  await test('the same line, run again after the model file changes, starts claude on the model the file names when the line runs: claude-opus-5-5 first, claude-sonnet-5 second (E15-D219)', () => {
    assert.equal(r.code, 0)
    assert.equal(entries.length, 2)
    assert.equal(argv(e1), JSON.stringify(['--model', 'claude-opus-5-5']))
    assert.equal(argv(e2), JSON.stringify(['--model', 'claude-sonnet-5']))
  })
  fs.rmSync(claudeLog, { force: true })
  spawnOk('env', ['-i', 'sh', '-c', `${line || 'false'} --resume S-1`], { encoding: 'utf8' })
  const resumed = rawLines(readOld(claudeLog)).map((l) => JSON.parse(l).argv)
  await test('the same line with --resume and a session id after it, as wake-all\'s restart types it, starts claude with those two words last (L12)', () => {
    assert.equal(r.code, 0)
    assert.equal(JSON.stringify(resumed), JSON.stringify([['--model', 'claude-sonnet-5', '--resume', 'S-1']]))
  })
}

// ---------------------------------------------------------------- the permission mode, read when the launch file runs

{
  const FLAG = ['--permission-mode', 'bypassPermissions']
  // The stdout of sh printing x and then the fragment's words, evaluated as a launch file is, for a mode file holding
  // `text` (none where `text` is null) at a path whose last part is `name`.
  const stdoutFor = (text, name = 'mode') => {
    const file = path.join(tmp, `lf-${crypto.randomUUID()}`, name)
    if (text !== null) write(file, text)
    return spawnOk('sh', ['-c', `printf '%s\\n' x${launchFlags(file)}`], { encoding: 'utf8', cwd: tmp }).stdout
  }
  // the selftest's reading of one capture: the words after x
  const words = (stdout) => stdout.split('\n').filter(Boolean).slice(1)
  const texts = ['bypassPermissions', 'bypassPermissions\n', 'default\n', 'acceptEdits\n', 'plan\n', '', ' bypassPermissions\n', 'bypassPermissions\nbypassPermissions\n',
    'BypassPermissions\n', 'bypassPermissions; touch injected\n', '$(touch injected)\n', '--permission-mode bypassPermissions\n', null]
  // each row's sh run is captured once, and both the words and the raw stdout are read from that capture
  const raws = texts.map((t) => stdoutFor(t)), quotedRaw = stdoutFor('bypassPermissions\n', "it's a mode")
  const got = raws.map(words)
  const quoted = words(quotedRaw)
  await test('launchFlags, evaluated by sh: the two words for a mode file reading bypassPermissions with or without its newline, none for default, acceptEdits, plan, an empty, padded, doubled, differently cased or extended text, or no file; a path holding a quote still reads; nothing in the file runs; null gives the empty string', () => {
    const why = () => detail(() => JSON.stringify([got, quoted]))
    assert.equal(JSON.stringify(got), JSON.stringify([FLAG, FLAG, ...Array(11).fill([])]))
    assert.equal(JSON.stringify(quoted), JSON.stringify(FLAG))
    assert.equal(quotedRaw, 'x\n--permission-mode\nbypassPermissions\n')
    assert.deepStrictEqual(raws, [...Array(2).fill('x\n--permission-mode\nbypassPermissions\n'), ...Array(11).fill('x\n')])
    assert.ok(!exists(path.join(tmp, 'injected')), why())
    assert.equal(launchFlags(null), '')
    assert.ok(launchFlags('/m').startsWith(' '), why())
  })
  // A session's own cycle hook records its mode for its pane: a Stop carrying the mode, in the pane create runs from.
  // The hook and create share one scratch config dir, where the mode file lives.
  const pmCfg = path.join(tmp, 'pm-config')
  const CYCLE = path.join(HERE, 'dctr-cycle.mjs')
  const hookRun = (f, pane, mode) => spawnOk('node', [CYCLE], {
    cwd: f.repo, encoding: 'utf8',
    input: JSON.stringify({ hook_event_name: 'Stop', session_id: `pm-${path.basename(f.root)}`, transcript_path: path.join(f.root, 't.jsonl'), cwd: f.repo, permission_mode: mode, stop_hook_active: false, last_assistant_message: 'ok' }),
    env: { ...BASE_ENV, ...GIT_ENV, PATH: `${bin}:${process.env.PATH}`, TMPDIR: childTmp, DCTR_ROLE: 'orchestrator', DCTR_CALLER: 'orchestrator', DCTR_RUN: f.run, HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HC_TERMINAL_ID: '', HERDR_PANE_ID: pane, DCTR_VIEW_REQUEST_DIR: '', CLAUDE_PROJECT_DIR: '', CLAUDE_CODE_SESSION_ID: '', CLAUDE_CONFIG_DIR: pmCfg },
  })
  const launchRun = (f) => {
    fs.rmSync(claudeLog, { force: true })
    spawnOk('env', ['-i', 'sh', '-c', laneOf(read(f.laneLog), 'a')?.launch || 'false'], { encoding: 'utf8' })
    return rawLines(readOld(claudeLog)).map((l) => JSON.parse(l))[0]?.argv
  }
  // The pane's mode file under the scratch config dir, where the hook writes it and create reads it.
  const modeAt = (pane, cfg = pmCfg) => {
    const prev = process.env.CLAUDE_CONFIG_DIR
    process.env.CLAUDE_CONFIG_DIR = cfg
    try { return read(modeFile(pane)) } finally { process.env.CLAUDE_CONFIG_DIR = prev }
  }
  const f = fixture(), pane = 'orch-pm1'
  const h1 = hookRun(f, pane, 'bypassPermissions'), m1 = modeAt(pane)
  const r = create(f, 'a', { env: { PATH: `${cbin}:${bin}:${process.env.PATH}`, HERDR_PANE_ID: pane, CLAUDE_CONFIG_DIR: pmCfg } })
  const file = read(path.join(f.run, 'launch/a.sh'))
  const a1 = launchRun(f)
  const h2 = hookRun(f, pane, 'default'), m2 = modeAt(pane)
  const a2 = launchRun(f), file2 = read(path.join(f.run, 'launch/a.sh'))
  await test('a Stop carrying permission_mode bypassPermissions in the pane create runs from writes that pane\'s mode file, and the launch file create then writes starts claude with --permission-mode bypassPermissions', () => {
    assert.equal(h1.status, 0)
    assert.equal(m1, 'bypassPermissions\n')
    assert.equal(r.code, 0)
    assert.equal(JSON.stringify(a1), JSON.stringify(['--model', 'claude-opus-5-5', ...FLAG]))
  })
  await test('after a later Stop in that session carrying default, the same launch file, run again unchanged, starts claude with no permission flag', () => {
    assert.equal(h2.status, 0)
    assert.equal(m2, 'default\n')
    assert.equal(file2, file)
    assert.equal(JSON.stringify(a2), JSON.stringify(['--model', 'claude-opus-5-5']))
  })
  const g = fixture(), gPane = 'orch-pm3', gCfg = path.join(tmp, 'pm-config-none')
  const rg = create(g, 'a', { env: { PATH: `${cbin}:${bin}:${process.env.PATH}`, HERDR_PANE_ID: gPane, CLAUDE_CONFIG_DIR: gCfg } })
  const a3 = launchRun(g)
  const u = fixture()
  const ru = create(u, 'a', { env: { PATH: `${cbin}:${bin}:${process.env.PATH}` } })
  const a4 = launchRun(u)
  await test('with no mode file for its pane, its config dir not there, and with no HERDR_PANE_ID, the launch file create writes starts claude with no permission flag, and create makes no config dir', () => {
    const why = () => detail(() => `${rg.code} ${said(rg)} ${JSON.stringify(a3)}; ${ru.code} ${said(ru)} ${JSON.stringify(a4)}`)
    assert.equal(rg.code, 0)
    assert.ok(!exists(gCfg), why())
    assert.equal(JSON.stringify(a3), JSON.stringify(['--model', 'claude-opus-5-5']))
    assert.equal(ru.code, 0)
    assert.equal(JSON.stringify(a4), JSON.stringify(['--model', 'claude-opus-5-5']))
    assert.ok(!(read(path.join(u.run, 'launch/a.sh')) || '').includes('permission'), why())
    assert.ok(!(read(path.join(u.run, 'launch/a.sh')) || '').includes('--permission-mode'), why())
  })
  await test('without the command: no mode file exists for pane orch-pm3 under the config dir that does not exist, and the launch line\'s claude shim logs the argv it is handed', () => {
    assert.equal(modeAt(gPane, gCfg), null)
    assert.ok((() => { fs.rmSync(claudeLog, { force: true }); spawnOk(path.join(cbin, 'claude'), ['--model', 'm', '--permission-mode', 'p']); return JSON.stringify(JSON.parse(readOld(claudeLog) || '{}').argv) === '["--model","m","--permission-mode","p"]' })())
  })
}

// ---------------------------------------------------------------- a PATH past herdr's line limit (E15-D251)

{
  const sys = SYS_PATH
  const pads = []
  while ([cbin, bin, ...pads].join(':').length < 1300) pads.push(`/nonexistent/lane-pad-${pads.length}-abcdefghijklmnop`)
  const shown = (r, line, e, typedLines) => `exit ${r.code} ${said(r)}; typed ${JSON.stringify(typedLines.map((t) => Buffer.byteLength(t.args[3])))} bytes; line ${JSON.stringify(line)}; claude ${JSON.stringify(e && [e.cwd, e.env.DCTR_ROLE, e.env.PATH])}`
  for (const [n, pathVar, what] of [['2am', [cbin, bin, ...pads, ...sys].join(':'), 'a PATH of more than 1,300 bytes'], ['2am2', SHORT_PATH, 'a short PATH, the known-good twin']]) {
    const f = fixture()
    const r = create(f, 'a', { env: { PATH: pathVar } })
    const typedLines = shimLog(f).filter((e) => e.args[0] === 'pane' && e.args[1] === 'run')
    const line = laneOf(read(f.laneLog), 'a')?.launch
    fs.rmSync(claudeLog, { force: true })
    spawnOk('env', ['-i', 'sh', '-c', line || 'false'], { encoding: 'utf8' })
    const e = rawLines(readOld(claudeLog)).map((l) => JSON.parse(l))[0]
    await test(`create with ${what}, under a herdr refusing a typed line over 1,024 bytes, exits 0 with its create line, types three lines none over 1,024 bytes, the first being the recorded launch line, which run under env -i starts claude in the worktree as role a with the create call's PATH (E15-D251)`, () => {
      const why = () => detail(() => shown(r, line, e, typedLines))
      assert.equal(r.code, 0)
      assert.ok(Boolean(line), why())
      assert.equal(typedLines.length, 3)
      assert.ok(typedLines.every((t) => Buffer.byteLength(t.args[3]) <= 1024 && t.at), why())
      assert.equal(typedLines[0].args[3], line)
      assert.ok(Boolean(e), why())
      assert.equal(fs.realpathSync(e.cwd), f.wt('a'))
      assert.equal(e.env.DCTR_ROLE, 'a')
      assert.equal(e.env.PATH, pathVar)
    })
  }
  // Without the command: the long PATH alone is over 1,024 bytes, and the shim refuses a 1,025-byte line and types a 1,024-byte one.
  const dir = path.join(tmp, 'shim-limit'); fs.mkdirSync(dir)
  const sh = (...a) => spawnOk(path.join(bin, 'herdr'), a, { encoding: 'utf8', env: { ...BASE_ENV, HERDR_SHIM_DIR: dir } })
  sh('tab', 'create')
  const over = sh('pane', 'run', 'p1', 'x'.repeat(1025)), at = sh('pane', 'run', 'p1', 'x'.repeat(1024))
  await test('without the command, the PATH of more than 1,300 bytes is over 1,024 bytes, and the herdr shim refuses a 1,025-byte typed line and types a 1,024-byte one', () => {
    const why = () => detail(() => `over ${over.status} ${JSON.stringify(over.stderr)}; at ${at.status}`)
    assert.ok(Buffer.byteLength([cbin, bin, ...pads, ...sys].join(':')) > 1024, why())
    assert.equal(over.status, 1)
    assert.ok(/over the 1024-byte limit/.test(over.stderr), why())
    assert.equal(at.status, 0)
  })
}

// ---------------------------------------------------------------- a launch file rewritten while it runs (R1-N3)

{
  // A claude that appends a tail line to the file tail-target names, as a rewrite while sh still reads that file would.
  const tbin = path.join(tmp, 'tail-bin'), target = path.join(tmp, 'tail-target'); fs.mkdirSync(tbin)
  fs.writeFileSync(path.join(tbin, 'claude'), `#!/bin/sh\nf=$(/bin/cat ${shq(target)})\nprintf '\\n/usr/bin/touch %s\\n' "$f.tail" >> "$f"\n`)
  fs.chmodSync(path.join(tbin, 'claude'), 0o755)
  const runTail = (file, line) => { fs.writeFileSync(target, file); fs.rmSync(`${file}.tail`, { force: true }); const r = spawnOk('env', ['-i', 'sh', '-c', line], { encoding: 'utf8' }); return { code: r.status, tail: fs.existsSync(`${file}.tail`), grew: read(file) } }
  const f = fixture()
  const r = create(f, 'a', { env: { PATH: [tbin, bin, ...SYS_PATH].join(':') } })
  const line = laneOf(read(f.laneLog), 'a')?.launch, file = path.join(f.run, 'launch/a.sh')
  const got = r.code === 0 && line ? runTail(file, line) : null
  await test('the launch file create writes, run by sh, does not run the touch line the claude it starts appends to it (R1-N3)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; line ${JSON.stringify(line)}; ${JSON.stringify(got)}`)
    assert.equal(r.code, 0)
    assert.equal(line, `sh ${shq(file)}`)
    assert.equal(got?.tail, false)
    assert.ok(/\/usr\/bin\/touch /.test(got.grew), why())
  })
  // Without the command: the same stub under a launch file written by hand, with and without exec.
  const dir = path.join(tmp, 'tail-proof'); fs.mkdirSync(dir)
  const plain = path.join(dir, 'plain.sh'), execd = path.join(dir, 'exec.sh')
  fs.writeFileSync(plain, `cd ${shq(dir)} && env PATH=${shq([tbin, ...SYS_PATH].join(':'))} claude\n`)
  fs.writeFileSync(execd, `cd ${shq(dir)} && exec env PATH=${shq([tbin, ...SYS_PATH].join(':'))} claude\n`)
  const p = runTail(plain, `sh ${shq(plain)}`), e = runTail(execd, `sh ${shq(execd)}`)
  await test('without the command, sh runs the line the stub appends to a launch file whose command has no exec, and not to one whose command is exec\'d', () => {
    const why = () => detail(() => JSON.stringify([p, e]))
    assert.equal(p.tail, true)
    assert.equal(e.tail, false)
    assert.ok(/\/usr\/bin\/touch /.test(e.grew), why())
  })
}

// ---------------------------------------------------------------- RESUME_LINE waits for the session /clear started (E15-D252)

{
  const resumeAt = (f) => shimLog(f).filter((e) => e.args[0] === 'pane' && e.args[1] === 'run' && e.args[3] === RESUME_LINE)
  const clears = (f) => shimLog(f).filter((e) => e.args[0] === 'pane' && e.args[1] === 'run' && e.args[3] === '/clear')
  for (const [n, mode, what] of [['2an', 'late-restore', 'whose pane reads idle under the launch session for three reads after /clear before it writes its restore file and holds the new session'], ['2an2', 'normal', 'whose pane writes its restore file and holds the new session at /clear, the known-good twin']]) {
    const f = fixture()
    const r = create(f, 'a', { env: { HERDR_SHIM_MODE: mode, PATH: SHORT_PATH } })
    const res = resumeAt(f)
    await test(`create ${what} exits 0 with its create line, types /clear and RESUME_LINE once each, and when RESUME_LINE is typed the restore file names s2, the session herdr reports, not the launch session s1 (E15-D252)`, () => {
      assert.equal(r.code, 0)
      assert.equal(laneLines(f).length, 1)
      assert.equal(laneLines(f).filter(Boolean).length, 1)
      assert.ok(LANE_LINE.test(laneLines(f)[0]), laneLines(f)[0])
      assert.equal(laneOf(read(f.laneLog), 'a')?.worktree, f.wt('a'))
      assert.equal(clears(f).length, 1)
      assert.equal(res.length, 1)
      assert.equal(res[0].at?.restore, 's2')
      assert.equal(res[0].at.session, 's2')
    })
  }
  // Without the command: the late pane reads idle under s1 with no restore file three times after /clear, then s2 with
  // its file; the no-restore pane never writes one; the normal pane writes it at /clear.
  const drive = (mode, reads) => {
    const dir = path.join(tmp, `shim-${mode}`); fs.mkdirSync(dir)
    const env = { ...BASE_ENV, HERDR_SHIM_DIR: dir, HERDR_SHIM_MODE: mode, HERDR_SHIM_RESTORE: JSON.stringify({ p1: path.join(dir, 'p1.restored') }) }
    const sh = (...a) => spawnOk(path.join(bin, 'herdr'), a, { encoding: 'utf8', env })
    sh('tab', 'create'); sh('pane', 'run', 'p1', 'launch'); sh('pane', 'get', 'p1'); sh('pane', 'get', 'p1'); sh('pane', 'run', 'p1', '/clear')
    const out = []
    for (let i = 0; i < reads; i++) { const g = JSON.parse(sh('pane', 'get', 'p1').stdout).result.pane; out.push([g.agent_status, g.agent_session?.value, read(path.join(dir, 'p1.restored')) && JSON.parse(read(path.join(dir, 'p1.restored'))).session_id]) }
    return JSON.stringify(out)
  }
  const late = drive('late-restore', 4), none = drive('no-restore', 6), normal = drive('normal', 3)
  await test('without the command, after /clear the late-restore shim pane reads idle s1 with no restore file three times and then idle s2 with a restore file naming s2, the no-restore pane reads s1 with no restore file throughout, and the normal pane names s2 from the first read', () => {
    assert.equal(late, JSON.stringify([['idle', 's1', null], ['idle', 's1', null], ['idle', 's1', null], ['idle', 's2', 's2']]))
    assert.equal(none, JSON.stringify(Array(6).fill(['working', 's1', null]).map((x, i) => (i < 2 ? x : ['idle', 's1', null]))))
    assert.equal(normal, JSON.stringify([['working', 's2', 's2'], ['working', 's2', 's2'], ['idle', 's2', 's2']]))
  })
}

// ---------------------------------------------------------------- the first resume (E15-D160)

{
  const R = fixture({ orchRecord: true })
  const r = create(R)
  const pane = laneOf(read(R.laneLog), 'a')?.pane
  const env = { ...BASE_ENV, PATH: `${bin}:${process.env.PATH}`, TMPDIR: childTmp, HERDR_ENV: '1', TERM_PROGRAM: 'herdr', HC_TERMINAL_ID: '', HERDR_PANE_ID: pane || 'none', HERDR_SHIM_DIR: R.shim }
  delete env.CLAUDE_PROJECT_DIR
  const before = shimLog(R).length
  const S = 'sess-first-resume'
  const restore = spawnOk('node', [path.join(HERE, 'dctr-restore.mjs')], { input: JSON.stringify({ hook_event_name: 'SessionStart', source: 'clear', session_id: S, transcript_path: path.join(tmp, 'S.jsonl'), cwd: R.wt('a') }), env, encoding: 'utf8' })
  let ctx = ''
  try { ctx = JSON.parse(restore.stdout).hookSpecificOutput.additionalContext } catch { /* none */ }
  const gate = spawnOk('node', [path.join(HERE, 'dctr-promptgate.mjs')], { input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: S, prompt: RESUME_LINE, cwd: R.wt('a') }), env, encoding: 'utf8' })
  await test('after create, the restore hook on /clear in the worktree injects from the worktree\'s own record and the prompt gate passes RESUME_LINE in that pane (E15-D160)', () => {
    const why = () => detail(() => `create ${r.code}; restore ${JSON.stringify(restore.stdout || restore.stderr)}; gate ${JSON.stringify(gate.stdout)}`)
    assert.equal(r.code, 0)
    assert.ok(ctx.includes(path.join(R.wt('a'), '.doctrine/records/a.md')), why())
    assert.equal(gate.status, 0)
    assert.equal(gate.stdout, '')
    assert.equal(shimLog(R).length, before)
  })
}

// ---------------------------------------------------------------- the merge worktree (E15-D163)

{
  const M = fixture({ branch: 'orch', handoffs: { merge: '.doctrine/records/merge.md' } })
  const tip = git(M.repo, 'rev-parse', 'main').out
  const r = lane(M, ['create', 'merge', M.repo, 'main', handoffOf(M, 'merge')])
  await test('create merge from a checkout on orch checks out the integration branch itself in the merge worktree, at its tip (E15-D163)', () => {
    assert.equal(r.code, 0)
    assert.equal(git(M.wt('merge'), 'symbolic-ref', '--short', 'HEAD').out, 'main')
    assert.equal(head(M.wt('merge')), tip)
  })
}

// ---------------------------------------------------------------- reset (E15-D123, E15-D165, L9)

{
  const R = fixture()
  create(R)
  const w = R.wt('a')
  const old = commitIn(w, 'lane.txt', 'lane work\n', 'lane commit')
  const r = lane(R, ['reset', 'a', R.base])
  const side = branches(R.repo).find((b) => b.endsWith(` ${old}`) && !b.startsWith('a '))
  await test('reset moves the worktree to the revision and keeps its old HEAD on a side branch it names (E15-D123)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; branches ${JSON.stringify(branches(R.repo))}`)
    assert.equal(r.code, 0)
    assert.equal(head(w), R.base)
    assert.ok(Boolean(side), why())
    assert.ok(r.out.includes(side.split(' ')[0]), why())
  })
  const lines = laneLines(R)
  await test('reset appends `<time> <caller> reset <role> <revision>` to lane.log, and laneOf still reads the create line', () => {
    const why = () => detail(() => JSON.stringify(lines))
    assert.equal(lines.length, 2)
    assert.equal(lines.filter(Boolean).length, 2)
    assert.ok(LANE_LINE.test(lines[1]), why())
    assert.equal(lines[1].split(' ').slice(1).join(' '), `orchestrator reset a ${R.base}`)
    assert.equal(laneOf(lines.join('\n'), 'a')?.worktree, w)
  })
}

// The memory-file resets: m changes the tracked memory file, k leaves it; each lane resets twice (L9).
const MEM = fixture({ handoffs: { a: '.doctrine/records/a.md', b: '.doctrine/records/b.md' } })
git(MEM.repo, 'checkout', '-q', '-b', 'revs')
const memM = commitIn(MEM.repo, 'SESSION_MEMORY.md', '# Session memory at m\n\n## Next Session Kickoff\nhandoff: docs/handoffs/m.md | state: open\n', 'm')
git(MEM.repo, 'checkout', '-q', '-b', 'revk', MEM.base)
const memK = commitIn(MEM.repo, 'other.txt', 'k\n', 'k')
git(MEM.repo, 'checkout', '-q', 'main')
create(MEM, 'a'); create(MEM, 'b')
const kept = {}
for (const role of ['a', 'b']) {
  const w = MEM.wt(role)
  commitIn(w, `${role}.txt`, `${role}\n`, `${role} commit`)
  append(path.join(w, 'SESSION_MEMORY.md'), `\nlane ${role} line one\nlane ${role} line two\n`)
  kept[role] = readBuf(path.join(w, "SESSION_MEMORY.md"))
}
for (const [role, rev, what] of [['a', memM, 'changes'], ['b', memK, 'leaves']]) {
  const w = MEM.wt(role)
  for (const [k, target] of [['first', rev], ['second', MEM.base]]) {
    const r = lane(MEM, ['reset', role, target])
    await test(`${k} reset of lane ${role} to ${k === 'first' ? (role === 'a' ? 'm' : 'k') : 'the base'}, a revision that ${k === 'first' ? what : role === 'a' ? 'restores' : 'leaves'} the tracked memory file: exit 0, HEAD there, the memory file byte for byte as the lane wrote it, marked S (E15-D165, L9)`, () => {
      assert.equal(r.code, 0)
      assert.equal(head(w), target)
      assert.equal(Buffer.compare(readBuf(path.join(w, "SESSION_MEMORY.md")), kept[role]), 0)
      assert.equal(git(w, 'ls-files', '-v', 'SESSION_MEMORY.md').out, 'S SESSION_MEMORY.md')
    })
  }
}

// Untracked and ignored memory files: the base does not track the path, u does.
const UNT = {}
for (const kind of ['untracked', 'ignored']) {
  const U = fixture({ memory: kind, handoffs: { c: '.doctrine/records/c.md' } })
  git(U.repo, 'checkout', '-q', '-b', 'revs')
  write(path.join(U.repo, 'SESSION_MEMORY.md'), '# memory tracked at u\n')
  git(U.repo, 'add', '-f', 'SESSION_MEMORY.md'); git(U.repo, 'commit', '-qm', 'u')
  const u = head(U.repo)
  const u2 = commitIn(U.repo, 'SESSION_MEMORY.md', '# memory tracked at u2\n', 'u2')
  git(U.repo, 'checkout', '-q', 'main')
  const rc = create(U, 'c')
  const w = U.wt('c')
  UNT[kind] = { U, u, u2, w }
  for (const [k, target] of [['first', u], ['second', u2], ['third', U.base]]) {
    append(path.join(w, 'SESSION_MEMORY.md'), `\nlane c line before the ${k} reset\n`)
    const copy = readBuf(path.join(w, 'SESSION_MEMORY.md'))
    const r = lane(U, ['reset', 'c', target])
    const lsv = git(w, 'ls-files', '-v', 'SESSION_MEMORY.md').out
    const to = { first: 'u, which tracks that path', second: 'u2, which changes the tracked file', third: 'the base again' }[k]
    await test(`${k} reset of a lane whose memory file is ${kind} at the base, to ${to}: exit 0, HEAD there, the memory file byte for byte${k === 'third' ? '' : ', marked S'} (E15-D165, E15-D215, L9)`, () => {
      assert.equal(rc.code, 0)
      assert.equal(r.code, 0)
      assert.equal(head(w), target)
      assert.equal(Buffer.compare(readBuf(path.join(w, 'SESSION_MEMORY.md')), copy), 0)
      assert.equal(lsv, k === 'third' ? '' : 'S SESSION_MEMORY.md')
    })
  }
}

// ---------------------------------------------------------------- archive and remove (E15-D61, D62, D124, D125)

/** A lane with one file of each kind: its record (ignored), a tracked unchanged handoff (committed), the memory file
 *  changed under skip-worktree, and an ignored evidence file beside the record. */
function seeded() {
  const f = fixture()
  create(f)
  const w = f.wt('a')
  git(w, 'add', 'docs/handoffs/a.md'); git(w, 'commit', '-qm', 'commit the handoff')
  append(path.join(w, 'SESSION_MEMORY.md'), '\nlane notes\n')
  write(path.join(w, '.doctrine/records/a/gate.out'), 'exit=0\n')
  append(path.join(w, '.doctrine/records/a.md'), '- round: 1 closed 2026-11-08T10:00:00Z at abc1234 blockers 0 alarm 0\n')
  const files = ['.doctrine/records/a.md', 'docs/handoffs/a.md', 'SESSION_MEMORY.md', '.doctrine/records/a/gate.out']
  return { f, w, files, lanes: path.join(f.repo, '.doctrine/records/lanes/a') }
}
const AR = seeded()
const rar = lane(AR.f, ['archive', 'a'])
const missing = AR.files.filter((x) => shaOld(path.join(AR.lanes, x)) !== shaOld(path.join(AR.w, x)) || !shaOld(path.join(AR.w, x)))
await test('archive copies the record, the tracked unchanged handoff, the skip-worktree memory file and the ignored evidence file into <Records>/lanes/a/ with equal sha256 (E15-D61, E15-D62)', () => {
  assert.equal(rar.code, 0)
  assert.equal(missing.length, 0)
})
const epicAfterArchive = read(path.join(AR.f.repo, 'docs/epics/E1.md'))
const rrm = lane(AR.f, ['remove', 'a'])
const epicAfter = read(path.join(AR.f.repo, 'docs/epics/E1.md')) || ''
const member = /^- phase build-a: (\S+)$/m.exec(epicAfter)?.[1]
const chk = spawnOk('node', [path.join(HERE, 'dctr-project.mjs'), 'check', AR.f.repo], { encoding: 'utf8' })
await test('archive repoints the member whose path names the lane\'s record, phase build-a for lane a, at the archived record: after remove, that line names the record under lanes/a/, the file exists, the - phase a line is unchanged, and dctr-project.mjs check exits 0 (E15-D124)', () => {
  const why = () => detail(() => `member ${member}; epic ${JSON.stringify(epicAfter.split('\n').filter((l) => l.startsWith('- phase')))}; check ${chk.status} ${JSON.stringify(chk.stdout + chk.stderr)}`)
  assert.notEqual(epicAfterArchive, EPIC('.claude/worktrees/a/.doctrine/records/a.md'))
  assert.equal(member, '.doctrine/records/lanes/a/.doctrine/records/a.md')
  assert.ok(exists(path.join(AR.f.repo, member)), why())
  assert.ok(epicAfter.split('\n').includes(`- phase a: ${OTHER}`), why())
  assert.equal(chk.status, 0)
})
await test('remove of a lane unchanged since its archive exits 0 and the worktree is gone, its branch kept (E15-D125)', () => {
  const why = () => detail(() => `exit ${rrm.code} ${said(rrm)}`)
  assert.equal(rrm.code, 0)
  assert.ok(!exists(AR.w), why())
  assert.ok(!git(AR.f.repo, 'worktree', 'list', '--porcelain').out.includes(AR.w), why())
  assert.ok(branches(AR.f.repo).some((b) => b.startsWith('a ')), why())
})
const arLines = laneLines(AR.f)
await test('archive and remove each append their own line to lane.log', () => {
  const why = () => detail(() => JSON.stringify(arLines))
  assert.equal(arLines.length, 3)
  assert.equal(arLines.filter(Boolean).length, 3)
  assert.ok(arLines.slice(1).every((l) => LANE_LINE.test(l)), why())
  assert.ok(arLines[1].endsWith(' orchestrator archive a'), why())
  assert.ok(arLines[2].endsWith(' orchestrator remove a'), why())
})

// ---------------------------------------------------------------- refusals make nothing

for (const [n, env, unset, why] of [['1a', {}, ['DCTR_ROLE'], 'no DCTR_ROLE'], ['1b', { DCTR_ROLE: 'a' }, [], 'role a'], ['1c', { DCTR_ROLE: 'merge' }, [], 'role merge']]) {
  const f = fixture()
  const r = create(f, 'a', { env, unset })
  await test(`create refuses unless runRole() is orchestrator (${why}), making no worktree or branch for the role, no herdr call and no lane.log change (L5)`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assertMadeNothing(f, 'a', r)
    assert.ok(r.err.includes('only the orchestrator runs this'), why())
  })
}
{
  const f = fixture()
  const r = create(f, 'a', { env: { DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'views') } })
  await test('contained (DCTR_VIEW_REQUEST_DIR set), create refuses, making no worktree or branch for the role, no herdr call and no lane.log change (L5)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assertMadeNothing(f, 'a', r)
    assert.ok(r.err.includes('a contained session makes no herdr pane'), why())
  })
}
// herdr-core (E20-D9a): herdr-app and hc are hooks/dctr-host.fake.mjs, in a bin of their own. Its model holds space S1
// whose tab T1 holds the orchestrator's terminal t17; it runs each created tab's argv as Herdr.app would (the launch
// line, then the shell hcArgv ends in), its hc get answers every terminal with the Claude Code status idle, and it logs
// every call. It does not play the restore hook, so a case writes the new terminal's restore file itself, under the
// children's TMPDIR, once the fake has logged the /clear sent to that terminal. The environment is the measured
// herdr-core terminal: HC_TERMINAL_ID t17 and TERM_PROGRAM=ghostty beside the HERDR_ENV=1 and HERDR_WORKSPACE_ID w1
// that lane() passes, as leaked (issue #108).
const coreBin = path.join(tmp, 'corebin'); fs.mkdirSync(coreBin)
for (const name of ['herdr-app', 'hc']) {
  fs.writeFileSync(path.join(coreBin, name), `#!/bin/sh\nexec ${shq(process.execPath)} ${shq(path.join(HERE, 'dctr-host.fake.mjs'))} "$0" "$@"\n`)
  fs.chmodSync(path.join(coreBin, name), 0o755)
}
/** `n` seeds the fake's ids, so each case's terminal is new and no earlier case's restore file names it. */
function coreFake(f, n = 1000) {
  const c = { state: path.join(f.root, 'core.json'), calls: path.join(f.root, 'core.calls') }
  write(c.state, JSON.stringify({ n, exec: true, splitFocuses: false, focus: { tab: 'T1', pane: 'P1' }, hcGet: { status: { app: 'claude-code', state: 'idle' } },
    spaces: [{ id: 'S1', name: 'proj', tabs: [{ id: 'T1', name: '1', panes: [{ pane: 'P1', terminal: 't17' }] }] }], terminals: { t17: 'live' } }))
  write(c.calls, '')
  c.env = { HC_TERMINAL_ID: 't17', TERM_PROGRAM: 'ghostty', DCTR_FAKE_STATE: c.state, DCTR_FAKE_CALLS: c.calls, DCTR_FAKE_OWNER: String(process.pid), PATH: `${coreBin}:${cbin}:${bin}:${process.env.PATH}` }
  c.log = () => rawLines(readOld(c.calls)).map((l) => JSON.parse(l))
  c.model = () => JSON.parse(readOld(c.state) ?? '{"spaces":[]}')
  c.tabs = () => c.model().spaces.flatMap((x) => x.tabs)
  return c
}
/** The restore file of terminal `t` as the restore hook writes it in a lane's session, under the children's TMPDIR. */
const coreRestore = (t) => { const prev = process.env.TMPDIR; process.env.TMPDIR = childTmp; try { return restoreFile(t) } finally { process.env.TMPDIR = prev } }
/** create a under herdr-core, spawned: once the fake logs an hc send of /clear, and `restore` is set, the restore file of
 *  the terminal it went to is written naming s2. Resolves to lane()'s result shape and the terminal /clear went to. */
function coreCreate(f, c, { restore = true, env = {} } = {}) {
  const e = { ...BASE_ENV, ...GIT_ENV, TMPDIR: childTmp, DCTR_ROLE: 'orchestrator', DCTR_RUN: f.run, HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1',
    HERDR_SHIM_DIR: f.shim, HERDR_SHIM_LANELOG: f.laneLog, CLAUDE_CONFIG_DIR: '/x', DCTR_LANE_TIMES: JSON.stringify({ poll: 5, ready: 1500 }), ...c.env, ...env }
  const logBefore = bytesOf(f.laneLog)
  return new Promise((resolve, reject) => {
    const child = spawn('node', [LANE, 'create', 'a', f.repo, f.base, handoffOf(f, 'a')], { cwd: f.repo, env: e })
    let out = '', err = '', cleared = null
    child.stdout.on('data', (d) => { out += d }); child.stderr.on('data', (d) => { err += d })
    const tick = setInterval(() => {
      if (cleared) return
      const sent = c.log().find((x) => x.bin === 'hc' && x.args[0] === 'send' && x.args[2] === '/clear')
      if (!sent) return
      cleared = sent.args[1]
      if (restore) write(coreRestore(cleared), JSON.stringify({ session_id: 's2', transcript_path: null }))
    }, 5)
    const kill = setTimeout(() => child.kill('SIGKILL'), 30000)
    child.on('error', (x) => { clearInterval(tick); clearTimeout(kill); reject(x) })
    child.on('close', (code, signal) => {
      clearInterval(tick); clearTimeout(kill)
      if (signal || code === null) return reject(new Error(`dctr-lane.mjs create under herdr-core did not exit: signal ${signal}`))
      SAID.push(err)
      resolve({ code, out, err, env: e, logBefore, logAfter: bytesOf(f.laneLog), cleared })
    })
  })
}
/** Closes every tab the fake made beyond T1, which ends the shell each lane terminal holds. */
const closeCoreTabs = (c) => { for (const t of c.tabs().filter((x) => x.id !== 'T1')) spawnSync(path.join(coreBin, 'herdr-app'), ['do', 'tab.close', '--id', t.id], { env: { ...BASE_ENV, ...c.env }, timeout: 10000 }) }
{
  const f = fixture(), c = coreFake(f)
  fs.rmSync(claudeLog, { force: true })
  const r = await coreCreate(f, c)
  const calls = c.log(), script = path.join(f.run, 'launch', 'a.sh'), launch = `sh ${shq(script)}`
  const tabNew = calls.filter((x) => x.bin === 'herdr-app' && x.args[1] === 'tab.new')
  const term = c.tabs().find((t) => t.name === 'dctr · a')?.panes[0]?.terminal ?? null
  const sends = calls.filter((x) => x.bin === 'hc' && x.args[0] === 'send').map((x) => x.args)
  const started = rawLines(readOld(claudeLog)).map((l) => JSON.parse(l))
  const getsBetween = calls.slice(calls.findIndex((x) => x.args[2] === '/clear') + 1, calls.findIndex((x) => x.args[2] === RESUME_LINE)).filter((x) => x.bin === 'hc' && x.args[0] === 'get').length
  closeCoreTabs(c)
  await test('under herdr-core (terminal t17 in space S1, HERDR_ENV and HERDR_WORKSPACE_ID w1 leaked), create a exits 0 with no stderr; one herdr-app tab.new in S1 named dctr · a in the worktree whose argv is hcArgv(the worktree, sh <run>/launch/a.sh), unfocused; no herdr call (E20-D9a)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)} ${JSON.stringify(calls)}`)
    assert.equal(r.code, 0, why())
    assert.equal(r.err, '', why())
    assert.deepStrictEqual(tabNew.map((x) => x.args), [['do', 'tab.new', '--space', 'S1', '--name', 'dctr · a', '--folder', f.wt('a'), '--argv', JSON.stringify(hcArgv(f.wt('a'), launch)), '--focus', 'false']], why())
    assert.equal(shimLog(f).length, 0, why())
  })
  await test('that herdr-core create sends exactly two lines to the new terminal by hc send, /clear and then RESUME_LINE, never the launch line, and reads the terminal at least once between them, while its restore file did not yet name s2', () => {
    assert.equal(typeof term, 'string')
    assert.deepStrictEqual(sends, [['send', term, '/clear'], ['send', term, RESUME_LINE]], JSON.stringify(calls))
    assert.equal(r.cleared, term)
    assert.ok(getsBetween >= 1, String(getsBetween))
  })
  await test('that herdr-core create appends one create line naming the terminal as the lane\'s pane, the worktree and the launch line, and the launch line ran from creation: claude started once in the worktree under HC_TERMINAL_ID the terminal', () => {
    const l = laneOf(readOld(f.laneLog), 'a')
    assert.equal(laneLines(f).length, 1)
    assert.deepStrictEqual(l && [l.caller, l.pane, l.worktree, l.launch], ['orchestrator', term, f.wt('a'), launch])
    assert.equal(started.length, 1, JSON.stringify(started.map((x) => x.cwd)))
    assert.equal(started[0]?.cwd, fs.realpathSync(f.wt('a')))
    assert.equal(started[0]?.env.HC_TERMINAL_ID, term)
  })
}
{
  const f = fixture(), c = coreFake(f, 2000)
  const r = await coreCreate(f, c, { restore: false })
  const calls = c.log(), script = path.join(f.run, 'launch', 'a.sh')
  const tab = calls.find((x) => x.bin === 'herdr-app' && x.args[1] === 'tab.new') ? 'T2001' : null
  const sends = calls.filter((x) => x.bin === 'hc' && x.args[0] === 'send').map((x) => x.args[2])
  await test('under herdr-core, a create whose new terminal\'s restore file never names a session fails after /clear naming the restore file, undoes in order (closes tab T2001, removes the worktree, deletes branch a, removes the launch file), never sends RESUME_LINE, and leaves lane.log as it was', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assert.equal(r.code, 1, why())
    assert.match(r.err, /^dctr-lane: create failed, the pane t\d+ did not read ready after \/clear, its restore file naming the session herdr reports there, within 1500ms; undid what it made \(/, why())
    assert.ok(r.err.endsWith(`(closed the tab ${tab}, removed the worktree ${f.wt('a')}, deleted the branch a, removed the launch file ${script}), and lane.log not written\n`), why())
    assert.deepStrictEqual(sends, ['/clear'])
    assert.deepStrictEqual(r.logAfter, r.logBefore)
    assert.ok(!exists(f.wt('a')) && !exists(script))
    assert.ok(!branches(f.repo).some((b) => b.startsWith('a ')))
    assert.deepStrictEqual(c.tabs().map((t) => t.id), ['T1'])
  })
}
// herdr-core's launch line runs from tab.new on, so a tab.new that fails leaving no tab id (a transport error after the
// terminal was made, or an empty reply, which cannot say whether one was) may leave the lane's session working: create
// removes nothing and names what it left (r5-F1). The undo of a failure carrying a tab id is the restore case above.
for (const [n, mode, what] of [[3000, 'after', 'fails as a transport error after making the terminal'], [3100, 'empty', 'answers {}']]) {
  const f = fixture(), c = coreFake(f, n)
  const r = await coreCreate(f, c, { restore: false, env: { DCTR_FAKE_FAIL: JSON.stringify({ 'herdr-app do tab.new': mode }) } })
  const calls = c.log(), script = path.join(f.run, 'launch', 'a.sh')
  closeCoreTabs(c)
  await test(`under herdr-core, when tab.new ${what}, create exits 1 removing nothing: no close sent, the worktree, branch a and the launch file still there and named as left in place beside "the lane may be running", nothing typed, and lane.log as it was (r5-F1)`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)} ${JSON.stringify(calls)}`)
    assert.equal(r.code, 1, why())
    assert.ok(r.err.includes('the lane may be running'), why())
    assert.ok(r.err.endsWith(`, so made the worktree ${f.wt('a')}, the branch a, the launch file ${script}, left in place, and lane.log not written\n`), why())
    assert.ok(!r.err.includes('undid'), why())
    assert.ok(!calls.some((x) => /close/.test(x.args[1] ?? '') || x.args[0] === 'send'), why())
    assert.ok(exists(f.wt('a')) && exists(script), why())
    assert.ok(branches(f.repo).some((b) => b.startsWith('a ')), why())
    assert.deepStrictEqual(r.logAfter, r.logBefore)
  })
  await test(`without the command, the herdr-core fixture's tab.new under DCTR_FAKE_FAIL ${mode} exits non-zero or answers no terminal, and ${mode === 'after' ? 'has made the tab and its terminal' : 'makes no tab'}`, () => {
    const g = fixture(), d = coreFake(g, n + 50)
    const res = spawnSync(path.join(coreBin, 'herdr-app'), ['do', 'tab.new', '--space', 'S1', '--name', 'x', '--folder', g.root, '--argv', JSON.stringify(['true']), '--focus', 'false'],
      { encoding: 'utf8', env: { ...BASE_ENV, ...d.env, DCTR_FAKE_FAIL: JSON.stringify({ 'herdr-app do tab.new': mode }) }, timeout: 10000 })
    let reply = null; try { reply = JSON.parse(res.stdout) } catch { /* no reply */ }
    assert.ok(res.status !== 0 || !reply?.terminal, res.stdout + res.stderr)
    assert.deepStrictEqual(d.tabs().length, mode === 'after' ? 2 : 1)
    if (mode === 'after') {
      const made = d.tabs().at(-1).panes[0]?.terminal
      assert.equal(d.model().terminals?.[made], 'live', JSON.stringify(d.model()))
    }
    closeCoreTabs(d)
  })
}
{
  const f = fixture(), c = coreFake(f)
  const r = create(f, 'a', { env: { ...c.env, HC_TERMINAL_ID: 't99' } })
  await test('under herdr-core in a terminal herdr-app ls does not list (HC_TERMINAL_ID t99), create refuses naming it, making no worktree or branch for the role, no herdr call, no tab.new and no lane.log change', () => {
    assertMadeNothing(f, 'a', r)
    assert.ok(r.err.includes('herdr-app ls could not place this terminal (HC_TERMINAL_ID t99) in a pane'), said(r))
    assert.ok(!c.log().some((x) => x.args[1] === 'tab.new'))
  })
}
{
  const f = fixture(), c = coreFake(f)
  const env = { ...BASE_ENV, ...c.env }
  const ls = JSON.parse(spawnSync(path.join(coreBin, 'herdr-app'), ['ls'], { encoding: 'utf8', env, timeout: 10000 }).stdout)
  const got = JSON.parse(spawnSync(path.join(coreBin, 'hc'), ['get', 't17'], { encoding: 'utf8', env, timeout: 10000 }).stdout)
  const sent = spawnSync(path.join(coreBin, 'hc'), ['send', 't17', '/clear'], { encoding: 'utf8', env, timeout: 10000 })
  await test('without the command, the herdr-core fixture lists t17 under S1, answers hc get t17 with the Claude Code status idle, logs an hc send and changes nothing on it, and its environment carries HC_TERMINAL_ID t17 and TERM_PROGRAM ghostty', () => {
    assert.ok(ls.spaces[0].id === 'S1' && ls.spaces[0].tabs[0].terminals.some((x) => x.terminal === 't17'))
    assert.deepStrictEqual(got.status, { app: 'claude-code', state: 'idle' })
    assert.equal(sent.status, 0)
    assert.deepStrictEqual(c.log().at(-1), { bin: 'hc', args: ['send', 't17', '/clear'] })
    assert.deepStrictEqual([c.env.HC_TERMINAL_ID, c.env.TERM_PROGRAM], ['t17', 'ghostty'])
  })
}

// The caller's role (E15-D201) and the lane.log grammar (E15-D186), on one lane: after a real create, each of reset,
// archive and remove is run as role a and with no role, which must refuse, and then as the orchestrator, which must
// complete, so the role is the only thing that can have refused it.
{
  const f = fixture()
  const t0 = new Date().toISOString()
  const rc = lane(f, ['create', 'a', f.repo, f.base, handoffOf(f)], { env: { DCTR_CALLER: 'orchestrator' } })
  const refused = [], completed = []
  for (const args of [['reset', 'a', f.base], ['archive', 'a'], ['remove', 'a']]) {
    for (const [env, unset] of [[{ DCTR_ROLE: 'a' }, []], [{}, ['DCTR_ROLE']]]) {
      const ls = git(f.repo, 'worktree', 'list', '--porcelain').out, lines = laneLines(f).length, linesNB = laneLines(f).filter(Boolean).length, calls = shimLog(f).length, logBytes = bytesOf(f.laneLog), herdrBytes = bytesOf(path.join(f.shim, 'log.jsonl'))
      const r = lane(f, args, { env, unset })
      refused.push({ args: args.join(' '), role: env.DCTR_ROLE ?? 'unset', code: r.code, held: { worktrees: git(f.repo, 'worktree', 'list', '--porcelain').out === ls, laneLog: laneLines(f).length === lines, laneLogNB: laneLines(f).filter(Boolean).length === linesNB, herdr: shimLog(f).length === calls, laneLogBytes: sameBytes(bytesOf(f.laneLog), logBytes), herdrLogBytes: sameBytes(bytesOf(path.join(f.shim, 'log.jsonl')), herdrBytes) } })
    }
    const r = lane(f, args, { env: { DCTR_CALLER: 'orchestrator' } })
    completed.push({ args: args.join(' '), code: r.code })
  }
  for (const [env, unset] of [[{ DCTR_ROLE: 'a' }, []], [{}, ['DCTR_ROLE']]]) {
    const ls = git(f.repo, 'worktree', 'list', '--porcelain').out, calls = shimLog(f).length, logBytes = bytesOf(f.laneLog), herdrBytes = bytesOf(path.join(f.shim, 'log.jsonl'))
    const r = create(f, 'b', { env, unset })
    refused.push({ args: 'create b', role: env.DCTR_ROLE ?? 'unset', code: r.code, held: { worktrees: git(f.repo, 'worktree', 'list', '--porcelain').out === ls, noWorktreeB: !exists(f.wt('b')), laneLog: laneLines(f).length === 4, laneLogNB: laneLines(f).filter(Boolean).length === 4, herdr: shimLog(f).length === calls, laneLogBytes: sameBytes(bytesOf(f.laneLog), logBytes), herdrLogBytes: sameBytes(bytesOf(path.join(f.shim, 'log.jsonl')), herdrBytes) } })
  }
  const t1 = new Date().toISOString()
  await test('reset, archive and remove of lane a and create of lane b each refuse as role a and with no role, exiting non-zero with the worktree list unchanged, lane.log and the herdr log unchanged byte for byte, and no worktree b; the orchestrator\'s create of a and its reset, archive and remove of a each exit 0 (E15-D201)', () => {
    assert.equal(rc.code, 0)
    for (const x of refused) {
      assert.notEqual(x.code, 0, `${x.args} as ${x.role}`)
      for (const [k, held] of Object.entries(x.held)) assert.ok(held, `${x.args} as ${x.role}: ${k} changed`)
    }
    for (const x of completed) assert.equal(x.code, 0, x.args)
  })
  const lines = laneLines(f), pane = shimLog(f).find((e) => e.made)?.made.pane
  const fields = lines.map((l) => LANE_LINE.exec(l))
  const launch = lines[0]?.split(' ').slice(6).join(' ')
  await test('create, reset, archive and remove for lane a with DCTR_CALLER=orchestrator append exactly four lines in that order, each a UTC time ending Z between a time read before the first call and one read after the last, orchestrator, its subcommand and a; the create line\'s next fields are the pane the shim made and the worktree, and the rest is the launch line (E15-D186, E15-D126)', () => {
    const why = () => detail(() => JSON.stringify({ t0, t1, lines }))
    assert.equal(lines.length, 4)
    assert.equal(lines.filter(Boolean).length, 4)
    assert.ok(fields.every((m, k) => m && m[1] >= t0 && m[1] <= t1 && m[2] === 'orchestrator' && m[3] === ['create', 'reset', 'archive', 'remove'][k] && m[4].split(' ')[0] === 'a'), why())
    assert.equal(lines[0].split(' ')[4], pane)
    assert.equal(lines[0].split(' ')[5], f.wt('a'))
    assert.equal(launch, `sh ${shq(path.join(f.run, 'launch/a.sh'))}`)
    assert.ok((read(path.join(f.run, 'launch/a.sh')) || '').startsWith(`cd '${f.wt('a')}' && exec env DCTR_ROLE='a' `), why())
    assert.ok((read(path.join(f.run, 'launch/a.sh')) || '').includes(' claude --model '), why())
    assert.ok(lines[1].endsWith(` reset a ${f.base}`), why())
    assert.ok(lines[2].endsWith(' archive a'), why())
    assert.ok(lines[3].endsWith(' remove a'), why())
  })
}

// The contained posture (E15-D202): each subcommand with DCTR_VIEW_REQUEST_DIR set calls herdr zero times.
{
  const f = fixture({ handoffs: { a: '.doctrine/records/a.md', b: '.doctrine/records/b.md' } })
  create(f)
  const calls = shimLog(f).length
  const views = { DCTR_VIEW_REQUEST_DIR: path.join(tmp, 'views') }
  const rs = [create(f, 'b', { env: views }), lane(f, ['reset', 'a', f.base], { env: views }), lane(f, ['archive', 'a'], { env: views }), lane(f, ['remove', 'a'], { env: views })]
  await test('contained, create, reset, archive and remove call herdr zero times (E15-D202)', () => {
    const why = () => detail(() => `codes ${rs.map((r) => r.code)}; calls ${calls} -> ${shimLog(f).length}`)
    assert.ok(calls > 0, why())
    assert.equal(shimLog(f).length, calls)
  })
}
for (const [n, rec, why, says] of [['1f', null, 'names no record', 'names no record'], ['1g', 'ABSOLUTE', 'names it by an absolute path, one inside the worktree', 'names its record by an absolute path'], ['1h', '../outside/a.md', 'names a path outside the worktree', 'names a record outside the worktree']]) {
  const f = fixture({ handoffs: { a: rec } })
  if (rec === 'ABSOLUTE') write(handoffOf(f), handoffText(path.join(f.wt('a'), '.doctrine/records/a.md')))
  const r = create(f)
  await test(`create refuses a handoff that ${why}, making no worktree or branch for the role, no herdr call and no lane.log change`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assertMadeNothing(f, 'a', r)
    assert.ok(r.err.includes(says), why())
  })
}
{
  const f = fixture()
  const bads = [['an unknown subcommand', ['move', 'a'], 'usage: create'], ['create with three arguments', ['create', 'a', f.repo, f.base], 'usage: create'], ['a base that is no commit', ['create', 'a', f.repo, 'no-such-rev', handoffOf(f)], 'no-such-rev is not a commit in'],
    ['a handoff that does not exist', ['create', 'a', f.repo, f.base, path.join(f.repo, 'docs/handoffs/none.md')], 'could not be read'], ['a role that is not a name', ['create', 'A b', f.repo, f.base, handoffOf(f)], 'is not a role name'],
    ['the role orchestrator', ['create', 'orchestrator', f.repo, f.base, handoffOf(f)], 'is not a role name'], ['a role that climbs out of .claude/worktrees', ['create', '../up', f.repo, f.base, handoffOf(f)], 'is not a role name']]
  for (const [why, args, says] of bads) {
    const r = lane(f, args)
    await test(`dctr-lane.mjs refuses ${why} in one dctr-lane: refused line, making no .claude, no herdr call and no lane.log line`, () => {
      const why = () => detail(() => `exit ${r.code} ${said(r)}`)
      assert.notEqual(r.code, 0)
      assert.equal(r.err.trim().split('\n').length, 1)
      assert.match(r.err, /^[^\n]*\n$/)
      assert.ok(r.err.startsWith('dctr-lane: refused, '), why())
      assert.ok(r.err.includes(says), why())
      assert.ok(!exists(path.join(f.repo, '.claude')), why())
      assert.equal(shimLog(f).length, 0)
      assert.equal(laneLines(f).length, 0)
      assert.equal(laneLines(f).filter(Boolean).length, 0)
    })
  }
  const r = create(f, 'a', { unset: ['HERDR_WORKSPACE_ID'] })
  await test('create refuses with no herdr workspace, making no worktree or branch for the role, no herdr call and no lane.log change', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assertMadeNothing(f, 'a', r)
    assert.ok(r.err.includes('no HERDR_WORKSPACE_ID'), why())
  })
}
{
  const f = fixture()
  create(f)
  const lsBefore = git(f.repo, 'worktree', 'list', '--porcelain').out, logBefore = shimLog(f).length
  const r = create(f)
  await test('a second create of a role refuses, the worktree list unchanged, lane.log one line and no herdr call', () => {
    assert.notEqual(r.code, 0)
    assert.equal(git(f.repo, 'worktree', 'list', '--porcelain').out, lsBefore)
    assert.equal(shimLog(f).length, logBefore)
    assert.equal(laneLines(f).length, 1)
    assert.equal(laneLines(f).filter(Boolean).length, 1)
  })
}

// The held integration branch (E15-D167): one repo whose checkout holds main; two repos, the companion holding the run.
{
  const one = fixture({ handoffs: { merge: '.doctrine/records/merge.md' } })
  const before = git(one.repo, 'worktree', 'list', '--porcelain').out
  const r = lane(one, ['create', 'merge', one.repo, 'main', handoffOf(one, 'merge')])
  // git worktree add refuses a held branch itself, making nothing, so only the refusal's text tells this check from git's.
  await test('create merge refuses while the repo\'s own checkout holds the integration branch: worktrees unchanged, no herdr call, no lane.log line (E15-D167)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assert.notEqual(r.code, 0)
    assert.ok(r.err.includes(`a worktree of ${one.repo} holds main`), why())
    assert.equal(git(one.repo, 'worktree', 'list', '--porcelain').out, before)
    assert.equal(shimLog(one).length, 0)
    assert.equal(laneLines(one).length, 0)
    assert.equal(laneLines(one).filter(Boolean).length, 0)
    assertLogKept(r)
  })
  const comp = fixture({ branch: 'orch', handoffs: { merge: '.doctrine/records/merge.md' } })
  const code = path.join(comp.root, 'code')
  git(comp.root, 'init', '-q', '-b', 'main', code); commitIn(code, 'x.txt', 'x\n', 'code base')
  const before2 = git(code, 'worktree', 'list', '--porcelain').out
  const r2 = lane(comp, ['create', 'merge', code, 'main', handoffOf(comp, 'merge')], { cwd: comp.repo })
  await test('create merge from a companion repo on orch refuses while the code repo\'s primary checkout holds the integration branch (E15-D167)', () => {
    const why = () => detail(() => `exit ${r2.code} ${said(r2)}`)
    assert.notEqual(r2.code, 0)
    assert.ok(r2.err.includes(`a worktree of ${code} holds main`), why())
    assert.equal(git(code, 'worktree', 'list', '--porcelain').out, before2)
    assert.equal(shimLog(comp).length, 0)
    assert.equal(laneLines(comp).length, 0)
    assert.equal(laneLines(comp).filter(Boolean).length, 0)
  })
}

// The failed create before RESUME_LINE (L6, L7, E15-D266): it closes the tab its own tab create returned, removes the
// worktree, deletes the lane's branch and the launch file, names what failed and that it undid it, writes no lane.log
// line, and the same create then succeeds.
const tabCloses = (f) => shimLog(f).filter((e) => e.args[0] === 'tab' && e.args[1] === 'close').map((e) => e.args[2])
const madeTabs = (f) => shimLog(f).filter((e) => e.made).map((e) => e.made.tab)
/** Asserts `r` failed with one stderr line naming its cause (`cause` in it, else any text) and that it undid what it made, and
 *  the tab closes, worktree, branch, launch file and lane.log show the undo. */
const assertUndone = (f, role, r, tabs, cause = '') => {
  assert.equal(r.code, 1)
  assert.equal(r.err.trim().split('\n').length, 1, said(r))
  assert.match(r.err, /^[^\n]*\n$/)
  assert.ok(new RegExp(`create failed, .*${cause.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}.*; undid what it made`).test(r.err), said(r))
  assert.ok(/create failed, [^;]+; undid/.test(r.err), said(r))
  assert.ok((r.out + r.err).includes(f.wt(role)), said(r))
  assert.ok(!exists(f.wt(role)), f.wt(role))
  assert.ok(!branches(f.repo).some((b) => b.startsWith(`${role} `)), JSON.stringify(branches(f.repo)))
  assert.ok(!exists(path.join(f.run, 'launch', `${role}.sh`)), 'the launch file is still there')
  assert.equal(JSON.stringify(tabCloses(f)), JSON.stringify(tabs))
  assert.equal(laneLines(f).length, 0)
  assert.equal(laneLines(f).filter(Boolean).length, 0)
  assertLogKept(r)
}
/** The items of the failure line's `made ..., left in place` list, or none. */
const leftNamed = (r) => /(?:; |, so )made (.*), left in place, and lane\.log not written\s*$/.exec(r.err)?.[1].split(', ') ?? []
/** Asserts `r` failed in one line, wrote no lane.log line, and its left-in-place list names exactly the things `keys` picks
 *  (wt, branch, pane, launch), each spelt from the fixture and the shim's tab create, while on disk, in git and in the
 *  shim log exactly those are still there: the worktree, the role's branch, the pane whose tab no close took down, the
 *  launch file. */
const assertLeftExactly = (f, role, r, keys) => {
  const pane = shimLog(f).find((e) => e.made)?.made.pane, script = path.join(f.run, 'launch', `${role}.sh`)
  const things = {
    wt: [`the worktree ${f.wt(role)}`, exists(f.wt(role))],
    branch: [`the branch ${role}`, branches(f.repo).some((b) => b.startsWith(`${role} `))],
    pane: [`the herdr pane ${pane}`, Boolean(pane) && !shimLog(f).some((e) => e.args[0] === 'tab' && e.args[1] === 'close' && !e.failed)],
    launch: [`the launch file ${script}`, exists(script)],
  }
  assert.equal(r.code, 1)
  assert.equal(r.err.trim().split('\n').length, 1, said(r))
  assert.match(r.err, /^[^\n]*\n$/)
  assert.equal(laneLines(f).length, 0)
  assert.equal(laneLines(f).filter(Boolean).length, 0)
  assertLogKept(r)
  assert.equal(JSON.stringify(leftNamed(r).sort()), JSON.stringify(keys.map((k) => things[k][0]).sort()))
  for (const [k, [, there]] of Object.entries(things)) assert.equal(there, keys.includes(k), `${k} there: ${there}`)
}
const assertOneLine = (r) => { assert.equal(r.code, 1); assert.equal(r.err.trim().split('\n').length, 1, said(r)); assert.match(r.err, /^[^\n]*\n$/); assertLogKept(r) }
/** Whether `s` holds `a` and, after it, `b`: literal text, so a path in either is matched whatever characters it holds. */
const inOrder = (s, a, b) => s.includes(a) && s.indexOf(b, s.indexOf(a) + a.length) >= 0
const FOR_LAUNCH = 'did not read ready for the launch line'
for (const [n, mode, typed, why, cause] of [['1n', 'get-fail', 0, 'pane get fails every read', FOR_LAUNCH], ['1o', 'get-empty', 0, 'pane get answers nothing', FOR_LAUNCH],
  ['1p', 'agent-before', 0, 'the new pane already reads agent_status idle with agent session old', FOR_LAUNCH], ['1q', 'stuck-after', 1, 'the pane never reads ready after the launch line', 'did not read ready after the launch line'],
  ['1bd', 'session-before', 0, 'the new pane reads agent_status unknown and already holds an agent session', FOR_LAUNCH],
  ['1be', 'idle-before', 0, 'the new pane holds no agent session and reads idle, not unknown', FOR_LAUNCH],
  ['1bw', 'no-restore', 2, 'the pane never writes its restore file or holds a new session after /clear (E15-D252, E15-D266)', 'did not read ready after /clear']]) {
  const f = fixture()
  const r = create(f, 'a', { env: { HERDR_SHIM_MODE: mode, PATH: SHORT_PATH } })
  const t = shimLog(f).filter((e) => e.args[0] === 'pane' && e.args[1] === 'run').length
  await test(`when ${why}, create exits 1, its stderr one line ending in a newline that holds ${JSON.stringify(cause)}, that it undid what it made, and the worktree; types ${typed} line${typed === 1 ? '' : 's'}, sends tab close for the one tab it made, removes the worktree, branch a and the launch file, and writes no lane.log line (L6, L7, E15-D266)`, () => {
    assert.equal(t, typed)
    assert.match(r.err, /^[^\n]*\n$/)
    assert.ok(r.err.includes(f.wt('a')), said(r))
    assertUndone(f, 'a', r, madeTabs(f), cause)
    assert.equal(madeTabs(f).length, 1)
  })
  const again = create(f, 'a', { env: { PATH: SHORT_PATH } })
  await test(`after the failed create when ${why}, the same create of that role, run with herdr answering normally (no HERDR_SHIM_MODE), succeeds and writes its create line (E15-D266)`, () => {
    const why = () => detail(() => `exit ${again.code} ${said(again)}`)
    assert.equal(again.code, 0)
    assert.ok(Boolean(laneOf(read(f.laneLog), 'a')), why())
  })
}
// The failed create (E15-D203, D205, D220, D266): herdr fails tab create after the worktree is made, so no tab is
// closed; the worktree and branch are removed, and the same create, tab create answering, then succeeds.
{
  const f = fixture()
  const r = create(f, 'a', { env: { HERDR_SHIM_MODE: 'tab-fail' } })
  const listed = git(f.repo, 'worktree', 'list', '--porcelain').out
  await test('a create whose tab create fails after the worktree is made appends no line to lane.log (E15-D203)', () => {
    const why = () => detail(() => JSON.stringify(read(f.laneLog)))
    assert.equal(laneLines(f).length, 0)
    assert.equal(laneLines(f).filter(Boolean).length, 0)
    assert.ok(!exists(f.laneLog), why())
  })
  await test('under HERDR_SHIM_MODE tab-fail, create a removes the worktree, which git worktree list no longer lists, and branch a, sending no tab close, in one line naming tab create\'s error (E15-D266)', () => {
    const why = () => detail(() => `${said(r)} ${listed}`)
    assertUndone(f, 'a', r, [], 'transport down')
    assert.ok(!listed.includes(`worktree ${f.wt('a')}\n`), why())
  })
  await test('under HERDR_SHIM_MODE tab-fail, create a exits non-zero (E15-D205)', () => {
    assert.notEqual(r.code, 0)
  })
  await test('under HERDR_SHIM_MODE tab-fail, create a\'s output names the worktree by its absolute path (E15-D220)', () => {
    const why = () => detail(() => said(r))
    assert.ok((r.out + r.err).includes(f.wt('a')), why())
  })
  const again = create(f, 'a')
  await test('the same create of the role, tab create answering, then succeeds and writes its create line (E15-D266)', () => {
    const why = () => detail(() => `exit ${again.code} ${said(again)}`)
    assert.equal(again.code, 0)
    assert.ok(Boolean(laneOf(read(f.laneLog), 'a')), why())
  })
}
// A failed create merge before RESUME_LINE removes its worktree and keeps the integration branch (E15-D266).
{
  const f = fixture({ branch: 'orch', handoffs: { merge: '.doctrine/records/merge.md' } })
  const tip = git(f.repo, 'rev-parse', 'main').out
  const r = lane(f, ['create', 'merge', f.repo, 'main', handoffOf(f, 'merge')], { env: { HERDR_SHIM_MODE: 'no-restore', PATH: SHORT_PATH } })
  await test('a create merge from a checkout on orch whose /clear never takes exits 1 saying it undid what it made, sends tab close for the one tab it made, removes its worktree and launch file, keeps the branch main at its tip, and writes no lane.log line (E15-D266)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assert.equal(r.code, 1)
    assert.ok(/undid what it made/.test(r.err), why())
    assert.ok(!exists(f.wt('merge')), why())
    assert.ok(!exists(path.join(f.run, 'launch', 'merge.sh')), why())
    assert.equal(git(f.repo, 'rev-parse', 'main').out, tip)
    assert.equal(madeTabs(f).length, 1)
    assert.equal(JSON.stringify(tabCloses(f)), JSON.stringify(madeTabs(f)))
    assert.equal(laneLines(f).length, 0)
    assert.equal(laneLines(f).filter(Boolean).length, 0)
    assertLogKept(r)
  })
}
// A tab close that fails, other than the tab being gone, removes nothing: the session in the tab may hold the worktree.
{
  const f = fixture()
  const r = create(f, 'a', { env: { HERDR_SHIM_MODE: 'no-restore', HERDR_SHIM_CLOSE: 'fail', PATH: SHORT_PATH } })
  await test('when the undo\'s tab close fails, create exits 1 naming the tab and leaves the worktree, branch a and the launch file (E15-D266)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; named ${JSON.stringify(leftNamed(r))}`)
    assert.equal(r.code, 1)
    assert.ok(r.err.includes('could not be closed'), why())
    assert.equal(madeTabs(f).length, 1)
    assert.ok(r.err.includes(`the tab ${madeTabs(f)[0]} could not be closed`), why())
    assert.ok(r.err.includes('left in place'), why())
    assert.ok(exists(f.wt('a')), why())
    assert.ok(branches(f.repo).some((b) => b.startsWith('a ')), why())
    assert.ok(exists(path.join(f.run, 'launch', 'a.sh')), why())
    assert.equal(tabCloses(f).length, 1)
    assert.equal(laneLines(f).length, 0)
    assert.equal(laneLines(f).filter(Boolean).length, 0)
    assertLeftExactly(f, 'a', r, ['wt', 'branch', 'pane', 'launch'])
  })
  const g = fixture()
  const rg = create(g, 'a', { env: { HERDR_SHIM_MODE: 'no-restore', HERDR_SHIM_CLOSE: 'gone', PATH: SHORT_PATH } })
  await test('when the undo\'s tab close answers tab_not_found, create removes the worktree, branch a and the launch file (E15-D266)', () => {
    assertUndone(g, 'a', rg, madeTabs(g))
  })
  const n = fixture()
  const rn = create(n, 'a', { env: { HERDR_SHIM_MODE: 'no-restore', HERDR_SHIM_NOTAB: '1', PATH: SHORT_PATH } })
  await test('when tab create answered a pane and no tab id, create sends no tab close and keeps the worktree, branch a and the launch file, naming them as left in place (E15-D266)', () => {
    const why = () => detail(() => `exit ${rn.code} ${said(rn)}; named ${JSON.stringify(leftNamed(rn))}`)
    assert.equal(rn.code, 1)
    assert.ok(rn.err.includes('no tab id'), why())
    assert.ok(rn.err.includes('left in place'), why())
    assert.ok(exists(n.wt('a')), why())
    assert.ok(branches(n.repo).some((b) => b.startsWith('a ')), why())
    assert.ok(exists(path.join(n.run, 'launch', 'a.sh')), why())
    assert.equal(tabCloses(n).length, 0)
    assertLeftExactly(n, 'a', rn, ['wt', 'branch', 'pane', 'launch'])
  })
  const noTab = spawnOk(path.join(bin, 'herdr'), ['tab', 'create'], { encoding: 'utf8', env: { ...BASE_ENV, HERDR_SHIM_DIR: fixture().shim, HERDR_SHIM_NOTAB: '1' } })
  await test('without the command, the shim\'s tab create under HERDR_SHIM_NOTAB answers a root pane and no tab', () => {
    const why = () => detail(() => noTab.stdout)
    assert.equal(noTab.status, 0)
    assert.ok(JSON.parse(noTab.stdout).result.root_pane?.pane_id, why())
    assert.ok(!JSON.parse(noTab.stdout).result.tab, why())
  })
  const shim = (close) => spawnOk(path.join(bin, 'herdr'), ['tab', 'close', 't1'], { encoding: 'utf8', env: { ...BASE_ENV, HERDR_SHIM_DIR: fixture().shim, HERDR_SHIM_CLOSE: close } })
  const [cf, cg, cn] = ['fail', 'gone', ''].map(shim)
  await test('without the command, the shim\'s tab close exits 1 with no not-found code under close=fail, exits 1 with tab_not_found under close=gone, and exits 0 otherwise', () => {
    const why = () => detail(() => JSON.stringify([cf.status, cf.stderr, cg.status, cg.stderr, cn.status]))
    assert.equal(cf.status, 1)
    assert.ok(!cf.stderr.includes('not_found'), why())
    assert.equal(cg.status, 1)
    assert.ok(cg.stderr.includes('"tab_not_found"'), why())
    assert.equal(cn.status, 0)
  })
}
// A create that fails at or after the call typing RESUME_LINE leaves what it made (E15-D267): lane.log a directory.
{
  const f = fixture()
  fs.mkdirSync(f.laneLog, { recursive: true })
  const r = create(f, 'a', { env: { PATH: SHORT_PATH } })
  const pane = shimLog(f).find((e) => e.made)?.made.pane, script = path.join(f.run, 'launch', 'a.sh')
  const resumes = shimLog(f).filter((e) => e.args[1] === 'run' && e.args[3] === RESUME_LINE).length
  await test('a create whose lane.log append fails after RESUME_LINE exits 1 naming the pane, the worktree and the launch file as left in place, sends no tab close, and keeps the worktree, branch a and the launch file (E15-D267)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; RESUME_LINE typed ${resumes}; named ${JSON.stringify(leftNamed(r))}`)
    assert.equal(r.code, 1)
    assert.ok(Boolean(pane), why())
    assert.ok([pane, f.wt('a'), script, 'left in place'].every((s) => r.err.includes(s)), why())
    assert.ok(!r.err.includes('undid'), why())
    assert.ok(!r.err.includes('; undid what it made'), why())
    assert.equal(resumes, 1)
    assert.equal(tabCloses(f).length, 0)
    assert.ok(exists(f.wt('a')), why())
    assert.ok(branches(f.repo).some((b) => b.startsWith('a ')), why())
    assert.ok(exists(script), why())
    assertLeftExactly(f, 'a', r, ['wt', 'branch', 'pane', 'launch'])
  })
  let code = null
  try { fs.appendFileSync(f.laneLog, 'x\n') } catch (e) { code = e.code }
  await test('without the command, appending to a lane.log that is a directory fails (EISDIR)', () => {
    assert.equal(code, 'EISDIR')
  })
}
// A failed send of RESUME_LINE, the line having reached the pane, leaves what create made (E15-D267).
{
  const f = fixture()
  const r = create(f, 'a', { env: { HERDR_SHIM_FAILRUN: RESUME_LINE, PATH: SHORT_PATH } })
  const pane = shimLog(f).find((e) => e.made)?.made.pane, script = path.join(f.run, 'launch', 'a.sh')
  const sends = shimLog(f).filter((e) => e.args[1] === 'run')
  await test('a create whose send of RESUME_LINE reaches the pane and then fails exits 1 naming the pane, the worktree and the launch file as left in place, sends no tab close, keeps the worktree, branch a and the launch file, and writes no lane.log line (E15-D267)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; sends ${JSON.stringify(sends.map((e) => [e.args[3]?.slice(0, 20), e.failed]))}; named ${JSON.stringify(leftNamed(r))}`)
    assert.equal(r.code, 1)
    assert.ok(Boolean(pane), why())
    assert.ok([pane, f.wt('a'), script, 'left in place'].every((s) => r.err.includes(s)), why())
    assert.ok(!r.err.includes('undid'), why())
    assert.ok(!r.err.includes('; undid what it made'), why())
    assert.equal(sends.length, 3)
    assert.equal(sends[2].args[3], RESUME_LINE)
    assert.ok(sends[2].failed, why())
    assert.equal(tabCloses(f).length, 0)
    assert.ok(exists(f.wt('a')), why())
    assert.ok(branches(f.repo).some((b) => b.startsWith('a ')), why())
    assert.ok(exists(script), why())
    assert.equal(laneLines(f).length, 0)
    assert.equal(laneLines(f).filter(Boolean).length, 0)
    assert.ok(!exists(f.laneLog), why())
    assertLeftExactly(f, 'a', r, ['wt', 'branch', 'pane', 'launch'])
    assertLogKept(r)
  })
  // Without the command: under the same variable the shim types the launch line and /clear with exit 0, and types RESUME_LINE into the pane (its count rises) and then exits 1.
  const g = fixture(), env = { ...BASE_ENV, HERDR_SHIM_DIR: g.shim, HERDR_SHIM_FAILRUN: RESUME_LINE }
  const call = (...a) => spawnOk(path.join(bin, 'herdr'), a, { encoding: 'utf8', env })
  const id = JSON.parse(call('tab', 'create').stdout).result.root_pane.pane_id
  const codes = ['sh x', '/clear', RESUME_LINE].map((l) => call('pane', 'run', id, l).status)
  const typedN = JSON.parse(read(path.join(g.shim, 'state.json'))).panes[id].typed
  await test('without the command, the HERDR_SHIM_FAILRUN shim answers the launch line and /clear with exit 0 and RESUME_LINE with exit 1, after typing all three into the pane', () => {
    assert.equal(JSON.stringify(codes), '[0,0,1]')
    assert.equal(typedN, 3)
  })
}
// An undo that stops at a later step: the tab close succeeds and the shim then breaks the worktree removal (a locked
// worktree), the branch deletion (a ref lock file) or the launch file's removal (a read-only launch directory). The
// line names each thing still there and nothing the undo removed.
const lockWt = (f, role) => ['git', '-C', f.repo, 'worktree', 'lock', f.wt(role)]
const lockRef = (f, role) => ['touch', path.join(f.repo, '.git/refs/heads', `${role}.lock`)]
const roLaunch = (f) => ['chmod', '555', path.join(f.run, 'launch')]
/** The exit status of each tab close's HERDR_SHIM_ONCLOSE child, in order. */
const oncloseStatuses = (f) => shimLog(f).filter((e) => e.args[0] === 'tab' && e.args[1] === 'close').map((e) => e.oncloseStatus)
/** Throws, as a fixture fault, when the shim logged that its HERDR_SHIM_ONCLOSE child did not run or was killed. */
const onCloseRan = (f) => { if (shimLog(f).some((e) => e.oncloseFailed)) throw new Error(`the HERDR_SHIM_ONCLOSE injection failed in ${f.shim}`) }
const undoStops = (role, onclose) => {
  const f = fixture({ branch: role === 'merge' ? 'orch' : 'main', handoffs: { [role]: `.doctrine/records/${role}.md` } })
  const r = lane(f, ['create', role, f.repo, role === 'merge' ? 'main' : f.base, handoffOf(f, role)],
    { env: { HERDR_SHIM_MODE: 'no-restore', HERDR_SHIM_ONCLOSE: JSON.stringify(onclose(f, role)), PATH: SHORT_PATH } })
  onCloseRan(f)
  return { f, r }
}
for (const [n, role, onclose, cause, keys, what] of [
  ['1cc', 'a', lockWt, 'the worktree could not be removed', ['wt', 'branch', 'launch'], 'the worktree cannot be removed, names the worktree, branch a and the launch file'],
  ['1cd', 'a', lockRef, 'the branch a could not be deleted', ['branch', 'launch'], 'branch a cannot be deleted, names branch a and the launch file'],
  ['1ce', 'a', roLaunch, 'the launch file could not be removed', ['launch'], 'the launch file cannot be removed, names the launch file'],
  ['1cf', 'merge', lockWt, 'the worktree could not be removed', ['wt', 'launch'], 'create merge\'s worktree (run from a checkout on orch) cannot be removed, names the worktree and the launch file and no branch'],
  ['1cf2', 'merge', roLaunch, 'the launch file could not be removed', ['launch'], 'create merge\'s launch file (run from a checkout on orch) cannot be removed, names the launch file and no branch']]) {
  const { f, r } = undoStops(role, onclose)
  await test(`when, after the undo sent tab close for its tab, ${what} as left in place, and nothing it removed`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; named ${JSON.stringify(leftNamed(r))}`)
    assert.ok(r.err.includes(cause), why())
    assert.equal(tabCloses(f).length, 1)
    assert.equal(madeTabs(f).length, 1)
    assert.deepStrictEqual(tabCloses(f), madeTabs(f))
    assert.deepStrictEqual(oncloseStatuses(f), [0])
    assertLeftExactly(f, role, r, keys)
  })
  if (exists(path.join(f.run, 'launch'))) fs.chmodSync(path.join(f.run, 'launch'), 0o755)
}
// The other paths that leave something, for create merge: no branch is ever named.
const resumeFailed = (f) => shimLog(f).some((e) => e.args[1] === 'run' && e.args[3] === RESUME_LINE && e.failed)
for (const [n, env, keys, what, says, cause] of [
  ['1cf3', { HERDR_SHIM_MODE: 'no-restore', HERDR_SHIM_CLOSE: 'fail' }, ['wt', 'pane', 'launch'], 'the undo\'s tab close fails', 'could not be closed', (f, r) => r.err.includes('could not be closed')],
  ['1cf4', { HERDR_SHIM_MODE: 'no-restore', HERDR_SHIM_NOTAB: '1' }, ['wt', 'pane', 'launch'], 'tab create answered a pane and no tab id', 'no tab id', (f, r) => r.err.includes('no tab id')],
  ['1cf5', { HERDR_SHIM_FAILRUN: RESUME_LINE }, ['wt', 'pane', 'launch'], 'the send of RESUME_LINE fails, as the herdr log records', 'create failed, herdr: timed out waiting for the reply; ', (f, r) => resumeFailed(f) && r.err.includes('create failed, herdr: timed out waiting for the reply; ') && !r.err.includes('undid') && !r.err.includes('; undid what it made')]]) {
  const f = fixture({ branch: 'orch', handoffs: { merge: '.doctrine/records/merge.md' } })
  const r = lane(f, ['create', 'merge', f.repo, 'main', handoffOf(f, 'merge')], { env: { ...env, PATH: SHORT_PATH } })
  await test(`when ${what}, create merge from a checkout on orch: its one line holds ${JSON.stringify(says)}${n === '1cf5' ? ' and not "; undid what it made"' : ''} and names the worktree, the pane and the launch file as left in place, and no branch`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; named ${JSON.stringify(leftNamed(r))}`)
    assert.ok(r.err.includes(says), why())
    assert.ok(cause(f, r), why())
    assertLeftExactly(f, 'merge', r, keys)
  })
}
// A wait that fails before the launch line or before /clear, with an undo that removes nothing: the launch file, written
// before the first wait, is named as left in place.
for (const [n, env, what, cause] of [
  ['1ck', { HERDR_SHIM_MODE: 'get-fail', HERDR_SHIM_CLOSE: 'fail' }, 'the pane never reads ready for the launch line and the undo\'s tab close fails', FOR_LAUNCH],
  ['1ck2', { HERDR_SHIM_MODE: 'stuck-after', HERDR_SHIM_NOTAB: '1' }, 'the pane never reads ready after the launch line and tab create answered no tab id', 'did not read ready after the launch line']]) {
  const f = fixture()
  const r = create(f, 'a', { env: { ...env, PATH: SHORT_PATH } })
  await test(`when ${what}, create's one line holds ${JSON.stringify(cause)} and names the worktree, branch a, the pane and the launch file as left in place`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; named ${JSON.stringify(leftNamed(r))}`)
    assert.ok(r.err.includes(cause), why())
    assertLeftExactly(f, 'a', r, ['wt', 'branch', 'pane', 'launch'])
  })
}
// The tab already gone (tab_not_found) and the worktree then not removable: the pane is gone, so the line never names it.
{
  const f = fixture()
  const r = create(f, 'a', { env: { HERDR_SHIM_MODE: 'no-restore', HERDR_SHIM_CLOSE: 'gone', HERDR_SHIM_ONCLOSE: JSON.stringify(lockWt(f, 'a')), PATH: SHORT_PATH } })
  onCloseRan(f)
  const pane = shimLog(f).find((e) => e.made)?.made.pane, script = path.join(f.run, 'launch', 'a.sh')
  const want = [`the worktree ${f.wt('a')}`, 'the branch a', `the launch file ${script}`]
  await test('when the undo\'s tab close answers tab_not_found and the worktree then cannot be removed, create names the worktree, branch a and the launch file as left in place and not the pane', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; named ${JSON.stringify(leftNamed(r))}`)
    assertOneLine(r)
    assert.ok(r.err.includes('the worktree could not be removed'), why())
    assert.deepStrictEqual(oncloseStatuses(f), [0])
    assert.ok(Boolean(pane), why())
    assert.ok(!r.err.includes(`the herdr pane ${pane}`), why())
    assert.equal(JSON.stringify(leftNamed(r).sort()), JSON.stringify(want.sort()))
    assert.ok(exists(f.wt('a')), why())
    assert.ok(branches(f.repo).some((b) => b.startsWith('a ')), why())
    assert.ok(exists(script), why())
    assert.equal(tabCloses(f).length, 1)
    assert.equal(laneLines(f).length, 0)
    assert.equal(laneLines(f).filter(Boolean).length, 0)
  })
}
// Without the command: each injection, run by the shim's tab close, makes the step it targets fail, and the step
// succeeds once the injection is taken away.
{
  const f = fixture(), env = { ...BASE_ENV, ...GIT_ENV, HERDR_SHIM_DIR: f.shim }
  const close = (argv) => { const st = spawnOk(path.join(bin, 'herdr'), ['tab', 'close', 't1'], { encoding: 'utf8', env: { ...env, HERDR_SHIM_ONCLOSE: JSON.stringify(argv) } }).status; onCloseRan(f); return st }
  git(f.repo, 'worktree', 'add', '-q', '-b', 'a', f.wt('a'), f.base)
  const c1 = close(lockWt(f, 'a')), rm1 = git(f.repo, 'worktree', 'remove', '--force', f.wt('a')).code, there1 = exists(f.wt('a'))
  git(f.repo, 'worktree', 'unlock', f.wt('a'))
  const rm2 = git(f.repo, 'worktree', 'remove', '--force', f.wt('a')).code
  await test('without the command, a worktree the shim\'s tab close locked survives git worktree remove --force, which removes it once unlocked', () => {
    const why = () => detail(() => JSON.stringify({ c1, rm1, there1, rm2 }))
    assert.equal(c1, 0)
    assert.notEqual(rm1, 0)
    assert.ok(there1, why())
    assert.equal(rm2, 0)
    assert.ok(!exists(f.wt('a')), why())
  })
  const c2 = close(lockRef(f, 'a')), d1 = git(f.repo, 'branch', '-D', 'a').code, kept1 = branches(f.repo).some((b) => b.startsWith('a '))
  fs.rmSync(path.join(f.repo, '.git/refs/heads/a.lock'))
  const d2 = git(f.repo, 'branch', '-D', 'a').code
  await test('without the command, a branch whose ref lock file the shim\'s tab close made survives git branch -D, which deletes it once the lock file is gone', () => {
    const why = () => detail(() => JSON.stringify({ c2, d1, kept1, d2 }))
    assert.equal(c2, 0)
    assert.notEqual(d1, 0)
    assert.ok(kept1, why())
    assert.equal(d2, 0)
    assert.ok(!branches(f.repo).some((b) => b.startsWith('a ')), why())
  })
  const script = path.join(f.run, 'launch', 'a.sh'); write(script, 'x\n')
  const c3 = close(roLaunch(f))
  let e1 = null; try { fs.rmSync(script, { force: true }) } catch (e) { e1 = e.code }
  const kept3 = exists(script)
  fs.chmodSync(path.dirname(script), 0o755)
  let e2 = null; try { fs.rmSync(script, { force: true }) } catch (e) { e2 = e.code }
  await test('without the command, a launch file whose directory the shim\'s tab close made read-only survives fs.rmSync with force, which removes it once the directory is writable', () => {
    const why = () => detail(() => JSON.stringify({ c3, e1, kept3, e2 }))
    assert.equal(c3, 0)
    assert.ok(Boolean(e1), why())
    assert.ok(kept3, why())
    assert.equal(e2, null)
    assert.ok(!exists(script), why())
  })
}
// A git worktree add that exits non-zero after making the worktree and the branch, as with a post-checkout hook that
// fails (git-lfs's, with git-lfs not on PATH), or after making the branch alone, as on a dangling link at the worktree
// path: create undoes what the add made, and only that, and the same create runs once the cause is gone.
const failHook = (f, body = 'echo post-checkout failed') => { const h = path.join(f.repo, '.git/hooks/post-checkout'); write(h, `#!/bin/sh\n${body}\nexit 1\n`); fs.chmodSync(h, 0o755); return h }
const LOCK_HOOK = 'git worktree lock "$PWD"'
const listed = (f, role) => git(f.repo, 'worktree', 'list', '--porcelain').out.includes(`worktree ${f.wt(role)}\n`)
{
  const f = fixture(), h = failHook(f)
  const r = create(f)
  await test('a create whose git worktree add exits 1 after making the worktree and branch a exits 1 with one create failed line naming the add, removes the worktree and branch a, calls herdr zero times and writes no lane.log line', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; branches ${JSON.stringify(branches(f.repo))}`)
    assertUndone(f, 'a', r, [], 'git worktree add failed')
    assert.ok(!r.err.includes('refused'), why())
    assert.ok(!r.err.includes('dctr-lane: refused, '), why())
    assert.equal(shimLog(f).length, 0)
    assert.ok(!listed(f, 'a'), why())
  })
  fs.rmSync(h)
  const again = create(f)
  await test('with the hook gone, the same create succeeds and writes its create line', () => {
    const why = () => detail(() => `exit ${again.code} ${said(again)}`)
    assert.equal(again.code, 0)
    assert.ok(Boolean(laneOf(read(f.laneLog), 'a')), why())
  })
}
{
  const f = fixture({ branch: 'orch', handoffs: { merge: '.doctrine/records/merge.md' } }), h = failHook(f)
  const tip = git(f.repo, 'rev-parse', 'refs/heads/main').out
  const r = lane(f, ['create', 'merge', f.repo, 'main', handoffOf(f, 'merge')])
  await test('a create merge from a checkout on orch whose git worktree add exits 1 after making the worktree exits 1 with one create failed line, removes the worktree, names no branch, keeps main a branch at its tip, calls herdr zero times and writes no lane.log line', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assertOneLine(r)
    assert.ok(inOrder(r.err, 'create failed, git worktree add failed ', `; undid what it made (removed the worktree ${f.wt('merge')})`), why())
    assert.ok(!r.err.includes('the branch'), why())
    assert.ok(!exists(f.wt('merge')), why())
    assert.ok(!listed(f, 'merge'), why())
    assert.equal(git(f.repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/main').out, tip)
    assert.equal(shimLog(f).length, 0)
    assert.equal(laneLines(f).length, 0)
    assert.equal(laneLines(f).filter(Boolean).length, 0)
  })
  fs.rmSync(h)
  const again = lane(f, ['create', 'merge', f.repo, 'main', handoffOf(f, 'merge')])
  await test('with the hook gone, the same create merge from a checkout on orch succeeds and writes its create line', () => {
    const why = () => detail(() => `exit ${again.code} ${said(again)}`)
    assert.equal(again.code, 0)
    assert.ok(Boolean(laneOf(read(f.laneLog), 'merge')), why())
  })
}
for (const [n, role, keys, what] of [['1ci', 'a', ['wt', 'branch'], 'the worktree and branch a'], ['1ci2', 'merge', ['wt'], 'the worktree and no branch']]) {
  const f = fixture({ branch: role === 'merge' ? 'orch' : 'main', handoffs: { [role]: `.doctrine/records/${role}.md` } })
  failHook(f, LOCK_HOOK)
  const tip = git(f.repo, 'rev-parse', 'refs/heads/main').out
  const r = lane(f, ['create', role, f.repo, role === 'merge' ? 'main' : f.base, handoffOf(f, role)])
  await test(`when git worktree add exits 1 after making a worktree its hook locked, create${role === 'merge' ? ' merge from a checkout on orch' : ''} cannot remove it and names ${what} as left in place, calling herdr zero times`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; named ${JSON.stringify(leftNamed(r))}`)
    assert.ok(r.err.includes('git worktree add failed'), why())
    assert.ok(r.err.includes('the worktree could not be removed'), why())
    assert.equal(shimLog(f).length, 0)
    assert.equal(git(f.repo, 'rev-parse', 'refs/heads/main').out, tip)
    assertLeftExactly(f, role, r, keys)
  })
}
{
  const f = fixture(), gone = path.join(f.root, 'gone')
  fs.mkdirSync(path.dirname(f.wt('a')), { recursive: true }); fs.symlinkSync(gone, f.wt('a'))
  const r = create(f)
  await test('a create whose worktree path is a dangling link, where git worktree add makes branch a and then fails on the path, exits 1 with one create failed line, deletes branch a, leaves the link as it was and names no worktree', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; branches ${JSON.stringify(branches(f.repo))}`)
    assertOneLine(r)
    assert.ok(/create failed, git worktree add failed .*; undid what it made \(deleted the branch a\)/.test(r.err), why())
    assert.ok(!r.err.includes('the worktree'), why())
    assert.ok(isLink(f.wt('a')), why())
    assert.equal(targetOf(f.wt('a')), gone)
    assert.ok(!branches(f.repo).some((b) => b.startsWith('a ')), why())
    assert.equal(shimLog(f).length, 0)
    assert.equal(laneLines(f).length, 0)
    assert.equal(laneLines(f).filter(Boolean).length, 0)
  })
}
{
  const f = fixture(), dot = path.join(f.repo, '.claude')
  fs.mkdirSync(dot); fs.chmodSync(dot, 0o555)
  const r = create(f)
  fs.chmodSync(dot, 0o755)
  await test('a create whose .claude directory is read-only, where git worktree add makes branch a and no worktree, exits 1 with one create failed line, deletes branch a and names no worktree', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; branches ${JSON.stringify(branches(f.repo))}`)
    assertOneLine(r)
    assert.ok(/create failed, git worktree add failed .*; undid what it made \(deleted the branch a\)/.test(r.err), why())
    assert.ok(!r.err.includes('the worktree'), why())
    assert.ok(!exists(f.wt('a')), why())
    assert.ok(!branches(f.repo).some((b) => b.startsWith('a ')), why())
    assert.equal(shimLog(f).length, 0)
    assert.equal(laneLines(f).length, 0)
    assert.equal(laneLines(f).filter(Boolean).length, 0)
  })
  const again = create(f)
  await test('with the directory writable again, the same create succeeds and writes its create line', () => {
    const why = () => detail(() => `exit ${again.code} ${said(again)}`)
    assert.equal(again.code, 0)
    assert.ok(Boolean(laneOf(read(f.laneLog), 'a')), why())
  })
}
// A worktree path create cannot read before the add (a .claude it cannot search, a worktrees that is a file): fs.existsSync
// reads both as absent, so only the read before the add meets them, and create refuses there, making nothing.
for (const [n, what, block, unblock] of [
  ['1cm', 'its .claude directory has no search permission', (f) => { fs.mkdirSync(path.join(f.repo, '.claude')); fs.chmodSync(path.join(f.repo, '.claude'), 0o000) }, (f) => fs.chmodSync(path.join(f.repo, '.claude'), 0o755)],
  ['1cn', 'its .claude/worktrees is a regular file', (f) => write(path.join(f.repo, '.claude/worktrees'), 'a file\n'), (f) => fs.rmSync(path.join(f.repo, '.claude/worktrees'), { force: true })]]) {
  const f = fixture()
  block(f)
  const r = create(f)
  unblock(f)
  await test(`a create where ${what} exits 1 with one line that starts dctr-lane: refused and names the worktree path, makes no branch a, calls herdr zero times and writes no lane.log line`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; branches ${JSON.stringify(branches(f.repo))}`)
    assertOneLine(r)
    assert.ok(r.err.startsWith('dctr-lane: refused, '), why())
    assert.ok(r.err.includes(f.wt('a')), why())
    assert.ok(!branches(f.repo).some((b) => b.startsWith('a ')), why())
    assert.equal(shimLog(f).length, 0)
    assert.equal(laneLines(f).length, 0)
    assert.equal(laneLines(f).filter(Boolean).length, 0)
  })
  const again = create(f)
  await test(`after the refusal where ${what}, with that undone, the same create succeeds and writes its create line`, () => {
    const why = () => detail(() => `exit ${again.code} ${said(again)}`)
    assert.equal(again.code, 0)
    assert.ok(Boolean(laneOf(read(f.laneLog), 'a')), why())
  })
}
// A repo that already holds a branch named merge, at a commit of its own: create merge never makes that branch, so no
// path of it deletes or names it, whether its add fails or a later step does.
const withMergeBranch = () => {
  const f = fixture({ branch: 'orch', handoffs: { merge: '.doctrine/records/merge.md' } })
  git(f.repo, 'checkout', '-q', '-b', 'merge')
  const at = commitIn(f.repo, 'merge-only.txt', 'on merge\n', 'merge only')
  git(f.repo, 'checkout', '-q', 'orch')
  return { f, at, tip: git(f.repo, 'rev-parse', 'refs/heads/main').out }
}
const assertMergeKept = (m) => {
  assert.equal(git(m.f.repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/merge').out, m.at)
  assert.equal(git(m.f.repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/main').out, m.tip)
}
const createMerge = (f, env = {}) => lane(f, ['create', 'merge', f.repo, 'main', handoffOf(f, 'merge')], { env: { ...env, PATH: SHORT_PATH } })
{
  const m = withMergeBranch(), h = failHook(m.f)
  const r = createMerge(m.f)
  await test('in a repo already holding a branch merge, a create merge from a checkout on orch whose git worktree add exits 1 after making the worktree names only the worktree as undone, never the branch merge, which stays at its commit, main at its tip', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; branches ${JSON.stringify(branches(m.f.repo))}`)
    assertOneLine(r)
    assert.ok(inOrder(r.err, 'create failed, git worktree add failed ', `; undid what it made (removed the worktree ${m.f.wt('merge')})`), why())
    assert.ok(!r.err.includes('the branch merge'), why())
    assert.ok(!exists(m.f.wt('merge')), why())
    assertMergeKept(m)
    assert.equal(shimLog(m.f).length, 0)
    assert.equal(laneLines(m.f).length, 0)
    assert.equal(laneLines(m.f).filter(Boolean).length, 0)
  })
  fs.rmSync(h)
  const again = createMerge(m.f)
  await test('with the hook gone, create merge from a checkout on orch in that repo succeeds and the branch merge stays at its commit', () => {
    const why = () => detail(() => `exit ${again.code} ${said(again)}; branches ${JSON.stringify(branches(m.f.repo))}`)
    assert.equal(again.code, 0)
    assert.ok(Boolean(laneOf(read(m.f.laneLog), 'merge')), why())
    assertMergeKept(m)
  })
}
{
  const m = withMergeBranch()
  const r = createMerge(m.f, { HERDR_SHIM_MODE: 'no-restore' })
  const script = path.join(m.f.run, 'launch', 'merge.sh')
  await test('in a repo already holding a branch merge, a create merge from a checkout on orch whose /clear never takes prints that it undid exactly closing the tab, removing the worktree and removing the launch file, sends tab close for that tab, removes both, never names the branch merge, which stays at its commit, main at its tip', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; branches ${JSON.stringify(branches(m.f.repo))}`)
    assertOneLine(r)
    assert.ok(r.err.includes(`; undid what it made (closed the tab ${madeTabs(m.f)[0]}, removed the worktree ${m.f.wt('merge')}, removed the launch file ${script})`), why())
    assert.ok(!r.err.includes('the branch merge'), why())
    assert.ok(!exists(m.f.wt('merge')), why())
    assert.ok(!exists(script), why())
    assert.equal(JSON.stringify(tabCloses(m.f)), JSON.stringify(madeTabs(m.f)))
    assertMergeKept(m)
    assert.equal(laneLines(m.f).length, 0)
    assert.equal(laneLines(m.f).filter(Boolean).length, 0)
  })
  const again = createMerge(m.f)
  await test('with /clear taking, create merge from a checkout on orch in that repo succeeds and the branch merge stays at its commit', () => {
    const why = () => detail(() => `exit ${again.code} ${said(again)}; branches ${JSON.stringify(branches(m.f.repo))}`)
    assert.equal(again.code, 0)
    assert.ok(Boolean(laneOf(read(m.f.laneLog), 'merge')), why())
    assertMergeKept(m)
  })
  const p = withMergeBranch()
  await test('without the command, a fresh fixture made as the two before it (a checkout on orch, a branch merge at a commit of its own) holds a branch merge at its recorded commit, other than main\'s, and main is the separate ref refs/heads/main', () => {
    const why = () => detail(() => JSON.stringify({ at: p.at, tip: p.tip, branches: branches(p.f.repo) }))
    assert.equal(git(p.f.repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/merge').out, p.at)
    assert.notEqual(p.at, p.tip)
    assert.equal(git(p.f.repo, 'rev-parse', '--symbolic-full-name', 'main').out, 'refs/heads/main')
    assert.ok(branches(p.f.repo).some((b) => b.startsWith('merge ')), why())
    assert.ok(!exists(p.f.wt('merge')), why())
  })
}
// The same repo, create merge failing at or after RESUME_LINE: its left-in-place list is what it made, never that
// branch. assertLeftExactly reads any branch merge as one create made, so the list and the disk are checked here directly.
for (const [n, what, setup, env] of [
  ['1cq', 'send of RESUME_LINE reaches the pane and then fails', () => {}, { HERDR_SHIM_FAILRUN: RESUME_LINE }],
  ['1cr', 'lane.log append fails after RESUME_LINE', (f) => fs.mkdirSync(f.laneLog, { recursive: true }), {}]]) {
  const m = withMergeBranch()
  setup(m.f)
  const r = createMerge(m.f, env)
  const pane = shimLog(m.f).find((e) => e.made)?.made.pane, script = path.join(m.f.run, 'launch', 'merge.sh')
  const resumes = shimLog(m.f).filter((e) => e.args[1] === 'run' && e.args[3] === RESUME_LINE).length
  const want = [`the worktree ${m.f.wt('merge')}`, `the herdr pane ${pane}`, `the launch file ${script}`]
  await test(`in a repo already holding a branch merge, a create merge from a checkout on orch whose ${what} names exactly the worktree, the pane and the launch file as left in place, never the branch merge, sends no tab close, keeps all three, and the branch merge stays at its commit, main at its tip`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; named ${JSON.stringify(leftNamed(r))}; branches ${JSON.stringify(branches(m.f.repo))}`)
    assertOneLine(r)
    assert.ok(Boolean(pane), why())
    assert.equal(resumes, 1)
    assert.ok(!r.err.includes('the branch merge'), why())
    assert.ok(!r.err.includes('undid'), why())
    assert.ok(!r.err.includes('; undid what it made'), why())
    assert.equal(JSON.stringify(leftNamed(r).sort()), JSON.stringify(want.sort()))
    assert.ok(exists(m.f.wt('merge')), why())
    assert.ok(exists(script), why())
    assert.equal(tabCloses(m.f).length, 0)
    assert.equal(laneLines(m.f).length, 0)
    assert.equal(laneLines(m.f).filter(Boolean).length, 0)
    assertMergeKept(m)
  })
}
// Without the command: each fixture's git worktree add alone exits non-zero and leaves what the cases above say it made.
{
  const has = (f, b) => branches(f.repo).some((x) => x.startsWith(`${b} `))
  const f = fixture(); failHook(f)
  const add = git(f.repo, 'worktree', 'add', '--quiet', '-b', 'a', f.wt('a'), f.base)
  await test('without the command, git worktree add -b a in a repo whose post-checkout hook exits 1 exits non-zero and leaves the worktree, listed, and branch a', () => {
    const why = () => detail(() => JSON.stringify(add))
    assert.notEqual(add.code, 0)
    assert.ok(exists(f.wt('a')), why())
    assert.ok(listed(f, 'a'), why())
    assert.ok(has(f, 'a'), why())
  })
  const g = fixture({ branch: 'orch' }); failHook(g)
  const tip = git(g.repo, 'rev-parse', 'refs/heads/main').out
  const addM = git(g.repo, 'worktree', 'add', '--quiet', g.wt('merge'), 'main')
  await test('without the command, git worktree add of main, from a checkout on orch in a repo whose post-checkout hook exits 1, exits non-zero and leaves the worktree, listed, and main at its tip', () => {
    const why = () => detail(() => JSON.stringify(addM))
    assert.notEqual(addM.code, 0)
    assert.ok(exists(g.wt('merge')), why())
    assert.ok(listed(g, 'merge'), why())
    assert.equal(git(g.repo, 'rev-parse', 'refs/heads/main').out, tip)
  })
  const l = fixture(); failHook(l, LOCK_HOOK)
  const addL = git(l.repo, 'worktree', 'add', '--quiet', '-b', 'a', l.wt('a'), l.base), rmL = git(l.repo, 'worktree', 'remove', '--force', l.wt('a'))
  await test('without the command, under the locking hook git worktree add exits non-zero and git worktree remove --force then fails, the worktree and branch a still there', () => {
    const why = () => detail(() => JSON.stringify({ addL, rmL }))
    assert.notEqual(addL.code, 0)
    assert.notEqual(rmL.code, 0)
    assert.ok(exists(l.wt('a')), why())
    assert.ok(has(l, 'a'), why())
  })
  const d = fixture(), gone = path.join(d.root, 'gone')
  fs.mkdirSync(path.dirname(d.wt('a')), { recursive: true }); fs.symlinkSync(gone, d.wt('a'))
  const addD = git(d.repo, 'worktree', 'add', '--quiet', '-b', 'a', d.wt('a'), d.base)
  await test('without the command, git worktree add -b a onto a dangling link exits non-zero, makes branch a and leaves the link as it was', () => {
    const why = () => detail(() => JSON.stringify(addD))
    assert.notEqual(addD.code, 0)
    assert.ok(has(d, 'a'), why())
    assert.ok(fs.lstatSync(d.wt('a')).isSymbolicLink(), why())
    assert.equal(fs.readlinkSync(d.wt('a')), gone)
    assert.ok(!exists(d.wt('a')), why())
  })
  const o = fixture(), dot = path.join(o.repo, '.claude')
  fs.mkdirSync(dot); fs.chmodSync(dot, 0o555)
  const addO = git(o.repo, 'worktree', 'add', '--quiet', '-b', 'a', o.wt('a'), o.base)
  fs.chmodSync(dot, 0o755)
  for (const [n, code, what, block] of [['3cm', 'EACCES', 'whose .claude is at mode 000', (f) => { fs.mkdirSync(path.join(f.repo, '.claude')); fs.chmodSync(path.join(f.repo, '.claude'), 0o000) }],
    ['3cn', 'ENOTDIR', 'whose .claude/worktrees is a regular file', (f) => write(path.join(f.repo, '.claude/worktrees'), 'a file\n')]]) {
    const q = fixture()
    block(q)
    let thrown = null; try { fs.lstatSync(q.wt('a'), { throwIfNoEntry: false }) } catch (e) { thrown = e.code }
    const seen = fs.existsSync(q.wt('a'))
    fs.chmodSync(path.join(q.repo, '.claude'), 0o755)
    await test(`without the command, in a fixture ${what}, fs.lstatSync of the worktree path throws ${code} while fs.existsSync reads it as absent`, () => {
      assert.equal(thrown, code)
      assert.equal(seen, false)
    })
  }
  await test('without the command, git worktree add -b a under a read-only .claude directory exits non-zero, makes branch a and no worktree', () => {
    const why = () => detail(() => JSON.stringify(addO))
    assert.notEqual(addO.code, 0)
    assert.ok(has(o, 'a'), why())
    assert.ok(!fs.lstatSync(o.wt('a'), { throwIfNoEntry: false }), why())
    assert.ok(!listed(o, 'a'), why())
  })
}
// DCTR_LANE_TIMES overrides poll and ready (E15-D266): a pane that never reads ready after /clear is read once per
// poll from the first read until ready ms have passed, ready/poll + 1 reads, and each setting gives its own count.
{
  const reads = (times) => {
    const f = fixture()
    // the timeout ends a run whose wait ignores ready, which would otherwise poll for the five-minute default
    const r = create(f, 'a', { env: { HERDR_SHIM_MODE: 'no-restore', PATH: SHORT_PATH, DCTR_LANE_TIMES: JSON.stringify(times) }, timeout: 60000 })
    const log = shimLog(f), at = log.findIndex((e) => e.args[1] === 'run' && e.args[3] === '/clear')
    return { code: r.code, signal: r.signal, clearAt: at, gets: log.slice(at + 1).filter((e) => e.args[1] === 'get').length, said: r.err.trim().slice(0, 200) }
  }
  const a = reads({ poll: 40, ready: 400 }), b = reads({ poll: 150, ready: 600 })
  await test('DCTR_LANE_TIMES sets poll and ready: under HERDR_SHIM_MODE no-restore, whose pane never reads ready after /clear, create reads it 11 times after /clear at poll 40 ready 400 and 5 times at poll 150 ready 600, exiting 1 with stderr holding within 400ms and within 600ms (E15-D266)', () => {
    const why = () => detail(() => JSON.stringify({ a, b }))
    // a run killed by the 60 s watchdog has no exit code to judge: a fixture fault, thrown after its read count
    const exited = (x, ready) => { if (x.signal) throw new Error(`create at ready ${ready} was killed by ${x.signal} after ${x.gets} reads`) }
    assert.ok(a.clearAt >= 0, why())
    assert.equal(a.gets, 11)
    exited(a, 400)
    assert.equal(a.code, 1)
    assert.ok(a.said.includes('within 400ms'), why())
    assert.ok(b.clearAt >= 0, why())
    assert.equal(b.gets, 5)
    exited(b, 600)
    assert.equal(b.code, 1)
    assert.ok(b.said.includes('within 600ms'), why())
  })
}

// Tabs (E15-D200): the merge session and a lane, each in a tab of its own, no pane split.
{
  const f = fixture({ branch: 'orch', handoffs: { a: '.doctrine/records/a.md', merge: '.doctrine/records/merge.md' } })
  const rm = lane(f, ['create', 'merge', f.repo, 'main', handoffOf(f, 'merge')]), ra = create(f)
  const log = shimLog(f), made = log.filter((e) => e.made).map((e) => e.made)
  const tabOf = (role) => made.find((m) => m.pane === laneOf(read(f.laneLog), role)?.pane)?.tab
  await test('from a checkout on orch, create merge and create a each make one tab create call and no pane split, and the two panes sit in two different tabs (E15-D200, L4)', () => {
    const why = () => detail(() => JSON.stringify(log.map((e) => [e.args.slice(0, 3), e.made])))
    assert.equal(rm.code, 0)
    assert.equal(ra.code, 0)
    assert.equal(log.filter((e) => e.args[0] === 'tab' && e.args[1] === 'create').length, 2)
    assert.ok(!log.some((e) => e.args[0] === 'pane' && e.args[1] === 'split'), why())
    assert.ok(Boolean(tabOf('merge')), why())
    assert.ok(Boolean(tabOf('a')), why())
    assert.notEqual(tabOf('merge'), tabOf('a'))
  })
}

{
  const f = fixture({ handoffs: { a: 'src.txt/a.md' } })
  const r = create(f)
  await test('a create whose record cannot be written after the worktree is made calls herdr zero times, names the worktree, removes it and branch a, and writes no lane.log line (L6, L8, E15-D266)', () => {
    assert.equal(shimLog(f).length, 0)
    assertUndone(f, 'a', r, [])
  })
}

// The dirty reset (E15-D165).
{
  const f = fixture()
  create(f)
  const w = f.wt('a')
  const c = commitIn(w, 'lane.txt', 'lane\n', 'lane commit')
  append(path.join(w, 'src.txt'), 'uncommitted\n')
  const before = branches(f.repo)
  const r = lane(f, ['reset', 'a', f.base])
  await test('reset refuses while a tracked file other than the memory file is modified: HEAD unmoved, the change kept, no new branch, no lane.log line (E15-D165)', () => {
    assert.notEqual(r.code, 0)
    assert.equal(head(w), c)
    assert.equal(read(path.join(w, 'src.txt')), 'source\nuncommitted\n')
    assert.equal(JSON.stringify(branches(f.repo)), JSON.stringify(before))
    assert.equal(laneLines(f).length, 1)
    assert.equal(laneLines(f).filter(Boolean).length, 1)
    assertLogKept(r)
  })
  const none = lane(f, ['reset', 'b', f.base])
  const arc = lane(f, ['archive', 'b']), rem = lane(f, ['remove', 'b'])
  await test('reset, archive and remove refuse a role with no create line', () => {
    assert.notEqual(none.code, 0)
    assert.notEqual(arc.code, 0)
    assert.notEqual(rem.code, 0)
    assert.equal(laneLines(f).length, 1)
    assert.equal(laneLines(f).filter(Boolean).length, 1)
  })
  const early = lane(f, ['remove', 'a'])
  await test('remove of a lane never archived, whose src.txt holds the uncommitted edit the refused reset kept and whose epic\'s line 18 still names its live record, exits non-zero with stderr naming docs/epics/E1.md:18 as still naming the live record of a; the worktree kept and lane.log one line', () => {
    const why = () => detail(() => `exit ${early.code} ${said(early)}`)
    assert.notEqual(early.code, 0)
    assert.equal(early.err, `dctr-lane: refused, ${path.join(f.repo, 'docs/epics/E1.md')}:18 still names the live record of a, so no archive repointed it\n`)
    assert.ok(exists(w), why())
    assert.equal(laneLines(f).length, 1)
    assert.equal(laneLines(f).filter(Boolean).length, 1)
  })
}

// The remove twins (E15-D125): changed evidence, changed memory file, each after the archive with no commit.
const TWINS = {}
for (const [n, file, why] of [['1w', '.doctrine/records/a/gate.out', 'ignored evidence file gains a line'], ['1x', 'SESSION_MEMORY.md', 'skip-worktree memory file changes']]) {
  const s = seeded()
  lane(s.f, ['archive', 'a'])
  append(path.join(s.w, file), 'written after the archive\n')
  TWINS[n] = { s, file }
  const r = lane(s.f, ['remove', 'a'])
  await test(`remove refuses a lane whose ${why} after its archive, the worktree still there (E15-D125)`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assert.notEqual(r.code, 0)
    assert.ok(exists(s.w), why())
    assert.equal(laneLines(s.f).length, 2)
    assert.equal(laneLines(s.f).filter(Boolean).length, 2)
  })
}
{
  const s = seeded()
  lane(s.f, ['archive', 'a'])
  write(path.join(s.w, 'new-source.txt'), 'never committed\n')
  const r = lane(s.f, ['remove', 'a'])
  await test('remove refuses a lane holding an untracked file the archive does not hold, the worktree still there', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assert.notEqual(r.code, 0)
    assert.ok(exists(path.join(s.w, 'new-source.txt')), why())
  })
}
// Files git status cannot show (LR2): an ignored file outside the record's directory, and a tracked file hidden by
// skip-worktree, each written after the archive.
const HIDDEN = {}
for (const [n, file, why, prep] of [['1y2', '.claude/scratch.txt', 'an ignored file outside its record\'s directory', null],
  ['1y3', 'src.txt', 'a tracked file hidden by skip-worktree', (w) => git(w, 'update-index', '--skip-worktree', 'src.txt')],
  ['1y4', 'aSESSION_MEMORY.md', 'a tracked aSESSION_MEMORY.md, a name ending in the memory file\'s', (w) => commitIn(w, 'aSESSION_MEMORY.md', 'v1\n', 'track it')]]) {
  const s = seeded()
  if (prep) prep(s.w)
  lane(s.f, ['archive', 'a'])
  append(path.join(s.w, file), 'written after the archive\n')
  HIDDEN[n] = { s, file, st: git(s.w, 'status', '--porcelain', '--untracked-files=all').out }
  const r = lane(s.f, ['remove', 'a'])
  await test(`remove refuses a lane holding ${why}, written after its archive, the worktree still there`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assert.notEqual(r.code, 0)
    assert.ok(exists(path.join(s.w, file)), why())
    assert.equal(laneLines(s.f).length, 2)
    assert.equal(laneLines(s.f).filter(Boolean).length, 2)
  })
}

// Uncommitted changes to tracked files, made before the archive, which a merge of the kept branch would lack (L1).
for (const [n, why, change, kept] of [
  ['1y5', 'a modified tracked src.txt', (w) => append(path.join(w, 'src.txt'), 'uncommitted\n'), (w) => read(path.join(w, 'src.txt')) === 'source\nuncommitted\n'],
  ['1y6', 'a deleted tracked src.txt', (w) => fs.rmSync(path.join(w, 'src.txt'), { force: true }), (w) => !exists(path.join(w, 'src.txt'))],
  ['1y7', 'a src.txt change skip-worktree hides', (w) => { git(w, 'update-index', '--skip-worktree', 'src.txt'); append(path.join(w, 'src.txt'), 'hidden\n') }, (w) => read(path.join(w, 'src.txt')) === 'source\nhidden\n']]) {
  const s = seeded()
  change(s.w)
  const ra = lane(s.f, ['archive', 'a'])
  const r = lane(s.f, ['remove', 'a'])
  await test(`remove refuses a lane holding ${why}, uncommitted before its archive, the worktree and the change kept (L1)`, () => {
    const why = () => detail(() => `archive ${ra.code}; remove ${r.code} ${said(r)}`)
    assert.equal(ra.code, 0)
    assert.notEqual(r.code, 0)
    assert.ok(/dctr-lane: refused/.test(r.err), why())
    assert.ok(exists(s.w), why())
    assert.ok(kept(s.w), why())
    assert.equal(laneLines(s.f).length, 2)
    assert.equal(laneLines(s.f).filter(Boolean).length, 2)
  })
}

// A lane whose listings run past execFileSync's default 1 MB buffer (S3): 6000 untracked files with 200-character names.
const BULK = Array.from({ length: 6000 }, (_, i) => `bulk/${'x'.repeat(190)}${String(i).padStart(5, '0')}.txt`)
{
  const f = fixture()
  create(f)
  const w = f.wt('a')
  for (const b of BULK) write(path.join(w, b), 'bulk\n')
  const rs = lane(f, ['reset', 'a', f.base]), ra = lane(f, ['archive', 'a']), rr = lane(f, ['remove', 'a'])
  await test('reset, archive and remove of a lane listing more than 1 MB of names each exit 0, every file archived (S3)', () => {
    const why = () => detail(() => `reset ${rs.code} ${said(rs)}; archive ${ra.code} ${said(ra)}; remove ${rr.code} ${said(rr)}`)
    assert.equal(rs.code, 0)
    assert.equal(ra.code, 0)
    assert.equal(rr.code, 0)
    assert.ok(!exists(w), why())
    assert.ok(BULK.every((b) => read(path.join(f.repo, '.doctrine/records/lanes/a', b)) === 'bulk\n'), why())
  })
}

// Refused calls write no lane.log line (E15-D207), on one lane.
{
  const f = fixture()
  write(path.join(f.repo, 'docs/handoffs/norecord.md'), handoffText(null))
  const counts = []
  const count = (what, run) => { const before = laneLines(f).length, beforeNB = laneLines(f).filter(Boolean).length; const r = run(); counts.push({ what, code: r.code, before, after: laneLines(f).length, beforeNB, afterNB: laneLines(f).filter(Boolean).length }) }
  count('create a, handoff naming no record', () => create(f, 'a', { handoff: path.join(f.repo, 'docs/handoffs/norecord.md') }))
  create(f)
  const w = f.wt('a')
  write(path.join(w, '.doctrine/records/a/gate.out'), 'exit=0\n')
  lane(f, ['archive', 'a'])
  append(path.join(w, 'src.txt'), 'uncommitted\n')
  count('reset a with a tracked file modified', () => lane(f, ['reset', 'a', f.base]))
  git(w, 'checkout', '--', 'src.txt')
  append(path.join(w, '.doctrine/records/a/gate.out'), 'after the archive\n')
  count('remove a after its evidence gained a line', () => lane(f, ['remove', 'a']))
  count('create b as role a', () => create(f, 'b', { env: { DCTR_ROLE: 'a' } }))
  await test('each refused call exits non-zero and leaves lane.log\'s line count unchanged (E15-D207)', () => {
    const why = () => detail(() => JSON.stringify(counts))
    assert.equal(counts.length, 4)
    assert.ok(counts.every((c) => c.code !== 0 && c.after === c.before), why())
    assert.ok(counts.every((c) => c.afterNB === c.beforeNB), why())
    assert.equal(laneLines(f).length, 2)
    assert.equal(laneLines(f).filter(Boolean).length, 2)
  })
}

let MISSING
// A lane whose record does not exist: archive refuses before it copies or repoints, and remove refuses.
{
  const s = seeded()
  const epic = read(path.join(s.f.repo, 'docs/epics/E1.md'))
  fs.rmSync(path.join(s.w, '.doctrine/records/a.md'), { force: true })
  const r = lane(s.f, ['archive', 'a'])
  await test('archive refuses a lane whose record does not exist: nothing copied, the epic unchanged, no lane.log line', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assert.notEqual(r.code, 0)
    assert.ok(!exists(s.lanes), why())
    assert.notEqual(epic, null)
    assert.equal(typeof epic, 'string')
    assert.ok(!epic.startsWith('error:'), epic)
    assert.equal(read(path.join(s.f.repo, 'docs/epics/E1.md')), epic)
    assert.equal(laneLines(s.f).length, 1)
    assert.equal(laneLines(s.f).filter(Boolean).length, 1)
    assertLogKept(r)
  })
  const t = seeded()
  lane(t.f, ['archive', 'a'])
  fs.rmSync(path.join(t.w, '.doctrine/records/a.md'), { force: true })
  const kick = kickoffHandoff(read(path.join(t.w, 'SESSION_MEMORY.md')))
  MISSING = { kick, handoff: (kick && read(path.join(t.w, kick))) || '', inWorktree: exists(path.join(t.w, '.doctrine/records/a.md')), archived: exists(path.join(t.lanes, '.doctrine/records/a.md')) }
  const rr = lane(t.f, ['remove', 'a'])
  await test('remove refuses a lane whose record was deleted after its archive, the worktree kept', () => {
    const why = () => detail(() => `exit ${rr.code} ${said(rr)}`)
    assert.notEqual(rr.code, 0)
    assert.ok(exists(t.w), why())
    assert.equal(laneLines(t.f).length, 2)
    assert.equal(laneLines(t.f).filter(Boolean).length, 2)
  })
}

// An existing path at the worktree with no branch: git would make the branch and then refuse the path.
{
  const f = fixture()
  write(path.join(f.wt('a'), 'stray.txt'), 'stray\n')
  const r = create(f)
  await test('create refuses when the worktree path already exists, in one dctr-lane: refused line saying so, making no branch, no herdr call and no lane.log line', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; branches ${JSON.stringify(branches(f.repo))}`)
    assert.notEqual(r.code, 0)
    assert.equal(r.err.trim().split('\n').length, 1)
    assert.match(r.err, /^[^\n]*\n$/)
    assert.ok(/^dctr-lane: refused, .* already exists$/.test(r.err.trim()), why())
    assert.ok(!branches(f.repo).some((b) => b.startsWith('a ')), why())
    assert.equal(shimLog(f).length, 0)
    assert.equal(laneLines(f).length, 0)
    assert.equal(laneLines(f).filter(Boolean).length, 0)
    assert.ok(!exists(path.join(f.wt('a'), '.git')), why())
    assertLogKept(r)
  })
}

// A base that already tracks the handoff's copy path.
const TRACKS = fixture()
git(TRACKS.repo, 'add', 'docs/handoffs/a.md'); git(TRACKS.repo, 'commit', '-qm', 'track the handoff')
const tracksBase = head(TRACKS.repo)
{
  const r = create(TRACKS, 'a', { base: tracksBase })
  await test('create refuses a base that already tracks docs/handoffs/<the handoff>, making no worktree or branch for the role, no herdr call and no lane.log change', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assertMadeNothing(TRACKS, 'a', r)
    assert.ok(r.err.includes('already tracks docs/handoffs/a.md'), why())
  })
}

// A worktree path holding whitespace, a merge base that is a commit and no branch, and a run not named orchestrate.
const SPACED = fixture({ rootName: ' spaced' })
{
  const r = create(SPACED)
  await test('create refuses a worktree path holding whitespace, making no worktree or branch for the role, no herdr call and no lane.log change, its one stderr line dctr-lane: refused, and laneLogPathRefusal\'s text for that path', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assertMadeNothing(SPACED, 'a', r)
    assert.ok(r.err.includes('holds whitespace'), why())
    assert.equal(r.err, `dctr-lane: refused, ${laneLogPathRefusal(SPACED.wt('a'))}\n`)
  })
  const f = fixture({ branch: 'orch', handoffs: { merge: '.doctrine/records/merge.md' } })
  const rm = lane(f, ['create', 'merge', f.repo, f.base, handoffOf(f, 'merge')])
  await test('create merge from a checkout on orch refuses a base that is a commit and not a branch, making no worktree or branch for the role, no herdr call and no lane.log change', () => {
    const why = () => detail(() => `exit ${rm.code} ${said(rm)}`)
    assertMadeNothing(f, 'merge', rm)
    assert.ok(rm.err.includes('is not a branch of'), why())
  })
}
const RUN2 = fixture({ runName: 'run2' })
{
  const rc = create(RUN2)
  const epic = read(path.join(RUN2.repo, 'docs/epics/E1.md'))
  const ra = lane(RUN2, ['archive', 'a']), rr = lane(RUN2, ['remove', 'a'])
  await test('archive and remove refuse a run whose directory is not <Records>/orchestrate: nothing copied, the epic unchanged, the worktree kept, no lane.log line', () => {
    const why = () => detail(() => `create ${rc.code}; archive ${ra.code} ${said(ra)}; remove ${rr.code} ${said(rr)}`)
    assert.equal(rc.code, 0)
    assert.notEqual(ra.code, 0)
    assert.notEqual(rr.code, 0)
    assert.ok(!exists(path.join(RUN2.repo, '.doctrine/records/lanes')), why())
    assert.notEqual(epic, null)
    assert.equal(typeof epic, 'string')
    assert.ok(!epic.startsWith('error:'), epic)
    assert.equal(read(path.join(RUN2.repo, 'docs/epics/E1.md')), epic)
    assert.ok(exists(RUN2.wt('a')), why())
    assert.equal(laneLines(RUN2).length, 1)
    assert.equal(laneLines(RUN2).filter(Boolean).length, 1)
    assertLogKept(ra)
    assertLogKept(rr)
  })
}


// The untracked and ignored files a reset would overwrite (LR1, LR3): t tracks notes.txt, an ignored file and a name
// holding a newline, and a file in a directory whose name holds one; lanes a, b and c each hold one of the first three
// untracked, lane h holds a file named as that directory, and lane d holds, beside its copied handoff and its ignored
// record .doctrine/records/d.md, only a file t does not track.
const WEIRD = 'we\nird.txt'
const WEIRD_DIR = 'we\nird.d'
const CLOB = fixture({ handoffs: Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'g', 'h', 'i'].map((r) => [r, `.doctrine/records/${r}.md`])) })
git(CLOB.repo, 'checkout', '-q', '-b', 'revt')
for (const x of ['notes.txt', '.doctrine/records/keep.txt', WEIRD, `${WEIRD_DIR}/inner.txt`, 'nd']) { write(path.join(CLOB.repo, x), `${x} at t\n`); git(CLOB.repo, 'add', '-f', x) }
git(CLOB.repo, 'commit', '-qm', 't')
const clobT = head(CLOB.repo)
git(CLOB.repo, 'checkout', '-q', '-b', 'revs', 'main')
const clobS = commitIn(CLOB.repo, 'src.txt', 'source at s\n', 's')
git(CLOB.repo, 'checkout', '-q', 'main')
for (const [role, file, why] of [['a', 'notes.txt', 'an untracked file'], ['b', '.doctrine/records/keep.txt', 'an ignored file'], ['c', WEIRD, 'an untracked file whose name holds a newline'],
  ['h', WEIRD_DIR, 'an untracked file whose newline name t tracks as a directory'],
  ['i', 'nd/f', 'an untracked file under a path t tracks as a file']]) {
  create(CLOB, role)
  const w = CLOB.wt(role)
  write(path.join(w, file), 'the lane\'s own bytes\n')
  const before = { head: head(w), branches: branches(CLOB.repo), lines: laneLines(CLOB).length, linesNB: laneLines(CLOB).filter(Boolean).length }
  const r = lane(CLOB, ['reset', role, clobT])
  await test(`reset refuses when the revision tracks a path where the lane holds ${why}: HEAD unmoved, its bytes kept, no side branch, no lane.log line (LR1, LR3)`, () => {
    assert.notEqual(r.code, 0)
    assert.equal(head(w), before.head)
    assert.equal(read(path.join(w, file)), 'the lane\'s own bytes\n')
    assert.equal(JSON.stringify(branches(CLOB.repo)), JSON.stringify(before.branches))
    assert.equal(laneLines(CLOB).length, before.lines)
    assert.equal(laneLines(CLOB).filter(Boolean).length, before.linesNB)
    assertLogKept(r)
  })
}
// A change skip-worktree or assume-unchanged hides from the status test, on a revision s that changes that file.
for (const [role, flag, why] of [['e', '--skip-worktree', 'skip-worktree'], ['g', '--assume-unchanged', 'assume-unchanged']]) {
  create(CLOB, role)
  const w = CLOB.wt(role)
  git(w, 'update-index', flag, 'src.txt')
  write(path.join(w, 'src.txt'), 'the lane\'s own bytes\n')
  const before = { head: head(w), branches: branches(CLOB.repo), lines: laneLines(CLOB).length, linesNB: laneLines(CLOB).filter(Boolean).length }
  const r = lane(CLOB, ['reset', role, clobS])
  await test(`reset refuses a lane whose src.txt change ${why} hides from git status: HEAD unmoved, its bytes kept, no side branch, no lane.log line (LR1)`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; branches ${JSON.stringify(branches(CLOB.repo))}`)
    assert.notEqual(r.code, 0)
    assert.ok(/dctr-lane: refused/.test(r.err), why())
    assert.equal(head(w), before.head)
    assert.equal(read(path.join(w, 'src.txt')), 'the lane\'s own bytes\n')
    assert.equal(JSON.stringify(branches(CLOB.repo)), JSON.stringify(before.branches))
    assert.equal(laneLines(CLOB).length, before.lines)
    assert.equal(laneLines(CLOB).filter(Boolean).length, before.linesNB)
    assertLogKept(r)
  })
}
{
  create(CLOB, 'd')
  const w = CLOB.wt('d')
  write(path.join(w, 'other.txt'), 'kept\n')
  const r = lane(CLOB, ['reset', 'd', clobT])
  await test('reset of a lane holding an untracked other.txt the revision does not track, beside its copied handoff, moves to the revision and keeps other.txt (LR1)', () => {
    assert.equal(r.code, 0)
    assert.equal(head(w), clobT)
    assert.equal(read(path.join(w, 'other.txt')), 'kept\n')
  })
}

// A memory file the base tracks as a link to a path that does not exist (LR6).
const DLINK = fixture({ memory: 'link' })
const goneMem = path.join(DLINK.root, 'gone-memory.md')
fs.symlinkSync(goneMem, path.join(DLINK.repo, 'SESSION_MEMORY.md'))
git(DLINK.repo, 'add', 'SESSION_MEMORY.md'); git(DLINK.repo, 'commit', '-qm', 'dangling memory link')
const dlinkBase = head(DLINK.repo)

// A base tracking docs/handoffs as a link to a directory outside the worktree (LR6); the handoff itself lives outside the repo.
const HLINK = fixture({ handoffs: {} })
const outsideH = path.join(HLINK.root, 'outside-handoffs'); fs.mkdirSync(outsideH)
fs.symlinkSync(outsideH, path.join(HLINK.repo, 'docs/handoffs'))
git(HLINK.repo, 'add', 'docs/handoffs'); git(HLINK.repo, 'commit', '-qm', 'handoffs link')
const hlinkBase = head(HLINK.repo)
const hlinkSrc = path.join(HLINK.root, 'src-handoffs/a.md'); write(hlinkSrc, handoffText('.doctrine/records/a.md'))
{
  const r = create(HLINK, 'a', { base: hlinkBase, handoff: hlinkSrc })
  await test('create refuses a handoff copy whose real path leaves the worktree through a tracked docs/handoffs link: nothing written outside, no herdr call, no lane.log line (LR6)', () => {
    assert.notEqual(r.code, 0)
    assert.equal(fs.readdirSync(outsideH).length, 0)
    assert.equal(shimLog(HLINK).length, 0)
    assert.equal(laneLines(HLINK).length, 0)
    assert.equal(laneLines(HLINK).filter(Boolean).length, 0)
    assertLogKept(r)
  })
}

// Handoff names the kickoff line cannot carry (LR5).
for (const name of ['a b.md', 'a|b.md']) {
  const f = fixture()
  const h = path.join(f.repo, 'docs/handoffs', name)
  write(h, handoffText('.doctrine/records/a.md'))
  const r = create(f, 'a', { handoff: h })
  await test(`create refuses a handoff named ${JSON.stringify(name)}, which the kickoff line cannot carry, making no worktree or branch for the role, no herdr call and no lane.log change (LR5)`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assertMadeNothing(f, 'a', r)
    assert.ok(r.err.includes('the kickoff line cannot carry the handoff name'), why())
  })
}

// A record whose real path leaves the worktree through a link the base tracks (LR6).
const LINKED = fixture()
const outside = path.join(LINKED.root, 'outside'); fs.mkdirSync(outside)
fs.symlinkSync(outside, path.join(LINKED.repo, 'evil'))
git(LINKED.repo, 'add', 'evil'); git(LINKED.repo, 'commit', '-qm', 'link')
const linkedBase = head(LINKED.repo)
write(handoffOf(LINKED), handoffText('evil/a.md'))
{
  const r = create(LINKED, 'a', { base: linkedBase })
  await test('create refuses a record whose real path leaves the worktree through a tracked link: nothing written outside, no herdr call, no lane.log line, the worktree named (LR6)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assert.notEqual(r.code, 0)
    assert.equal(fs.readdirSync(outside).length, 0)
    assert.equal(shimLog(LINKED).length, 0)
    assert.equal(laneLines(LINKED).length, 0)
    assert.equal(laneLines(LINKED).filter(Boolean).length, 0)
    assert.ok((r.out + r.err).includes(LINKED.wt('a')), why())
    assertLogKept(r)
  })
}

// A memory file the base tracks as a link to a file outside the worktree (LR6).
const MLINK = fixture({ memory: 'link' })
const outsideMem = path.join(MLINK.root, 'outside-memory.md'); write(outsideMem, 'outside\n')
fs.symlinkSync(outsideMem, path.join(MLINK.repo, 'SESSION_MEMORY.md'))
git(MLINK.repo, 'add', 'SESSION_MEMORY.md'); git(MLINK.repo, 'commit', '-qm', 'memory link')
const mlinkBase = head(MLINK.repo)
{
  const r = create(MLINK, 'a', { base: mlinkBase })
  await test('create refuses a memory file whose real path leaves the worktree through a tracked link: the outside file unchanged, no handoff copied, no herdr call, no lane.log line (LR6)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; outside ${JSON.stringify(read(outsideMem))}`)
    assert.notEqual(r.code, 0)
    assert.equal(read(outsideMem), 'outside\n')
    assert.ok(!exists(path.join(MLINK.wt('a'), 'docs/handoffs/a.md')), why())
    assert.equal(shimLog(MLINK).length, 0)
    assert.equal(laneLines(MLINK).length, 0)
    assert.equal(laneLines(MLINK).filter(Boolean).length, 0)
    assertLogKept(r)
  })
}

// The other refusals (LR7): a pane herdr reports gone, a revision that is no commit, a side branch held elsewhere.
{
  const f = fixture()
  const r = create(f, 'a', { env: { HERDR_SHIM_MODE: 'gone' } })
  const gets = shimLog(f).filter((e) => e.args[0] === 'pane' && e.args[1] === 'get').length
  await test('when pane get answers pane_not_found, create reads the pane once, prints that it undid what it made, sends tab close for exactly the tabs it made, removes the worktree, branch a and the launch file, and writes no lane.log line (L7, E15-D266)', () => {
    assert.equal(gets, 1)
    assertUndone(f, 'a', r, madeTabs(f))
  })
}
{
  const f = fixture()
  create(f)
  const w = f.wt('a')
  const c = commitIn(w, 'lane.txt', 'lane\n', 'lane commit')
  const before = branches(f.repo)
  // A tree, not a commit: git ls-tree reads it, so only the commit test stops reset before it makes the side branch.
  const r = lane(f, ['reset', 'a', git(f.repo, 'rev-parse', `${f.base}^{tree}`).out])
  await test('reset refuses a revision that is a tree and no commit: HEAD unmoved, no side branch, no lane.log line', () => {
    assert.notEqual(r.code, 0)
    assert.equal(head(w), c)
    assert.equal(JSON.stringify(branches(f.repo)), JSON.stringify(before))
    assert.equal(laneLines(f).length, 1)
    assert.equal(laneLines(f).filter(Boolean).length, 1)
    assertLogKept(r)
  })
  git(f.repo, 'branch', `a-was-${c.slice(0, 12)}`, f.base)
  const held = branches(f.repo)
  const r2 = lane(f, ['reset', 'a', f.base])
  await test('reset refuses when its side branch exists at another commit: HEAD unmoved, that branch unchanged, no lane.log line', () => {
    assert.notEqual(r2.code, 0)
    assert.equal(head(w), c)
    assert.equal(JSON.stringify(branches(f.repo)), JSON.stringify(held))
    assert.equal(laneLines(f).length, 1)
    assert.equal(laneLines(f).filter(Boolean).length, 1)
    assertLogKept(r2)
  })
}

// The project file and epic archive repoints (LR8).
for (const [n, gone, why] of [['1ao', 'docs/epics/E1.md', 'the epic'], ['1ap', 'docs/PROJECT.md', 'the project file']]) {
  const s = seeded()
  fs.rmSync(path.join(s.f.repo, gone))
  const r = lane(s.f, ['archive', 'a'])
  const rr = lane(s.f, ['remove', 'a'])
  await test(`archive refuses when ${why} cannot be read, copying nothing, and remove then refuses, the worktree kept (LR8)`, () => {
    const why = () => detail(() => `archive ${r.code} ${said(r)}; remove ${rr.code} ${said(rr)}`)
    assert.notEqual(r.code, 0)
    assert.ok(!exists(s.lanes), why())
    assert.notEqual(rr.code, 0)
    assert.ok(exists(s.w), why())
    assert.equal(laneLines(s.f).length, 1)
    assert.equal(laneLines(s.f).filter(Boolean).length, 1)
  })
}
{
  const s = seeded()
  const epicFile = path.join(s.f.repo, 'docs/epics/E1.md')
  write(epicFile, EPIC('docs/other/b.md'))
  const r = lane(s.f, ['archive', 'a'])
  await test('archive of a lane no member line names exits 0, says no member line named its record, and leaves the epic unchanged (LR8)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assert.equal(r.code, 0)
    assert.ok(/no - phase member line names/.test(r.out), why())
    assert.equal(read(epicFile), EPIC('docs/other/b.md'))
  })
}

// ---------------------------------------------------------------- the file-kind matrix (LC1-LC4)

// Each kind of file a lane can hold, run through archive then remove and through reset. A row either completes with
// every byte kept, in the archive or in the worktree, or refuses with the worktree and the file kept; and no row
// writes anything under the fixture's outside directory.
const REALGIT = spawnOk('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim()
const gbin = path.join(tmp, 'gbin'); fs.mkdirSync(gbin)
// The git shim for the fault rows: DCTR_GIT_FAULT fails the call whose argv holds it; DCTR_GIT_LOCK_AFTER_RESET makes
// the named file read-only once a reset has run, so the next write to it fails.
fs.writeFileSync(path.join(gbin, 'git'), `#!/bin/sh
if [ -n "$DCTR_GIT_FAULT" ]; then case " $* " in *"$DCTR_GIT_FAULT"*) echo "git fault: $*" >&2; exit 1 ;; esac; fi
if [ -n "$DCTR_GIT_LOCK_AFTER_RESET" ]; then case " $* " in *" reset "*) ${JSON.stringify(REALGIT)} "$@"; rc=$?; chmod 0444 "$DCTR_GIT_LOCK_AFTER_RESET"; exit $rc ;; esac; fi
exec ${JSON.stringify(REALGIT)} "$@"
`)
fs.chmodSync(path.join(gbin, 'git'), 0o755)
const GPATH = `${gbin}:${bin}:${process.env.PATH}`
/** A path's kind and content: a link's target text, a file's sha256, or absent. */
const kindOf = (p) => { const st = statOf(p); return !st ? 'absent' : typeof st === 'string' ? st : st.isSymbolicLink() ? `link ${targetOf(p)}` : st.isFile() ? `file ${sha(p)}` : st.isDirectory() ? 'dir' : 'other' }
/** Every entry under `dir` with its kindOf, as one string. */
const treeOf = (dir) => {
  const out = []
  const walk = (d) => { let names; try { names = fs.readdirSync(d).sort() } catch (e) { out.push(`${path.relative(dir, d)} error:${e.code}`); return } for (const e of names) { const p = path.join(d, e); out.push(`${path.relative(dir, p)} ${kindOf(p)}`); if (kindOf(p) === 'dir') walk(p) } }
  if (exists(dir)) walk(dir)
  return out.join('\n')
}
/** A seeded lane with an outside directory beside its repo holding one file. */
function matrixLane() {
  const s = seeded()
  s.out = path.join(s.f.root, 'outside')
  write(path.join(s.out, 'outside.txt'), 'outside\n')
  s.outBefore = treeOf(s.out)
  return s
}
const hide = (flag, del) => (s) => { git(s.w, 'update-index', flag, 'src.txt'); if (del) fs.rmSync(path.join(s.w, 'src.txt'), { force: true }); else append(path.join(s.w, 'src.txt'), 'hidden\n') }
const KINDS = [
  { k: 'regular file committed on the lane branch', file: 'reg.txt', prep: (s) => commitIn(s.w, 'reg.txt', 'regular\n', 'reg') },
  { k: 'symlink to a file inside', file: 'lnk-in', prep: (s) => fs.symlinkSync('src.txt', path.join(s.w, 'lnk-in')) },
  { k: 'symlink to a file outside', file: 'lnk-out', prep: (s) => fs.symlinkSync(path.join(s.out, 'outside.txt'), path.join(s.w, 'lnk-out')) },
  { k: 'symlink to a directory outside', file: 'lnk-dir', prep: (s) => fs.symlinkSync(s.out, path.join(s.w, 'lnk-dir')) },
  { k: 'dangling link', file: 'lnk-gone', prep: (s) => fs.symlinkSync('nowhere', path.join(s.w, 'lnk-gone')) },
  { k: 'skip-worktree modified file', file: 'src.txt', prep: hide('--skip-worktree', false), refused: true },
  { k: 'skip-worktree deleted file', file: 'src.txt', prep: hide('--skip-worktree', true), refused: true },
  { k: 'assume-unchanged deleted file', file: 'src.txt', prep: hide('--assume-unchanged', true), refused: true },
  { k: 'ignored file', file: '.claude/ign.txt', prep: (s) => write(path.join(s.w, '.claude/ign.txt'), 'ignored\n') },
  { k: 'untracked file', file: 'u/deep.txt', prep: (s) => write(path.join(s.w, 'u/deep.txt'), 'untracked\n') },
]
await test('the file-kind table holds ten kinds, three of them refused', () => {
  assert.equal(KINDS.length, 10)
  assert.equal(KINDS.filter((K) => K.refused).length, 3)
})
const MATRIX = {}
for (const [i, K] of KINDS.entries()) {
  const s = matrixLane()
  K.prep(s)
  const before = kindOf(path.join(s.w, K.file))
  const ra = lane(s.f, ['archive', 'a']), rr = lane(s.f, ['remove', 'a'])
  await test(`archive then remove of a lane holding a ${K.k}: ${K.refused ? `remove refuses, the worktree kept and ${before === 'absent' ? 'the file still absent' : 'the file\'s sha256 or link target unchanged'}` : 'both exit 0 and the archive holds it as the worktree did, link as link'}; nothing written outside (LC1, LC2)`, () => {
    const why = () => detail(() => `archive ${ra.code} ${said(ra)}; remove ${rr.code} ${said(rr)}; before ${before}; archived ${kindOf(path.join(s.lanes, K.file))}; outside ${JSON.stringify(treeOf(s.out))}`)
    if (K.refused) {
      assert.notEqual(rr.code, 0)
      assert.ok(/dctr-lane: refused/.test(rr.err), why())
      assert.ok(exists(s.w), why())
      assert.equal(kindOf(path.join(s.w, K.file)), before)
    } else {
      assert.equal(ra.code, 0)
      assert.equal(rr.code, 0)
      assert.ok(!exists(s.w), why())
      assert.equal(kindOf(path.join(s.lanes, K.file)), before)
    }
    assert.equal(treeOf(s.out), s.outBefore)
  })
}
for (const [i, [k, file]] of [['an untracked link', 'late-lnk'], ['an ignored link', '.claude/late-lnk']].entries()) {
  const s = matrixLane()
  const ra = lane(s.f, ['archive', 'a'])
  fs.mkdirSync(path.dirname(path.join(s.w, file)), { recursive: true }); fs.symlinkSync('src.txt', path.join(s.w, file))
  const rr = lane(s.f, ['remove', 'a'])
  await test(`remove refuses a lane holding ${k} written after its archive, the worktree and the link kept (LC2)`, () => {
    const why = () => detail(() => `archive ${ra.code}; remove ${rr.code} ${said(rr)}`)
    assert.equal(ra.code, 0)
    assert.notEqual(rr.code, 0)
    assert.ok(/dctr-lane: refused/.test(rr.err), why())
    assert.equal(kindOf(path.join(s.w, file)), 'link src.txt')
  })
}
{
  const s = matrixLane()
  fs.symlinkSync('src.txt', path.join(s.w, 'moved-lnk'))
  const ra = lane(s.f, ['archive', 'a'])
  fs.rmSync(path.join(s.w, 'moved-lnk'), { force: true }); fs.symlinkSync('SESSION_MEMORY.md', path.join(s.w, 'moved-lnk'))
  const rr = lane(s.f, ['remove', 'a'])
  await test('remove refuses a lane whose link was pointed elsewhere after its archive, the worktree and the new link kept (LC2)', () => {
    const why = () => detail(() => `archive ${ra.code}; remove ${rr.code} ${said(rr)}`)
    assert.equal(ra.code, 0)
    assert.notEqual(rr.code, 0)
    assert.ok(/dctr-lane: refused/.test(rr.err), why())
    assert.equal(kindOf(path.join(s.w, 'moved-lnk')), 'link SESSION_MEMORY.md')
  })
}
{
  // Link targets that are not UTF-8: 74 ff and 74 fe both decode to "t�", so only a byte compare tells them apart.
  const T1 = Buffer.from([0x74, 0xff]), T2 = Buffer.from([0x74, 0xfe])
  const hex = (p) => { try { return fs.readlinkSync(p, 'buffer').toString('hex') } catch { return 'absent' } }
  const s = matrixLane(), p = path.join(s.w, 'raw-lnk')
  fs.symlinkSync(T1, p)
  await test('the non-UTF-8 link fixture reads back as target bytes 74 ff, without the command', () => {
    const why = () => detail(() => hex(p))
    assert.ok(fs.readlinkSync(p, 'buffer').equals(T1), why())
  })
  await test('targets 74 ff and 74 fe decode to one string, so a string compare cannot tell them apart', () => {
    const why = () => detail(() => JSON.stringify([T1.toString(), T2.toString()]))
    assert.equal(T1.toString(), T2.toString())
    assert.ok(!T1.equals(T2), why())
  })
  const ra = lane(s.f, ['archive', 'a'])
  await test('archive of a lane holding an untracked link whose target is not UTF-8 keeps the target bytes exactly (LC13)', () => {
    assert.equal(ra.code, 0)
    assert.equal(hex(path.join(s.lanes, 'raw-lnk')), '74ff')
  })
  fs.rmSync(p, { force: true }); fs.symlinkSync(T2, p)
  const rr = lane(s.f, ['remove', 'a'])
  await test('remove refuses a lane whose non-UTF-8 link was retargeted from 74 ff to 74 fe after its archive, the worktree and the new link kept (LC13)', () => {
    const why = () => detail(() => `remove ${rr.code} ${said(rr)}; link ${hex(p)}`)
    assert.notEqual(rr.code, 0)
    assert.ok(/dctr-lane: refused/.test(rr.err), why())
    assert.equal(hex(p), '74fe')
  })
  const t = matrixLane()
  fs.symlinkSync(T1, path.join(t.w, 'raw-lnk'))
  const ta = lane(t.f, ['archive', 'a']), tr = lane(t.f, ['remove', 'a'])
  await test('archive then remove of a lane holding an untouched non-UTF-8 link both exit 0, the worktree gone and the archive holding 74 ff (LC13)', () => {
    const why = () => detail(() => `archive ${ta.code} ${said(ta)}; remove ${tr.code} ${said(tr)}; archived ${hex(path.join(t.lanes, 'raw-lnk'))}`)
    assert.equal(ta.code, 0)
    assert.equal(tr.code, 0)
    assert.ok(!exists(t.w), why())
    assert.equal(hex(path.join(t.lanes, 'raw-lnk')), '74ff')
  })
}
{
  // A record reached through a link: the archive would hold the link and the epic would name it.
  const s = matrixLane()
  const epic = read(path.join(s.f.repo, 'docs/epics/E1.md'))
  fs.renameSync(path.join(s.w, '.doctrine/records/a.md'), path.join(s.w, 'real-a.md'))
  fs.symlinkSync('../../real-a.md', path.join(s.w, '.doctrine/records/a.md'))
  const ra = lane(s.f, ['archive', 'a'])
  await test('archive refuses a lane whose record is a link: nothing archived, the epic unchanged, no lane.log line (LC2)', () => {
    const why = () => detail(() => `archive ${ra.code} ${said(ra)}`)
    assert.notEqual(ra.code, 0)
    assert.ok(/is reached through a link/.test(ra.err), why())
    assert.ok(!exists(s.lanes), why())
    assert.notEqual(epic, null)
    assert.equal(typeof epic, 'string')
    assert.ok(!epic.startsWith('error:'), epic)
    assert.equal(read(path.join(s.f.repo, 'docs/epics/E1.md')), epic)
    assert.equal(laneLines(s.f).length, 1)
    assert.equal(laneLines(s.f).filter(Boolean).length, 1)
    assertLogKept(ra)
  })
}
{
  const s = matrixLane()
  // bound by a relative name from the worktree, since a socket path is capped near 104 bytes
  // the child exits from inside listen's callback, which leaves the socket file bound and the server closed by exit
  s.made = spawnSync(process.execPath, ['-e', "require('net').createServer().listen('sock', () => process.exit(0))"], { cwd: s.w, encoding: 'utf8', env: BASE_ENV })
  // a killed child is a setup failure; a child that never started (status null, no signal) fails the fixture proof below
  if (s.made.signal) throw new Error(`the socket fixture's node child was killed by ${s.made.signal}`)
  MATRIX.sock = s
  const ra = lane(s.f, ['archive', 'a'])
  await test('archive refuses a lane holding a socket, which it cannot copy: nothing archived, no lane.log line (LC2)', () => {
    const why = () => detail(() => `archive ${ra.code} ${said(ra)}`)
    assert.notEqual(ra.code, 0)
    assert.ok(/neither a file nor a link/.test(ra.err), why())
    assert.ok(!exists(s.lanes), why())
    assert.equal(laneLines(s.f).length, 1)
    assert.equal(laneLines(s.f).filter(Boolean).length, 1)
    assertLogKept(ra)
  })
}
{
  // An archived link superseded by a directory: a second archive must not write through the archived link.
  const s = matrixLane()
  fs.symlinkSync(s.out, path.join(s.w, 'ld'))
  fs.symlinkSync(path.join(s.out, 'outside.txt'), path.join(s.w, 'lf'))
  const r1 = lane(s.f, ['archive', 'a'])
  fs.rmSync(path.join(s.w, 'ld'), { force: true }); write(path.join(s.w, 'ld/x.txt'), 'x\n')
  fs.rmSync(path.join(s.w, 'lf'), { force: true }); write(path.join(s.w, 'lf'), 'now a file\n')
  const r2 = lane(s.f, ['archive', 'a']), rr = lane(s.f, ['remove', 'a'])
  await test('a second archive, after one link the first archived became a directory and another a file, writes nothing through either archived link, and remove then exits 0 with both archived (LC2)', () => {
    const why = () => detail(() => `archive ${r1.code} ${said(r1)}; archive ${r2.code} ${said(r2)}; remove ${rr.code} ${said(rr)}; outside ${JSON.stringify(treeOf(s.out))}`)
    assert.equal(r1.code, 0)
    assert.equal(r2.code, 0)
    assert.equal(rr.code, 0)
    assert.equal(treeOf(s.out), s.outBefore)
    assert.equal(read(path.join(s.lanes, 'ld/x.txt')), 'x\n')
    assert.ok(kindOf(path.join(s.lanes, 'lf')).startsWith('file '), why())
    assert.equal(read(path.join(s.lanes, 'lf')), 'now a file\n')
  })
}

// A tracked file whose mode or type changes under skip-worktree or assume-unchanged, bytes kept: git status hides it
// and a byte compare sees nothing, so only the index entry's mode tells the change apart.
const MODES = [
  { k: 'skip-worktree file made executable', prep: (s) => { git(s.w, 'update-index', '--skip-worktree', 'src.txt'); chmodIf(path.join(s.w, 'src.txt'), 0o755) } },
  { k: 'assume-unchanged file made executable', prep: (s) => { git(s.w, 'update-index', '--assume-unchanged', 'src.txt'); chmodIf(path.join(s.w, 'src.txt'), 0o755) } },
  { k: 'skip-worktree file made a link to the same bytes', prep: (s) => {
    git(s.w, 'update-index', '--skip-worktree', 'src.txt'); const t = path.join(s.f.root, 'same.txt'); write(t, read(path.join(s.w, 'src.txt')) ?? '')
    fs.rmSync(path.join(s.w, 'src.txt'), { force: true }); fs.symlinkSync(t, path.join(s.w, 'src.txt')) } },
]
await test('the mode-change table holds three kinds', () => assert.equal(MODES.length, 3))
/** `p`'s permission bits; null where it is absent; `error:<code>` where it cannot be read. */
const permOf = (p) => { const st = statOf(p); return typeof st === 'string' ? st : st ? st.mode & 0o777 : null }
const modeOf = (p) => { const st = statOf(p); return !st ? 'absent' : typeof st === 'string' ? st : st.isSymbolicLink() ? 'link' : (st.mode & 0o111) ? 'exec' : 'plain' }
for (const [i, K] of MODES.entries()) {
  const s = matrixLane()
  const ra = lane(s.f, ['archive', 'a'])
  K.prep(s)
  const before = modeOf(path.join(s.w, 'src.txt')), beforeKind = kindOf(path.join(s.w, 'src.txt')), beforePerm = permOf(path.join(s.w, 'src.txt')), rr = lane(s.f, ['remove', 'a'])
  await test(`after an archive, remove of a lane holding a ${K.k} refuses: the worktree kept, src.txt's kind, permission bits, and sha256 or link target unchanged (LC9)`, () => {
    const why = () => detail(() => `archive ${ra.code}; remove ${rr.code} ${said(rr)}; before ${before}; after ${modeOf(path.join(s.w, 'src.txt'))}`)
    assert.equal(ra.code, 0)
    assert.notEqual(rr.code, 0)
    assert.ok(/dctr-lane: refused/.test(rr.err), why())
    assert.ok(exists(s.w), why())
    assert.equal(modeOf(path.join(s.w, 'src.txt')), before)
    assert.equal(kindOf(path.join(s.w, 'src.txt')), beforeKind)
    assert.equal(permOf(path.join(s.w, 'src.txt')), beforePerm)
  })
  const s2 = matrixLane()
  const t = commitIn(s2.f.repo, 'at-t.txt', 't\n', 't')
  K.prep(s2)
  const old = head(s2.w), before2 = modeOf(path.join(s2.w, 'src.txt')), beforeKind2 = kindOf(path.join(s2.w, 'src.txt')), beforePerm2 = permOf(path.join(s2.w, 'src.txt')), r = lane(s2.f, ['reset', 'a', t])
  await test(`reset of a lane holding a ${K.k} refuses: HEAD unmoved, src.txt's kind, permission bits, and sha256 or link target unchanged (LC9)`, () => {
    const why = () => detail(() => `reset ${r.code} ${said(r)}; before ${before2}; after ${modeOf(path.join(s2.w, 'src.txt'))}`)
    assert.notEqual(r.code, 0)
    assert.ok(/dctr-lane: refused/.test(r.err), why())
    assert.equal(head(s2.w), old)
    assert.equal(modeOf(path.join(s2.w, 'src.txt')), before2)
    assert.equal(kindOf(path.join(s2.w, 'src.txt')), beforeKind2)
    assert.equal(permOf(path.join(s2.w, 'src.txt')), beforePerm2)
  })
}

// The known-good twins of the hidden-change test: a tracked file, executable file and link committed on the lane
// branch, then marked skip-worktree or assume-unchanged and left untouched, are no change, so remove and reset accept.
const UNTOUCHED = ['--skip-worktree', '--assume-unchanged'].flatMap((flag) => [
  { k: `untouched ${flag.slice(2)} 100644 file`, file: 'tw.txt', mode: '100644', flag, make: (p) => write(p, 'twin\n') },
  { k: `untouched ${flag.slice(2)} 100755 file`, file: 'tw.sh', mode: '100755', flag, make: (p) => { write(p, '#!/bin/sh\n'); fs.chmodSync(p, 0o755) } },
  { k: `untouched ${flag.slice(2)} 120000 link`, file: 'tw-lnk', mode: '120000', flag, make: (p) => fs.symlinkSync('src.txt', p) },
])
await test('the untouched-twin table holds six twins, a 100644 file, a 100755 file and a 120000 link under each of skip-worktree and assume-unchanged', () => {
  assert.deepStrictEqual(UNTOUCHED.map((K) => `${K.flag} ${K.mode}`), ['--skip-worktree 100644', '--skip-worktree 100755', '--skip-worktree 120000', '--assume-unchanged 100644', '--assume-unchanged 100755', '--assume-unchanged 120000'])
})
const twin = (s, K) => { K.make(path.join(s.w, K.file)); git(s.w, 'add', K.file); git(s.w, 'commit', '-qm', 'twin'); git(s.w, 'update-index', K.flag, K.file) }
for (const [i, K] of UNTOUCHED.entries()) {
  const s = matrixLane()
  twin(s, K)
  const ra = lane(s.f, ['archive', 'a']), rr = lane(s.f, ['remove', 'a'])
  await test(`after an archive, remove of a lane holding an ${K.k} exits 0 and the worktree is gone (LC11)`, () => {
    const why = () => detail(() => `archive ${ra.code} ${said(ra)}; remove ${rr.code} ${said(rr)}`)
    assert.equal(ra.code, 0)
    assert.equal(rr.code, 0)
    assert.ok(!exists(s.w), why())
  })
  const s2 = matrixLane()
  const t = commitIn(s2.f.repo, 'at-t.txt', 't\n', 't')
  twin(s2, K)
  const r = lane(s2.f, ['reset', 'a', t])
  await test(`reset of a lane holding an ${K.k} moves to t (LC11)`, () => {
    assert.equal(r.code, 0)
    assert.equal(head(s2.w), t)
  })
}

// A tracked link committed on the lane branch, marked skip-worktree or assume-unchanged, then pointed at another path
// and still a link: git status hides it and the mode compare passes, so only the target tells the change apart.
const RETARGETED = UNTOUCHED.filter((K) => K.mode === '120000')
await test('the retargeted-link table holds the two 120000 twins', () => assert.equal(RETARGETED.length, 2))
const retarget = (s, K) => { const p = path.join(s.w, K.file); fs.rmSync(p, { force: true }); fs.symlinkSync('other.txt', p) }
for (const [i, K] of RETARGETED.entries()) {
  const s = matrixLane()
  twin(s, K)
  // retargeted before the archive, so the archive copies the new target and only the hidden-change test can refuse
  retarget(s, K)
  const ra = lane(s.f, ['archive', 'a']), rr = lane(s.f, ['remove', 'a'])
  await test(`after an archive, remove of a lane holding a ${K.flag.slice(2)} link retargeted to other.txt refuses, naming the link: the worktree kept and the link still other.txt (LC12)`, () => {
    const why = () => detail(() => `archive ${ra.code} ${said(ra)}; remove ${rr.code} ${said(rr)}; target ${targetOf(path.join(s.w, K.file))}`)
    assert.equal(ra.code, 0)
    assert.notEqual(rr.code, 0)
    assert.ok(/dctr-lane: refused/.test(rr.err), why())
    assert.ok(rr.err.includes(JSON.stringify(K.file)), why())
    assert.ok(exists(s.w), why())
    assert.equal(targetOf(path.join(s.w, K.file)), 'other.txt')
  })
  const s2 = matrixLane()
  const t = commitIn(s2.f.repo, 'at-t.txt', 't\n', 't')
  twin(s2, K)
  retarget(s2, K)
  const old = head(s2.w), r = lane(s2.f, ['reset', 'a', t])
  await test(`reset of a lane holding a ${K.flag.slice(2)} link retargeted to other.txt refuses: HEAD unmoved and the link still other.txt (LC12)`, () => {
    const why = () => detail(() => `reset ${r.code} ${said(r)}; target ${targetOf(path.join(s2.w, K.file))}`)
    assert.notEqual(r.code, 0)
    assert.ok(/dctr-lane: refused/.test(r.err), why())
    assert.equal(head(s2.w), old)
    assert.equal(targetOf(path.join(s2.w, K.file)), 'other.txt')
  })
}

// Through reset onto a revision t that adds one file: the kinds a move keeps are kept, the hidden ones refuse.
for (const [i, K] of KINDS.entries()) {
  const s = matrixLane()
  const t = commitIn(s.f.repo, 'at-t.txt', 't\n', 't')
  K.prep(s)
  const old = head(s.w), before = kindOf(path.join(s.w, K.file))
  const r = lane(s.f, ['reset', 'a', t])
  const side = `a-was-${old.slice(0, 12)}`
  await test(`reset of a lane holding a ${K.k}: ${K.refused ? `refuses, HEAD unmoved and ${before === 'absent' ? 'the file still absent' : 'the file\'s sha256 or link target unchanged'}` : 'moves to t and the file is kept, a committed one on the side branch'}; nothing written outside (LC1, LC2)`, () => {
    const why = () => detail(() => `reset ${r.code} ${said(r)}; before ${before}; after ${kindOf(path.join(s.w, K.file))}`)
    if (K.refused) {
      assert.notEqual(r.code, 0)
      assert.ok(/dctr-lane: refused/.test(r.err), why())
      assert.equal(head(s.w), old)
      assert.equal(kindOf(path.join(s.w, K.file)), before)
    } else {
      assert.equal(r.code, 0)
      assert.equal(head(s.w), t)
      if (K.file === 'reg.txt') assert.equal(git(s.w, 'show', `${side}:reg.txt`).out, 'regular')
      else assert.equal(kindOf(path.join(s.w, K.file)), before)
    }
    assert.equal(treeOf(s.out), s.outBefore)
  })
}
let MEMLINK
{
  // A revision that tracks the memory file as a link out of the worktree (LC3).
  const s = matrixLane()
  const target = path.join(s.out, 'mem-target.md'); write(target, 'target\n'); s.outBefore = treeOf(s.out)
  git(s.f.repo, 'checkout', '-q', '-b', 'memlink')
  fs.rmSync(path.join(s.f.repo, 'SESSION_MEMORY.md')); fs.symlinkSync(target, path.join(s.f.repo, 'SESSION_MEMORY.md'))
  git(s.f.repo, 'add', 'SESSION_MEMORY.md'); git(s.f.repo, 'commit', '-qm', 'memory as a link')
  const t = head(s.f.repo)
  git(s.f.repo, 'checkout', '-q', 'main')
  MEMLINK = { s, t, target }
  const old = head(s.w), mem = read(path.join(s.w, 'SESSION_MEMORY.md'))
  const r = lane(s.f, ['reset', 'a', t])
  await test('reset refuses a revision that tracks the memory file as a link: nothing written outside, HEAD unmoved, the memory file\'s bytes kept, no lane.log line (LC3)', () => {
    const why = () => detail(() => `reset ${r.code} ${said(r)}; outside ${JSON.stringify(treeOf(s.out))}`)
    assert.notEqual(r.code, 0)
    assert.ok(/as a link/.test(r.err), why())
    assert.equal(treeOf(s.out), s.outBefore)
    assert.equal(head(s.w), old)
    assert.equal(read(path.join(s.w, 'SESSION_MEMORY.md')), mem)
    assert.equal(laneLines(s.f).length, 1)
    assert.equal(laneLines(s.f).filter(Boolean).length, 1)
    assertLogKept(r)
  })
}
/** Where reset saves the memory bytes: the worktree's own git dir, which no checkout or reset of the worktree writes. */
const savedOf = (w) => git(w, 'rev-parse', '--path-format=absolute', '--git-path', 'SESSION_MEMORY.md.was').out
/** The file a failed reset's output says holds the memory bytes, or null. */
const namedSaved = (r) => /the memory file's bytes are in (.+)$/m.exec(r.err)?.[1] ?? null
{
  const s = matrixLane()
  const t = commitIn(s.f.repo, 'at-t.txt', 't\n', 't')
  { const sv = savedOf(s.w); if (sv) write(sv, 'an earlier reset\'s bytes\n') }
  const old = head(s.w)
  const r = lane(s.f, ['reset', 'a', t])
  await test('reset refuses while the memory bytes an earlier reset saved are still in the worktree\'s git dir, its whole stderr naming that file as holding them: that file unchanged, HEAD unmoved', () => {
    const why = () => detail(() => `reset ${r.code} ${said(r)}`)
    assert.notEqual(r.code, 0)
    assert.ok(/an earlier reset that did not finish/.test(r.err), why())
    assert.equal(r.err, `dctr-lane: refused, ${savedOf(s.w)} holds the memory bytes of an earlier reset that did not finish\n`)
    assert.equal(read(savedOf(s.w)), 'an earlier reset\'s bytes\n')
    assert.equal(head(s.w), old)
  })
}
// LC7: a revision tracking the path reset once saved the memory bytes at, inside the worktree.
let WASREV
for (const fault of [false, true]) {
  const s = matrixLane()
  const t = commitIn(s.f.repo, 'SESSION_MEMORY.md.was', 'tracked was\n', 'tracks .was')
  const old = head(s.w), mem = readBuf(path.join(s.w, 'SESSION_MEMORY.md'))
  WASREV = { s, t, old, mem }
  const r = lane(s.f, ['reset', 'a', t], { env: { PATH: GPATH, ...(fault ? { DCTR_GIT_LOCK_AFTER_RESET: path.join(s.w, 'SESSION_MEMORY.md') } : {}) } })
  const memNow = readBuf(path.join(s.w, 'SESSION_MEMORY.md')), named = namedSaved(r), tracked = read(path.join(s.w, 'SESSION_MEMORY.md.was'))
  if (!fault) {
    await test('reset to a revision tracking SESSION_MEMORY.md.was exits 0 at that revision, the memory file byte for byte, and the tracked SESSION_MEMORY.md.was still in place with the revision\'s bytes (LC7)', () => {
      const why = () => detail(() => `reset ${r.code} ${said(r)}; .was ${JSON.stringify(tracked)}; memory kept ${memNow.equals(mem)}`)
      assert.equal(r.code, 0)
      assert.equal(head(s.w), t)
      assert.ok(memNow.equals(mem), why())
      assert.equal(tracked, 'tracked was\n')
      assert.ok(!exists(savedOf(s.w)), why())
    })
    continue
  }
  await test('the same reset with the memory file restore faulted exits non-zero, and the memory file\'s bytes are in the file its output names, the tracked SESSION_MEMORY.md.was holding the revision\'s bytes (LC7)', () => {
    const why = () => detail(() => `reset ${r.code} ${said(r)}; named ${named} holds ${JSON.stringify(named && read(named))}`)
    assert.notEqual(r.code, 0)
    assert.notEqual(named, null)
    assert.ok(readBuf(named).equals(mem), why())
    assert.equal(tracked, 'tracked was\n')
  })
  // the session goes on from its own bytes, edited since, so the saved file is then the only copy of them; the
  // handoff the lane committed, which t does not track, is put back so the kickoff still reaches the record
  chmodIf(path.join(s.w, 'SESSION_MEMORY.md'), 0o644)
  write(path.join(s.w, 'docs/handoffs/a.md'), git(s.w, 'show', `${old}:docs/handoffs/a.md`).out + '\n')
  fs.writeFileSync(path.join(s.w, 'SESSION_MEMORY.md'), Buffer.concat([mem, Buffer.from('\nedited after the failed reset\n')]))
  const ra = lane(s.f, ['archive', 'a']), rr = lane(s.f, ['remove', 'a'])
  await test('archive then remove after that reset, with the handoff restored from the old HEAD and the memory file edited since: archive exits 0 and remove refuses while the saved memory bytes are there, its whole stderr naming that file, the worktree kept and the saved bytes intact (LC7)', () => {
    const why = () => detail(() => `archive ${ra.code} ${said(ra)}; remove ${rr.code} ${said(rr)}`)
    assert.equal(ra.code, 0)
    assert.notEqual(rr.code, 0)
    assert.ok(/an earlier reset that did not finish/.test(rr.err), why())
    assert.equal(rr.err, `dctr-lane: refused, ${savedOf(s.w)} holds the memory bytes of an earlier reset that did not finish\n`)
    assert.ok(exists(s.w), why())
    assert.notEqual(named, null)
    assert.ok(readBuf(named).equals(mem), why())
  })
}
// LC6: archive A succeeds while no member names the live record, one is added, archive B fails on the epic write.
let LC6
{
  const s = matrixLane()
  const epicFile = path.join(s.f.repo, 'docs/epics/E1.md'), memberLine = '- phase build-a: .claude/worktrees/a/.doctrine/records/a.md\n'
  const epic = read(epicFile)
  write(epicFile, (epic ?? '').replace(memberLine, ''))
  const r1 = lane(s.f, ['archive', 'a'])
  write(epicFile, epic ?? "")
  fs.chmodSync(epicFile, 0o444)
  const r2 = lane(s.f, ['archive', 'a'])
  LC6 = { s, epicFile, log: laneLines(s.f), epicNow: read(epicFile) }
  const rr = lane(s.f, ['remove', 'a'])
  await test('after an archive that finished, a member naming the live record added, and an archive that failed on the epic write, remove refuses: the worktree kept and the epic still naming the live record (LC6)', () => {
    const why = () => detail(() => `archive ${r1.code} ${said(r1)}; archive ${r2.code} ${said(r2)}; remove ${rr.code} ${said(rr)}`)
    assert.equal(r1.code, 0)
    assert.notEqual(r2.code, 0)
    assert.notEqual(rr.code, 0)
    assert.ok(/dctr-lane: refused/.test(rr.err), why())
    assert.ok(exists(path.join(s.w, '.doctrine/records/a.md')), why())
    assert.notEqual(epic, null)
    assert.equal(typeof epic, 'string')
    assert.ok(!epic.startsWith('error:'), epic)
    assert.equal(read(epicFile), epic)
  })
}

// A fault in each write archive makes: remove refuses after any archive that did not finish (LC4).
for (const [i, [k, inject]] of [
  ['its lanes directory is a file', (s) => write(s.lanes, 'in the way\n')],
  ['a copy fails', (s) => { fs.mkdirSync(path.join(s.lanes, '.doctrine/records'), { recursive: true }); fs.chmodSync(path.join(s.lanes, '.doctrine/records'), 0o555) }],
  ['a link copy fails', (s) => { fs.mkdirSync(path.join(s.w, 'ld2')); fs.symlinkSync('../src.txt', path.join(s.w, 'ld2/lnk')); fs.mkdirSync(path.join(s.lanes, 'ld2'), { recursive: true }); fs.chmodSync(path.join(s.lanes, 'ld2'), 0o555) }],
  ['the epic write fails', (s) => fs.chmodSync(path.join(s.f.repo, 'docs/epics/E1.md'), 0o444)],
  ['the lane.log append fails', (s) => chmodIf(s.f.laneLog, 0o444)],
].entries()) {
  const s = matrixLane()
  inject(s)
  const ra = lane(s.f, ['archive', 'a']), rr = lane(s.f, ['remove', 'a'])
  await test(`archive where ${k} exits non-zero, and remove after it refuses with the worktree kept (LC4)`, () => {
    const why = () => detail(() => `archive ${ra.code} ${said(ra)}; remove ${rr.code} ${said(rr)}`)
    assert.notEqual(ra.code, 0)
    assert.notEqual(rr.code, 0)
    assert.ok(/dctr-lane: refused/.test(rr.err), why())
    assert.ok(exists(s.w), why())
    assert.ok(kindOf(path.join(s.w, '.doctrine/records/a.md')).startsWith('file '), why())
  })
}
// A fault in each write reset makes: the memory file's bytes, an untracked file and the old HEAD all survive.
for (const [i, [k, env, prep]] of [
  ['making the side branch', { DCTR_GIT_FAULT: ' branch a-was-' }],
  ['clearing skip-worktree', { DCTR_GIT_FAULT: ' update-index --no-skip-worktree ' }],
  ['the move', { DCTR_GIT_FAULT: ' reset --quiet --hard ' }],
  ['the memory file restore', null, (s) => ({ DCTR_GIT_LOCK_AFTER_RESET: path.join(s.w, 'SESSION_MEMORY.md') })],
  ['setting skip-worktree again', { DCTR_GIT_FAULT: ' update-index --skip-worktree ' }],
  ['the lane.log append', {}, (s) => { chmodIf(s.f.laneLog, 0o444); return {} }],
  ['saving the memory bytes', {}, (s) => { const sv = savedOf(s.w); if (sv) chmodIf(path.dirname(sv), 0o555); return {} }],
].entries()) {
  const s = matrixLane()
  const t = commitIn(s.f.repo, 'at-t.txt', 't\n', 't')
  write(path.join(s.w, 'notes.txt'), 'own\n')
  const old = head(s.w), mem = readBuf(path.join(s.w, 'SESSION_MEMORY.md'))
  const extra = prep ? prep(s) : {}
  const r = lane(s.f, ['reset', 'a', t], { env: { PATH: GPATH, ...env, ...extra } })
  { const sv = savedOf(s.w); if (sv) chmodIf(path.dirname(sv), 0o755) }
  const memNow = readBuf(path.join(s.w, 'SESSION_MEMORY.md')), named = namedSaved(r), saved = named ? readBuf(named) : Buffer.alloc(0)
  const kept = memNow.equals(mem) || saved.equals(mem)
  const reachable = head(s.w) === old || git(s.w, 'rev-parse', `a-was-${old.slice(0, 12)}`).out === old
  await test(`reset where ${k} fails exits non-zero, and the memory file's bytes (in place, or in a file its output names), the untracked file and the old HEAD all survive`, () => {
    const why = () => detail(() => `reset ${r.code} ${said(r)}; memory kept ${memNow.equals(mem)}; saved ${saved.length}`)
    assert.notEqual(r.code, 0)
    assert.ok(kept, why())
    assert.equal(read(path.join(s.w, 'notes.txt')), 'own\n')
    assert.ok(reachable, why())
  })
}
{
  // LC5: a run whose Records sits in no git repo.
  const s = matrixLane()
  const outRun = path.join(s.f.root, 'loose-records/orchestrate')
  fs.cpSync(s.f.run, outRun, { recursive: true })
  const lines = laneLines({ laneLog: path.join(outRun, 'lane.log') }).length, linesNB = laneLines({ laneLog: path.join(outRun, 'lane.log') }).filter(Boolean).length
  MATRIX.loose = outRun
  const epic = read(path.join(s.f.repo, 'docs/epics/E1.md'))
  const ra = lane(s.f, ['archive', 'a'], { env: { DCTR_RUN: outRun } })
  await test('archive refuses a run whose Records directory is in no git repo: nothing archived under that Records or the repo\'s, the repo\'s epic unchanged, no lane.log line (LC5)', () => {
    const why = () => detail(() => `archive ${ra.code} ${said(ra)}`)
    assert.notEqual(ra.code, 0)
    assert.ok(/is in no git repo/.test(ra.err), why())
    assert.ok(!exists(path.join(s.f.root, 'loose-records/lanes')), why())
    assert.ok(!exists(s.lanes), why())
    assert.notEqual(epic, null)
    assert.equal(typeof epic, 'string')
    assert.ok(!epic.startsWith('error:'), epic)
    assert.equal(read(path.join(s.f.repo, 'docs/epics/E1.md')), epic)
    assert.equal(laneLines({ laneLog: path.join(outRun, 'lane.log') }).length, lines)
    assert.equal(laneLines({ laneLog: path.join(outRun, 'lane.log') }).filter(Boolean).length, linesNB)
    assertLogKept(ra)
  })
}
{
  // Fixture proofs for the matrix, without the command: each hidden deletion is invisible to git diff HEAD and git status,
  // find -type f misses every link, the memlink revision tracks the memory file as a link out, the loose run's
  // Records is in no repo, and a read-only epic refuses a write.
  for (const [n, K] of [['3ac', KINDS[6]], ['3ad', KINDS[7]]]) {
    const s = matrixLane()
    K.prep(s)
    const diff = git(s.w, 'diff', '--name-only', 'HEAD').out, st = git(s.w, 'status', '--porcelain', '--untracked-files=no').out, v = git(s.w, 'ls-files', '-v', 'src.txt').out
    await test(`on the ${K.k} fixture, src.txt is absent, tagged S or h by ls-files -v, and neither git diff HEAD nor the status test names it`, () => {
      const why = () => detail(() => JSON.stringify({ diff, st, v }))
      assert.ok(!exists(path.join(s.w, 'src.txt')), why())
      assert.ok(/^(S|h) src\.txt$/.test(v), why())
      assert.ok(!diff.includes('src.txt'), why())
      assert.ok(!st.includes('src.txt'), why())
    })
  }
  const s = matrixLane()
  for (const K of KINDS.slice(1, 5)) K.prep(s)
  const fr = spawnOk('find', [s.w, '-type', 'f'], { encoding: 'utf8' })
  const found = fr.stdout.split('\n').map((x) => path.relative(s.w, x))
  await test('find -type f exits 0 listing src.txt and none of the four link kinds the matrix holds', () => {
    const why = () => detail(() => `find ${fr.status}; ${JSON.stringify(found.filter((x) => x.startsWith('lnk')))}`)
    assert.equal(fr.status, 0)
    assert.ok(found.includes('src.txt'), why())
    assert.ok(['lnk-in', 'lnk-out', 'lnk-dir', 'lnk-gone'].every((x) => !found.includes(x) && fs.lstatSync(path.join(s.w, x)).isSymbolicLink()), why())
  })
  const ls = git(MEMLINK.s.f.repo, 'ls-tree', MEMLINK.t, 'SESSION_MEMORY.md').out
  await test('the memlink revision tracks SESSION_MEMORY.md as a link to a file outside the worktree', () => {
    const why = () => detail(() => ls)
    assert.ok(ls.startsWith('120000 '), why())
    assert.equal(git(MEMLINK.s.f.repo, 'cat-file', '-p', `${MEMLINK.t}:SESSION_MEMORY.md`).out, MEMLINK.target)
    assert.ok(path.relative(MEMLINK.s.w, MEMLINK.target).startsWith('..'), why())
  })
  await test('the socket fixture\'s node child exited 0 and its sock is a socket, neither a file nor a link', () => {
    assert.equal(MATRIX.sock.made.status, 0)
    assert.equal(fs.lstatSync(path.join(MATRIX.sock.w, 'sock'), { throwIfNoEntry: false })?.isSocket(), true)
  })
  await test('the loose run\'s Records directory is in no git repo', () => {
    assert.notEqual(git(path.dirname(MATRIX.loose), 'rev-parse', '--show-toplevel').code, 0)
  })
  const ro = path.join(s.f.root, 'ro.md'); write(ro, 'x\n'); fs.chmodSync(ro, 0o444)
  let code = null; try { fs.writeFileSync(ro, 'y\n') } catch (e) { code = e.code }
  await test('a file made 0444, as the epic and lane.log fault rows make them, refuses a write here (EACCES)', () => {
    assert.equal(code, 'EACCES')
  })
  const live = path.join(LC6.s.w, '.doctrine/records/a.md')
  const names = parseDoc(LC6.epicNow).phases.filter((p) => p.record && path.resolve(LC6.s.f.repo, p.record) === live)
  const ops = LC6.log.map((l) => LANE_LINE.exec(l)?.[3])
  await test('before the LC6 remove, the epic is read-only and a member line resolves to the live record, and lane.log holds an archive line after the create', () => {
    const why = () => detail(() => JSON.stringify({ names, ops }))
    assert.equal(names.length, 1)
    assert.equal((fs.statSync(LC6.epicFile).mode & 0o222), 0)
    assert.ok(ops.lastIndexOf('archive') > ops.lastIndexOf('create'), why())
    assert.ok(ops.includes('create'), why())
  })
  const p = path.join(WASREV.s.f.root, 'p7')
  git(WASREV.s.f.repo, 'worktree', 'add', '-q', '--detach', p, WASREV.old)
  write(path.join(p, 'SESSION_MEMORY.md.was'), 'saved\n'); { const svp = savedOf(p); if (svp) write(svp, 'saved\n') }
  const mv = git(p, 'reset', '-q', '--hard', WASREV.t)
  await test('the .was revision tracks SESSION_MEMORY.md.was with bytes other than the memory file\'s, the old HEAD does not, and a plain reset --hard onto it overwrites an untracked SESSION_MEMORY.md.was while a file at the worktree\'s --git-path is untouched', () => {
    const why = () => detail(() => JSON.stringify({ mv, was: read(path.join(p, 'SESSION_MEMORY.md.was')) }))
    assert.equal(git(WASREV.s.f.repo, 'cat-file', '-p', `${WASREV.t}:SESSION_MEMORY.md.was`).out, 'tracked was')
    assert.ok(!WASREV.mem.equals(Buffer.from('tracked was\n')), why())
    assert.notEqual(git(WASREV.s.f.repo, 'cat-file', '-e', `${WASREV.old}:SESSION_MEMORY.md.was`).code, 0)
    assert.equal(mv.code, 0)
    assert.equal(read(path.join(p, 'SESSION_MEMORY.md.was')), 'tracked was\n')
    assert.equal(read(savedOf(p)), 'saved\n')
  })
}
{
  // Fixture proofs for LC9, without the command: each mode fixture changes src.txt's mode or type and keeps its bytes, the
  // index still says 100644, and git status prints nothing.
  for (const [i, K] of MODES.entries()) {
    const s = matrixLane()
    K.prep(s)
    const st = git(s.w, 'status', '--porcelain', '--untracked-files=no').out, idx = git(s.w, 'ls-files', '-s', 'src.txt').out
    const cur = bytesOf(path.join(s.w, 'src.txt')), bytes = cur !== null && crypto.createHash('sha256').update(cur).digest('hex') === crypto.createHash('sha256').update(git(s.w, 'cat-file', 'blob', ':src.txt').out + '\n').digest('hex')
    await test(`on the ${K.k} fixture, src.txt reads as an executable file or a link, with the index's bytes, the index entry is 100644, and the status test prints nothing`, () => {
      const why = () => detail(() => JSON.stringify({ st, idx, bytes }))
      assert.ok(['exec', 'link'].includes(modeOf(path.join(s.w, 'src.txt'))), why())
      assert.ok(bytes, why())
      assert.ok(idx.startsWith('100644 '), why())
      assert.equal(st, '')
    })
  }
  // Fixture proofs for LC11, without the command: each twin's index entry carries its flag's tag, the mode it was made with
  // and the blob git computes from the worktree (a link's from its target), and git status prints nothing.
  for (const [i, K] of UNTOUCHED.entries()) {
    const s = matrixLane()
    twin(s, K)
    const p = path.join(s.w, K.file), [tag, mode, blob] = git(s.w, 'ls-files', '-v', '-s', K.file).out.split(/\s+/)
    // A link is read back against the index blob's own content, not hashed the way the command hashes it.
    const link = K.mode === '120000', now = link ? targetOf(p) : git(s.w, 'hash-object', '--', K.file).out
    const want = link ? git(s.w, 'cat-file', '-p', blob).out : blob
    const st = git(s.w, 'status', '--porcelain', '--untracked-files=no').out
    await test(`on the ${K.k} twin, the index entry is tagged ${K.flag === '--skip-worktree' ? 'S' : 'h'} with mode ${K.mode} and ${link ? 'the target the index blob holds' : 'the blob git computes from the worktree'}, and the status test prints nothing`, () => {
      const why = () => detail(() => JSON.stringify({ tag, mode, blob, now, want, st }))
      assert.equal(tag, (K.flag === '--skip-worktree' ? 'S' : 'h'))
      assert.equal(mode, K.mode)
      assert.equal(modeOf(p), { '100644': 'plain', '100755': 'exec', '120000': 'link' }[K.mode])
      assert.ok((link ? now === 'src.txt' : /^[0-9a-f]{40}$/.test(now)), why())
      assert.equal(now, want)
      assert.equal(st, '')
    })
  }
  // Fixture proofs for LC12, without the command: each retargeted link's index entry is a 120000 link tagged by its flag,
  // the worktree link's target differs from the target the index blob holds, and git status prints nothing.
  for (const [i, K] of RETARGETED.entries()) {
    const s = matrixLane()
    twin(s, K)
    retarget(s, K)
    const p = path.join(s.w, K.file), [tag, mode, blob] = git(s.w, 'ls-files', '-v', '-s', K.file).out.split(/\s+/)
    const now = targetOf(p), was = git(s.w, 'cat-file', '-p', blob).out, st = git(s.w, 'status', '--porcelain', '--untracked-files=no').out
    await test(`on the retargeted ${K.flag.slice(2)} link fixture, the index entry is tagged ${K.flag === '--skip-worktree' ? 'S' : 'h'} with mode 120000, the worktree link reads other.txt while the index blob holds src.txt, and the status test prints nothing`, () => {
      assert.equal(tag, (K.flag === '--skip-worktree' ? 'S' : 'h'))
      assert.equal(mode, '120000')
      assert.equal(modeOf(p), 'link')
      assert.equal(now, 'other.txt')
      assert.equal(was, 'src.txt')
      assert.equal(st, '')
    })
  }
  // Fixture proof for LC10: the shim answers a fresh pane in each discriminating mode as the case names it.
  for (const [mode, status, session] of [['session-before', 'unknown', 'old'], ['idle-before', 'idle', null]]) {
    const f = fixture()
    const env = { ...BASE_ENV, HERDR_SHIM_DIR: f.shim, HERDR_SHIM_MODE: mode }
    spawnOk(path.join(bin, 'herdr'), ['tab', 'create'], { env })
    const got = JSON.parse(spawnOk(path.join(bin, 'herdr'), ['pane', 'get', 'p1'], { env, encoding: 'utf8' }).stdout)
    await test(`in ${mode} mode the herdr shim answers a fresh pane agent_status ${status} with agent session ${session}`, () => {
      assert.equal(got.result.pane.agent_status, status)
      assert.equal((got.result.pane.agent_session?.value ?? null), session)
    })
  }
}

// ---------------------------------------------------------------- the fixtures carry their defects

{
  const one = fixture()
  await test('the held-branch fixture\'s worktree list shows main checked out, without the command', () => {
    const why = () => detail(() => git(one.repo, 'worktree', 'list', '--porcelain').out)
    assert.ok(git(one.repo, 'worktree', 'list', '--porcelain').out.includes('branch refs/heads/main'), why())
  })
  const f = fixture()
  git(f.repo, 'worktree', 'add', '-q', '-b', 'z', path.join(f.repo, '.claude/worktrees/z'), f.base)
  const z = path.join(f.repo, '.claude/worktrees/z')
  append(path.join(z, 'src.txt'), 'dirty\n')
  append(path.join(z, 'SESSION_MEMORY.md'), 'kickoff\n')
  git(z, 'update-index', '--skip-worktree', 'SESSION_MEMORY.md')
  const st = git(z, 'status', '--porcelain', '--untracked-files=no').out
  await test('on a worktree made by hand, the status test prints the source change and not the skip-worktree memory file', () => {
    assert.equal(st, 'M src.txt')
  })
  git(z, 'checkout', '--', 'src.txt')
  git(f.repo, 'checkout', '-q', '-b', 'revm')
  const m = commitIn(f.repo, 'SESSION_MEMORY.md', '# memory at m\n', 'm')
  git(f.repo, 'checkout', '-q', 'main')
  const known = git(z, 'cat-file', '-e', `${m}^{commit}`).code
  const plain = git(z, 'reset', '--hard', m)
  git(z, 'update-index', '--no-skip-worktree', 'SESSION_MEMORY.md')
  const cleared = git(z, 'reset', '--hard', m)
  await test('in the worktree\'s own repo, a plain git reset --hard onto a revision that changes the memory file, which holds a local kickoff line under skip-worktree, exits 128, and the same reset with the bit cleared exits 0 at that revision (E15-D165)', () => {
    assert.equal(known, 0)
    assert.equal(plain.code, 128)
    assert.equal(cleared.code, 0)
    assert.equal(head(z), m)
  })
}
await test('m changes the tracked memory file against the base and k leaves it', () => {
  const why = () => detail(() => `${git(MEM.repo, 'diff', '--name-only', MEM.base, memM).out} / ${git(MEM.repo, 'diff', '--name-only', MEM.base, memK).out}`)
  assert.ok(git(MEM.repo, 'diff', '--name-only', MEM.base, memM).out.split('\n').includes('SESSION_MEMORY.md'), why())
  assert.ok(!git(MEM.repo, 'diff', '--name-only', MEM.base, memK).out.includes('SESSION_MEMORY.md'), why())
})
for (const kind of ['untracked', 'ignored']) {
  const { U, u, u2 } = UNT[kind]
  await test(`the ${kind}-memory fixture's base does not track SESSION_MEMORY.md, u does, and u2 changes it${kind === 'ignored' ? ', and the base ignores it' : ''}`, () => {
    const why = () => detail(() => kind)
    assert.ok(git(U.repo, 'ls-tree', '--name-only', U.base).out.split('\n').every((x) => x !== 'SESSION_MEMORY.md'), why())
    assert.ok(git(U.repo, 'ls-tree', '--name-only', u).out.split('\n').includes('SESSION_MEMORY.md'), why())
    assert.equal(git(U.repo, 'diff', '--name-only', u, u2).out, 'SESSION_MEMORY.md')
    assert.ok((kind === 'untracked' || read(path.join(U.repo, '.gitignore')).includes('SESSION_MEMORY.md')), why())
  })
}
{
  const s = seeded()
  const tracked = git(s.w, 'ls-files').out.split('\n')
  const st = git(s.w, 'status', '--porcelain', '--untracked-files=all').out
  await test('the seeded lane\'s evidence file is ignored and its memory change is invisible to git status, so a listing by git ls-files and git status misses both (E15-D62)', () => {
    const why = () => detail(() => JSON.stringify({ st, tracked }))
    assert.equal(git(s.w, 'check-ignore', '-q', '.doctrine/records/a/gate.out').code, 0)
    assert.ok(!tracked.includes('.doctrine/records/a/gate.out'), why())
    assert.ok(!st.includes('SESSION_MEMORY.md'), why())
    assert.ok(!st.includes('gate.out'), why())
    assert.equal(git(s.w, 'ls-files', '-v', 'SESSION_MEMORY.md').out, 'S SESSION_MEMORY.md')
    assert.notEqual(git(s.w, 'show', 'HEAD:SESSION_MEMORY.md').out + '\n', read(path.join(s.w, 'SESSION_MEMORY.md')))
    assert.ok(tracked.includes('docs/handoffs/a.md'), why())
  })
}
for (const [n, { s, file }] of Object.entries(TWINS)) {
  await test(`without the command, on the remove fixture whose ${file} changed after its archive, that file differs from its archived copy by sha256`, () => {
    assert.notEqual(shaOld(path.join(s.w, file)), shaOld(path.join(s.lanes, file)))
    assert.notEqual(shaOld(path.join(s.lanes, file)), null)
    assert.match(String(sha(path.join(s.lanes, file))), /^[0-9a-f]{64}$/)
  })
}
{
  const f = fixture({ handoffs: { a: null, c: '../outside/a.md' }, orchRecord: true })
  write(handoffOf(f, 'b'), handoffText(path.join(f.wt('a'), '.doctrine/records/a.md')))
  const text = (r) => read(handoffOf(f, r))
  await test('the bad handoffs carry no record line, an absolute one inside the worktree, and one outside the worktree; the first-resume fixture\'s record exists in the checkout and its worktree does not yet', () => {
    const why = () => detail(() => JSON.stringify([text('a'), text('b'), text('c')]))
    assert.ok(!/^record:/m.test(text('a')), why())
    assert.ok(text('b').includes(`record: \`${path.join(f.wt('a'), '.doctrine/records/a.md')}\``), why())
    assert.ok(path.isAbsolute(f.wt('a')), why())
    assert.ok(/^record: `\.\.\//m.test(text('c')), why())
    assert.ok(exists(path.join(f.repo, '.doctrine/records/a.md')), why())
    assert.ok(!exists(f.wt('a')), why())
  })
  const env = { ...BASE_ENV, HERDR_SHIM_DIR: f.shim }
  spawnOk(path.join(bin, 'herdr'), ['tab', 'create'], { env })
  const got = JSON.parse(spawnOk(path.join(bin, 'herdr'), ['pane', 'get', 'p1'], { env, encoding: 'utf8' }).stdout)
  await test('the herdr shim answers a fresh pane agent_status unknown with no agent session, as a fresh shell pane reads (L7)', () => {
    assert.equal(got.result.pane.agent_status, 'unknown')
    assert.equal(got.result.pane.agent_session, null)
  })
}
{
  const f = fixture()
  const epic = read(path.join(f.repo, 'docs/epics/E1.md')) || ''
  await test('the member fixture\'s epic names the lane\'s worktree record under phase build-a and another, existing record under phase a', () => {
    const why = () => detail(() => epic)
    assert.ok(epic.split('\n').includes('- phase build-a: .claude/worktrees/a/.doctrine/records/a.md'), why())
    assert.ok(epic.split('\n').includes(`- phase a: ${OTHER}`), why())
    assert.ok(exists(path.join(f.repo, OTHER)), why())
  })
  await test('before remove, the missing-record lane\'s kickoff still leads to a handoff naming the record, which is gone from the worktree and present in the archive', () => {
    const why = () => detail(() => JSON.stringify(MISSING))
    assert.equal(MISSING.kick, 'docs/handoffs/a.md')
    assert.ok(/^record: `\.doctrine\/records\/a\.md`$/m.test(MISSING.handoff), why())
    assert.ok(!MISSING.inWorktree, why())
    assert.ok(MISSING.archived, why())
  })
  write(path.join(f.wt('a'), 'stray.txt'), 'stray\n')
  const add = git(f.repo, 'worktree', 'add', '-q', '-b', 'a', f.wt('a'), f.base)
  await test('on the existing-path fixture, git worktree add -b refuses the path and still makes the branch, without the command', () => {
    const why = () => detail(() => `exit ${add.code}; ${JSON.stringify(branches(f.repo))}`)
    assert.notEqual(add.code, 0)
    assert.ok(branches(f.repo).some((b) => b.startsWith('a ')), why())
  })
  await test('the base-tracks fixture\'s base tracks docs/handoffs/a.md, byte for byte the handoff create is given', () => {
    assert.equal(git(TRACKS.repo, 'show', `${tracksBase}:docs/handoffs/a.md`).out + '\n', read(handoffOf(TRACKS)))
    assert.ok(spawnOk('git', ['show', `${tracksBase}:docs/handoffs/a.md`], { cwd: TRACKS.repo, env: { ...BASE_ENV, ...GIT_ENV } }).stdout.equals(fs.readFileSync(handoffOf(TRACKS))))
  })
  await test('the spaced fixture\'s worktree path holds whitespace', () => {
    const why = () => detail(() => SPACED.wt('a'))
    assert.ok(/\s/.test(SPACED.wt('a')), why())
  })
  const m = fixture({ branch: 'orch', handoffs: { merge: '.doctrine/records/merge.md' } })
  await test('the merge-base fixture\'s base is a commit and names no branch', () => {
    assert.equal(git(m.repo, 'rev-parse', '--verify', '-q', `${m.base}^{commit}`).code, 0)
    assert.notEqual(git(m.repo, 'show-ref', '--verify', '-q', `refs/heads/${m.base}`).code, 0)
  })
  await test('the run2 fixture\'s run is not named orchestrate and its lane.log holds the create line', () => {
    assert.notEqual(path.basename(RUN2.run), 'orchestrate')
    assert.equal(laneOf(read(RUN2.laneLog), 'a')?.worktree, RUN2.wt('a'))
  })
}

{
  // LR1, LR3: without the command, a hand-made worktree holding each file passes the old status test, git reset --hard
  // overwrites it, the ignored one is missed by ls-files --others --exclude-standard, and the newline name is quoted
  // by ls-files without -z.
  const z = path.join(CLOB.repo, '.claude/worktrees/zz')
  git(CLOB.repo, 'worktree', 'add', '-q', '-b', 'zz', z, CLOB.base)
  for (const x of ['notes.txt', '.doctrine/records/keep.txt', WEIRD]) write(path.join(z, x), 'own\n')
  const st = git(z, 'status', '--porcelain', '--untracked-files=no').out
  const std = git(z, 'ls-files', '--others', '--exclude-standard').out.split('\n')
  const all = git(z, 'ls-files', '--others').out.split('\n')
  const tree = git(z, 'ls-tree', '-r', '-z', '--name-only', clobT).out.split('\0')
  const plain = git(z, 'reset', '-q', '--hard', clobT)
  await test('t tracks notes.txt, the ignored keep.txt and the newline name; held untracked, the status test prints nothing, --exclude-standard misses keep.txt, ls-files without -z quotes the newline name, and a plain reset --hard overwrites all three', () => {
    const why = () => detail(() => JSON.stringify({ st, std, all, plain: plain.code }))
    assert.equal(st, '')
    assert.ok(tree.includes('notes.txt'), why())
    assert.ok(tree.includes('.doctrine/records/keep.txt'), why())
    assert.ok(tree.includes(WEIRD), why())
    assert.ok(!std.includes('.doctrine/records/keep.txt'), why())
    assert.ok(all.includes('.doctrine/records/keep.txt'), why())
    assert.ok(!all.includes(WEIRD), why())
    assert.ok(all.includes('"we\\nird.txt"'), why())
    assert.equal(plain.code, 0)
    assert.ok(['notes.txt', '.doctrine/records/keep.txt', WEIRD].every((x) => read(path.join(z, x)) === `${x} at t\n`), why())
  })
}
{
  // LR3: without the command, a hand-made worktree holding a file named as the directory t tracks: without -z both
  // listings quote the name, so the quoted directory prefix is not the quoted file name, and a plain reset --hard
  // replaces the file with the directory.
  const z = path.join(CLOB.repo, '.claude/worktrees/zd')
  git(CLOB.repo, 'worktree', 'add', '-q', '-b', 'zd', z, CLOB.base)
  write(path.join(z, WEIRD_DIR), 'own\n')
  const all = git(z, 'ls-files', '--others').out.split('\n')
  const tree = git(z, 'ls-tree', '-r', '--name-only', clobT).out.split('\n')
  const plain = git(z, 'reset', '-q', '--hard', clobT)
  await test('held untracked, the directory name is quoted "we\\nird.d" by ls-files and its file "we\\nird.d/inner.txt" by ls-tree without -z, and a plain reset --hard exits 0 and leaves a directory where the file was', () => {
    const why = () => detail(() => JSON.stringify({ all, tree, plain: plain.code }))
    assert.ok(all.includes('"we\\nird.d"'), why())
    assert.ok(tree.includes('"we\\nird.d/inner.txt"'), why())
    assert.equal(plain.code, 0)
    assert.ok(fs.statSync(path.join(z, WEIRD_DIR)).isDirectory(), why())
  })
}
{
  const r = create(DLINK, 'a', { base: dlinkBase })
  await test('create refuses a memory file tracked as a dangling link out of the worktree: nothing created at its target, no herdr call, no lane.log line (LR6)', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; target ${exists(goneMem)}`)
    assert.notEqual(r.code, 0)
    assert.ok(!exists(goneMem), why())
    assert.equal(shimLog(DLINK).length, 0)
    assert.equal(laneLines(DLINK).length, 0)
    assert.equal(laneLines(DLINK).filter(Boolean).length, 0)
    assertLogKept(r)
  })
  const ls = git(DLINK.repo, 'ls-tree', dlinkBase, 'SESSION_MEMORY.md').out
  const m = path.join(DLINK.repo, 'SESSION_MEMORY.md')
  await test('the dangling base tracks SESSION_MEMORY.md as a link: existsSync calls it absent, lstat finds it, and its target does not exist', () => {
    const why = () => detail(() => ls)
    assert.ok(ls.startsWith('120000 '), why())
    assert.ok(!fs.existsSync(m), why())
    assert.ok(Boolean(fs.lstatSync(m, { throwIfNoEntry: false })), why())
    assert.ok(!exists(goneMem), why())
  })
}
{
  // LR6: the docs/handoffs link base: cat-file does not resolve a path through a tree link, so only the escape test stops the copy.
  const ls = git(HLINK.repo, 'ls-tree', hlinkBase, 'docs/handoffs').out
  const cat = git(HLINK.repo, 'cat-file', '-e', `${hlinkBase}:docs/handoffs/a.md`)
  await test('the handoffs-link base tracks docs/handoffs as a link to the outside directory, and cat-file -e of docs/handoffs/a.md at it fails', () => {
    const why = () => detail(() => ls)
    assert.ok(ls.startsWith('120000 '), why())
    assert.notEqual(cat.code, 0)
    assert.equal(fs.realpathSync(path.join(HLINK.repo, 'docs/handoffs')), fs.realpathSync(outsideH))
  })
}
{
  // LR1: without the command, a hand-made worktree holding nd/f untracked, where t tracks nd as a file: a plain
  // reset --hard exits 0 and nd/f is gone.
  const z = path.join(CLOB.repo, '.claude/worktrees/zn')
  git(CLOB.repo, 'worktree', 'add', '-q', '-b', 'zn', z, CLOB.base)
  write(path.join(z, 'nd/f'), 'own\n')
  const all = git(z, 'ls-files', '-z', '--others').out.split('\0')
  const plain = git(z, 'reset', '-q', '--hard', clobT)
  await test('held untracked, nd/f is listed by ls-files --others, t tracks nd as a file, and a plain reset --hard exits 0 and leaves nd a file with nd/f gone', () => {
    const why = () => detail(() => JSON.stringify({ all, plain: plain.code }))
    assert.ok(all.includes('nd/f'), why())
    assert.equal(git(CLOB.repo, 'cat-file', '-t', `${clobT}:nd`).out, 'blob')
    assert.equal(plain.code, 0)
    assert.ok(fs.statSync(path.join(z, 'nd')).isFile(), why())
    assert.equal(readOld(path.join(z, 'nd/f')), null)
  })
}
{
  // S3: the bulk lane's names, listed by find and by ls-files --others -z, each run past 1 MB.
  const z = path.join(tmp, 'bulkproof')
  for (const b of BULK) write(path.join(z, b), 'bulk\n')
  git(z, 'init', '-q')
  const big = { encoding: 'utf8', maxBuffer: Infinity }
  const found = spawnOk('find', [z, '-type', 'f', '-print0'], big).stdout.length
  const others = spawnOk('git', ['-C', z, 'ls-files', '-z', '--others'], big).stdout.length
  await test('6000 bulk names list past 1 MB by find and by ls-files --others -z', () => {
    const why = () => detail(() => JSON.stringify({ found, others }))
    assert.ok(found > 1 << 20, why())
    assert.ok(others > 1 << 20, why())
  })
}
for (const [n, { s, file, st }] of Object.entries(HIDDEN)) {
  if (n === '1y4') {
    await test(`without the command, on the remove fixture holding ${file} written after its archive, that file differs from its archived copy, and git status, trimmed and cut at column 3, names SESSION_MEMORY.md for it`, () => {
      assert.equal(st.trim().slice(3), 'SESSION_MEMORY.md')
      assert.match(String(sha(path.join(s.lanes, file))), /^[0-9a-f]{64}$/)
      assert.notEqual(shaOld(path.join(s.w, file)), shaOld(path.join(s.lanes, file)))
    })
  } else if (n === '1y2') {
    await test(`without the command, on the remove fixture holding ${file} written after its archive, that file is in the worktree and differs from its archived copy, the archive holds no entry at that path, and git status does not name it`, () => {
      const why = () => detail(() => JSON.stringify(st))
      assert.ok(!st.includes(file), why())
      assert.notEqual(shaOld(path.join(s.w, file)), shaOld(path.join(s.lanes, file)))
      assert.match(String(sha(path.join(s.w, file))), /^[0-9a-f]{64}$/)
      assert.equal(sha(path.join(s.lanes, file)), null)
      assert.equal(statOf(path.join(s.lanes, file)), null)
    })
  } else {
    await test(`without the command, on the remove fixture holding ${file} written after its archive, that file differs from its archived copy and git status does not name it`, () => {
      const why = () => detail(() => JSON.stringify(st))
      assert.ok(!st.includes(file), why())
      assert.match(String(sha(path.join(s.lanes, file))), /^[0-9a-f]{64}$/)
      assert.notEqual(shaOld(path.join(s.w, file)), shaOld(path.join(s.lanes, file)))
    })
  }
}
{
  // LR1: without the command, a hand-made worktree hiding a src.txt change passes the status test, and a plain
  // reset --hard onto s, which changes src.txt, exits 128 only after anything run before it.
  for (const flag of ['--skip-worktree', '--assume-unchanged']) {
    const z = path.join(CLOB.repo, `.claude/worktrees/zs${flag.slice(2, 4)}`)
    git(CLOB.repo, 'worktree', 'add', '-q', '-b', `zs${flag.slice(2, 4)}`, z, CLOB.base)
    git(z, 'update-index', flag, 'src.txt')
    write(path.join(z, 'src.txt'), 'own\n')
    const st = git(z, 'status', '--porcelain', '--untracked-files=no').out
    const changes = git(CLOB.repo, 'diff', '--name-only', CLOB.base, clobS).out
    const plain = git(z, 'reset', '-q', '--hard', clobS)
    await test(`s changes src.txt; with the change hidden by ${flag.slice(2)}, the status test prints nothing and a plain reset --hard onto s exits 128`, () => {
      assert.equal(st, '')
      assert.equal(changes, 'src.txt')
      assert.equal(plain.code, 128)
      assert.equal(read(path.join(z, 'src.txt')), 'own\n')
    })
  }
}
{
  const ls = git(MLINK.repo, 'ls-tree', mlinkBase, 'SESSION_MEMORY.md').out
  await test('the memory-link base tracks SESSION_MEMORY.md as a link whose real path is the outside file', () => {
    const why = () => detail(() => ls)
    assert.ok(ls.startsWith('120000 '), why())
    assert.equal(fs.realpathSync(path.join(MLINK.repo, 'SESSION_MEMORY.md')), fs.realpathSync(outsideMem))
  })
}
for (const name of ['a b.md', 'a|b.md']) {
  const rel = `docs/handoffs/${name}`
  await test(`kickoffHandoff does not read ${JSON.stringify(rel)} back from a kickoff line naming it`, () => {
    assert.notEqual(kickoffHandoff(`## Next Session Kickoff\nhandoff: ${rel} | state: open\n`), rel)
  })
}
{
  const ls = git(LINKED.repo, 'ls-tree', linkedBase, 'evil').out
  const lexical = path.resolve(LINKED.wt('a'), 'evil/a.md')
  await test('the linked base tracks evil as a link to a directory outside the worktree, and the record path is inside the worktree as written', () => {
    const why = () => detail(() => ls)
    assert.ok(ls.startsWith('120000 '), why())
    assert.equal(fs.realpathSync(path.join(LINKED.repo, 'evil')), outside)
    assert.equal(path.relative(LINKED.wt('a'), lexical), 'evil/a.md')
  })
}

// The refusals no other case reaches, one fixture each.
{
  const f = fixture()
  const r = create(f, 'a', { env: { DCTR_RUN: path.join(f.root, 'no-such-run') } })
  await test('create refuses a run directory that does not exist, making no worktree or branch for the role, no herdr call and no lane.log change', () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assertMadeNothing(f, 'a', r)
    assert.ok(/the run directory .* does not exist/.test(r.err), why())
  })
  const rn = lane(f, ['create', 'a', f.root, f.base, handoffOf(f)])
  await test('create refuses a repo argument that is no git repo, making no worktree or branch for the role, no herdr call and no lane.log change', () => {
    const why = () => detail(() => `exit ${rn.code} ${said(rn)}`)
    assertMadeNothing(f, 'a', rn)
    assert.ok(/is not a git repo/.test(rn.err), why())
  })
  git(f.repo, 'branch', 'a', f.base)
  const tipA = git(f.repo, 'rev-parse', 'refs/heads/a').out
  const rb = create(f)
  await test('create refuses when git worktree add fails, here on a branch a that already exists: no worktree, no herdr call, no lane.log line, and branch a, which it did not make, kept at its commit and never named as made or left in place', () => {
    const why = () => detail(() => `exit ${rb.code} ${said(rb)}; branches ${JSON.stringify(branches(f.repo))}`)
    assert.notEqual(rb.code, 0)
    assert.ok(/dctr-lane: refused, git worktree add failed/.test(rb.err), why())
    assert.ok(!rb.err.includes('the branch a'), why())
    assert.ok(!exists(f.wt('a')), why())
    assert.equal(shimLog(f).length, 0)
    assert.equal(laneLines(f).length, 0)
    assert.equal(laneLines(f).filter(Boolean).length, 0)
    assert.equal(git(f.repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/a').out, tipA)
    assertLogKept(rb)
  })
}
{
  const s = seeded()
  write(path.join(s.w, 'SESSION_MEMORY.md'), MEMORY)
  const ra = lane(s.f, ['archive', 'a'])
  await test('archive refuses a lane whose memory file kickoff leads to no record: nothing archived, no lane.log line', () => {
    const why = () => detail(() => `exit ${ra.code} ${said(ra)}`)
    assert.notEqual(ra.code, 0)
    assert.ok(/leads to no record inside it/.test(ra.err), why())
    assert.ok(!exists(s.lanes), why())
    assert.equal(laneLines(s.f).length, 1)
    assert.equal(laneLines(s.f).filter(Boolean).length, 1)
    assertLogKept(ra)
  })
  const t = seeded()
  fs.rmSync(t.w, { recursive: true, force: true })
  const rr = lane(t.f, ['remove', 'a'])
  await test('remove refuses a lane whose worktree no longer exists, no lane.log line', () => {
    const why = () => detail(() => `exit ${rr.code} ${said(rr)}`)
    assert.notEqual(rr.code, 0)
    assert.ok(/the worktree .* of a does not exist/.test(rr.err), why())
    assert.equal(laneLines(t.f).length, 1)
    assert.equal(laneLines(t.f).filter(Boolean).length, 1)
    assertLogKept(rr)
  })
}

// ---------------------------------------------------------------- names that are not UTF-8 (LC14)

// t\xff decodes to t�, the name of another real file, so a listing decoded as text names one file twice and the
// other never. A filesystem that refuses such a name (APFS: EILSEQ) cannot hold the fixture, and its cases skip.
const BADNAME = Buffer.from([0x74, 0xff]), REPLACED = 't�', CAFE = 'café.txt'
const roundTrips = (b) => Buffer.from(b.toString()).equals(b)
/** The selftest's hasBytes, which throws on a failed readdir, kept for the conjuncts ported into test bodies. */
const hasBytesOld = (dir, bytes) => fs.readdirSync(dir, { encoding: 'buffer' }).some((n) => n.equals(bytes))
/** hasBytes for module-scope reads: false where `dir` cannot be read. */
const hasBytes = (dir, bytes) => { try { return fs.readdirSync(dir, { encoding: 'buffer' }).some((n) => n.equals(bytes)) } catch { return false } }
const badPath = (w) => Buffer.concat([Buffer.from(w + '/'), BADNAME])
/** Writes t\xff into `w`: null when written, 'EILSEQ' where the filesystem refuses the name; any other failure is a
 *  fixture fault and throws, as the selftest's did. */
const writeBad = (w) => { try { fs.writeFileSync(badPath(w), 'invalid name\n'); return null } catch (e) { if (e.code === 'EILSEQ') return e.code; throw new Error(`the t\\xff fixture could not be written in ${w}: ${e.code}`) } }
/** The skip reason for writeBad's answer: false where it wrote the file (the case runs), the reason where it answered
 *  EILSEQ (the case is skipped); writeBad has already thrown on any other failure. */
const skipOn = (code) => code !== null && `this filesystem refuses a name that is not UTF-8 (${code}); a filesystem that accepts one (Linux ext4) runs it`
const NAMED = /dctr-lane: refused, .*t\\xff/
{
  const s = seeded()
  write(path.join(s.w, REPLACED), 'the valid name\n')
  const code = writeBad(s.w)
  {
    const ra = code ? null : lane(s.f, ['archive', 'a'])
    await test('archive refuses a lane holding t\\xff beside t\\ufffd, naming the bytes: nothing archived, the worktree and both files kept, no lane.log line (LC14)', { skip: skipOn(code) }, () => {
      const why = () => detail(() => `exit ${ra.code} ${said(ra)}`)
      assert.notEqual(ra.code, 0)
      assert.ok(NAMED.test(ra.err), why())
      assert.ok(!exists(s.lanes), why())
      assert.ok(hasBytesOld(s.w, BADNAME), why())
      assert.ok(exists(path.join(s.w, REPLACED)), why())
      assert.equal(laneLines(s.f).length, 1)
      assert.equal(laneLines(s.f).filter(Boolean).length, 1)
      assertLogKept(ra)
    })
    await test('the archive fixture\'s worktree, read by readdirSync as buffers, holds the bytes 74 ff, which do not survive a UTF-8 decode and re-encode, and t\\ufffd, which does', { skip: skipOn(code) }, () => {
      const why = () => detail(() => JSON.stringify(fs.readdirSync(s.w, { encoding: 'buffer' }).map((n) => n.toString('hex'))))
      assert.ok(hasBytesOld(s.w, BADNAME), why())
      assert.ok(!roundTrips(BADNAME), why())
      assert.ok(hasBytesOld(s.w, Buffer.from(REPLACED)), why())
      assert.ok(roundTrips(Buffer.from(REPLACED)), why())
    })
  }
  const t = seeded()
  write(path.join(t.w, REPLACED), 'the valid name\n')
  const archived = lane(t.f, ['archive', 'a'])
  const code2 = writeBad(t.w)
  {
    // read before the remove, which takes the worktree with it if it does not refuse
    // each listing's outcome is kept beside its answer, so a directory that cannot be listed fails the test below by
    // assertion where the selftest's readdir threw, and nothing here throws (rule 2)
    const listing = (dir) => { try { return { ok: true, names: fs.readdirSync(dir, { encoding: 'buffer' }) } } catch (e) { return { ok: false, code: e.code, names: [] } } }
    const lanesListing = code2 ? null : listing(t.lanes), wtListing = code2 ? null : listing(t.w)
    const before = !code2 && lanesListing.names.some((n) => n.equals(BADNAME)), copy = !code2 && exists(path.join(t.lanes, REPLACED)), bothBad = !code2 && wtListing.names.some((n) => n.equals(BADNAME)), bothValid = !code2 && wtListing.names.some((n) => n.equals(Buffer.from(REPLACED)))
    const rr = code2 ? null : lane(t.f, ['remove', 'a'])
    await test('remove refuses a lane given t\\xff after an archive that held t\\ufffd, naming the bytes: the worktree kept, t\\xff intact, no lane.log line (LC14)', { skip: skipOn(code2) }, () => {
      const why = () => detail(() => `archive ${archived.code}; remove ${rr.code} ${said(rr)}`)
      assert.equal(archived.code, 0)
      assert.notEqual(rr.code, 0)
      assert.ok(NAMED.test(rr.err), why())
      assert.ok(exists(t.w), why())
      assert.equal(read(badPath(t.w)), 'invalid name\n')
      assert.equal(laneLines(t.f).length, 2)
      assert.equal(laneLines(t.f).filter(Boolean).length, 2)
      assertLogKept(rr)
    })
    await test('before that remove, the archive holds t\\ufffd and no entry named 74 ff, and the worktree holds both', { skip: skipOn(code2) }, () => {
      const why = () => detail(() => `${copy} ${before} ${bothBad} ${bothValid}`)
      assert.ok(copy, why())
      assert.ok(lanesListing.ok, `the archive ${t.lanes} could not be listed: ${lanesListing.code}`)
      assert.ok(wtListing.ok, `the worktree ${t.w} could not be listed: ${wtListing.code}`)
      assert.ok(!before, why())
      assert.ok(bothBad, why())
      assert.ok(bothValid, why())
    })
  }
}
{
  // Every filesystem: a find on PATH that lists the real worktree and then one name ending in 74 ff.
  const fbin = path.join(tmp, 'findbin'); fs.mkdirSync(fbin)
  const realFind = spawnOk('sh', ['-c', 'command -v find'], { encoding: 'utf8' }).stdout.trim()
  fs.writeFileSync(path.join(fbin, 'find'), `#!/bin/sh\n${shq(realFind)} "$@" || exit\nprintf '%s/t\\377\\000' "$1"\n`)
  fs.chmodSync(path.join(fbin, 'find'), 0o755)
  const s = seeded()
  const ra = lane(s.f, ['archive', 'a'], { env: { PATH: `${fbin}:${bin}:${process.env.PATH}` } })
  await test('archive refuses, naming the bytes, when find lists a name ending in 74 ff: nothing archived, no lane.log line (LC14)', () => {
    const why = () => detail(() => `exit ${ra.code} ${said(ra)}`)
    assert.notEqual(ra.code, 0)
    assert.ok(NAMED.test(ra.err), why())
    assert.ok(!exists(s.lanes), why())
    assert.equal(laneLines(s.f).length, 1)
    assert.equal(laneLines(s.f).filter(Boolean).length, 1)
    assertLogKept(ra)
  })
  const listed = spawnOk(path.join(fbin, 'find'), [s.w, '-path', path.join(s.w, '.git'), '-prune', '-o', '!', '-type', 'd', '-print0'])
  const names = listed.stdout.toString('latin1').split('\0').filter(Boolean).map((n) => Buffer.from(n, 'latin1'))
  await test('without the command, the find shim exits 0 listing the worktree\'s files and last the bytes <worktree>/t ff, which do not survive a UTF-8 decode and re-encode', () => {
    const why = () => detail(() => `${listed.status} ${JSON.stringify(names.map((n) => n.toString('hex')))}`)
    assert.equal(listed.status, 0)
    assert.equal(names.at(-1)?.equals(badPath(s.w)), true)
    assert.ok(!roundTrips(names.at(-1)), why())
    assert.ok(names.some((n) => n.toString().endsWith('/src.txt')), why())
  })
  // reset runs the same refusal (LA-1, LC15)
  const r = fixture(); create(r)
  const rw = r.wt('a'), rhead = head(rw), rbr = branches(r.repo)
  const rs = lane(r, ['reset', 'a', r.base], { env: { PATH: `${fbin}:${bin}:${process.env.PATH}` } })
  await test('reset to the base the lane is already at refuses, naming the bytes, when find lists a name ending in 74 ff: HEAD still at the base, no side branch, no lane.log line (LA-1, LC15)', () => {
    const why = () => detail(() => `exit ${rs.code} ${said(rs)}`)
    assert.notEqual(rs.code, 0)
    assert.ok(NAMED.test(rs.err), why())
    assert.equal(head(rw), rhead)
    assert.equal(head(rw), r.base)
    assert.equal(JSON.stringify(branches(r.repo)), JSON.stringify(rbr))
    assert.equal(laneLines(r).length, 1)
    assert.equal(laneLines(r).filter(Boolean).length, 1)
    assertLogKept(rs)
  })
  const rl = spawnOk(path.join(fbin, 'find'), [rw, '-path', path.join(rw, '.git'), '-prune', '-o', '!', '-type', 'd', '-print0'])
  await test('without the command, the find shim on the reset fixture\'s worktree exits 0 and lists last the bytes <worktree>/t ff', () => {
    const why = () => detail(() => `${rl.status} ${rl.stdout.toString('hex').slice(-40)}`)
    assert.equal(rl.status, 0)
    assert.ok(rl.stdout.subarray(rl.stdout.lastIndexOf(0, rl.stdout.length - 2) + 1, -1).equals(badPath(rw)), why())
  })
}
{
  // Linux: an untracked t\xff beside t\ufffd in a lane, and the known-good twin, an untracked café.txt.
  const r = fixture(); create(r)
  const rw = r.wt('a')
  write(path.join(rw, REPLACED), 'the valid name\n')
  const code = writeBad(rw)
  {
    const rhead = head(rw), rbr = branches(r.repo)
    await test('the reset fixture\'s worktree holds the bytes 74 ff, which do not survive a UTF-8 decode and re-encode, and t\\ufffd', { skip: skipOn(code) }, () => {
      const why = () => detail(() => JSON.stringify(fs.readdirSync(rw, { encoding: 'buffer' }).map((n) => n.toString('hex'))))
      assert.ok(hasBytesOld(rw, BADNAME), why())
      assert.ok(!roundTrips(BADNAME), why())
      assert.ok(hasBytesOld(rw, Buffer.from(REPLACED)), why())
    })
    const rs = code ? null : lane(r, ['reset', 'a', r.base])
    await test('reset to the base the lane is already at refuses a lane holding an untracked t\\xff beside t\\ufffd, naming the bytes: HEAD still at the base, both files kept, no side branch, no lane.log line (LA-1, LC15)', { skip: skipOn(code) }, () => {
      const why = () => detail(() => `exit ${rs.code} ${said(rs)}`)
      assert.notEqual(rs.code, 0)
      assert.ok(NAMED.test(rs.err), why())
      assert.equal(head(rw), rhead)
      assert.equal(head(rw), r.base)
      assert.ok(hasBytesOld(rw, BADNAME), why())
      assert.ok(exists(path.join(rw, REPLACED)), why())
      assert.equal(JSON.stringify(branches(r.repo)), JSON.stringify(rbr))
      assert.equal(laneLines(r).length, 1)
      assert.equal(laneLines(r).filter(Boolean).length, 1)
      assertLogKept(rs)
    })
  }
  const g = fixture(); create(g)
  const gw = g.wt('a')
  write(path.join(gw, CAFE), 'accented\n')
  const gs = lane(g, ['reset', 'a', g.base])
  await test('reset of a lane holding an untracked café.txt exits 0 and keeps it (LA-1, LC15)', () => {
    assert.equal(gs.code, 0)
    assert.equal(read(path.join(gw, CAFE)), 'accented\n')
    assert.equal(laneLines(g).length, 2)
    assert.equal(laneLines(g).filter(Boolean).length, 2)
  })
}
{
  // The known-good twin: a valid non-ASCII name archives and removes.
  const s = seeded()
  write(path.join(s.w, CAFE), 'accented\n')
  const ra = lane(s.f, ['archive', 'a'])
  const copied = shaOld(path.join(s.lanes, CAFE)) === shaOld(path.join(s.w, CAFE)) && shaOld(path.join(s.lanes, CAFE)) !== null
  const rr = lane(s.f, ['remove', 'a'])
  await test('archive then remove of a lane holding café.txt: archive exits 0 with an equal sha256 copy, and remove exits 0 with the worktree gone (LC14)', () => {
    const why = () => detail(() => `archive ${ra.code} ${said(ra)}; copied ${copied}; remove ${rr.code} ${said(rr)}`)
    assert.equal(ra.code, 0)
    assert.ok(copied, why())
    assert.equal(rr.code, 0)
    assert.ok(!exists(s.w), why())
  })
  await test('café.txt\'s name bytes survive a UTF-8 decode and re-encode', () => {
    const why = () => detail(() => Buffer.from(CAFE).toString('hex'))
    assert.ok(roundTrips(Buffer.from(CAFE)), why())
    assert.equal(Buffer.from(CAFE).length, CAFE.length + 1)
  })
}

// ---------------------------------------------------------------- index names that are not UTF-8 (LA-1, LC16)

// The index stores a name as bytes, so an entry t\xff can be made where the filesystem refuses the file. Decoded, it
// reads as t�; a tracked decoy t� with the entry's bytes then passes for it, and a deletion of t\xff that
// skip-worktree or assume-unchanged hides from git status goes unseen.
const gitIn = (cwd, args, input) => (isDir(cwd) ? spawnOk('git', args, { cwd, input, env: { ...BASE_ENV, ...GIT_ENV } }) : { status: null, stdout: Buffer.alloc(0), stderr: Buffer.from(`no directory ${cwd}`) })
const nul = (b) => Buffer.concat([b, Buffer.from([0])])
const hideIndexed = (w, flag) => gitIn(w, ['update-index', flag, '-z', '--stdin'], nul(BADNAME))
/** Commits into lane `w` an index entry t\xff and a tracked decoy t�, both holding 'invalid name\n', with no t\xff
 *  file written, and marks the entry `flag`: on any filesystem, a deletion git status cannot see. */
const indexBad = (w, flag = '--skip-worktree') => {
  write(path.join(w, REPLACED), 'invalid name\n'); git(w, 'add', REPLACED)
  const blob = git(w, 'hash-object', '-w', REPLACED).out
  gitIn(w, ['update-index', '-z', '--index-info'], nul(Buffer.concat([Buffer.from(`100644 ${blob}\t`), BADNAME])))
  git(w, 'commit', '-qm', 'tracked t\\xff and its decoy')
  hideIndexed(w, flag)
}
/** Asserts, without the command, that `w`'s index holds t\xff tagged `tag` with the decoy's blob, no t\xff is on disk, the decoy
 *  is, t\xff does not survive a UTF-8 decode and re-encode, and the status test prints nothing. */
const assertCarriesHidden = (w, tag) => {
  const out = gitIn(w, ['ls-files', '-v', '-s', '-z']).stdout, entries = []
  for (let at = 0, end; (end = out.indexOf(0, at)) >= 0; at = end + 1) entries.push(out.subarray(at, end))
  const e = entries.find((b) => b.subarray(b.indexOf(9) + 1).equals(BADNAME))
  const m = e && /^(\S) \d+ ([0-9a-f]+) /.exec(e.toString('latin1'))
  assert.ok(Boolean(m), out.toString('hex'))
  assert.equal(m[1], tag)
  assert.equal(m[2], git(w, 'hash-object', REPLACED).out)
  assert.ok(!hasBytesOld(w, BADNAME), 't\\xff is on disk')
  assert.ok(exists(path.join(w, REPLACED)), 't\\ufffd is not on disk')
  assert.ok(!roundTrips(BADNAME), '74 ff survives a UTF-8 round trip')
  assert.equal(git(w, 'status', '--porcelain', '--untracked-files=no').out, '')
}
{
  // Every filesystem: the entry is made in the index alone.
  const s = seeded()
  indexBad(s.w)
  const ra = lane(s.f, ['archive', 'a']), rr = lane(s.f, ['remove', 'a'])
  await test('remove refuses, naming the bytes, a lane whose index holds t\\xff deleted under skip-worktree beside a tracked t\\ufffd of the same bytes: the worktree kept, no remove line (LA-1, LC16)', () => {
    const why = () => detail(() => `archive ${ra.code} ${said(ra)}; remove ${rr.code} ${said(rr)}`)
    assert.equal(ra.code, 0)
    assert.notEqual(rr.code, 0)
    assert.ok(NAMED.test(rr.err), why())
    assert.ok(exists(s.w), why())
    assert.equal(laneLines(s.f).length, 2)
    assert.equal(laneLines(s.f).filter(Boolean).length, 2)
    assertLogKept(rr)
  })
  const r = fixture(); create(r)
  const rw = r.wt('a')
  indexBad(rw)
  const rhead = head(rw), rbr = branches(r.repo)
  await test('without the command, the index fixture\'s index holds t\\xff tagged S with the decoy\'s blob, no t\\xff is on disk, t\\ufffd is, and the status test prints nothing', () => {
    assertCarriesHidden(rw, 'S')
  })
  const rs = lane(r, ['reset', 'a', rhead])
  await test('reset to the lane\'s own HEAD refuses, naming the bytes, a lane whose index holds t\\xff deleted under skip-worktree beside a tracked t\\ufffd of the same bytes: HEAD still there, no side branch, no lane.log line (LA-1, LC16)', () => {
    const why = () => detail(() => `exit ${rs.code} ${said(rs)}`)
    assert.notEqual(rs.code, 0)
    assert.ok(NAMED.test(rs.err), why())
    assert.equal(head(rw), rhead)
    assert.equal(JSON.stringify(branches(r.repo)), JSON.stringify(rbr))
    assert.equal(laneLines(r).length, 1)
    assert.equal(laneLines(r).filter(Boolean).length, 1)
    assertLogKept(rs)
  })
  // the known-good twin: a tracked café.txt under skip-worktree, untouched
  const g = seeded()
  commitIn(g.w, CAFE, 'accented\n', 'café'); git(g.w, 'update-index', '--skip-worktree', CAFE)
  const tag = git(g.w, '-c', 'core.quotepath=false', 'ls-files', '-v', CAFE).out
  const ga = lane(g.f, ['archive', 'a']), gr = lane(g.f, ['remove', 'a'])
  await test('archive then remove of a lane holding a tracked café.txt under skip-worktree both exit 0, the worktree gone (LA-1, LC16)', () => {
    const why = () => detail(() => `archive ${ga.code} ${said(ga)}; remove ${gr.code} ${said(gr)}`)
    assert.equal(ga.code, 0)
    assert.equal(gr.code, 0)
    assert.ok(!exists(g.w), why())
  })
  const h = fixture(); create(h)
  const hw = h.wt('a')
  commitIn(hw, CAFE, 'accented\n', 'café'); git(hw, 'update-index', '--skip-worktree', CAFE)
  const hs = lane(h, ['reset', 'a', h.base])
  await test('reset of a lane holding a tracked café.txt under skip-worktree moves to the base (LA-1, LC16)', () => {
    assert.equal(hs.code, 0)
    assert.equal(head(hw), h.base)
  })
  await test('the twin\'s café.txt index entry is tagged S and its name survives a UTF-8 decode and re-encode', () => {
    const why = () => detail(() => JSON.stringify(tag))
    assert.equal(tag, `S ${CAFE}`)
    assert.ok(roundTrips(Buffer.from(CAFE)), why())
  })
}
for (const [flag, tag] of [['--skip-worktree', 'S'], ['--assume-unchanged', 'h']]) {
  // Linux: t\xff written on disk and committed, then hidden by `flag` and deleted.
  const r = fixture(); create(r)
  const rw = r.wt('a')
  write(path.join(rw, REPLACED), 'invalid name\n')
  const code = writeBad(rw)
  const T3 = `without the command, the ${flag.slice(2)} disk fixture's index holds t\\xff tagged ${tag} with the decoy's blob, the file is gone, and the status test prints nothing`
  const T1 = `reset to a revision that changes t\\xff refuses a lane whose t\\xff was deleted under ${flag.slice(2)} beside t\\ufffd: HEAD at c1, t\\xff still absent, no side branch, no lane.log line (LA-1, LC16, E15-D165)`
  const T2 = `remove refuses a lane whose t\\xff, committed on disk, was deleted under ${flag.slice(2)} beside t\\ufffd: the worktree kept, no remove line (LA-1, LC16)`
  if (code) { for (const t of [T3, T1, T2]) await test(t, { skip: skipOn(code) }); continue }
  git(rw, 'add', '-A'); git(rw, 'commit', '-qm', 'c1')
  const c1 = head(rw)
  fs.writeFileSync(badPath(rw), 'next\n'); git(rw, 'add', '-A'); git(rw, 'commit', '-qm', 'c2')
  const c2 = head(rw)
  git(rw, 'reset', '-q', '--hard', c1)
  hideIndexed(rw, flag); fs.unlinkSync(badPath(rw))
  const rbr = branches(r.repo)
  await test(T3, () => {
    assertCarriesHidden(rw, tag)
    assert.equal(head(rw), c1)
  })
  const rs = lane(r, ['reset', 'a', c2])
  await test(T1, () => {
    const why = () => detail(() => `exit ${rs.code} ${said(rs)}`)
    assert.notEqual(rs.code, 0)
    assert.ok(NAMED.test(rs.err), why())
    assert.equal(head(rw), c1)
    assert.ok(!hasBytesOld(rw, BADNAME), why())
    assert.equal(JSON.stringify(branches(r.repo)), JSON.stringify(rbr))
    assert.equal(laneLines(r).length, 1)
    assert.equal(laneLines(r).filter(Boolean).length, 1)
  })
  const s = seeded()
  write(path.join(s.w, REPLACED), 'invalid name\n'); writeBad(s.w)
  git(s.w, 'add', '-A'); git(s.w, 'commit', '-qm', 'c1')
  hideIndexed(s.w, flag); fs.unlinkSync(badPath(s.w))
  const ra = lane(s.f, ['archive', 'a']), rr = lane(s.f, ['remove', 'a'])
  await test(T2, () => {
    const why = () => detail(() => `archive ${ra.code} ${said(ra)}; remove ${rr.code} ${said(rr)}`)
    assert.equal(ra.code, 0)
    assert.notEqual(rr.code, 0)
    assert.ok(NAMED.test(rr.err), why())
    assert.ok(exists(s.w), why())
    assert.equal(laneLines(s.f).length, 2)
    assert.equal(laneLines(s.f).filter(Boolean).length, 2)
  })
}

// ---------------------------------------------------------------- a memory file reset cannot read (LC19)

for (const [kind, spoil, mend] of [
  ['at mode 000', (m) => chmodIf(m, 0), (m) => chmodIf(m, 0o644)],
  ['a directory', (m) => { fs.rmSync(m); fs.mkdirSync(m) }, () => {}],
]) {
  const f = fixture({ memory: 'untracked' }); create(f)
  const w = f.wt('a'), m = path.join(w, 'SESSION_MEMORY.md')
  write(m, MEMORY)
  const old = commitIn(w, 'lane.txt', 'lane work\n', 'lane commit'), br = branches(f.repo)
  spoil(m)
  let readErr = null
  try { fs.readFileSync(m) } catch (e) { readErr = e.code }
  await test(`without the command, the memory file ${kind} cannot be read (${readErr}), and the process is not root`, () => {
    assert.notEqual(readErr, null)
    assert.notEqual(readErr, 'ENOENT')
    assert.notEqual(process.getuid?.(), 0)
  })
  const r = lane(f, ['reset', 'a', f.base])
  mend(m)
  await test(`reset refuses a lane whose memory file is ${kind}, its one stderr line naming the file and ${readErr}, the error reading it gave: HEAD unmoved, no side branch, no lane.log line (LC19)`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}; branches ${JSON.stringify(branches(f.repo))}`)
    assert.equal(r.code, 1)
    assert.ok(/dctr-lane: refused, the memory file .*SESSION_MEMORY\.md could not be read \((EACCES|EISDIR)\)/.test(r.err), why())
    assert.equal(r.err, `dctr-lane: refused, the memory file ${m} could not be read (${readErr})\n`)
    assert.ok(!/a-was-/.test(r.err), why())
    assert.ok(!r.err.includes(`a-was-${old.slice(0, 12)}`), why())
    assert.equal(head(w), old)
    assert.equal(JSON.stringify(branches(f.repo)), JSON.stringify(br))
    assert.equal(laneLines(f).length, 1)
    assert.equal(laneLines(f).filter(Boolean).length, 1)
    assertLogKept(r)
  })
}
{
  // the known-good twin: the same lane with a readable memory file resets and prints its side branch
  const f = fixture({ memory: 'untracked' }); create(f)
  const w = f.wt('a')
  write(path.join(w, 'SESSION_MEMORY.md'), MEMORY)
  const old = commitIn(w, 'lane.txt', 'lane work\n', 'lane commit')
  const r = lane(f, ['reset', 'a', f.base])
  await test('reset of a fresh lane, made as those were, whose memory file is readable, exits 0, prints a-was-<sha>, moves HEAD to the base, keeps the bytes and appends one lane.log line (LC19)', () => {
    assert.equal(r.code, 0)
    assert.equal(r.out.trim(), `a-was-${old.slice(0, 12)}`)
    assert.equal(head(w), f.base)
    assert.equal(read(path.join(w, 'SESSION_MEMORY.md')), MEMORY)
    assert.equal(laneLines(f).length, 2)
    assert.equal(laneLines(f).filter(Boolean).length, 2)
  })
}

// ---------------------------------------------------------------- a lane.log append that fails after the work is done

{
  const lock = (f) => chmodIf(f.laneLog, 0o444)
  // reset: HEAD has moved and the side branch exists, so the failure names both
  const r = fixture(); create(r)
  const rw = r.wt('a'), old = commitIn(rw, 'lane.txt', 'lane work\n', 'lane commit'), side = `a-was-${old.slice(0, 12)}`
  lock(r)
  let appendErr = null
  try { fs.appendFileSync(r.laneLog, 'x\n') } catch (e) { appendErr = e.code }
  await test('without the command, appending to the lane.log at mode 444 fails (EACCES), the process not being root', () => {
    assert.equal(appendErr, 'EACCES')
    assert.notEqual(process.getuid?.(), 0)
  })
  const rs = lane(r, ['reset', 'a', r.base])
  await test('reset whose lane.log append fails exits 1 naming the side branch and the revision, HEAD at the revision and the branch at the old HEAD, no lane.log line', () => {
    const why = () => detail(() => `exit ${rs.code} ${said(rs)}`)
    assert.equal(rs.code, 1)
    assert.ok(rs.err.includes(`reset failed, lane.log could not be written (EACCES); the old HEAD is on ${side}, and HEAD is at ${r.base}`), why())
    assert.equal(head(rw), r.base)
    assert.equal(git(rw, 'rev-parse', side).out, old)
    assert.equal(laneLines(r).length, 1)
    assert.equal(laneLines(r).filter(Boolean).length, 1)
    assertLogKept(rs)
  })
  // archive: the copies and the repointed epic are made, so the failure names them
  const a = seeded(); lock(a.f)
  const ra = lane(a.f, ['archive', 'a'])
  await test('archive whose lane.log append fails exits 1 naming the copies\' directory and the repointed epic, the record copied, no archive line', () => {
    const why = () => detail(() => `exit ${ra.code} ${said(ra)}`)
    assert.equal(ra.code, 1)
    assert.ok(ra.err.includes(`archive failed, lane.log could not be written (EACCES); the copies are in ${a.lanes}, and ${path.join(a.f.repo, 'docs/epics/E1.md')} repointed`), why())
    assert.ok(exists(path.join(a.lanes, '.doctrine/records/a.md')), why())
    assert.equal(laneLines(a.f).length, 1)
    assert.equal(laneLines(a.f).filter(Boolean).length, 1)
    assertLogKept(ra)
  })
  // remove: the worktree is gone, so the failure names it
  const m = seeded()
  const ma = lane(m.f, ['archive', 'a'])
  lock(m.f)
  const rm = lane(m.f, ['remove', 'a'])
  await test('remove whose lane.log append fails exits 1 naming the worktree it removed, the worktree gone and its branch kept, no remove line', () => {
    const why = () => detail(() => `archive ${ma.code}; remove ${rm.code} ${said(rm)}`)
    assert.equal(ma.code, 0)
    assert.equal(rm.code, 1)
    assert.ok(rm.err.includes(`remove failed, lane.log could not be written (EACCES); ${m.w} is removed and its branch kept`), why())
    assert.ok(!exists(m.w), why())
    assert.ok(branches(m.f.repo).some((b) => b.startsWith('a ')), why())
    assert.equal(laneLines(m.f).length, 2)
    assert.equal(laneLines(m.f).filter(Boolean).length, 2)
    assertLogKept(rm)
  })
}

// ---------------------------------------------------------------- a Records repo whose name ends in a space (LC20)

for (const name of ['rec ', 'recB']) {
  const f = fixture(); create(f)
  const rr = path.join(f.root, name)
  fs.mkdirSync(rr); git(rr, 'init', '-q', '-b', 'main')
  write(path.join(rr, 'docs/PROJECT.md'), PROJECT); write(path.join(rr, 'docs/epics/E1.md'), EPIC('x/y.md'))
  git(rr, 'add', '-A'); git(rr, 'commit', '-qm', 'p')
  const run = path.join(rr, '.doctrine/records/orchestrate')
  write(path.join(run, 'model/a'), 'claude-opus-5-5\n')
  // lane.log moves with the run, so the create line goes there
  write(path.join(run, 'lane.log'), read(f.laneLog) ?? '')
  const g = { ...f, run, laneLog: path.join(run, 'lane.log') }
  // the trimmed name's directory, beside the repo and holding no project file, which a trimming reader would land in
  if (name === 'rec ') fs.mkdirSync(path.join(f.root, 'rec'))
  const raw = spawnOk('git', ['-C', path.dirname(run), 'rev-parse', '--show-toplevel'], { encoding: 'utf8', env: { ...BASE_ENV, ...GIT_ENV } }).stdout
  if (name === 'rec ') await test('without the command, git prints the Records repo\'s toplevel ending "rec \\n", and trimmed it names an existing directory rec with no docs/PROJECT.md', () => {
    const why = () => detail(() => JSON.stringify(raw))
    assert.ok(raw.endsWith('rec \n'), why())
    assert.equal(raw.trim(), path.join(f.root, 'rec'))
    assert.ok(fs.statSync(raw.trim()).isDirectory(), why())
    assert.ok(!exists(path.join(raw.trim(), 'docs/PROJECT.md')), why())
    assert.ok(exists(path.join(raw.slice(0, -1), 'docs/PROJECT.md')), why())
  })
  const r = lane(g, ['archive', 'a'])
  await test(`archive with the Records repo named ${JSON.stringify(name)} exits 0 and copies the record into ${JSON.stringify(name)}/.doctrine/records/lanes/a/ (LC20)`, () => {
    const why = () => detail(() => `exit ${r.code} ${said(r)}`)
    assert.equal(r.code, 0)
    assert.ok(exists(path.join(rr, '.doctrine/records/lanes/a/.doctrine/records/a.md')), why())
  })
}
// ---------------------------------------------------------------- every refusal is reached (LC5's class)

/** Every refuse( call in `src`. One whose argument is a quoted or template literal gets a regex over a whole stderr:
 *  `dctr-lane: refused, `, a `${...}` part matching anything (newlines too), the rest literally, then a newline.
 *  `judged` is false for a computed argument (text `(computed)`) and for a template holding no text outside its
 *  interpolations, whose regex would match any refused stderr. */
function refusals(src) {
  const out = []
  for (let i = src.indexOf('refuse('); i >= 0; i = src.indexOf('refuse(', i + 1)) {
    const q = src[i + 7]
    if (q !== '`' && q !== "'") { out.push({ line: src.slice(0, i).split('\n').length, text: '(computed)', judged: false, re: null, oldRe: null }); continue }
    let j = i + 8, body = '', depth = 0
    for (; j < src.length; j++) {
      const c = src[j]
      if (depth === 0 && c === q) break
      if (q === '`' && depth === 0 && c === '$' && src[j + 1] === '{') { depth = 1; body += '\u0000'; j++; continue }
      if (depth > 0) { if (c === '{') depth++; else if (c === '}') depth--; continue }
      if (c === '\\') { body += src[j + 1] === 'n' ? '\n' : src[j + 1]; j++; continue }
      body += c
    }
    const line = src.slice(0, i).split('\n').length
    const parts = body.split('\u0000').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    // oldRe is the selftest's regex, unanchored, kept for its conjunct; re is the whole-stderr form beside it
    out.push({ line, text: body.replaceAll('\u0000', '…'), judged: body.replaceAll('\u0000', '').trim() !== '', re: new RegExp('^dctr-lane: refused, ' + parts.join('[\\s\\S]*?') + '\\n$'), oldRe: new RegExp('dctr-lane: refused, ' + parts.join('[\\s\\S]*?')) })
  }
  return out
}
const unreached = (src, said) => refusals(src).filter((r) => r.judged && !said.some((e) => r.re.test(e)))
/** The selftest's form: every literal refuse( call, its unanchored regex. */
const unreachedOld = (src, said) => refusals(src).filter((r) => r.oldRe && !said.some((e) => r.oldRe.test(e)))
{
  const src = fs.readFileSync(LANE, 'utf8')
  const missed = unreached(src, SAID), missedOld = unreachedOld(src, SAID)
  await test('each refuse( call in dctr-lane.mjs with a literal message has a regex matching some dctr-lane.mjs stderr in this file, and each with literal text outside its interpolations one matching a whole stderr (LC5)', () => {
    const why = () => detail(() => `no case reaches: ${missed.map((r) => `:${r.line} ${JSON.stringify(r.text)}`).join('; ')}`)
    assert.ok(refusals(src).filter((r) => r.oldRe).length > 0, why())
    assert.equal(missedOld.length, 0)
    assert.ok(refusals(src).filter((r) => r.judged).length > 0, why())
    assert.equal(missed.length, 0)
  })
  await test('the whole-stderr check skips four refuse( calls: refuse(host.noSpace) and refuse(laneLogPathRefusal(wt)), whose arguments are computed, and the reset and remove saved-memory refusals, whose templates are interpolations alone; the unanchored check, the selftest\'s, skips only the two computed ones', () => {
    assert.deepStrictEqual(refusals(src).filter((r) => !r.judged).map((r) => [r.text, src.split('\n')[r.line - 1].trim()]), [
      ['(computed)', 'if (!workspace) refuse(host.noSpace)'],
      ['(computed)', 'if (laneLogPathRefusal(wt)) refuse(laneLogPathRefusal(wt))'],
      ['… …', 'if (fs.lstatSync(saved, { throwIfNoEntry: false })) refuse(`${saved} ${UNFINISHED}`)'],
      ['… …', 'if (fs.lstatSync(savedOf(wt), { throwIfNoEntry: false })) refuse(`${savedOf(wt)} ${UNFINISHED}`)'],
    ])
    assert.deepStrictEqual(refusals(src).filter((r) => !r.oldRe).map((r) => [r.text, src.split('\n')[r.line - 1].trim()]), [
      ['(computed)', 'if (!workspace) refuse(host.noSpace)'],
      ['(computed)', 'if (laneLogPathRefusal(wt)) refuse(laneLogPathRefusal(wt))'],
    ])
  })
  const tampered = src.replace("const run = runRoot()\n", "const run = runRoot()\nif (process.env.NEVER_SET) refuse(`a refusal ${'no'} clause reaches`)\n")
  const added = unreached(tampered, SAID).map((r) => r.text).filter((t) => !missed.some((m) => m.text === t))
  const addedOld = unreachedOld(tampered, SAID).map((r) => r.text).filter((t) => !missedOld.some((m) => m.text === t))
  await test('the coverage check names a refusal added where no case reaches it, and only that one', () => {
    assert.notEqual(tampered, src)
    assert.equal(addedOld.join(), 'a refusal … clause reaches')
    assert.equal(added.join(), 'a refusal … clause reaches')
  })
  await test('the tampered source carries one refuse( call more than dctr-lane.mjs, without the coverage check', () => {
    assert.equal(tampered.split('refuse(`').length, src.split('refuse(`').length + 1)
  })
}

