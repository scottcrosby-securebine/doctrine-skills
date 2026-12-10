// doctrine — the host seam (issue #111): the one way to `herdr`, `hc` and `herdr-app` for the seat hook's sweeps, the gate
// launcher and the pane launcher. It runs them itself, but for the `hc attach` that types, which dctr-attach.py runs for it.
//
// Two hosts, one object each with the same methods, chosen by termHost (dctr-naming.mjs):
//
//   herdr       the TUI multiplexer, through dctr-state.mjs's herdr(). Every argv here is the one the seat hook and
//               the two launchers sent before the seam existed, byte for byte.
//   herdr-core  `hc` (the runtime) and `herdr-app` (the window behind Herdr.app), measured on hc 0.1.21:
//               - `herdr-app do pane.split --pane P --direction right|down --argv '[...]'` answers {pane, terminal};
//                 the new terminal starts in the split pane's folder, so a command is prefixed `cd <cwd> &&`
//               - `herdr-app do tab.new --space S --name N --folder F --argv '[...]' --focus false` answers
//                 {space, tab, terminal}: a named tab, not focused, with no pane id in the reply
//               - `pane.close` / `tab.close` answer {"ok":true}, or {"error":"no pane \"P\""} / {"error":"no tab \"T\""}
//                 and exit 1 for one already gone. The closed pane's terminal stays in hc as `finished` until `hc rm`
//               - `herdr-app ls` maps spaces > tabs > terminals with their panes; `herdr-app status` names the
//                 window's shown space, tab and focused pane. Neither carries geometry
//               - no pane rename exists, so a herdr-core pane prints its label as its first line instead, and a
//                 command is passed at creation rather than typed in afterwards (`run` is a no-op there)
//               - `hc send` always presses Enter and `hc keys` refuses or misspells shifted characters, and holds a key
//                 until the terminal is quiet, so text and Enter go in through `hc attach` under a pty (dctr-attach.py)
//               - `hc get` answers a terminal's state, cols, rows and foreground program, or {"error":{"kind":"not_found"}}
//                 and exit 3. An attach at any size but that one resizes the program
//               - a pane's PROGRAM is the pane: Herdr.app closes the pane when it exits, and leaves its terminal in hc
//                 as `finished` (measured live, 2026-11-23: a focused gate pane vanished at completion). A TUI pane is
//                 a shell the command was typed into and outlives it, so herdr-core's command ends in the user's shell
//                 (hcArgv): a pane spared because someone is looking at it stays, with its result line on screen
//
// THE RULE EVERY READ HERE KEEPS, and tools/herdr-lint.mjs checks it over both hosts: a reply that failed or carried
// nothing is "I could not look", never "it is gone". Only a not-found answer (herdr's pane_not_found and
// tab_not_found codes, herdr-app's `no pane` and `no tab` errors) or a successful listing that does not carry the id
// is an observed absence. Every other failure throws, and the caller keeps its record.

import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { termHost, herdrPane, shq, splitPaneArgs, tabCreateArgs, paneToken } from './dctr-naming.mjs'
import { herdr, hostExec, isPaneNotFound, isTabNotFound, restoreFile, restored, sleepMs, modeFile } from './dctr-state.mjs'
import { READY_STATUSES } from './dctr-pauses.mjs'

/** The session file of a session pane (E20-R51): beside its mode file, the one line the cycle hook writes there from a
 *  Claude Code main session's hook payload, its session id, which herdr-core's laneReading reads since hc get names none. */
export const sessionFileOf = (pane) => modeFile(pane).replace(/\.mode$/, '.session')

/** herdr-app's error string, or hc's error kind, from a failed call, read from the top-level `error` of a JSON line on either
 *  stream, or null. Parsed, never grepped, for the reason herdrErrorCode in dctr-state.mjs gives. */
