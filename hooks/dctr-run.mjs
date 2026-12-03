// The run: its role, root and launch command, lane.log, and the limit and wake-all lines.
// Moved out of dctr-lib.mjs, which re-exports what it exported (e20-split).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { docHeader } from './dctr-record.mjs'
import { shq } from './dctr-naming.mjs'
import { repoOf } from './dctr-pauses.mjs'

/** The run's role (E15-D94): DCTR_ROLE, or null when it is unset or empty. */
export const runRole = (env = process.env) => env.DCTR_ROLE || null

/** The shell fragment a launch command carries after `--model`, before the file's own arguments, for the mode file at `file` (modeFile), or '' for null: evaluated
 *  when the command runs, so a launch file written once follows the mode last recorded for that pane. It adds the two
 *  words `--permission-mode bypassPermissions` while the file reads bypassPermissions and nothing otherwise, a missing
 *  file included; the file's text is only compared, so none of it reaches the command line. The file is trusted, not
 *  verified. */
export const launchFlags = (file) => (file === null ? ''
  : ` $([ "$(cat ${shq(file)} 2>/dev/null)" = bypassPermissions ] && echo --permission-mode bypassPermissions)`)

/** The command a launch file holds: `claude` started in `cwd` with DCTR_ROLE and DCTR_CALLER `role`, DCTR_RUN `run`, and
 *  this process's config dir, PATH and TMPDIR, then `--model` and `model`, which is shell text, `flags`, launchFlags's
 *  fragment, and the file's own arguments, so wake-all's restart can add `--resume <session>`. exec, so the shell
 *  reading the file reads nothing past it. */
export const launchCommand = ({ cwd, role, run, model, flags }) =>
  `cd ${shq(cwd)} && exec env DCTR_ROLE=${shq(role)} DCTR_CALLER=${shq(role)} DCTR_RUN=${shq(run)} ` +
  `CLAUDE_CONFIG_DIR=${shq(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'))} PATH=${shq(process.env.PATH ?? '')} ` +
  `TMPDIR=${shq(process.env.TMPDIR || os.tmpdir())} claude --model ${model}${flags} "$@"`

/**
 * The run's root directory (E15-D94): DCTR_RUN when set and non-empty; else, when the role is `orchestrator`, `<Records>/orchestrate`
 * under the directory holding `.git` at or above `cwd` (repoOf; a worktree's `.git` file counts), Records being that
 * repo's docs/PROJECT.md `Records:` header as docHeader reads it, the reader dctr-project.mjs uses; else null, as it is
 * when no `.git` is found at or above `cwd`, no project file, no or an empty Records value, or Records is `none`, or any
 * read throws, `exists` among them. The top level, not the cwd, so a session started in a subdirectory resolves its own
 * repo. `exists` tests each `.git`; the guard passes a strict one, so an unreadable `.git` never reads as absent.
 */
export function runRoot(env = process.env, cwd = process.cwd(), exists = fs.existsSync) {
  if (env.DCTR_RUN) return env.DCTR_RUN
  if (runRole(env) !== 'orchestrator') return null
  // repoOf starts at its argument's directory, so it is handed a path inside cwd; realpath as git's top level was.
  let top, text
  try {
    top = fs.realpathSync(repoOf(path.join(cwd, '.git'), exists))
    if (!exists(path.join(top, '.git'))) return null // repoOf falls back to its start directory
    text = fs.readFileSync(path.join(top, 'docs/PROJECT.md'), 'utf8')
  } catch { return null }
  const records = docHeader(text).headers.Records?.value
  return records && records !== 'none' ? path.resolve(top, records, 'orchestrate') : null
}

/** A lane.log line (L2): `<ISO 8601 UTC time ending Z> <caller tag> <subcommand> <args>`, single spaces. */
export const LANE_LINE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z) (\S+) (create|reset|archive|remove) (.+)$/

/**
 * A role's current pane and worktree (L3): its LATEST `create` line in lane.log's text, whose args are
 * `<role> <pane id> <worktree> <launch line>`, the launch line last since it holds spaces. Returns
 * `{ time, caller, role, pane, worktree, launch }`, or null when no create line names the role. A line
 * outside the grammar is no line.
 */
export function laneOf(laneLogText, role) {
  let found = null
  for (const l of String(laneLogText ?? '').split('\n')) {
    const m = LANE_LINE.exec(l)
    if (!m || m[3] !== 'create') continue
    const [r, pane, worktree, ...launch] = m[4].split(' ')
    if (r === role && pane && worktree && launch.length) found = { time: m[1], caller: m[2], role: r, pane, worktree, launch: launch.join(' ') }
  }
  return found
}

/** Why `p` cannot stand in a lane.log line, whose args are split on spaces, or null: it holds whitespace. */
export const laneLogPathRefusal = (p) => (/\s/.test(p) ? `the worktree path ${JSON.stringify(p)} holds whitespace, which a lane.log line cannot carry` : null)

/** The roles lane.log's `create` lines name, in first-seen order: names only, since a role's pane and worktree come
 *  from `laneOf` alone (E15-D214). */
export function laneRoles(laneLogText) {
  const roles = []
  for (const l of String(laneLogText ?? '').split('\n')) {
    const m = LANE_LINE.exec(l)
    const r = m?.[3] === 'create' ? m[4].split(' ')[0] : null
    if (r && !roles.includes(r)) roles.push(r)
  }
  return roles
}

// ---------------------------------------------------------------- the limit line and wake-all's lines (E15 Recovery)

