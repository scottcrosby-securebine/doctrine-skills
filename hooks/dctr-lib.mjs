import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { RESUME_MARK } from './dctr-promptgate.mjs'
import { shq } from './dctr-naming.mjs'
import { followKickoff } from './dctr-kickoff.mjs'
import { readUsage } from './dctr-usage.mjs'
import { READY_STATUSES, repoOf } from './dctr-pauses.mjs'
import { runRoot } from './dctr-run.mjs'
import { entryText, transcriptEntries, userTyped } from './dctr-typerstep.mjs'
import { codexTurnState, composerIdle, composerLine, hostOf, watchedTurn } from './dctr-codexhost.mjs'
import { followLinks, notThere } from './dctr-shell.mjs'

// Shared decisions for doctrine's hooks: the herdr seat visibility (issue #17), the restore hook's kickoff chain
// (E8-D1) and the context gauge (E8-D4, E8-D10, E8-D11).
//
// Everything here is a pure function of a hook payload plus observed state. No herdr, no clock, and no
// filesystem outside the functions named here. That is what lets `dctr-seat.selftest.mjs` cover the whole of it with
// fixtures on a machine that has neither herdr nor a codex plugin, which is what CI is. The functions that read the
// filesystem are runRoot, which looks for `.git` and reads the project file because callers must reach it with no
// arguments (E15-D94), and the write guard's presentStrict, guardSpell, ignoresCase, guardReal, guardRun and
// guardContext, which test presence, walk a path's links, spell it through realpath, read the volume's case, decide the
// folder a refusal is logged in (through runRoot, lstat, realpath, ignoresCase and followLinks) and read the run, its
// checkout and the kickoff chain. None of them starts a process.
//
// The I/O lives in `dctr-seat.mjs` (the seat marker hook), `dctr-gate.mjs`
// (the long-check launcher) and `dctr-state.mjs` (the markers, lock, log and herdr call they share).

// ---------------------------------------------------------------- the orchestrator's write guard (E15 e15-guard)