function appError(e) {
  for (const stream of [e?.stdout, e?.stderr]) {
    for (const line of String(stream ?? '').split('\n')) {
      const t = line.trim()
      if (!t.startsWith('{')) continue
      try { const err = JSON.parse(t)?.error; if (typeof err === 'string') return err; if (typeof err?.kind === 'string') return err.kind } catch { /* not this line */ }
    }
  }
  return null
}
/** herdr-app's answer for a pane or tab that does not exist (`kind` 'pane' or 'tab'). Measured: `no pane "<p>"`. */
export const isAppNotFound = (e, kind) => (appError(e) ?? '').startsWith(`no ${kind} "`)
/** hc's answer for a terminal that does not exist. Measured: {"error":{"kind":"not_found",...}}, exit 3. */
export const isHcNotFound = (e) => appError(e) === 'not_found'

/** One herdr-app call, its JSON reply parsed. A reply that is not JSON throws. */
export const herdrApp = (args) => JSON.parse(hostExec('herdr-app', args))

/** One terminal as `hc get` reports it. A reply that is not JSON throws. */
const hcGet = (terminal, timeout) => JSON.parse(hostExec('hc', ['get', terminal], undefined, timeout))

/** Whether a terminal's program still runs. Only finished and not_found say it does not; any other answer throws. */
function terminalRuns(terminal) {
  let t
  try { t = hcGet(terminal) } catch (e) { if (!isHcNotFound(e)) throw e; return false }
  if (t?.state !== 'live' && t?.state !== 'finished') throw new Error(`hc get answered ${terminal} with state ${JSON.stringify(t?.state)}`)
  return t.state === 'live'
}

/** The sh argv a herdr-core terminal runs: the command, in `cwd` when one is given (the TUI's `--cwd`), then the user's
 *  shell in its place, as a TUI pane's shell outlives the line typed into it. Whatever ends the command, the pane stays
 *  until it is closed or its shell exits; a pane gone that way reads not-found, and its marker goes on the next read. */
export const hcArgv = (cwd, command) => ['sh', '-c', `${cwd ? `cd ${shq(cwd)} && ` : ''}${command}; exec "\${SHELL:-/bin/sh}" -l`]

/** Every tab and every terminal herdr-app lists, as `{ space, tab, tabName, terminal, pane }` rows (a tab's own row
 *  carries `isTab`). Throws when the listing is not one, so an empty or malformed reply is never read as "no panes".
 *  An entry missing an id still gets its row, with null for what it lacks, and marks the listing PARTIAL: `tabsPartial`
 *  for a space or tab with no id, `panesPartial` for that or a terminal with no terminal id or no pane. An id absent
 *  from a partial listing may be the one the incomplete entry stands for, so it is never an observed absence (absent). */
function appPanes() {
  const spaces = herdrApp(['ls']).spaces
  if (!Array.isArray(spaces)) throw new Error('herdr-app ls answered with no spaces list')
  const id = (v) => (typeof v === 'string' && v ? v : null)
  const out = []
  let tabsPartial = false, panesPartial = false
  for (const s of spaces) {
    if (!Array.isArray(s?.tabs)) throw new Error(`herdr-app ls answered space ${s?.id} with no tabs list`)
    if (!id(s.id)) tabsPartial = true
    for (const t of s.tabs) {
      if (!Array.isArray(t?.terminals)) throw new Error(`herdr-app ls answered tab ${t?.id} with no terminals list`)
      if (!id(t.id)) tabsPartial = true
      out.push({ space: id(s.id), tab: id(t.id), tabName: t.name, terminal: null, pane: null, isTab: true })
      for (const x of t.terminals) {
        if (!id(x?.terminal) || !id(x?.pane)) panesPartial = true
        out.push({ space: id(s.id), tab: id(t.id), tabName: t.name, terminal: id(x?.terminal), pane: id(x?.pane) })
      }
    }
  }
  return Object.assign(out, { tabsPartial, panesPartial: panesPartial || tabsPartial })
}
/** "Not in this listing" as an answer: { exists: false } from a complete listing, a throw ("I could not look") from a
 *  partial one. The one place a herdr-core absence is decided. */
function absent(partial, what) {
  if (partial) throw new Error(`herdr-app ls carried an incomplete entry, so ${what} cannot be judged absent`)
  return { exists: false }
}
/** herdr-app's measured answer to a close is exactly {"ok":true}. Anything else, an empty object included, closed
 *  nothing anyone observed, and the caller keeps its record. */