const ACCOUNT_LIMIT = /You[’']ve hit your .+? limit · resets (.+)$/m
const MODEL_LIMIT = /You[’']ve reached your .+? limit/
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** The limit kind a StopFailure's `last_assistant_message` states (E15-D114): `account` for the resets text, `model`
 *  for the reached-your-model text, `other` for anything else. The payload's `error` cannot tell them apart. */
export const limitKind = (message) => (ACCOUNT_LIMIT.test(String(message ?? '')) ? 'account' : MODEL_LIMIT.test(String(message ?? '')) ? 'model' : 'other')

/** `zone`'s wall clock at `ms` as `{ y, mo, d, h, mi }`, mo from 1. Throws on a zone Intl does not know. */
const wallFormats = new Map()
function wallClock(ms, zone) {
  if (!wallFormats.has(zone)) wallFormats.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }))
  const parts = Object.fromEntries(wallFormats.get(zone).formatToParts(ms).map((p) => [p.type, Number(p.value)]))
  return { y: parts.year, mo: parts.month, d: parts.day, h: parts.hour, mi: parts.minute }
}

/** Every instant `zone`'s wall clock reads y-mo-d h:mi (a day past the month's end rolls over), earliest first: two in
 *  a fall-back hour, one otherwise, and for a time a spring-forward gap skips, the instant the offset before the gap
 *  gives, which the clock after it reads an hour later. */
function zonedInstants(y, mo, d, h, mi, zone) {
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  const offset = (ms) => { const w = wallClock(ms, zone); return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi) - Math.floor(ms / 60000) * 60000 }
  // Every offset the zone takes at the instants that can read the wall time (offsets run from -12h to +14h), read each
  // hour: two samples half a day apart missed an offset held only between them (WB26, Auckland's April fall-back).
  const offsets = new Set()
  for (let k = -15; k <= 13; k++) offsets.add(offset(wall + k * 3600000))
  const tries = [...new Set([...offsets].map((o) => wall - o))].sort((a, b) => a - b)
  const reads = tries.filter((at) => { const w = wallClock(at, zone); return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi) === wall })
  return reads.length ? reads : [tries.at(-1)]
}

/** An account limit's reset time as ISO 8601 UTC (E15-D228): the stated clock time's first occurrence in its zone
 *  strictly after `nowMs`; for a dated text that date and time in the year that puts it after `nowMs`; `unknown`
 *  when the text does not parse. */
export function resetTime(message, nowMs) {
  const when = ACCOUNT_LIMIT.exec(String(message ?? ''))?.[1]?.trim()
  const m = /^(?:([A-Za-z]{3})[a-z]* (\d{1,2}), )?(\d{1,2})(?::(\d{2}))? ?(am|pm) \(([^()\s]+)\)\.?$/i.exec(when ?? '')
  if (!m) return 'unknown'
  const [, mon, day, hh, mm = '0', ap, zone] = m
  const h = (Number(hh) % 12) + (ap.toLowerCase() === 'pm' ? 12 : 0), mi = Number(mm)
  if (Number(hh) < 1 || Number(hh) > 12 || mi > 59) return 'unknown'
  let candidates
  try {
    const now = wallClock(nowMs, zone)
    if (mon) {
      const mo = MONTHS.indexOf(mon.toLowerCase()) + 1
      // A date no year holds (Feb 31) gives no candidate and so `unknown`, never the day it rolls over to; Feb 29
      // holds only in a leap year, so up to four years on.
      const holds = (y) => new Date(Date.UTC(y, mo - 1, Number(day))).getUTCDate() === Number(day)
      if (mo === 0) return 'unknown'
      candidates = [0, 1, 2, 3, 4].map((k) => now.y + k).filter(holds).flatMap((y) => zonedInstants(y, mo, Number(day), h, mi, zone))
    } else {
      candidates = [...zonedInstants(now.y, now.mo, now.d, h, mi, zone), ...zonedInstants(now.y, now.mo, now.d + 1, h, mi, zone)]
    }
  } catch { return 'unknown' }
  const at = candidates.find((c) => c > nowMs)
  return at === undefined ? 'unknown' : new Date(at).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** The limits.log line a StopFailure appends (E15-D114, D228, D237): `<ISO ms> <role> <kind> <field>`, the field the
 *  reset time for `account`, `-` for `model`, the payload's `error` for `other`. */
export function limitLine({ nowMs, role, message, error }) {
  const kind = limitKind(message)
  const field = kind === 'account' ? resetTime(message, nowMs) : kind === 'model' ? '-' : String(error ?? 'unknown').replace(/\s+/g, '_') || 'unknown'
  return `${new Date(nowMs).toISOString()} ${role} ${kind} ${field}`
}

/** limits.log's lines, in order, as `{ time, role, kind, field }`; a line outside the grammar is no line. */
export const parseLimits = (text) => String(text ?? '').split('\n').map((l) => /^(\S+Z) (\S+) (account|model|other) (\S+)$/.exec(l))
  .filter(Boolean).map(([, time, role, kind, field]) => ({ time, role, kind, field }))

/** events.log's wake-all lines, each `<ISO time> <word> <role> <limit line's time>[ <rest>]`, in order, as `{ at, word, role, limit, rest, index }`; every other line is skipped. */
export const parseWakeLines = (text) => String(text ?? '').split('\n').map((l, index) => {
  const m = /^(\S+Z) (intent|woken|retry|skip|unfinished|unwoken) (\S+) (\S+)(?: (.*))?$/.exec(l)
  return m && { at: m[1], word: m[2], role: m[3], limit: m[4], rest: m[5] ?? '', index }
}).filter(Boolean)