/** The tools the guard judges, each with the tool_input field that names its path (G6). */
export const GUARD_TOOLS = { Write: 'file_path', Edit: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' }

/** Whether `f` exists, any error but notThere thrown, so the guard never reads an unreadable path as an absent one. */
const presentStrict = (f) => { try { fs.statSync(f); return true } catch (e) { if (notThere(e)) return false; throw e } }

/** `p` where Claude Code writes it, as `[real, rest]`: an absolute path, or one relative to `cwd`, normalized as text
 *  first (path.resolve, every `..` removed lexically), as Claude Code's file tools normalize it before the kernel sees
 *  it, then walked component by component through every symlink by followLinks, strictly, a dangling one included. So a
 *  `..` after a link cancels the link's name, never climbs out of its target. `real` is the longest existing prefix
 *  spelled as the volume stores it (realpath), `rest` the missing components after it as written. Any error but
 *  notThere, a NUL byte in the path among them, throws. */
function guardSpell(p, cwd, { lstat = fs.lstatSync, readlink = fs.readlinkSync, realpath = fs.realpathSync.native } = {}) {
  let head = followLinks(path.resolve(cwd, p), { lstat, readlink, strict: true }), rest = ''
  for (;;) {
    try { return [realpath(head), rest] } catch (e) { if (!notThere(e) || head === '/') throw e }
    rest = path.join(path.basename(head), rest)
    head = path.dirname(head)
  }
}

/** `n` with its case swapped, or `n` itself where it holds no cased letter. */
const swapCase = (n) => n === n.toUpperCase() ? n.toLowerCase() : n.toUpperCase()

/** Whether the volume holding the existing path `dir` looks names up in either case: the first name at or above `dir`
 *  on its device that holds a cased letter, asked with its case swapped, is the same file. With no such name below the
 *  volume's root it reads as case-sensitive, which can only refuse more. Any error but notThere throws. */
function ignoresCase(dir, lstat) {
  const dev = lstat(dir).dev
  for (let d = dir; path.dirname(d) !== d; d = path.dirname(d)) {
    const up = path.dirname(d), name = path.basename(d), alias = swapCase(name)
    if (lstat(up).dev !== dev) return false
    if (alias === name) continue
    let a
    try { a = lstat(path.join(up, alias)) } catch (e) { if (notThere(e)) return false; throw e }
    const b = lstat(d)
    return a.dev === b.dev && a.ino === b.ino
  }
  return false
}

/** `p` as the guard compares it: guardSpell's path, each component looked up in a folder whose volume ignores case
 *  (ignoresCase) in lower case, and every other component exactly as stored or, past the existing prefix, as written.
 *  So on a case-insensitive volume a case alias, existing or not yet, compares as the name it reads as, and on a
 *  case-sensitive one every name compares exactly. Any error but notThere throws. `io` is injected by the selftest only.
 *  shortcut: toLowerCase stands in for the volume's own case folding, so a name that folds differently under Unicode
 *  rules (or a normalization alias) compares as another and is refused; upgrade with a folding table if one is hit. */
export function guardReal(p, cwd, io = {}) {
  const [real, rest] = guardSpell(p, cwd, io), lstat = io.lstat ?? fs.lstatSync
  let dir = '/', key = '/'
  for (const c of real.split('/').filter(Boolean)) { key = path.join(key, ignoresCase(dir, lstat) ? c.toLowerCase() : c); dir = path.join(dir, c) }
  return path.join(key, rest && ignoresCase(real, lstat) ? rest.toLowerCase() : rest)
}

/**
 * The orchestrator's allowed paths (E15-D22), the one definition every phase imports. `p` and every path in `ctx`
 * but `run` are absolute paths as guardReal gives them. `ctx` is guardContext's `{ run, records, checkout, record, names }`:
 * the run lies under `records`, `checkout` is the orchestrator's checkout read from the run, `record` its record or null,
 * and `names` each of GUARD_NAMES as guardReal gives it in the checkout, so on a case-insensitive volume a stored
 * `docs/project.md` matches a target asked as `DOCS/PROJECT.md`; without `names` each is joined to the checkout as written. The
 * auto-cycle files are the `.doctrine/auto-cycle*` glob treeExcludes uses, a `*` that crosses no `/`.
 */
export function guardAllowed(p, { records, checkout, record, names }) {
  const name = (rel) => names?.[rel] ?? path.join(checkout, rel)
  const under = (dir) => p.startsWith(dir + path.sep)
  const at = (rel) => p === name(rel)
  return p === record || under(records) || at('docs/PROJECT.md') || under(name('docs/epics')) ||
    at('SESSION_MEMORY.md') || under(name('docs/handoffs')) ||
    (path.dirname(p) === name('.doctrine') && path.basename(p).startsWith('auto-cycle'))
}

/** The checkout's allowed names guardContext canonicalizes, each relative to the checkout. */
export const GUARD_NAMES = ['docs/PROJECT.md', 'SESSION_MEMORY.md', 'docs/epics', 'docs/handoffs', '.doctrine']

/**
 * guardContext's run: `named`, runRoot's path, and `run`, the folder a refusal is logged in, decided as guardContext
 * says, apart from its other reads, so the hook's log child decides it apart from the judgement, by this function and
 * no copy. Throws only where runRoot names no run or a read runRoot makes fails.
 */
export function guardRun(env = process.env, cwd = process.cwd(), io = {}) {
  const named = runRoot(env, cwd, presentStrict)
  if (!named) throw new Error('no run: DCTR_RUN is unset and the session\'s repo names no Records path')
  const { lstat = fs.lstatSync, readlink = fs.readlinkSync, realpath = fs.realpathSync.native } = io, asked = path.resolve(cwd, named)
  const answer = (q) => { try { return q() } catch { return false } }
  // Two reads of the case, either answering: the volume's own (ignoresCase on the parent), and whether the lower-case
  // name is this very folder, so one failed lstat cannot leave a valid run with no log.
  const same = (a, b) => { const x = lstat(a), y = lstat(b); return x.dev === y.dev && x.ino === y.ino }
  const reads = (p) => path.basename(p) === 'orchestrate' || (path.basename(p).toLowerCase() === 'orchestrate' &&
    (answer(() => ignoresCase(path.dirname(p), lstat)) || answer(() => same(p, path.join(path.dirname(p), 'orchestrate')))))
  // A link's target is read two ways too, realpath and the walk of its links, so an EIO on one leaves the other's answer.
  const walked = () => followLinks(asked, { strict: true, lstat, readlink })
  return { named, run: answer(() => !lstat(asked).isSymbolicLink() && reads(asked)) || answer(() => reads(realpath(asked))) || answer(() => reads(walked())) ? asked : null }
}

/**
 * The guard's context for a session whose project directory is `cwd`, or a throw naming what could not be read: the
 * run from runRoot, which must be an existing folder named `orchestrate` as guardReal gives its name (Run layout),
 * returned as the volume spells it, since guard.log is written there; Records its parent; the checkout the repo holding
 * the run (repoOf, never the seat's cwd, E15-D119); GUARD_NAMES there; and the record the handoff's `record:` line
 * names, whatever its state line reads (followKickoff's `recordPath`), or null where the chain stops at a file that is
 * not there. Records, the checkout, the names and the record are as guardReal gives them. Every presence test is
 * strict, so any other error throws. The returned `run`, and the `run` every error thrown after runRoot carries, is the
 * folder a refusal is logged in (E15-D24): runRoot's path resolved as text, decided before and apart from the reads
 * above, so an error in any of them still logs. It is that path where an lstat shows it is no link and its own
 * name reads as orchestrate, where its realpath's name reads so, or where the walk of its links (followLinks) ends at a
 * name that reads so, and null otherwise, so a folder of another name, or a
 * link to one, never gains a guard.log (N3). A name reads as orchestrate exactly, or in another case where ignoresCase
 * reads the volume as ignoring case or where the lower-case name lstats as the same folder. Each of those reads that
 * fails answers nothing. `io` is guardReal's, injected by
 * the selftest only.
 */
export function guardContext(env = process.env, cwd = process.cwd(), io = {}, { named, run } = guardRun(env, cwd, io)) {
  try {
    const spelled = path.join(...guardSpell(named, cwd, io))
    if (path.basename(guardReal(spelled, cwd, io)) !== 'orchestrate') throw new Error(`the run ${spelled} is not a folder named orchestrate`)
    if (!fs.statSync(spelled).isDirectory()) throw new Error(`the run ${spelled} is not a folder`)
    const checkout = repoOf(spelled, presentStrict)
    const names = Object.fromEntries(GUARD_NAMES.map((rel) => [rel, guardReal(path.join(checkout, rel), checkout, io)]))
    // followKickoff reads a failed read as a chain that stops; only a file not there may, any other error refuses.
    let failed = null
    const read = (f) => { try { return fs.readFileSync(f, 'utf8') } catch (e) { if (!notThere(e)) failed = e; throw e } }
    const k = followKickoff({ projectDir: checkout, read, exists: presentStrict })
    if (failed) throw failed
    return { run, records: guardReal(path.dirname(spelled), cwd, io), checkout: guardReal(checkout, cwd, io), names, record: k.recordPath ? guardReal(k.recordPath, checkout, io) : null }
  } catch (e) { throw Object.assign(e instanceof Error ? e : new Error(String(e)), { run }) }
}

// ---------------------------------------------------------------- the Codex install (E10-D1 to E10-D6)
//
// Codex 0.156.1 loads no plugin hooks under the root manifest, so the doctrine's hooks reach Codex through the
// user's CODEX_HOME/hooks.json, which `dctr-codex.mjs install` writes from codexInstallPlan below. Codex runs a
// user hook only when config.toml carries `[hooks.state."<hooks.json path>:<event>:<group>:<handler>"]
// trusted_hash = "<trustedHash>"`; without it `codex exec` skips the hook silently. Source of every fact here:
// doctrine-skills-project .doctrine/records/e10-hookport/probes/A-hook-runtime.md (A5), and codex-rs at
// rust-v0.156.1 (hooks/src/engine/discovery.rs hook_hash, hooks/src/events/common.rs matcher_pattern_for_event).

/** What the install registers on Codex: [event, script, timeout in seconds, matcher]. One script serves both
 *  hosts; a matcher only where Codex applies one (SessionStart matches its source). Codex clamps a SessionEnd
 *  timeout to 1..3 seconds, so 3 is the most it can have. No Interrupt entry: dctr-cycle.mjs acts on no Interrupt (N2). */
export const CODEX_HOOKS = [
  ['SessionStart', 'dctr-restore.mjs', 5, 'clear'],
  ['SessionStart', 'dctr-seat.mjs', 10, 'clear'],
  ['SubagentStart', 'dctr-seat.mjs', 10],
  ['SubagentStop', 'dctr-seat.mjs', 10],
  ['SessionEnd', 'dctr-seat.mjs', 3],
  ['PostToolUse', 'dctr-gauge.mjs', 5],
  ['Stop', 'dctr-cycle.mjs', 60],
  ['UserPromptSubmit', 'dctr-cycle.mjs', 5],
  ['UserPromptSubmit', 'dctr-promptgate.mjs', 30],
  ['PermissionRequest', 'dctr-cycle.mjs', 30],
]
/** `SessionStart` -> `session_start`, the label Codex keys trust lines and hashes by. */
export const hookEventLabel = (ev) => String(ev).replace(/(?<!^)([A-Z])/g, '_$1').toLowerCase()
const CONTEXT_LIMIT_EVENTS = ['PreToolUse', 'PostToolUse', 'SessionStart', 'UserPromptSubmit', 'SubagentStart']
/** JSON with keys sorted at every level and no spaces, as serde_json writes Codex's TOML identity value. */
const sortedJson = (v) => (Array.isArray(v) ? `[${v.map(sortedJson).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${sortedJson(v[k])}`).join(',')}}`
  : JSON.stringify(v))

/** The trusted_hash Codex 0.156.1 computes for handler `hi` of `group` under `eventName`. */
export function trustedHash(eventName, group, hi = 0) {
  const h = group.hooks[hi]
  const t = typeof h.timeout === 'number' ? h.timeout : null
  const handler = { type: 'command', command: h.command, async: Boolean(h.async),
    timeout: ['SessionEnd', 'Interrupt'].includes(eventName) ? Math.min(Math.max(t ?? 1, 1), 3) : Math.max(t ?? 600, 1) }
  if (h.statusMessage != null) handler.statusMessage = h.statusMessage
  if (h.additionalContextLimit != null && h.additionalContextLimit !== 2500 && CONTEXT_LIMIT_EVENTS.includes(eventName)) handler.additionalContextLimit = h.additionalContextLimit
  const identity = { event_name: hookEventLabel(eventName), hooks: [handler] }
  if (group.matcher != null) identity.matcher = group.matcher
  return 'sha256:' + crypto.createHash('sha256').update(sortedJson(identity)).digest('hex')
}

// A line editor for config.toml, enough for the two keys the install writes and correct on everything around them:
// it never rewrites a line it does not own, and it tracks strings and brackets so a line inside a multi-line string
// or a nested array that opens with "[" is never read as a table. A shape it cannot edit in place, it refuses.
const TOML_ESC = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', e: '\x1b', '"': '"', '\\': '\\' }
function parseTomlKey(s, i) {
  const segs = []
  for (;;) {
    while (s[i] === ' ' || s[i] === '\t') i++
    let seg = ''
    if (s[i] === '"') {
      for (i++; i < s.length && s[i] !== '"'; i++) {
        if (s[i] !== '\\') { seg += s[i]; continue }
        const e = s[++i], n = { u: 4, U: 8, x: 2 }[e]
        if (n) { seg += String.fromCodePoint(parseInt(s.slice(i + 1, i + 1 + n), 16)); i += n } else if (e in TOML_ESC) seg += TOML_ESC[e]; else return null
      }
      if (s[i++] !== '"') return null
    } else if (s[i] === "'") {
      const j = s.indexOf("'", i + 1)
      if (j < 0) return null
      seg = s.slice(i + 1, j); i = j + 1
    } else {
      seg = /^[A-Za-z0-9_-]*/.exec(s.slice(i))[0]
      if (!seg) return null
      i += seg.length
    }
    segs.push(seg)
    while (s[i] === ' ' || s[i] === '\t') i++
    if (s[i] !== '.') return { segs, end: i }
    i++
  }
}
/** Each line tagged header, array-header, key, cont (inside a value begun on an earlier line) or other (blank or
 *  comment). A header carries its table path; a key line its table, its full path, where its `=` is and where
 *  its comment starts. */
export function tomlLines(text) {
  let state = null, depth = 0, table = []
  return text.split('\n').map((line) => {
    const row = { text: line, kind: 'cont' }
    if (state === null && depth === 0) {
      const t = line.trimStart(), off = line.length - t.length
      if (t === '' || t.startsWith('#')) row.kind = 'other'
      else if (t.startsWith('[')) {
        const arr = t.startsWith('[[')
        const k = parseTomlKey(t, arr ? 2 : 1)
        if (!k || !t.startsWith(arr ? ']]' : ']', k.end)) throw new Error(`config.toml: unreadable table header ${JSON.stringify(line)}`)
        Object.assign(row, { kind: arr ? 'array-header' : 'header', path: k.segs })
        table = arr ? ['\0array', ...k.segs] : k.segs
      } else {
        const k = parseTomlKey(t, 0)
        if (!k || t[k.end] !== '=') throw new Error(`config.toml: unreadable line ${JSON.stringify(line)}`)
        Object.assign(row, { kind: 'key', table, path: [...table, ...k.segs], eq: off + k.end })
      }
    }
    for (let i = 0; i < line.length; i++) {
      const c = line[i]
      if (state === null) {
        if (c === '#') { row.commentAt = i; break }
        if (c === '"' || c === "'") { if (line.startsWith(c.repeat(3), i)) { state = c.repeat(3); i += 2 } else state = c }
        else if (c === '[' || c === '{') depth++
        else if (c === ']' || c === '}') depth--
      } else if (c === '\\' && state[0] === '"') i++
      else if (state.length === 1 ? c === state : line.startsWith(state, i)) {
        // A multi-line string may end in up to two more quotes of its own content: `""""` is `"` then the close.
        if (state.length === 3) { i += 2; for (let n = 0; n < 2 && line[i + 1] === state[0]; n++) i++ }
        state = null
      }
    }
    if (state === '"' || state === "'") state = null
    return row
  })
}
const eqPath = (a, b) => a.length === b.length && a.every((s, i) => s === b[i])
const underPath = (a, pre) => a.length > pre.length && pre.every((s, i) => s === a[i])
const tomlKey = (seg) => (/^[A-Za-z0-9_-]+$/.test(seg) ? seg : JSON.stringify(seg))
const tomlPath = (p) => p.map(tomlKey).join('.')
/** The index after the last line a table's block holds (its header, keys and their continuations). */
function tomlBlockEnd(rows, h) {
  let last = h
  for (let i = h + 1; i < rows.length && !rows[i].kind.endsWith('header'); i++) if (rows[i].kind !== 'other') last = i
  return last + 1
}
/** `tablePath.key = value`, written in place where the key exists, under the table's header where only the table
 *  does, and otherwise as a new table after the last table under `anchor`, else at the end. Returns whether the
 *  lines changed. */
function tomlSet(lines, tablePath, key, value, anchor = null) {
  const rows = tomlLines(lines.join('\n'))
  const full = [...tablePath, key]
  for (const [i, r] of rows.entries()) {
    if (r.kind !== 'key') continue
    if (eqPath(r.path, full)) {
      if (rows[i + 1]?.kind === 'cont') throw new Error(`config.toml: ${tomlPath(full)} spans several lines; set it to ${value} by hand and re-run`)
      if (r.text.slice(r.eq + 1, r.commentAt ?? r.text.length).trim() === value) return false
      lines[i] = `${r.text.slice(0, r.eq + 1)} ${value}`
      return true
    }
    if (underPath(full, r.path)) throw new Error(`config.toml sets ${tomlPath(r.path)} inline, so the install cannot add ${tomlPath(full)} without rewriting it; write ${tomlPath(r.path)} as a [${tomlPath(r.path)}] table and re-run`)
    if (r.table.length < tablePath.length && underPath(r.path, tablePath)) throw new Error(`config.toml defines ${tomlPath(tablePath)} with dotted keys; write it as a [${tomlPath(tablePath)}] table and re-run`)
  }
  const h = rows.findIndex((r) => r.kind === 'header' && eqPath(r.path, tablePath))
  if (h >= 0) { lines.splice(h + 1, 0, `${tomlKey(key)} = ${value}`); return true }
  const last = anchor ? rows.findLastIndex((r) => r.kind === 'header' && (eqPath(r.path, anchor) || underPath(r.path, anchor))) : -1
  const at = last >= 0 ? tomlBlockEnd(rows, last) : lines.length
  lines.splice(at, 0, ...(at > 0 && lines[at - 1].trim() !== '' ? [''] : []), `[${tomlPath(tablePath)}]`, `${tomlKey(key)} = ${value}`)
  return true
}
/** A setting at `full` (table path plus key) as config.toml holds it: `value`, its text, as a `key = value` line or as
 *  a key inside an inline table on the table's own line; `inline`, whether the table is such a line. */
function optionalValue(lines, full) {
  const rows = tomlLines(lines.join('\n'))
  const row = rows.find((r) => r.kind === 'key' && eqPath(r.path, full))
  if (row) return { value: row.text.slice(row.eq + 1, row.commentAt ?? row.text.length).trim(), inline: false }
  const table = rows.find((r) => r.kind === 'key' && eqPath(r.path, full.slice(0, -1)))
  if (!table) return { value: undefined, inline: false }
  return { value: inlineTopValue(table.text.slice(table.eq + 1, table.commentAt ?? table.text.length), full.at(-1)), inline: true }
}
/** The text of `key`'s value among the top-level keys of the inline table `text` (`{ k = v, ... }`), or undefined: a
 *  key of that name in a nested table or inside a string is not it. */
function inlineTopValue(text, key) {
  const parts = []
  let depth = 0, q = null, start = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '\\' && q === '"') i++; else if (c === q) q = null; continue }
    if (c === '"' || c === "'") q = c
    else if (c === '{' || c === '[') { if (depth++ === 0) start = i + 1 }
    else if (c === '}' || c === ']') { if (--depth === 0) parts.push(text.slice(start, i)) }
    else if (c === ',' && depth === 1) { parts.push(text.slice(start, i)); start = i + 1 }
  }
  for (const p of parts) {
    const t = p.trimStart(), k = parseTomlKey(t, 0)
    if (k && k.segs.length === 1 && k.segs[0] === key && t[k.end] === '=') return t.slice(k.end + 1).trim()
  }
  return undefined
}

/** tomlSet for a setting the install does not own: true when written, false when already so, and tomlSet's refusal
 *  message, not thrown, where it would have to rewrite a line the user wrote (an inline table, dotted keys). */
function optionalSet(lines, full, value) {
  try { return tomlSet(lines, full.slice(0, -1), full.at(-1), value) } catch (e) { return e.message }
}

/** Remove a table's block and the blank line before it. */
function tomlRemove(lines, tablePath) {
  const rows = tomlLines(lines.join('\n'))
  const h = rows.findIndex((r) => r.kind === 'header' && eqPath(r.path, tablePath))
  if (h < 0) return
  const from = h > 0 && lines[h - 1].trim() === '' ? h - 1 : h
  lines.splice(from, tomlBlockEnd(rows, h) - from)
}
function tomlRename(lines, from, to) {
  const h = tomlLines(lines.join('\n')).findIndex((r) => r.kind === 'header' && eqPath(r.path, from))
  if (h >= 0) lines[h] = `[${tomlPath(to)}]`
}

/** The concurrent seats a Codex session may run, which the install writes as agents.max_concurrent_threads_per_session (E10-R17). */
const CODEX_SEATS = 8

/**
 * The install as text in, text out: hooks.json with the CODEX_HOOKS entries running the scripts in `hookDir`, and
 * config.toml with a trust line for each, and sandbox_workspace_write.network_access = true (Q3) and the seat limit
 * where each is absent. An entry is the
 * install's own when its group is one handler running `node '<hookDir>/dctr-*.mjs'`; every other entry and trust
 * line is left byte-identical (E10-D2). Own entries are rewritten in place, so no foreign group changes index and
 * its trust key still names it; a foreign group that does move, because a surplus own entry before it went, has
 * its trust table renamed to its new key. Run on its own output it changes nothing (E10-D4). Throws on a shape it
 * cannot edit without rewriting something it does not own. `hooksJson` and `configToml` are the files' text, or
 * null where the file is absent.
 */
export function codexInstallPlan({ hooksJson, configToml, hookDir, hooksJsonPath }) {
  let doc = { hooks: {} }
  const hasHooks = hooksJson != null && hooksJson.trim() !== ''
  if (hasHooks) {
    try { doc = JSON.parse(hooksJson) } catch (e) { throw new Error(`hooks.json is not JSON: ${e.message}`) }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('hooks.json is not a JSON object')
    doc.hooks ??= {}
    if (!doc.hooks || typeof doc.hooks !== 'object' || Array.isArray(doc.hooks)) throw new Error('hooks.json: "hooks" is not an object')
  }
  const ownPrefix = `node ${shq(hookDir + '/')}`.slice(0, -1)
  const isOwn = (g) => Array.isArray(g?.hooks) && g.hooks.length === 1 && typeof g.hooks[0]?.command === 'string' &&
    g.hooks[0].command.startsWith(ownPrefix) && /^dctr-[a-z]+\.mjs'$/.test(g.hooks[0].command.slice(ownPrefix.length))
  const want = {}
  for (const [ev, script, timeout, matcher] of CODEX_HOOKS) {
    (want[ev] ||= []).push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: `node ${shq(path.join(hookDir, script))}`, timeout }] })
  }
  const keyOf = (ev, gi, hi = 0) => ['hooks', 'state', `${hooksJsonPath}:${hookEventLabel(ev)}:${gi}:${hi}`]
  const drops = [], moves = [], trust = []
  for (const ev of new Set([...Object.keys(doc.hooks), ...Object.keys(want)])) {
    const old = doc.hooks[ev] ?? []
    if (!Array.isArray(old)) throw new Error(`hooks.json: hooks.${ev} is not an array`)
    const desired = want[ev] || [], next = []
    let di = 0
    const place = () => { trust.push([keyOf(ev, next.length), trustedHash(ev, desired[di])]); next.push(desired[di++]) }
    old.forEach((g, gi) => {
      if (!isOwn(g)) {
        if (next.length !== gi) for (let hi = 0; hi < (g?.hooks?.length || 0); hi++) moves.push([keyOf(ev, gi, hi), keyOf(ev, next.length, hi)])
        next.push(g)
      } else if (di < desired.length) place()
      else drops.push(keyOf(ev, gi))
    })
    while (di < desired.length) place()
    if (doc.hooks[ev] !== undefined || next.length) doc.hooks[ev] = next
  }

  const messages = []
  const indent = /\n([ \t]+)\S/.exec(hooksJson || '')?.[1] ?? 2
  const nl = (text) => (!text || text.endsWith('\n') ? '\n' : '')
  if (hasHooks && JSON.stringify(JSON.parse(hooksJson), null, indent) + nl(hooksJson) !== hooksJson) {
    // The file is written back whole. Where it round-trips through JSON.stringify every entry the install did not
    // write comes back byte for byte; any other layout would come back changed, which E10-D2 forbids, so it is
    // refused before either file is written (E10H-B5). ponytail: refuse, not splice; splice the text if a
    // hand-laid-out hooks.json must be accepted as it stands.
    throw new Error(`hooks.json is not laid out as JSON.stringify(value, null, ${JSON.stringify(indent)}) lays it out, so writing the doctrine entries would change the bytes of entries the install does not own; lay it out that way, or add the entries by hand, and re-run`)
  }
  const hooksOut = JSON.stringify(doc, null, indent) + nl(hooksJson)
  messages.push(hooksOut === hooksJson ? 'hooks.json: no change, the doctrine entries are current'
    : `hooks.json: ${trust.length} doctrine entries (${[...new Set(CODEX_HOOKS.map(([ev]) => ev))].join(', ')}) run the hooks in ${hookDir}`)

  const lines = configToml ? configToml.replace(/\n$/, '').split('\n') : []
  // A trust entry is moved or removed with its hook only as a [hooks.state."<key>"] table; one written as a dotted
  // key or inside an inline table would stay behind at its old index, leaving the hook it names untrusted there
  // (E10H-R2-B3). So any such entry is refused before either file is written, as a hooks.json layout is (E10H-B5).
  const HS = ['hooks', 'state']
  const loose = tomlLines(lines.join('\n')).findIndex((r) => r.kind === 'key' && r.table.length < 3 && (underPath(r.path, HS) || underPath(HS, r.path) || eqPath(r.path, HS)))
  if (loose >= 0) throw new Error(`config.toml line ${loose + 1} writes a hook trust entry as a dotted key or an inline table, which the install cannot move with the hook it names; write each [hooks.state] entry as its own [hooks.state."<key>"] table and re-run`)
  for (const k of drops) tomlRemove(lines, k)
  for (const [from, to] of moves) tomlRename(lines, from, to)
  const written = trust.filter(([k, hash]) => tomlSet(lines, k, 'trusted_hash', JSON.stringify(hash), ['hooks', 'state'])).length
  messages.push(written || drops.length || moves.length ? `config.toml: ${written} doctrine hook trust lines written` : 'config.toml: the doctrine trust lines are current')
  // The two settings below are not the install's to own. Where the user wrote the table they sit in on one line (an
  // inline table), or in another shape tomlSet will not edit, that line is left byte-identical, the install says so
  // and how to add the setting, and the rest of the install goes ahead; only the trust lines above refuse.
  // Each is written only where absent; a value the user set, whatever it is, is left byte-identical, comment and all,
  // and the install says so in one line (the owner's ruling).
  const NET = ['sandbox_workspace_write', 'network_access']
  const netNow = optionalValue(lines, NET)
  const net = netNow.value === undefined ? optionalSet(lines, NET, 'true') : null
  messages.push(net === true
    ? 'config.toml: set sandbox_workspace_write.network_access = true, so a command Codex runs in its workspace-write sandbox can reach herdr (and the network)'
    : netNow.value === 'true' ? 'config.toml: sandbox_workspace_write.network_access = true was already set'
      : netNow.value !== undefined ? `config.toml: sandbox_workspace_write.network_access = ${netNow.value} left as it is; the doctrine sets true only where it is absent, and while it is not true a command Codex runs in its workspace-write sandbox cannot reach herdr`
      : netNow.inline ? 'config.toml: sandbox_workspace_write is an inline table, so the install left it as it is and did not set sandbox_workspace_write.network_access = true; add network_access = true inside its braces so a command Codex runs in its workspace-write sandbox can reach herdr'
        : `config.toml: did not set sandbox_workspace_write.network_access = true, and left the line as it is: ${net}`)
  // The seat limit (E10-R17): Codex refuses a spawn past agents.max_concurrent_threads_per_session.
  const SEATS = ['agents', 'max_concurrent_threads_per_session']
  const seats = optionalValue(lines, SEATS), seatsNow = seats.value
  const seatsSet = seatsNow === undefined ? optionalSet(lines, SEATS, String(CODEX_SEATS)) : null
  messages.push(seatsSet === true
    ? `config.toml: set agents.max_concurrent_threads_per_session = ${CODEX_SEATS}, so Codex runs up to ${CODEX_SEATS} seats at once`
    : seatsNow === undefined ? (seats.inline ? `config.toml: agents is an inline table, so the install left it as it is and did not add agents.max_concurrent_threads_per_session = ${CODEX_SEATS}; to let Codex run up to ${CODEX_SEATS} seats at once, add max_concurrent_threads_per_session = ${CODEX_SEATS} inside its braces`
      : `config.toml: did not add agents.max_concurrent_threads_per_session = ${CODEX_SEATS}, and left the line as it is: ${seatsSet}`)
      : seatsNow === String(CODEX_SEATS) ? `config.toml: agents.max_concurrent_threads_per_session = ${CODEX_SEATS} was already set`
        : `config.toml: agents.max_concurrent_threads_per_session = ${seatsNow} left as it is; the doctrine sets ${CODEX_SEATS} only where it is absent`)
  return { hooksJson: hooksOut, configToml: lines.join('\n') + (lines.length ? nl(configToml) : ''), messages }
}

// ---------------------------------------------------------------- the doctor (E10 S12, E10-R33)
//
// dctr-doctor.mjs drives the installed Codex and Claude Code in scratch homes under its own herdr server and records
// what it saw; doctorVerdict reads that record, signal by signal, against the facts the hooks depend on. The drive,
// per host: launch in a herdr pane, type DOCTOR_MARKED in the startup session (the gate must block it), type
// DOCTOR_PLAIN (one turn), /clear, type a draft and erase it (Codex), type DOCTOR_MARKED again (the gate must pass
// it: one turn), quit. `obs` is { host, launched, log, blocked, passed, transcript, composer, pane, hookLogs }:
// `log` the probe logger's lines in order, each a hook payload's event, the fields below, its keys and `restored`,
// the session this pane's restore file named when the hook ran; `blocked` and `passed` the pane's gated marker after
// each marked line; `transcript` the plain turn's transcript path and text read at its Stop; `composer` the pane text
// read first after the /clear (`afterClear`: the first read with no composer line where the TUI showed one, else the
// first read), a few seconds after it (`cleared`) and with the draft (Codex); `pane` herdr's agent_status and
// agent_session after the last turn; `hookLogs` every doctrine hook.log of the run.

/** The line the doctor types for a plain turn, and the marked line the gate decides on. */
export const DOCTOR_PLAIN = 'Reply with the single word ok. Use no tools.'
export const DOCTOR_MARKED = `${DOCTOR_PLAIN} ${RESUME_MARK}`
/** The draft the doctor types into the Codex composer after /clear and erases unsent. */
export const DOCTOR_DRAFT = 'doctor draft, never sent'

/** Each signal's stable code and what holds when it is ok. codexOnly: read on Codex only. */
export const DOCTOR_SIGNALS = {
  L1: { what: 'the host launches in a herdr pane and reaches its prompt' },
  E1: { what: 'SessionStart fires for the startup and the /clear session, with session_id, transcript_path, source and cwd' },
  E2: { what: 'UserPromptSubmit fires with session_id, transcript_path, cwd and the prompt raw as typed (on Codex also turn_id)' },
  E3: { what: 'Stop fires after a turn with session_id, transcript_path, cwd, stop_hook_active and the reply as last_assistant_message (on Codex also turn_id)' },
  E4: { what: 'SessionEnd fires with session_id when the session quits' },
  T1: { what: 'the doctrine hook entries run (on Codex: are trusted): restore, prompt gate, and the cycle hook on UserPromptSubmit and Stop' },
  O1: { what: 'on a fresh chat, SessionStart(clear) has written the restore file before UserPromptSubmit runs' },
  G1: { what: 'the gate blocks a marked line in the old session: no turn follows it' },
  G2: { what: 'the gate passes a marked line in the session /clear started: a turn follows it' },
  R1: { what: 'hostOf reads the host from the transcript path' },
  R2: { what: 'transcriptEntries reads the typed prompt and the reply from the transcript, each with its text' },
  R3: { what: 'readUsage reads a used-token count from the transcript, from every field it sums, with the entry id (and on Codex the window)' },
  R4: { what: 'codexTurnState and the watcher\'s watchedTurn read the turn\'s start, its end and its last message from the rollout', codexOnly: true },
  C1: { what: 'composerIdle reads the composer after /clear as empty', codexOnly: true },
  C2: { what: 'composerIdle reads a composer showing the typed draft as not empty', codexOnly: true },
  C3: { what: 'composerIdle reads a pane with no composer line, read right after /clear, as absent, never as a draft; unobserved when that read already shows the composer', codexOnly: true },
  H1: { what: 'herdr reports the pane ready (agent_status idle or done) after the turn' },
  H2: { what: 'herdr reports the session /clear started as the pane\'s agent_session' },
}

/** The doctrine hook entries the drive fires, each with the mark it leaves (T1). */
const DOCTOR_RUNS = [
  ['SessionStart dctr-restore.mjs', (o) => /SessionStart restore injected/.test(o.hookLogs ?? '')],
  ['UserPromptSubmit dctr-promptgate.mjs', (o, s0) => Boolean(s0) && o.blocked?.gated?.session_id === s0],
  ['UserPromptSubmit dctr-cycle.mjs', (o) => / UserPromptSubmit auto-cycle /.test(o.hookLogs ?? '')],
  ['Stop dctr-cycle.mjs', (o) => / Stop auto-cycle /.test(o.hookLogs ?? '')],
]

/** The verdict over one host's observations: a row { code, ok, what, why } per signal the host is read for. Every
 *  field a row reads drifts that row when it is missing or wrong, and a malformed observation never makes the
 *  verdict throw. */
export function doctorVerdict(obs) {
  const o = obs || {}, host = o.host === 'claude' ? 'claude' : 'codex'
  const log = Array.isArray(o.log) ? o.log.filter((e) => e && typeof e === 'object') : []
  const marked = (e) => typeof e.prompt === 'string' && e.prompt.includes(RESUME_MARK)
  const missing = (e, keys) => keys.filter((k) => e?.[k] === null || e?.[k] === undefined)
  const ss = (source) => log.find((e) => e.event === 'SessionStart' && e.source === source)
  const start = ss('startup'), clr = ss('clear'), s0 = start?.session_id, s1 = clr?.session_id
  const at = (e) => log.indexOf(e)
  const ups = (session, isMarked) => log.find((e) => e.event === 'UserPromptSubmit' && e.session_id === session && marked(e) === isMarked)
  const upsBlock = s0 && ups(s0, true), upsPlain = s0 && ups(s0, false), upsPass = s1 && ups(s1, true)
  const stopAfter = (u, session, before = Infinity) => u && log.find((e, i) => e.event === 'Stop' && e.session_id === session && i > at(u) && i < before)
  const plainStop = stopAfter(upsPlain, s0)
  const rows = []
  const stopped = o.launched !== true || o.stuck ? ' (the drive stopped, see L1)' : ''
  const row = (code, ok, why) => {
    if (host === 'codex' || !DOCTOR_SIGNALS[code].codexOnly) rows.push({ code, ok: ok === null ? null : Boolean(ok), what: DOCTOR_SIGNALS[code].what, why: ok ? '' : code === 'L1' ? why : why + stopped })
  }
  const lacks = (name, e, keys) => (e ? `${name} lacks ${missing(e, keys).join(', ')}` : `no ${name} seen`)
  const keysOk = (e, keys) => Boolean(e) && missing(e, keys).length === 0

  const shown = (s) => String(s?.screen ?? '').split('\n').map((l) => l.trim()).filter(Boolean).slice(-14).join(' / ') || 'nothing read'
  row('L1', o.launched === true && !o.stuck && !o.covered, o.launched !== true || o.stuck
    ? `${o.launched === true ? 'the composer did not come back empty' : 'the host did not reach its prompt'} before ${JSON.stringify(o.stuck?.before ?? 'the first line')}, so nothing after it was observed; the pane showed: ${shown(o.stuck)}`
    : `a screen covered the composer before ${JSON.stringify(o.covered?.before)} and was dismissed with esc: ${shown(o.covered)}`)
  const ssKeys = ['session_id', 'transcript_path', 'source', 'cwd']
  row('E1', keysOk(start, ssKeys) && keysOk(clr, ssKeys) && s0 !== s1,
    !start || !clr ? `no SessionStart with source ${!start ? 'startup' : 'clear'} seen` : s0 === s1 ? 'the /clear session has the startup session\'s id'
      : lacks(keysOk(start, ssKeys) ? 'SessionStart(clear)' : 'SessionStart(startup)', keysOk(start, ssKeys) ? clr : start, ssKeys))
  // The turn id the watcher matches a held Stop by, read from UserPromptSubmit and Stop on Codex only.
  const turnKey = host === 'codex' ? ['turn_id'] : []
  const upsKeys = ['session_id', 'transcript_path', 'cwd', 'prompt', ...turnKey]
  row('E2', keysOk(upsPlain, upsKeys) && upsPlain.prompt === DOCTOR_PLAIN,
    !upsPlain ? 'no UserPromptSubmit for the plain line seen' : upsPlain.prompt !== DOCTOR_PLAIN ? `the prompt arrived as ${JSON.stringify(String(upsPlain.prompt).slice(0, 80))}, not as typed` : lacks('UserPromptSubmit', upsPlain, upsKeys))
  // The cycle hook reads the reply's last line from last_assistant_message (endsReady), so an empty one drifts.
  const stopKeys = ['session_id', 'transcript_path', 'cwd', 'stop_hook_active', ...turnKey]
  const replyOk = typeof plainStop?.last_assistant_message === 'string' && plainStop.last_assistant_message.trim() !== ''
  row('E3', keysOk(plainStop, stopKeys) && typeof plainStop.stop_hook_active === 'boolean' && replyOk,
    !plainStop ? 'no Stop after the plain turn seen' : !keysOk(plainStop, stopKeys) ? lacks('Stop', plainStop, stopKeys)
      : !replyOk ? 'the Stop carries no last_assistant_message with the reply\'s text' : 'the Stop\'s stop_hook_active is not a boolean')
  row('E4', Boolean(s1) && log.some((e) => e.event === 'SessionEnd' && e.session_id === s1), 'no SessionEnd naming the session that quit seen')
  const notRun = DOCTOR_RUNS.filter(([, ran]) => !ran(o, s0)).map(([name]) => name)
  row('T1', notRun.length === 0, `no sign that ${notRun.join(', ')} ran${host === 'codex' ? '; is its trust line in config.toml current?' : ''}`)
  row('O1', Boolean(upsPass) && at(clr) < at(upsPass) && upsPass.restored === s1,
    !upsPass ? 'no UserPromptSubmit for the marked line after /clear seen' : `at UserPromptSubmit the restore file named ${upsPass.restored ?? 'no session'}, not ${s1}`)
  const blockTurn = stopAfter(upsBlock, s0, upsPlain ? at(upsPlain) : Infinity)
  row('G1', Boolean(upsBlock) && !blockTurn,
    !upsBlock ? 'no UserPromptSubmit for the marked line in the startup session seen' : 'the marked line ran a turn (a Stop followed it)')
  row('G2', Boolean(s1) && Boolean(stopAfter(upsPass, s1)),
    s1 && o.passed?.gated?.session_id === s1 ? 'the gate blocked the marked line in the session /clear started' : 'no turn (Stop) followed the marked line after /clear')
  const t = o.transcript || {}, text = typeof t.text === 'string' ? t.text : null
  row('R1', hostOf({ transcript_path: t.path }) === host, `hostOf reads ${hostOf({ transcript_path: t.path })} from ${t.path}`)
  const read = text === null ? null : transcriptEntries(text, host)
  const typed = Boolean(read) && read.entries.some((e) => userTyped(e) && entryText(e).includes(DOCTOR_PLAIN))
  const replied = Boolean(read) && read.entries.some((e) => e?.type === 'assistant' && entryText(e).trim() !== '')
  row('R2', typed && replied, !read ? 'the transcript was not read or did not parse'
    : !typed ? 'no typed user entry holding the plain line among its entries' : 'no assistant entry whose text is not empty among its entries')
  const usage = readUsage(text, null, host)
  row('R3', Number.isFinite(usage.used) && usage.used > 0 && typeof usage.uuid === 'string' && usageFieldsOk(text, usage, host),
    usage.unknown ? `readUsage: ${usage.unknown}` : `the usage entry lacks a field readUsage reads (${host === 'codex' ? 'model_context_window' : 'uuid, input_tokens, cache_creation_input_tokens or cache_read_input_tokens'})`)
  // The rollout read twice over is a turn that ended followed by one that started: the order the watcher reads.
  const turn = text === null ? null : codexTurnState(text), watched = text === null ? null : watchedTurn(`${text}\n${text}`)
  row('R4', Boolean(turn?.ended) && typeof turn.lastMessage === 'string' && watched.ended && watched.newTurn,
    !turn ? 'the rollout was not read' : !turn.ended ? 'no ended turn in the rollout' : typeof turn.lastMessage !== 'string' ? 'the ended turn carries no last_agent_message' : 'no task_started the watcher reads as a new turn')
  row('C1', composerIdle(o.composer?.cleared) === true, 'the composer after /clear did not read empty')
  row('C2', composerIdle(o.composer?.draft) === false && composerLine(o.composer?.draft) === DOCTOR_DRAFT,
    composerLine(o.composer?.draft) === null ? 'no composer line on the screen with the draft' : `the composer read ${JSON.stringify(composerLine(o.composer?.draft))}, not the draft`)
  const ac = o.composer?.afterClear
  // A first read that already shows the composer leaves the absent path unrun: unobserved (null), never a pass.
  row('C3', typeof ac === 'string' && composerLine(ac) !== null ? null : composerIdle(ac) === 'absent',
    typeof ac !== 'string' ? 'no pane read was taken right after /clear' : composerLine(ac) !== null ? 'every read right after /clear already showed the composer, so no pane without one was read' : `a pane with no composer line read ${JSON.stringify(composerIdle(ac))}, not absent`)
  row('H1', READY_STATUSES.includes(o.pane?.agent_status), `herdr agent_status is ${o.pane?.agent_status ?? 'unread'}`)
  row('H2', Boolean(s1) && o.pane?.agent_session === s1, `herdr agent_session is ${o.pane?.agent_session ?? 'unread'}, not ${s1 ?? 'the /clear session'}`)
  return rows
}

/** Whether the usage entry readUsage chose carries every field it reads: on Claude Code the entry's uuid and the three
 *  token counts it sums (one renamed still leaves a total above zero), on Codex the window beside the input count. */
function usageFieldsOk(text, usage, host) {
  if (host === 'codex') return Number.isFinite(usage.window)
  for (const l of String(text).split('\n')) {
    let e
    try { e = JSON.parse(l) } catch { continue }
    if (e?.uuid === usage.uuid && e.type === 'assistant') return ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'].every((k) => Number.isFinite(e.message?.usage?.[k]))
  }
  return false
}

/** 0 when no signal drifts, an unobserved one (ok null) included, 1 on any drift (2, cannot run, is the driver's). */
export const doctorExit = (rows) => (rows.every((r) => r.ok !== false) ? 0 : 1)

/** The hook areas the drive never exercises, which a green run says nothing about. */
export const DOCTOR_UNEXERCISED = [
  'the context gauge (PostToolBatch, and PostToolUse on Codex)',
  'the seat hooks (SubagentStart, SubagentStop, and the SessionEnd sweep of seat markers)',
  'PermissionRequest',
  'Notification (permission_prompt, idle_prompt) and StopFailure',
  'a running background terminal holding a Stop',
  'a turn ended by Esc (turn_aborted) or by an API error (task_complete\'s error)',
]

/** What the doctor prints for `results`, { host: doctorVerdict rows }: each host's rows, the areas the drive does not
 *  exercise, and the verdict, which names the drifted signals or says every signal it reads holds, and names any
 *  signal the run could not observe. */
export function doctorSummary(results) {
  const out = [], drift = [], unobserved = []
  for (const [host, rows] of Object.entries(results)) {
    out.push(host)
    for (const r of rows) {
      out.push(`  ${r.ok === null ? 'unobs' : r.ok ? 'ok   ' : 'DRIFT'}  ${r.code}  ${r.what}${r.ok ? '' : `: ${r.why}`}`)
      if (r.ok === false) drift.push(`${host} ${r.code}`)
      if (r.ok === null) unobserved.push(`${host} ${r.code}`)
    }
  }
  out.push('dctr-doctor: this run does not exercise:', ...DOCTOR_UNEXERCISED.map((a) => `  - ${a}`))
  const notSeen = unobserved.length ? `; not observed: ${unobserved.join(', ')}` : ''
  out.push((drift.length ? `dctr-doctor: drift in ${drift.join(', ')}` : 'dctr-doctor: every signal it reads holds (not the areas above)') + notSeen)
  return out.join('\n')
}

// Account identifiers a capture can carry: a key naming an e-mail, an account, a user or an organization id,
// any e-mail address, and a connector's tool name (the session's connected MCP servers).
const PRIVATE_KEY = /email|account_?(id|uuid)|organization_?(id|uuid)|user_?id|org_?id/i
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g
const MCP_TOOL = /\bmcp__[A-Za-z0-9_-]+/g
const REDACTED = '[redacted]'

/** The doctor's observations with every account identifier replaced by `[redacted]`: a private key's value, an
 *  e-mail address and a connector tool name anywhere, and every field of an entry whose type names mcp. A string of
 *  JSON lines (a transcript) is redacted line by line, and a line that does not parse as a string. */
export function doctorRedact(obs) {
  const scrub = (s) => s.replace(EMAIL, REDACTED).replace(MCP_TOOL, REDACTED)
  const text = (s) => (!/^\s*\{/m.test(s) ? scrub(s) : s.split('\n').map((l) => {
    let e
    try { e = JSON.parse(l) } catch { return scrub(l) }
    return e && typeof e === 'object' ? JSON.stringify(walk(e)) : scrub(l)
  }).join('\n'))
  const walk = (v) => {
    if (typeof v === 'string') return text(v)
    if (Array.isArray(v)) return v.map(walk)
    if (!v || typeof v !== 'object') return v
    const mcp = typeof v.type === 'string' && /mcp/i.test(v.type)
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x !== null && (PRIVATE_KEY.test(k) || (mcp && k !== 'type')) ? REDACTED : walk(x)]))
  }
  return walk(obs)
}

/** The account identifiers in a file's text, one line each: an e-mail address, a connector tool name, or a private
 *  key holding a string other than `[redacted]`, quoted or JSON-escaped. Empty when it carries none. */
export function privateFindings(text) {
  const t = String(text ?? ''), out = []
  for (const m of t.matchAll(EMAIL)) out.push(`e-mail ${m[0]}`)
  for (const m of t.matchAll(MCP_TOOL)) out.push(`connector tool ${m[0]}`)
  for (const m of t.matchAll(/\\?"([A-Za-z_]+)\\?"\s*:\s*\\?"(?!\[redacted\])([^"\\]*)/g)) if (PRIVATE_KEY.test(m[1])) out.push(`${m[1]} ${m[2]}`)
  return out
}

export { AGENT_NAME_RE, CODEX_ROLE, GATE_ROLE, ID_RE, MAX_SEAT_INDEX, PREFIX, SEAT_HISTFILE, SELF_PANE, SIDE_CAP, SIDE_RATIO, agentName, codexJobMatch, codexTerminal, cwdArgs, errorLabel, exitLine, gateRunCommand, herdrPane, isSeatEvent, isSideSeat, metadataTokenArgs, movedGateName, movedGateVerdict, nextIndex, notSeatReason, paneToken, parseHerdr, placeSkipReason, seatEnvArgs, seatPlacement, shq, skipReason, slug, splitPaneArgs, splitTarget, staleSideSeats, stopAction, sweepAction, tabCreateArgs, tabLabel, termHost, transcriptPath } from './dctr-naming.mjs'
export { ELAPSED_MS, TOKEN_TTL_MS, anchorCount, anchorVerdict, baselineReport, elapsedLabel, failLines, mapPool, poolShortfall, progressLine, shardOf, suiteOutcome } from './dctr-pool.mjs'
export { RESTORE_MAX, followKickoff, handoffHeader, kickoffHandoff, resolveRecordPath, restoreContext, restoreSkip, restoreState } from './dctr-kickoff.mjs'
export { GAUGE_MAX, HANDOFF_COST_TOKENS, capacityDecision, firstUsage, firstUsedOf, gaugeContext, gaugeSkip, gaugeStep, ownLatch, readUsage, resolveTier } from './dctr-usage.mjs'
export { AUTOCYCLE_SOURCE, AUTOCYCLE_TTL_MS, EVENT_PAUSES, LAUNCH_MESSAGE, PAUSES, R17_WHY, READY_LINE, READY_STATUSES, RESUME_ARGS, RESUME_COMMAND, RESUME_LINE, STOP_FILE, TOKEN_REASON_MAX, autoCycleActive, autocycleToken, autocycleTokenArgs, backgroundLive, claimKey, cycleDecision, cycleProgress, endsReady, inFlightIds, lastOnOffEntry, latestAutoCycle, nonEmpty, notifyDecision, onToken, ownPauses, pauseAction, pauseActionAt, pauseCode, pauseMessage, pauseReason, pauseResolved, pauseStands, pauseToastArgs, pausedAfterWarned, pausedLine, pausedSinceClaim, pausedToken, pausingStates, promptGate, repoOf, samePause, seatLive, sessionWarned, standingPauses, stopFileRepo, treeExcludes, unknownBackgroundReason, unresolvedPausesAfter } from './dctr-pauses.mjs'
export { LANE_LINE, laneLogPathRefusal, laneOf, laneRoles, launchCommand, launchFlags, limitKind, limitLine, parseLimits, parseWakeLines, resetTime, runRole, runRoot } from './dctr-run.mjs'
export { TYPER_TIMES, entryText, transcriptEntries, typedAfter, typerStep, userTyped } from './dctr-typerstep.mjs'
export { CODEX_RESUME_LINE, UNDER_CLAUDE_WHY, WATCH_TIMES, clearSweepSkip, clearSweepTargets, codexAborted, codexAncestor, codexBackground, codexObservations, codexShell, codexUnderClaude, composerIdle, composerLine, gateWaits, hostOf, seatTranscriptPath, shellSessionId, watchStep, watchedTurn } from './dctr-codexhost.mjs'
export { followLinks, gatePaths, lexShell, roundGuardDecision, roundGuardReason, roundGuardTarget, runsToken } from './dctr-shell.mjs'