function closedOk(r, what) {
  if (r?.ok !== true) throw new Error(`${what} answered ${JSON.stringify(r)}, not {"ok":true}`)
  return 'closed'
}
/** The window's focus as herdr-app status reports it. A field that is not a non-empty string names nothing, so it is
 *  unknown, never a mismatch: read as an id, an empty one made every listed pane and tab unfocused. */
function appFocus() {
  const st = herdrApp(['status'])
  const named = (v) => (typeof v === 'string' && v ? v : null)
  return { pane: named(st?.focused_pane), tab: named(st?.tab) }
}

/**
 * Remove a herdr-core terminal once it has finished, from a detached child: a close ends the terminal, and when the
 * caller runs inside it (a gate closing its own pane) the caller dies with it, so the removal must not be its own.
 * `hc wait` returns when a plain program exits. Best effort: a terminal that never finishes stays listed.
 */
function removeWhenFinished(terminals) {
  for (const t of terminals.filter(Boolean)) {
    try {
      spawn('sh', ['-c', `hc wait ${shq(t)} >/dev/null 2>&1; hc rm ${shq(t)} >/dev/null 2>&1`], { detached: true, stdio: 'ignore' }).unref()
    } catch { /* the finished terminal stays listed in hc */ }
  }
}

/** Whether a marker or state record was written by `host`. A TUI record names no host, as every one always has. */
export const sameHost = (host, record) => (record.host || 'herdr') === host.name
const workspaceOf = (paneId) => String(paneId).split(':')[0]

/** The program that writes for typeText and pressEnter on herdr-core, where no hc command can (dctr-attach.py says why). */
const ATTACH = path.join(import.meta.dirname, 'dctr-attach.py')
/** The most bytes one typeText may carry on herdr-core (Scott's ruling B-R1, 2026-11-24): hc passes an attach's input on
 *  in pieces of 1022 bytes, so a longer text can be split by what the user types at the same moment. */
const TYPE_BYTES = 1000
/** An error thrown before anything could reach the terminal. Any other throw from a write leaves that unknown. */
const nothingTyped = (msg) => Object.assign(new Error(msg), { nothingTyped: true })
/** laneTab's throw for a create that answered with no lane id: `tabId` is the tab it may still have made, for the caller to close. */
const noLaneId = (tabId) => Object.assign(new Error('the tab create answered with no lane id'), { noId: true, tabId: tabId || null })
/** The session a herdr-core terminal runs, or null: of the session file the cycle hook writes on each of a Claude Code main
 *  session's hook events (E20-R51) and the restore file the restore hook writes for the session a /clear started (E20-R48),
 *  the one modified last that names a session, the session file on a tie. The restore file is kept because after a /clear
 *  it names the new session before any hook event of that session rewrites the session file, which a wake's wait for the
 *  resume line reads; a session file alone names a session never cleared, such as an orchestrator's. */
function terminalSession(id) {
  const read = (file, parse) => { try { const s = parse(fs.readFileSync(file, 'utf8')); return typeof s === 'string' && s ? { s, at: fs.statSync(file).mtimeMs } : null } catch { return null } }
  const own = read(sessionFileOf(id), (t) => t.trim()), rf = read(restoreFile(id), (t) => JSON.parse(t)?.session_id)
  return (rf && (!own || rf.at > own.at) ? rf : own)?.s ?? null
}
/** Polls `host.laneReading(id)` every `times.poll` ms until it reads ready (L7), calling `fail`, which must not return,
 *  past `times.ready` ms or once the pane is gone. `fresh`: no session and status unknown, as a new pane reads before
 *  anything runs in it; else a status in READY_STATUSES; `resume`: also the restore file naming the session the
 *  reading reports. A reading that fails or comes back empty is not ready. dctr-state.mjs's waitReady keeps the same
 *  rules for the orchestrator's start. */
function waitLaneReady(host, id, { fresh, resume, times, fail }) {
  for (let waited = 0; ; waited += times.poll) {
    let r = host.laneReading(id)
    if (r && !r.exists) fail(`the pane ${id} is gone`)
    if (resume && r && !restored(id, r.session)) r = null
    if (r?.exists && (fresh ? !r.session && r.status === 'unknown' : READY_STATUSES.includes(r.status))) return
    if (waited >= times.ready) fail(`the pane ${id} did not read ready ${fresh ? 'for the launch line' : resume ? 'after /clear, its restore file naming the session herdr reports there,' : 'after the launch line'} within ${times.ready}ms`)
    sleepMs(times.poll)
  }
}

export const herdrHost = (env = process.env, { space = env.HERDR_WORKSPACE_ID } = {}) => ({
  name: 'herdr',
  startsAtCreation: false,   // a TUI pane's line is typed in by run(), after its record is written
  herdr,   // the transport the lane methods call, a property so a fast test can stub it
  /** A lane's tab (S1): `{ id: its root pane, tabId }`. The launch is not run here: the caller types it with runLine. */
  laneTab(space, label, cwd) {
    const tab = this.herdr(tabCreateArgs(space, label, cwd))
    const tabId = tab?.result?.tab?.tab_id ?? null, id = tab?.result?.root_pane?.pane_id ?? null
    if (!id) throw noLaneId(tabId)
    return { id, tabId }
  },
  runLine(id, line) { this.herdr(['pane', 'run', id, line]) },
  /** `{ exists: true, status, session }`, `{ exists: false }` on pane_not_found, or null: a failed call or a reply with no
   *  pane, which `note` hears of as ('failed', error) or ('empty'). `session` is agent_session's value as herdr gave it,
   *  null when absent or empty: a value that is not a string is passed on, as waitReady reads it, and a caller that needs
   *  an id tests that it is a string. */
  laneReading(id, timeout, note = () => {}) {
    let p
    try { p = this.herdr(['pane', 'get', id], timeout)?.result?.pane ?? null } catch (e) { if (isPaneNotFound(e)) return { exists: false }; note('failed', e); return null }
    if (!p) { note('empty'); return null }
    const session = p.agent_session?.value
    return { exists: true, status: p.agent_status, session: session === '' || session == null ? null : session }
  },
  waitLaneReady(id, opts) { return waitLaneReady(this, id, opts) },
  notify(title) { this.herdr(['notification', 'show', title, '--sound', 'request']) },
  /** The space a lane's tab goes in, or null; `noSpace` says why there is none. */
  laneSpace: () => space || null,
  noSpace: 'no HERDR_WORKSPACE_ID, so there is no herdr workspace to make the pane in',
  tag: {},   // what a marker records about its host: nothing, as every TUI marker always has
  self: () => ({ pane: env.HERDR_PANE_ID, tab: env.HERDR_TAB_ID, space }),
  noSelf: 'no HERDR_PANE_ID in the environment',
  layout(me) {
    // herdr-lint: creation, not destruction. An unreadable layout is null: the gate takes the tab path, the pane launcher refuses, and no marker drops.
    try { return herdr(['pane', 'layout', '--pane', me.pane]).result.layout.panes } catch { return null }
  },
  splitRight: (pane, cwd) => ({ paneId: herdr(splitPaneArgs(pane, 'right', cwd)).result.pane.pane_id, terminal: null }),
  splitDown: (pane, cwd) => ({ paneId: herdr(splitPaneArgs(pane, 'down', cwd)).result.pane.pane_id, terminal: null }),
  newTab(me, cwd, command, label) {
    const tab = herdr(tabCreateArgs(me.space, label, cwd))
    return { tabId: tab.result.tab.tab_id, paneId: tab.result.root_pane.pane_id, terminal: null }
  },
  paneInfo(paneId) {
    let pane
    try { pane = herdr(['pane', 'get', paneId]).result?.pane }
    catch (e) { if (isPaneNotFound(e)) return { exists: false }; throw e }
    // A reply carrying no pane, or no boolean focus, is a pane whose focus is unknown: `focused` is left as it came.
    return { exists: true, focused: pane?.focused }
  },
  /** The session's tabs, `[{ tab_id, focused, label }]`; throws on a failed list or a reply that is not a list. */
  tabs() {
    const tabs = herdr(['tab', 'list', '--workspace', space]).result?.tabs
    if (!Array.isArray(tabs)) throw new Error('tab list answered with no tabs list')
    return tabs
  },
  tabInfo(tabId) {
    try { herdr(['tab', 'get', tabId]); return { exists: true } }
    catch (e) { if (isTabNotFound(e)) return { exists: false }; throw e }
  },
  closePane(paneId) {
    try { herdr(['pane', 'close', paneId]); return 'closed' }
    catch (e) { if (isPaneNotFound(e)) return 'gone'; throw e }
  },
  closeTab(tabId) {
    try { herdr(['tab', 'close', tabId]); return 'closed' }
    catch (e) { if (isTabNotFound(e)) return 'gone'; throw e }
  },
  renamePane: (paneId, label) => { herdr(['pane', 'rename', paneId, label]) },
  renameTab: (tabId, label) => { herdr(['tab', 'rename', tabId, label]) },
  /** A finished gate's result on its own pane, called from inside that pane: the TUI renames it. */
  relabelOwn: (paneId, label) => { herdr(['pane', 'rename', paneId, label]) },
  run: (paneId, command) => { herdr(['pane', 'run', paneId, command]) },
  /** Whether a marker records a pane of this session's workspace, which a TUI pane id names before its colon. */
  mine(marker, me) { return sameHost(this, marker) && workspaceOf(marker.paneId) === workspaceOf(me.pane) },
  cannotType: () => null,
  /** Types text and never sends Enter. */
  typeText: (paneId, terminal, text) => { herdr(['pane', 'send-text', paneId, text]) },
  pressEnter: (paneId) => { herdr(['pane', 'send-keys', paneId, 'enter']) },
  recorderAlive(paneId) {
    const info = herdr(['pane', 'process-info', '--pane', paneId]).result.process_info
    return (info.foreground_processes || []).some((p) => p.name === 'script')
  },
})

export const hcHost = (env = process.env) => ({
  name: 'herdr-core',
  startsAtCreation: true,    // the command is the pane's program, running from the moment it is created
  // The transports the lane methods call, properties so a fast test can stub them.
  herdrApp,
  hcGet,
  hc: (args) => hostExec('hc', args),
  /** A lane's tab (S1): `{ id: its terminal, tabId }`, the launch running from creation and the shell hcArgv ends in after it. */
  laneTab(space, label, cwd, launch) {
    const args = ['do', 'tab.new', '--space', space, '--name', label, '--folder', cwd, '--argv', JSON.stringify(hcArgv(cwd, launch)), '--focus', 'false']
    const r = this.herdrApp(args)
    if (typeof r?.terminal !== 'string' || !r.terminal) throw noLaneId(typeof r?.tab === 'string' ? r.tab : null)
    return { id: r.terminal, tabId: typeof r.tab === 'string' && r.tab ? r.tab : null }
  },
  /** Measured: hc send types the text and presses Enter, waiting up to 60 s for a draft, and refuses on `blocked`. */
  runLine(id, line) { this.hc(['send', id, line]) },
  /** `{ exists: true, status, session }` from hc get, `{ exists: false }` on not_found, or null: a failed call, or a reply
   *  with no state or a status that is neither null nor one naming its state, which `note` hears of as ('failed', error)
   *  or ('empty'). hc get carries no session id, so `session` is terminalSession's, null while hc reports no agent
   *  (status null), as herdr reports no agent session for a plain shell. */
  laneReading(id, timeout, note = () => {}) {
    let t
    try { t = this.hcGet(id, timeout) } catch (e) { if (isHcNotFound(e)) return { exists: false }; note('failed', e); return null }
    const status = t?.state !== 'live' && t?.state !== 'finished' ? null : t.status === null ? 'unknown' : typeof t.status?.state === 'string' ? t.status.state : null
    if (status === null) { note('empty'); return null }
    return { exists: true, status, session: t.status === null ? null : terminalSession(id) }
  },
  waitLaneReady(id, opts) { return waitLaneReady(this, id, opts) },
  notify() {},   // no notification command is measured in herdr-core, so none is shown
  /** The space a lane's tab goes in: this terminal's, from herdr-app ls, or null, with no call when HC_TERMINAL_ID is unset. */
  laneSpace() { return (env.HC_TERMINAL_ID && this.self()?.space) || null },
  get noSpace() { return this.noSelf },
  tag: { host: 'herdr-core' },   // so another host's placement never judges this pane (gateAnswer)
  /** This terminal's pane, tab and space from herdr-app ls, or null when it cannot be read or is not there. */
  self() {
    let me
    // herdr-lint: no destruction follows. A null self skips the Codex /clear sweep, sends the gate to its detached path, and the pane launcher refuses on it.
    try { me = appPanes().find((x) => x.terminal && x.terminal === env.HC_TERMINAL_ID) } catch { return null }
    // All three named, or none: a self with no space or tab id cannot place a tab, and every caller acts on null.
    return me?.pane && me.tab && me.space ? { pane: me.pane, tab: me.tab, space: me.space } : null
  },
  noSelf: `herdr-app ls could not place this terminal (HC_TERMINAL_ID ${env.HC_TERMINAL_ID || 'unset'}) in a pane`,
  /** The session tab's panes in herdr-app ls order, with no rect: herdr-core reports no geometry. A partial listing is
   *  null, as an unreadable one is: a pane it leaves out or files under a tab with no id may be a live gate. The gate
   *  takes the tab path on it and the pane launcher refuses, so none drops a marker or counts the column short. */
  layout(me) {
    // herdr-lint: creation, not destruction. An unreadable or partial layout is null: the gate takes the tab path, the pane launcher refuses, and no marker drops.
    try {
      const rows = appPanes()
      return rows.panesPartial ? null : rows.filter((x) => !x.isTab && x.tab === me.tab).map((x) => ({ pane_id: x.pane }))
    } catch { return null }
  },
  splitRight: (pane, cwd, command) => appSplit(pane, 'right', cwd, command),
  splitDown: (pane, cwd, command) => appSplit(pane, 'down', cwd, command),
  newTab(me, cwd, command, label) {
    const r = herdrApp(['do', 'tab.new', '--space', me.space, '--name', label, '--folder', cwd, '--argv', JSON.stringify(hcArgv(cwd, command)), '--focus', 'false'])
    if (typeof r?.tab !== 'string' || !r.tab) throw new Error(`tab.new answered with no tab (${JSON.stringify(r)})`)
    // The reply names the terminal, not its pane. A pane this listing cannot find stays null: the gate closes
    // by the tab id, and the pane launcher, which needs the pane, reports the tab and records nothing.
    let paneId = null
    // herdr-lint: creation. A null pane id closes nothing and drops no marker in any caller.
    try { paneId = appPanes().find((x) => x.terminal === r.terminal)?.pane ?? null } catch { /* the tab id is enough */ }
    return { tabId: r.tab, paneId, terminal: r.terminal ?? null, recorder: hcArgv(cwd, command)[2] }
  },
  /** `terminal`, where a record names one, is asked about only when its pane is absent: `terminal.park` takes a pane out of
   *  the window and leaves its program running, so absence alone does not say the session is over. */
  paneInfo(paneId, terminal) {
    const rows = appPanes()
    if (!rows.some((x) => x.pane === paneId)) {
      const gone = absent(rows.panesPartial, `pane ${paneId}`)
      return terminal && terminalRuns(terminal) ? { exists: true, parked: true } : gone
    }
    const { pane } = appFocus()
    return { exists: true, focused: pane === null ? undefined : pane === paneId }
  },
  /** Every tab herdr-app lists, in every space, `[{ tab_id, focused, label }]`. Tab ids are global, so a tab absent
   *  from this list is absent everywhere. */
  tabs() {
    const rows = appPanes()
    if (rows.tabsPartial) throw new Error('herdr-app ls carried a space or tab with no id, so the tab list is not whole')
    const tabs = rows.filter((x) => x.isTab)
    const { tab } = appFocus()
    return tabs.map((x) => ({ tab_id: x.tab, focused: tab === null ? undefined : tab === x.tab, label: x.tabName }))
  },
  tabInfo(tabId) {
    const rows = appPanes()
    return rows.some((x) => x.isTab && x.tab === tabId) ? { exists: true } : absent(rows.tabsPartial, `tab ${tabId}`)
  },
  /** `terminal`, the one its marker recorded, is removed too: a pane the user already closed is in no listing. */
  closePane(paneId, terminal) {
    removeWhenFinished([...new Set([terminal, ...appPanes().filter((x) => x.pane === paneId).map((x) => x.terminal)])])
    try { return closedOk(herdrApp(['do', 'pane.close', '--pane', paneId]), 'pane.close') }
    catch (e) { if (isAppNotFound(e, 'pane')) return 'gone'; throw e }
  },
  closeTab(tabId, terminal) {
    removeWhenFinished([...new Set([terminal, ...appPanes().filter((x) => !x.isTab && x.tab === tabId).map((x) => x.terminal)])])
    try { return closedOk(herdrApp(['do', 'tab.close', '--id', tabId]), 'tab.close') }
    catch (e) { if (isAppNotFound(e, 'tab')) return 'gone'; throw e }
  },
  renamePane: () => {},   // measured: herdr-core has no pane rename; the pane printed its label as its first line
  renameTab: (tabId, label) => { herdrApp(['do', 'tab.rename', '--id', tabId, '--name', label]) },
  /** No rename, so the gate prints its result as its pane's last line, and the shell hcArgv ends in keeps it there. */
  relabelOwn: (paneId, label) => { process.stdout.write(`${label}\n`) },
  run: () => {},          // the command was passed at creation
  /** Pane ids are global here, so every herdr-core marker is this session's to look up. */
  mine(marker) { return sameHost(this, marker) },
  /** Why nothing could be typed into a pane here, or null. macOS ships a python3 that only offers to install one, so it is run. */
  cannotType() {
    try { hostExec('python3', ['-I', '-c', 'import fcntl, pty, termios']); return null }
    catch { return 'python3 could not be run, and typing or pressing Enter in a herdr-core pane needs it (install python3 and put it on PATH)' }
  },
  /** Types text and never sends Enter. */
  typeText(paneId, terminal, text, seen) {
    const bytes = Buffer.byteLength(text)
    if (bytes > TYPE_BYTES) throw nothingTyped(`the text is ${bytes} bytes and herdr-core takes at most ${TYPE_BYTES} bytes in one \`type\`; send it in shorter pieces: type one, \`read\`, then type the next`)
    this.attachWrite(terminal, text, seen)
  },
  /** Sends one CR and nothing else. */
  pressEnter(paneId, terminal, seen) { this.attachWrite(terminal, '\r', seen) },
  /** One write through an attach. `seen` is the transcript and the size its reader settled on: at any other size when the
   *  attach is ready, nothing is sent. */
  attachWrite(terminal, text, seen) {
    const why = this.cannotType()
    if (why) throw nothingTyped(why)
    let size
    // herdr-lint: nothing is destroyed. An unreadable size refuses the write, with nothing typed.
    try { size = hcGet(terminal) } catch (e) { throw nothingTyped(`the terminal's size could not be read (${e.message})`) }
    if (![size?.cols, size?.rows].every((n) => Number.isInteger(n) && n > 0)) throw nothingTyped(`hc get answered ${terminal} with no size (${size?.cols}x${size?.rows}), and an attach at any other size would resize it`)
    try { hostExec('python3', ['-I', ATTACH, terminal, String(size.cols), String(size.rows), seen.tee, String(seen.size)], text) }
    catch (e) { if (e.status === 3) throw nothingTyped(`attaching to ${terminal} sent nothing (${String(e.stderr).trim()})`); throw e }
  },
  /** hc names the terminal's foreground program: the launched line while the recorder runs, the shell it ends in after. */
  recorderAlive(paneId, terminal, recorderLine) {
    let t
    try { t = hcGet(terminal) } catch (e) { if (isHcNotFound(e)) return false; throw e }
    if (t?.state === 'finished') return false
    if (!Array.isArray(t?.foreground?.argv)) throw new Error(`hc get answered ${terminal} with no foreground program`)
    return JSON.stringify(t.foreground.argv) === JSON.stringify(['sh', '-c', recorderLine])
  },
})

/** A split on herdr-core. pane.split has no focus argument and takes focus inside its space (measured), so when the new
 *  pane took the window's focus, focus goes back to the pane that held it: a seat must never steal the user's cursor,
 *  and a focused seat is never closed. When the session's space is not the one shown, the split moves that space's
 *  remembered focus, which `status` (window-level) cannot see, so nothing is restored: a pane.focus there would switch
 *  the space the user is looking at. */
function appSplit(pane, direction, cwd, command) {
  let before = null
  // herdr-lint: display only. An unreadable focus skips the focus restore and decides nothing else.
  try { before = appFocus().pane } catch { /* no restore */ }
  const r = herdrApp(['do', 'pane.split', '--pane', pane, '--direction', direction, '--argv', JSON.stringify(hcArgv(cwd, command))])
  if (typeof r?.pane !== 'string' || !r.pane) throw new Error(`pane.split answered with no pane (${JSON.stringify(r)})`)
  if (before && before !== r.pane) {
    // herdr-lint: display only. A failed restore leaves focus where the split put it.
    try { if (appFocus().pane === r.pane) herdrApp(['do', 'pane.focus', '--pane', before]) } catch { /* focus stays */ }
  }
  return { paneId: r.pane, terminal: r.terminal ?? null, recorder: hcArgv(cwd, command)[2] }
}

/** The host this environment's session runs in. Anything but herdr-core is the herdr TUI, as it always was. */
export const hostFor = (env = process.env, opts = {}) => (termHost(env) === 'herdr-core' ? hcHost(env) : herdrHost(env, opts))
/** The host a name from hostFor's `.name` gives, or null for any other name. */
export const hostNamed = (name, env = process.env) => (name === 'herdr-core' ? hcHost(env) : name === 'herdr' ? herdrHost(env) : null)

/** Who makes a lane (S2): `{ id, space }`, the id a lane.log create line names as the caller's pane and the space its
 *  lane tabs go in, or `{ refusal }`. Its caller refuses a contained session before it runs. */
export function laneCaller(env = process.env, host = hostFor(env)) {
  if (host.name === 'herdr') {
    const id = herdrPane(env), space = env.HERDR_WORKSPACE_ID
    return id && space ? { id, space } : { refusal: 'no herdr pane (HERDR_PANE_ID in a herdr TUI session) or no HERDR_WORKSPACE_ID' }
  }
  const space = host.laneSpace()
  return space ? { id: env.HC_TERMINAL_ID, space } : { refusal: host.noSpace }
}

/**
 * A moved gate's server-wide answer for dropGoneGates: 'found', 'not_found' or 'failed'. A gate another host placed
 * is never judged here ('failed' keeps it): a TUI pane id asked of herdr-core answers not-found and would drop a gate
 * still running in the TUI.
 */
export function gateAnswer(host, g) {
  if (!sameHost(host, g)) return 'failed'
  // herdr-lint: a lookup that throws is 'failed', which movedGateVerdict keeps.
  try { return (g.tabId ? host.tabInfo(g.tabId) : host.paneInfo(g.paneId)).exists ? 'found' : 'not_found' } catch { return 'failed' }
}

/** The hand-off file a seat's renderer read before cut-list C2, beside its marker and bound to the seat by its agent id.
 *  No seat writes one now; the gate launcher still removes one with a stale seat marker it drops (dropHandoff). */
export const handoffPath = (marker, agentId) => `${marker}.${paneToken(agentId)}.handoff`
/** Remove a seat's hand-off file with its marker. Bound to the agent id, so a leftover one is never read, but it is
 *  still not left lying in the seats directory. A gate's marker names no agent and has none. */
export const dropHandoff = (marker, agentId) => {
  if (!agentId) return
  for (const f of [handoffPath(marker, agentId), `${handoffPath(marker, agentId)}.partial`]) try { fs.rmSync(f, { force: true }) } catch { /* best effort */ }
}

