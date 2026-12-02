// Tamper test for dctr-pane.mjs. Three clauses, as this repo requires of every check:
//   1. break the thing and confirm the check trips
//   2. run it against a known-good artifact and confirm it stays quiet
//   3. prove the broken fixture really carries the defect, WITHOUT calling the check
// The third clause is the one the first two cannot do. A refusal that fired for the wrong reason —
// a missing binary, a typo in a path — prints exactly what a correct refusal prints.
//
// Needs node and bash, and python3 for the both-hosts table. A tripwire `herdr` is put on PATH so "refused without touching the
// device" is proved by counting invocations rather than assumed from an exit code.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a clause means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { seatPlacement, SIDE_CAP, isSideSeat } from './dctr-lib.mjs'
import { acquireLock, breakIfOrphaned, breakStaleLock, herdr, HERDR_TIMEOUT_MS, holderAlive, interactivePanes, isPaneNotFound, liveSeatsPartial, lockHolder, ownPidNs, panesDir, PIDLESS_STALE_FACTOR, PLACEMENT_STALE_MS, publishNs, publishPid, releaseLock, reserveMarker, seatsDir, sideOccupants, statFields, writeMarker } from './dctr-state.mjs'

// The break re-checks the moved lock's age and puts a fresh one back, so a lock the window check
// should have left alone survives even when that check is gone: "not broken" cannot pin the window.
// What can is that the lock was never moved at all. fs is the one module object this suite and
// dctr-state share, so counting its renames of the lock sees the call under test.
function judgeCountingMoves(lock, stale) {
  const realRename = fs.renameSync
  let moves = 0
  fs.renameSync = (from, ...rest) => { if (from === lock) moves++; return realRename(from, ...rest) }
  try { return { broken: breakIfOrphaned(lock, stale), moves } } finally { fs.renameSync = realRename }
}
const unmovedAt = (lock, stale) => { const j = judgeCountingMoves(lock, stale); return j.broken === false && j.moves === 0 && fs.existsSync(lock) }
import { recorderLine, defaultTeeDir, markerDir, openDecision } from './dctr-pane.mjs'

// fileURLToPath, not `.pathname`, which percent-encodes: under a path containing a space the
// launcher's own isMain comparison failed and every subcommand became a silent exit-0 no-op.
const HERE = path.dirname(fileURLToPath(import.meta.url))
const LAUNCHER = path.join(HERE, 'dctr-pane.mjs')
let failures = 0
const check = (name, cond, detail = '') => {
  if (cond) console.log(`  ok   ${name}`)
  else { failures++; console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`) }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-pane-selftest-'))
const bin = path.join(tmp, 'bin')
const calls = path.join(tmp, 'herdr-calls')
fs.mkdirSync(bin)
// The tripwire records every invocation. It ANSWERS `pane process-info` with a live `script`
// recorder and succeeds on a send, because a tripwire that fails everything makes clause 2's "good
// write" die in the recorder guard and never reach `send-text` — the assertion then passes on a
// refusal, which is a check measuring nothing. `pane get` still fails, because the round-5 case
// below needs a lookup that cannot answer.
fs.writeFileSync(path.join(bin, 'herdr'), `#!/usr/bin/env bash
echo "$@" >> ${JSON.stringify(calls)}
case "$1 $2" in
  "pane process-info")
    [ -n "$DCTR_TEST_INJECT" ] && printf '%s' '---(more)---' >> "$DCTR_TEST_INJECT"
    echo '{"result":{"process_info":{"foreground_processes":[{"name":"script"}]}}}'; exit 0 ;;
  # TWO ways a lookup can fail, and they are not the same answer. Without DCTR_TEST_PANE_GONE this
  # is a transport failure: exit 1, no output, "I could not look". With it, this is herdr's real
  # reply for a pane that does not exist — exit 1 WITH a code — which is an answer meaning the
  # session is over. Reading the second as the first is what made a closed pane's transcript
  # impossible to reopen, so both fixtures ship and each has its own clause.
  "pane get")
    if [ -n "$DCTR_TEST_PANE_GONE" ]; then
      # STDERR, which is where the real herdr puts it. It landed on stdout while isPaneNotFound read
      # both, so the fixture agreed with the tool by accident: any narrowing to one stream would have
      # kept the suite green and broken against the real thing.
      echo '{"error":{"code":"pane_not_found","message":"pane not found"},"id":"cli:pane:get"}' >&2
    fi
    exit 1 ;;
  "pane layout") echo '{"result":{"layout":{"panes":[{"pane_id":"w1:p1"},{"pane_id":"w1:i0"},{"pane_id":"w1:i1"},{"pane_id":"w1:i2"},{"pane_id":"w1:i3"},{"pane_id":"w1:i4"},{"pane_id":"w1:i5"}]}}}'; exit 0 ;;
  "pane split") echo '{"result":{"pane":{"pane_id":"w1:pNEW"}}}'; exit 0 ;;
  # Workspace-PREFIXED, as herdr really answers: tabCreateArgs passes --workspace, and both tab list
  # and pane get show ids carrying it. The unprefixed w9:root was excluded by the launcher's own
  # workspace filter, so the tab-marker sweep it was meant to reach never ran once.
  "tab create") echo '{"result":{"tab":{"tab_id":"w1:t7"},"root_pane":{"pane_id":"w1:p7"}}}'; exit 0 ;;
  *) echo '{"result":{}}'; exit 0 ;;
esac
`)
fs.chmodSync(path.join(bin, 'herdr'), 0o755)
const herdrCalls = () => { try { return fs.readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean).length } catch { return 0 } }
const herdrSaw = (re) => { try { return re.test(fs.readFileSync(calls, 'utf8')) } catch { return false } }

const tee = path.join(tmp, 'session.log')
const statePath = `${tee}.state.json`
const writeTee = (s) => fs.writeFileSync(tee, s)
const writeState = (o) => fs.writeFileSync(statePath, JSON.stringify(o))
const goodState = (over = {}) => ({
  paneId: 'w1:p2', tee, label: 'test', owner: 'agent',
  cursor: fs.statSync(tee).size,
  profile: 'x'.repeat(120),
  ...over,
})

/** Run the launcher with the tripwire herdr on PATH. Returns {code, err}. */
function run(args, env = {}) {
  // CLAUDE_CODE_SESSION_ID is supplied HERE rather than inherited. Every interactive shell on a dev
  // host exports it and CI does not, so a suite that inherits it passes locally and fails on CI
  // against a correct artifact. A key set to undefined in `env` is deleted, which is how the
  // no-session-id clause reaches the refusal.
  const childEnv = {
    ...process.env, PATH: `${bin}:${process.env.PATH}`,
    HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w1', HERDR_PANE_ID: 'w1:p1',
    CLAUDE_CODE_SESSION_ID: 'selftest-session', ...env,
  }
  for (const k of Object.keys(childEnv)) if (childEnv[k] === undefined) delete childEnv[k]
  try {
    // Bounded for the same reason the teardown suite is: a launcher that blocks must fail this
    // suite rather than hang it, and everything downstream of it.
    const out = execFileSync('node', [LAUNCHER, ...args], { timeout: 30000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: childEnv })
    return { code: 0, err: '', out: String(out || '') }
  } catch (e) { return { code: e.status ?? 1, err: String(e.stderr || ''), out: String(e.stdout || '') } }
}

console.log('clause 1 — break it, and the check must trip (and must not reach the device)')
{
  writeTee('banner\n')

  writeState(goodState({ profile: undefined }))
  let before = herdrCalls(); let r = run(['type', tee, 'uptime'])
  check('no profile refuses', r.code === 1 && /no platform profile/.test(r.err), r.err.trim())
  check('no profile calls herdr zero times', herdrCalls() === before)

  writeState(goodState({ cursor: '0' }))
  before = herdrCalls(); r = run(['type', tee, 'uptime'])
  check('non-numeric cursor refuses', r.code === 1 && /not a byte offset/.test(r.err), r.err.trim())
  check('non-numeric cursor calls herdr zero times', herdrCalls() === before)

  writeState(goodState({ cursor: 999999 }))
  before = herdrCalls(); r = run(['type', tee, 'uptime'])
  check('cursor past EOF refuses', r.code === 1 && /past the end/.test(r.err), r.err.trim())
  check('cursor past EOF calls herdr zero times', herdrCalls() === before)

  writeState(goodState({ cursor: 0 }))
  before = herdrCalls(); r = run(['type', tee, 'uptime'])
  check('unread output refuses', r.code === 1 && /unread output/.test(r.err), r.err.trim())
  check('unread output calls herdr zero times', herdrCalls() === before)

  writeState(goodState())
  before = herdrCalls(); r = run(['type', tee, 'show version\rdelete all'])
  check('carriage return refuses', r.code === 1 && /control characters/.test(r.err), r.err.trim())
  check('carriage return calls herdr zero times', herdrCalls() === before)

  writeState(goodState({ owner: 'user' }))
  before = herdrCalls(); r = run(['type', tee, 'uptime'])
  check("user's pane refuses", r.code === 1 && /the pane is the user's/.test(r.err), r.err.trim())
  check("user's pane calls herdr zero times", herdrCalls() === before)

  writeState(goodState())
  before = herdrCalls(); r = run(['type', tee, 'uptime'], { DCTR_VIEW_REQUEST_DIR: tmp })
  check('contained session refuses', r.code === 1 && /contained session/.test(r.err), r.err.trim())
  check('contained session calls herdr zero times', herdrCalls() === before)

  // The lock must be released on a refusal. process.exit skips `finally`; if die() ever goes back
  // to exiting, the second refusal below fails on a leaked lock instead of its own reason.
  writeState(goodState({ owner: 'user' }))
  r = run(['type', tee, 'uptime'])
  check('a refusal releases the tee lock', !fs.existsSync(`${tee}.lock`))
  const again = run(['type', tee, 'uptime'])
  check('a second refusal reports its own reason', /the pane is the user's/.test(again.err), again.err.trim())

  writeState(goodState({ profile: 'linux' }))
  r = run(['profile', tee, 'linux'])
  check('a one-word profile is refused', r.code === 1 && /is not one/.test(r.err), r.err.trim())
}

console.log('clause 2 — known good must stay quiet (and must reach the device)')
{
  writeTee('banner\n')
  writeState(goodState())
  const before = herdrCalls()
  fs.writeFileSync(calls, '')
  const r = run(['type', tee, 'uptime'])
  check('a valid session is not refused by a guard', !/(no platform profile|unread output|control characters|the pane is the user's|contained session|byte offset|past the end|recorder has exited|cannot read the pane)/.test(r.err), r.err.trim())
  check('a valid session does reach herdr', herdrCalls() > 0 || herdrCalls() > before)
  // The one that matters: the write reached the device. Asserting only "not refused" let this
  // clause pass while `type` died inside the recorder guard with a message the regex did not name,
  // so the suite never once proved a good write gets sent.
  check('a valid write actually reaches send-text', herdrSaw(/pane send-text/), 'no send-text recorded')

  const good = run(['profile', tee, 'Proxmox VE on Debian. Pager: systemctl and journalctl use less; suppress with --no-pager. Cancel: Ctrl-C, user presses it. Destructive: qm destroy, rm -rf.'])
  check('a substantive profile is accepted', good.code === 0, good.err.trim())
}

console.log('the three subcommands nothing drove — enter, own and read')
{
  // Each of these is a stated invariant of this launcher, and every one could be reverted with all
  // five suites green. `type` was driven; `enter` — the call that actually EXECUTES on a device —
  // `own` and `read` were driven by nothing at all.

  // THE TWO-STEP WRITE, which is a settled ruling and not a style. `type` sends text and stops so the
  // agent can judge the echo before anything runs. An implicit Enter here would execute an unjudged
  // line on a live router while this launcher's own stdout still printed `ENTER NOT SENT`. That exact
  // mutation passed every hook suite AND the mutation gate before this clause existed.
  writeTee('banner\n'); writeState(goodState()); fs.writeFileSync(calls, '')
  const t = run(['type', tee, 'uptime'])
  check('type reaches send-text', herdrSaw(/pane send-text/), t.err.trim())
  check('type does NOT press Enter', !herdrSaw(/send-keys/), fs.readFileSync(calls, 'utf8').trim())

  // `enter` presses the key, and presses the key herdr actually accepts — confirmed by asking the
  // tool, which answers `pane send-keys <PANE_ID> <KEY>...` and takes `enter`.
  writeTee('banner\n'); writeState(goodState()); fs.writeFileSync(calls, '')
  const e = run(['enter', tee])
  check('enter presses Enter, by that key name', herdrSaw(/pane send-keys w1:p2 enter/),
    fs.readFileSync(calls, 'utf8').trim() || e.err.trim())

  // Q3 and the containment ruling, proved for the subcommand that executes on a device rather than
  // only for the one that types. A contained agent must reach nothing on the host.
  writeTee('banner\n'); writeState(goodState()); fs.writeFileSync(calls, '')
  const contained = run(['enter', tee], { DCTR_VIEW_REQUEST_DIR: tmp })
  check('enter refuses in a contained session', contained.code !== 0, contained.err.trim())
  check('and a contained enter reaches herdr zero times', !herdrSaw(/send-keys/),
    fs.readFileSync(calls, 'utf8').trim())

  // `own` must NOT advance the cursor. Everything the user did while holding the pane stays unread,
  // so the first `type` after a handover refuses until it has been read. The launcher header states
  // this and SKILL.md's Ownership section repeats it; it is the only mechanism that shows the agent
  // what the user actually did.
  writeTee('banner\n'); writeState(goodState({ owner: 'user' }))
  fs.appendFileSync(tee, 'the user typed this while holding the pane\n')
  const cursorBefore = JSON.parse(fs.readFileSync(statePath, 'utf8')).cursor
  const o = run(['own', tee, 'agent'])
  const afterOwn = JSON.parse(fs.readFileSync(statePath, 'utf8'))
  check('own takes ownership', afterOwn.owner === 'agent', o.err.trim())
  check('own does NOT advance the cursor', afterOwn.cursor === cursorBefore, `${cursorBefore} -> ${afterOwn.cursor}`)
  const blocked = run(['type', tee, 'uptime'])
  check('so the first type after a handover refuses on the unread bytes', blocked.code !== 0, blocked.err.trim())

  // `read` advances the cursor to the SAME end it showed.
  const end = fs.statSync(tee).size
  const rd = run(['read', tee])
  const afterRead = JSON.parse(fs.readFileSync(statePath, 'utf8'))
  check('read advances the cursor to the end it showed', afterRead.cursor === end, `${afterRead.cursor} vs ${end}`)
  check('and shows the bytes the user left', /the user typed this/.test(rd.out), rd.out.trim())
}

console.log('the unread window — output arriving DURING the recorder lookup must stop the write')
{
  // The guard reads the file end, then spawns herdr to check the recorder, which takes real time.
  // An earlier repair made bytes arriving in that window appear in the readback afterwards and left
  // the write itself unblocked: the pager case, sent over output nobody had judged. The tripwire
  // appends to the tee while answering the lookup, which is exactly that window.
  writeTee('banner\n')
  writeState(goodState())
  fs.writeFileSync(calls, '')
  const r = run(['type', tee, 'uptime'], { DCTR_TEST_INJECT: tee })
  check('bytes arriving during the lookup refuse the write', r.code === 1 && /arrived while checking the session/.test(r.err), r.err.trim())
  check('and nothing was sent', !herdrSaw(/pane send-text/))
  // Clause 3: prove the fixture really injects, without the guard. Run the same lookup by hand.
  const sizeBefore = fs.statSync(tee).size
  execFileSync(path.join(bin, 'herdr'), ['pane', 'process-info', '--pane', 'w1:p2'], { env: { ...process.env, DCTR_TEST_INJECT: tee }, stdio: 'ignore' })
  check('the fixture really grows the tee during the lookup', fs.statSync(tee).size > sizeBefore, `${sizeBefore} -> ${fs.statSync(tee).size}`)
}

console.log('clause 3 — the fixtures really carry their defects, proved without the checker')
{
  writeState(goodState({ cursor: '0' }))
  const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'))
  check('the bad-cursor fixture really holds a string', typeof raw.cursor === 'string')

  writeTee('banner\nmore output\n')
  writeState(goodState({ cursor: 0 }))
  const st = JSON.parse(fs.readFileSync(statePath, 'utf8'))
  check('the unread fixture really has bytes past the cursor', fs.statSync(tee).size > st.cursor)

  check('the CR fixture really contains a carriage return', 'show version\rdelete all'.includes('\r'))
  check('the one-word profile fixture really is short', 'linux'.length < 80)
}

console.log('platform branch — both script(1) invocations, so the macOS shape is checked without a Mac')
{
  const lin = recorderLine('/t/x.log', 'ssh h', 'linux')
  const mac = recorderLine('/t/x.log', 'ssh h', 'darwin')
  // util-linux takes the command via -c with the file LAST; Apple's script has no -c at all and
  // takes the file FIRST with the command positional (shell_cmds script.1). A branch that swapped
  // only the flags would build a broken command line on macOS, which is the mistake this catches.
  check('linux: -c with the file last', /^script -q -f -c '.*' '\/t\/x\.log'$/.test(lin), lin)
  // `bash -c` legitimately carries a -c; what must not is script's OWN argument list, which ends at
  // the file. Asserting on the whole string failed here for that reason, which is the check firing
  // on a correct artifact — the thing clause 2 exists to catch.
  // The whole shape, not a prefix. `script -q -F '/t/x.log' ` with nothing after it satisfied both
  // halves of the old predicate — bash and the connection command could vanish entirely and this
  // clause stayed green, on the one line no run on this host can otherwise reach.
  check('darwin: file first, script itself takes no -c, and the command is actually carried',
    /^script -q -F '\/t\/x\.log' bash -c '.+'$/.test(mac) &&
    !mac.slice(0, mac.indexOf("'/t/x.log'")).includes('-c') &&
    mac.endsWith("'ssh h'"), mac)
  check('and the degenerate command-less form is REJECTED by that predicate, proved without recorderLine',
    !/^script -q -F '\/t\/x\.log' bash -c '.+'$/.test("script -q -F '/t/x.log' "),
    'the old predicate accepted exactly this string')
  check('neither branch enables input logging', !/ -k| -I| -B/.test(lin + mac), lin + ' | ' + mac)
}

console.log('cap counting — an interactive pane occupies a column slot')
{
  const seats = Array.from({ length: SIDE_CAP - 1 }, (_, i) => ({ agent: `dctr-x-${i}`, paneId: `w1:s${i}` }))
  const pane = { paneId: 'w1:pX', tee, label: 'router' }
  check('an interactive pane satisfies isSideSeat', isSideSeat(pane))
  check(`${SIDE_CAP - 1} side markers alone still place as a pane`, seatPlacement(seats, 'w1:p1') === 'pane')
  check('the same side markers plus one interactive pane spill to a tab', seatPlacement(seats.concat(pane), 'w1:p1') === 'tab')
  check('interactivePanes returns an array', Array.isArray(interactivePanes()))
}

console.log('round-5 repairs — each was a live defect, so each gets a clause')
{
  // F4: a `pane get` that THROWS means "I could not look", never "the pane is gone". The tripwire
  // herdr exits non-zero on every call, so this reproduces exactly that failure. Before the repair
  // the launcher swallowed it, concluded the pane was gone, and truncated a live transcript.
  writeTee('a live session transcript that must survive\n')
  const beforeBytes = fs.statSync(tee).size
  fs.writeFileSync(statePath, JSON.stringify({ paneId: 'w1:pPRIOR', tee, label: 'prior', owner: 'user', cursor: 0 }))
  const r = run(['open', 'prior', tee, 'ssh host'])
  check('a failed pane lookup refuses instead of truncating', r.code === 1 && /could not be looked up/.test(r.err), r.err.trim())
  // Clause 3 for this case: prove the transcript is intact WITHOUT trusting the refusal message.
  check('the transcript still holds its bytes', fs.statSync(tee).size === beforeBytes, `${fs.statSync(tee).size} vs ${beforeBytes}`)

  // F2: `open` never applied the shared cap, so a seventh pane split however full the column was.
  // Past the cap it now overflows to a tab rather than refusing (Scott's ruling), which is the same
  // branch this predicate selects for a seat.
  const full = Array.from({ length: SIDE_CAP }, (_, i) => ({ paneId: `w1:i${i}` }))
  check(`${SIDE_CAP} interactive panes send the next session to a tab`, seatPlacement(full, 'w1:p1') === 'tab')
  check(`${SIDE_CAP - 1} interactive panes still take a pane`, seatPlacement(full.slice(1), 'w1:p1') === 'pane')
  // A tab session must not then count against the column it is not in: isSideSeat is what decides,
  // and a marker carrying a tabId is not a side seat however its pane id looks.
  check('a tab session does not occupy a column slot', !isSideSeat({ paneId: 'w9:root', tabId: 'tab1', tee: '/t/x.log' }))

  // The steal decision itself, exercised through the function production actually calls. These used
  // to run against an earlier holderAlive, which by then had no production caller at all: the clauses passed
  // while the real guard in breakIfOrphaned had none. Each case below goes red if its repair is
  // reverted, which is the property the previous version of this block did not have.
  const STALE = 1000
  const lk = path.join(tmp, 'lock-probe.lock')
  const age = () => { const t = new Date(Date.now() - STALE * 10) ; fs.utimesSync(lk, t, t) }
  const fresh = (pid) => {
    fs.rmSync(lk, { recursive: true, force: true }); fs.mkdirSync(lk)
    if (pid !== null) fs.writeFileSync(path.join(lk, 'pid'), pid)
  }

  // A pid-less lock, NOT aged: only the age guard can save it. With a live pid this clause passed
  // whether the age guard existed or not, so deleting that guard left the whole suite green.
  fresh(null)
  check('a lock inside its window is not examined at all', unmovedAt(lk, STALE))

  fresh(String(process.pid)); age()
  check('an aged lock whose holder is running survives', breakIfOrphaned(lk, STALE) === false && fs.existsSync(lk))

  fresh('2147483646'); age()
  check('an aged lock whose holder is gone is broken', breakIfOrphaned(lk, STALE) === true && !fs.existsSync(lk))
  // Clause 3 for unmovedAt(): the counter sees a move the lock code makes. A break that goes through counts one.
  fresh('2147483646'); age()
  { const j = judgeCountingMoves(lk, STALE); check('the move counter sees a lock the code does move', j.broken === true && j.moves > 0 && !fs.existsSync(lk), JSON.stringify(j)) }

  fresh(null); age()
  check('an aged lock with no pid at all is an orphan and is broken', breakIfOrphaned(lk, STALE) === true && !fs.existsSync(lk))

  // A pid-less lock aged past the ORDINARY window is not yet an orphan. The previous revision of
  // this file published no pid at all, so a live holder in a consuming session that has not
  // restarted looks exactly like a crashed one — and it was being condemned at 10s against a 30s
  // herdr timeout, a third of the time a legitimate section can take. Both halves are asserted: the
  // pid-less lock survives, AND a dead pid'd holder at the SAME age is still broken. Without the
  // second half this clause would also pass if the window had simply been made long for everyone.
  const mid = new Date(Date.now() - STALE * 3)
  fresh(null); fs.utimesSync(lk, mid, mid)
  check('a pid-less lock is given the longer window', unmovedAt(lk, STALE))
  fresh('2147483646'); fs.utimesSync(lk, mid, mid)
  check('while a dead pid at the same age is still broken', breakIfOrphaned(lk, STALE) === true && !fs.existsSync(lk))

  // The distinction the whole three-valued lock-file read exists for. Revert it — make an unreadable pid
  // read as dead — and this clause goes red while every other one stays green.
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    console.log('  skip unreadable-pid clause: running as root, which ignores file modes')
  } else {
    fresh('2147483646'); fs.chmodSync(path.join(lk, 'pid'), 0o000); age()
    check('an aged lock whose pid cannot be READ survives, because that is an observation that failed',
      breakIfOrphaned(lk, STALE) === false && fs.existsSync(lk))
    // Clause 3: prove the fixture really is unreadable, without breakIfOrphaned.
    let unreadable = false
    try { fs.readFileSync(path.join(lk, 'pid'), 'utf8') } catch { unreadable = true }
    check('the unreadable-pid fixture really cannot be read', unreadable)
    fs.chmodSync(path.join(lk, 'pid'), 0o600)
  }
  fs.rmSync(lk, { recursive: true, force: true })

  // Publication is exclusive. Revert `wx` to a plain write and this goes red: it is the property
  // that stops a stalled acquirer from publishing into a replacement holder's directory.
  const pub = path.join(tmp, 'publish.lock')
  fs.rmSync(pub, { recursive: true, force: true }); fs.mkdirSync(pub)
  publishPid(pub, '123')
  let second = false
  try { publishPid(pub, '456') } catch { second = true }
  check('publishing into a directory that already carries a pid fails', second)
  check('and the first pid is untouched', fs.readFileSync(path.join(pub, 'pid'), 'utf8') === '123')
  fs.rmSync(pub, { recursive: true, force: true })

  // The steal is a rename, not a check followed by a delete. Exactly one waiter can win it, so a
  // second waiter cannot delete the lock a first has already replaced and is holding.
  const race = path.join(tmp, 'race.lock')
  fs.mkdirSync(race)
  check('the first breaker wins the rename', breakStaleLock(race))
  check('a second breaker finds nothing to take', !breakStaleLock(race))
  check('the broken lock is really gone', !fs.existsSync(race))
  check('no .dead leftovers remain', !fs.readdirSync(tmp).some((f) => f.includes('.dead.')))
}

console.log('round-7 repairs — the previous round\'s fixes each carried a defect of their own')
{
  // F1: a transcript's `<tee>.state.json` sitting in the marker directory was read as a second
  // pane, so every pane counted twice and the cap tripped at three. Proved on the reader itself.
  // Asserted BEFORE TMPDIR is moved below: the launcher binds its marker directory at import and
  // the hooks compute theirs per call, and they used to be two different expressions for one path.
  check('the launcher and the shared reader resolve the same marker directory', markerDir() === panesDir(), `${markerDir()} vs ${panesDir()}`)
  check('the default tee is not in the marker directory', !defaultTeeDir().startsWith(markerDir()), `${defaultTeeDir()} vs ${markerDir()}`)

  // Run the PRODUCTION reader, not a copy of its filter. The previous version of this case applied
  // its own `endsWith` to fixtures and called neither reader, so deleting the filter from shipping
  // code left it green — a check that measures nothing prints what a passing check prints.
  const oldTmp = process.env.TMPDIR
  process.env.TMPDIR = tmp
  const md = panesDir()
  fs.mkdirSync(md, { recursive: true })
  fs.writeFileSync(path.join(md, 'w1_p1.json'), JSON.stringify({ paneId: 'w1:p1', pid: 1 }))
  fs.writeFileSync(path.join(md, 'router.log.state.json'), JSON.stringify({ paneId: 'w1:p1', owner: 'user', cursor: 0 }))
  const read = interactivePanes()
  check('the production reader counts one pane, not two', read.length === 1, JSON.stringify(read))
  // Clause 3: prove the fixture really carries the defect, without the reader under test.
  const unfiltered = fs.readdirSync(md).filter((f) => f.endsWith('.json'))
  check('and the unfiltered read really does double-count it', unfiltered.length === 2, unfiltered.join(','))
  // An unreadable marker directory must not read as an empty column.
  fs.rmSync(md, { recursive: true, force: true })
  check('a missing marker directory is zero panes, not an error', interactivePanes().length === 0)
  fs.writeFileSync(md, 'not a directory')
  let threw = false
  try { interactivePanes() } catch { threw = true }
  check('a marker directory that cannot be read throws rather than reporting zero', threw)
  fs.rmSync(md, { force: true })
  if (oldTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = oldTmp
}

console.log('pid namespaces — a holder is judged only from the namespace that issued its pid')
{
  // Codex runs a model's commands in a sandbox with its own pid namespace, where the launcher's pid
  // is 2. Seen from the host, pid 2 is kthreadd and always alive, so a lock a killed sandboxed
  // launcher left behind was never broken; and two sandboxes can each hand out pid 2, so a pid alone
  // cannot say whose lock it is. The foreign namespace in THIS block is written, not entered, so it
  // runs on any host; the next block enters real ones with `bwrap --unshare-pid` where that runs.
  const STALE = 1000
  const PIDLESS = STALE * PIDLESS_STALE_FACTOR
  const MID = STALE * 3        // past the ordinary window, inside the pid-less one
  const OLD = PIDLESS * 2      // past both
  const OWN = ownPidNs()
  const FOREIGN = 'pid:[1]'
  const LIVE = String(process.pid)
  const DEAD = '2147483646'
  const lk = path.join(tmp, 'ns-probe.lock')
  const make = (pid, ns, ageMs) => {
    fs.rmSync(lk, { recursive: true, force: true }); fs.mkdirSync(lk)
    if (ns !== null) fs.writeFileSync(path.join(lk, 'ns'), ns)
    if (pid !== null) fs.writeFileSync(path.join(lk, 'pid'), pid)
    const t = new Date(Date.now() - ageMs); fs.utimesSync(lk, t, t)
  }

  // Clause 3 first, without calling any lock code: the pid the foreign fixture writes answers a
  // signal on this host, the namespace it names is not this process's own, and this process's own
  // is what the kernel reports (or absent where there is no /proc to report it).
  let liveHere = false; try { process.kill(Number(LIVE), 0); liveHere = true } catch { /* not running */ }
  check('the foreign-namespace fixture writes a pid that is alive on this host', liveHere)
  // The identity is the kernel's link AND the start time of the namespace's own pid 1 (field 22 of
  // /proc/1/stat, read after the last `)`), because the kernel reuses a freed namespace's inode
  // number. Read here without the lock code. Where /proc is not this namespace's own (its `self` is
  // not this pid) or pid 1 cannot be read, the identity is one no other process can match.
  let procNs = null, initStart = null, procIsOurs = false
  try { procNs = fs.readlinkSync('/proc/self/ns/pid') } catch { /* no /proc */ }
  try { procIsOurs = fs.readlinkSync('/proc/self') === String(process.pid) } catch { /* not ours */ }
  try { const s = fs.readFileSync('/proc/1/stat', 'utf8'); initStart = s.slice(s.lastIndexOf(')') + 2).split(' ')[19] } catch { /* hidden */ }
  const expectNs = procNs === null ? null : procIsOurs && /^\d+$/.test(initStart ?? '') ? `${procNs}@${initStart}` : `${procNs}@unknown:`
  check('this process\'s namespace is the kernel\'s link plus its init\'s start time', expectNs === null ? OWN === null
    : expectNs.endsWith(':') ? OWN.startsWith(expectNs) && OWN.length > expectNs.length : OWN === expectNs, `${OWN} vs ${expectNs}`)
  check('and it is the same answer every time it is asked', ownPidNs() === OWN)
  check('and the foreign fixture names a namespace this process is not in', FOREIGN !== OWN, `${FOREIGN} vs ${OWN}`)
  let deadHere = false; try { process.kill(Number(DEAD), 0) } catch (e) { deadHere = e.code === 'ESRCH' }
  check('the dead-holder fixture writes a pid that is not running', deadHere)

  // T1: the holder is the pid and the namespace together, keeping the three answers the pid read gave.
  make(LIVE, FOREIGN, 0)
  const h = lockHolder(lk)
  check('lockHolder reads the pid and the namespace', h?.pid === LIVE && h?.ns === FOREIGN, JSON.stringify(h))
  make(LIVE, null, 0)
  const legacy = lockHolder(lk)
  check('a lock with no ns file (the previous revision) reads its pid and a null namespace', legacy?.pid === LIVE && legacy?.ns === null, JSON.stringify(legacy))
  make(null, FOREIGN, 0)
  check('a lock with no pid file is null, whatever else it carries', lockHolder(lk) === null)
  // An ns file that is there and cannot be read is "I could not look", exactly as an unreadable pid
  // is. Reading it as absent would judge a sandboxed holder by its pid, which is the defect.
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    console.log('  skip unreadable-ns clause: running as root, which ignores file modes')
  } else {
    make(DEAD, FOREIGN, OLD); fs.chmodSync(path.join(lk, 'ns'), 0o000)
    check('a lock whose ns file cannot be READ is unknown, and survives past both windows',
      lockHolder(lk) === undefined && breakIfOrphaned(lk, STALE) === false && fs.existsSync(lk))
    let nsUnreadable = false
    try { fs.readFileSync(path.join(lk, 'ns'), 'utf8') } catch (e) { nsUnreadable = e.code === 'EACCES' }
    check('the unreadable-ns fixture really cannot be read', nsUnreadable)
    fs.chmodSync(path.join(lk, 'ns'), 0o600)
  }

  // T2: a pid is judged alive or dead only in the namespace that issued it.
  check('a live holder in this namespace is alive', holderAlive({ pid: LIVE, ns: OWN }, OWN) === true)
  check('a dead holder in this namespace is dead', holderAlive({ pid: DEAD, ns: OWN }, OWN) === false)
  check('a holder in another namespace cannot be judged, however alive its pid looks here', holderAlive({ pid: LIVE, ns: FOREIGN }, OWN) === null)
  check('a holder naming a namespace cannot be judged by a judge that has none', holderAlive({ pid: LIVE, ns: FOREIGN }, null) === null)
  check('with no namespace on either side (no /proc) the pid is judged as before',
    holderAlive({ pid: LIVE, ns: null }, null) === true && holderAlive({ pid: DEAD, ns: null }, null) === false)
  check('a holder that published no namespace (the previous revision) is judged by its pid, as before',
    holderAlive({ pid: LIVE, ns: null }, OWN) === true && holderAlive({ pid: DEAD, ns: null }, OWN) === false)

  // The steal decision, through breakIfOrphaned, on each kind of holder.
  make(LIVE, FOREIGN, MID)
  check('a foreign-namespace lock with a live-looking pid is NOT broken inside the pid-less window',
    unmovedAt(lk, STALE))
  make(LIVE, FOREIGN, OLD)
  check('a foreign-namespace lock with a live-looking pid IS broken past the pid-less window',
    breakIfOrphaned(lk, STALE) === true && !fs.existsSync(lk))
  make(LIVE, OWN, OLD)
  check('a live holder in this namespace survives past both windows', breakIfOrphaned(lk, STALE) === false && fs.existsSync(lk))
  make(DEAD, OWN, MID)
  check('a dead holder in this namespace is broken after the ordinary window', breakIfOrphaned(lk, STALE) === true && !fs.existsSync(lk))
  make(LIVE, null, OLD)
  check('a live holder with no ns file survives past both windows, as before', breakIfOrphaned(lk, STALE) === false && fs.existsSync(lk))
  make(DEAD, null, MID)
  check('a dead holder with no ns file is broken after the ordinary window, as before', breakIfOrphaned(lk, STALE) === true && !fs.existsSync(lk))

  // T3: identity is the pid and the namespace together, at release and at the break.
  make(LIVE, FOREIGN, 0)
  check('releaseLock does not remove a lock held by this pid in another namespace', releaseLock(lk) === false && fs.existsSync(lk))
  make(LIVE, OWN, 0)
  check('releaseLock removes one held by this pid in this namespace', releaseLock(lk) === true && !fs.existsSync(lk))
  make(LIVE, FOREIGN, 0)
  check('breakStaleLock puts back a lock whose namespace differs from the condemned one',
    breakStaleLock(lk, { pid: LIVE, ns: OWN }) === false && fs.existsSync(lk))
  check('and breaks it when the namespace matches as well', breakStaleLock(lk, { pid: LIVE, ns: FOREIGN }) === true && !fs.existsSync(lk))

  // The age is re-checked on the directory the break moved (E10P-R2-B1). A replacement taken between
  // breakIfOrphaned's age read and its holder read carries the condemned identity's shape but a fresh
  // mtime, and must be put back.
  make(LIVE, FOREIGN, 0)
  const cutoff = Date.now() - STALE * PIDLESS_STALE_FACTOR
  check('the fresh fixture really is newer than the cutoff', fs.statSync(lk).mtimeMs > cutoff)
  check('breakStaleLock puts back a lock with the condemned identity that is no longer stale',
    breakStaleLock(lk, { pid: LIVE, ns: FOREIGN }, cutoff) === false && fs.existsSync(lk))
  make(LIVE, FOREIGN, OLD)
  check('and still breaks one that is', breakStaleLock(lk, { pid: LIVE, ns: FOREIGN }, cutoff) === true && !fs.existsSync(lk))
  // The race itself, forced: the orphan's stat is answered, then the orphan is broken and re-taken by a
  // fresh foreign holder before breakIfOrphaned reads the holder. fs is the one module object both
  // this suite and dctr-state import, so wrapping its statSync reaches the call under test.
  make(DEAD, FOREIGN, OLD)
  const realStat = fs.statSync
  let swapped = false
  fs.statSync = (p, ...rest) => {
    const st = realStat(p, ...rest)
    if (!swapped && p === lk) { swapped = true; make(LIVE, FOREIGN, 0) }
    return st
  }
  let raced
  try { raced = breakIfOrphaned(lk, STALE) } finally { fs.statSync = realStat }
  let retakenAge = null; try { retakenAge = Date.now() - realStat(lk).mtimeMs } catch { /* broken: the clause above says so */ }
  check('a lock re-taken between the age read and the holder read is not broken', swapped && raced === false && fs.existsSync(lk))
  check('the re-taken fixture really is fresh', swapped && (retakenAge === null || retakenAge < STALE))

  // acquireLock publishes the namespace beside the pid, and a waiter reads back this process.
  fs.rmSync(lk, { recursive: true, force: true })
  // Guarded: a revision whose readback rejects its own publication throws here, and this clause must
  // still print its verdict rather than end the suite before it.
  let took; try { took = acquireLock(lk) } catch (e) { took = e.message }
  let nsFile = null; try { nsFile = fs.readFileSync(path.join(lk, 'ns'), 'utf8') } catch { /* checked below */ }
  check('acquireLock publishes this process\'s namespace beside its pid', took === true && nsFile === OWN, `${nsFile} vs ${OWN}`)
  check('and a waiter reads this process back as the holder', lockHolder(lk)?.pid === LIVE && lockHolder(lk)?.ns === OWN)
  check('and releases what it took', releaseLock(lk) === true && !fs.existsSync(lk))

  // Publication of the namespace is exclusive, for the reason publishPid's is.
  fs.rmSync(lk, { recursive: true, force: true }); fs.mkdirSync(lk)
  publishNs(lk, FOREIGN)
  let second = false
  try { publishNs(lk, 'pid:[2]') } catch { second = true }
  check('publishing a namespace into a lock that already carries one fails, and the first is untouched',
    second && fs.readFileSync(path.join(lk, 'ns'), 'utf8') === FOREIGN)
  fs.rmSync(lk, { recursive: true, force: true })

  // A lock whose files were published unreadable must be left judgeable, the namespace file included:
  // an ns nobody can read makes lockHolder answer "could not look", which nothing ever breaks.
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    console.log('  skip unreadable-publication clause: running as root, which ignores file modes')
  } else if (OWN === null) {
    console.log('  skip unreadable-publication clause: no /proc, so no namespace file is published')
  } else {
    const um = path.join(tmp, 'unreadable-ns.lock')
    fs.rmSync(um, { recursive: true, force: true })
    const oldUmask = process.umask(0o477)
    let refused = false
    try { acquireLock(um) } catch { refused = true }
    process.umask(oldUmask)
    const left = lockHolder(um)
    check('a lock published unreadable refuses to enter and is left judgeable, its namespace included',
      refused && left !== undefined && left?.ns === OWN, JSON.stringify(left))
    // Clause 3: the fixture really makes a published file unreadable, without calling acquireLock.
    const probe = path.join(tmp, 'unreadable-probe')
    process.umask(0o477)
    fs.mkdirSync(probe); fs.writeFileSync(path.join(probe, 'ns'), 'x')
    process.umask(oldUmask)
    let unreadable = false
    try { fs.readFileSync(path.join(probe, 'ns')) } catch (e) { unreadable = e.code === 'EACCES' }
    check('the unreadable-publication fixture really leaves a file nobody can read', unreadable)
    for (const d of [um, probe]) { try { fs.chmodSync(d, 0o700) } catch { /* already gone */ } ; fs.rmSync(d, { recursive: true, force: true }) }
  }
  check('no .dead leftovers remain from the namespace clauses', !fs.readdirSync(tmp).some((f) => f.includes('.dead.')))
}

console.log('lock liveness across time — a live holder renews its lock, and a reused namespace is not the same one')
{
  // B1: a holder from another namespace is judged on the pid-less window alone, and a section can
  // outlast that window (one herdr call may take HERDR_TIMEOUT_MS). So a live holder renews its
  // lock's mtime before every herdr call, and only a holder that stops renewing ages past it.
  // B2: the kernel reuses a freed pid namespace's inode number, and every sandbox runs its command as
  // pid 2, so `pid:[N]` and pid 2 name a dead sandbox's holder AND a later one's judge. The published
  // identity carries the namespace's init start time as well.
  // Where `bwrap --unshare-pid` runs, the holders and judges below are REAL processes in real
  // namespaces. Where it does not (a CI runner without it), the renewal clauses run with a holder on
  // this host whose namespace file names a foreign one, and the namespace clauses are skipped.
  const STATE = path.join(HERE, 'dctr-state.mjs')
  // The bound renewal gives: a live holder's lock ages at most one herdr call between renewals.
  check('one herdr call fits inside the placement lock\'s pid-less window', HERDR_TIMEOUT_MS < PLACEMENT_STALE_MS * PIDLESS_STALE_FACTOR,
    `${HERDR_TIMEOUT_MS} vs ${PLACEMENT_STALE_MS * PIDLESS_STALE_FACTOR}`)
  // The window is wide against one fixture herdr call (a 0.3s sleep), because what a live holder's
  // lock ages between renewals is that call plus the spawns around it, and a loaded host stretches
  // the spawns: at a 600ms window the gap crossed it and a live holder was broken. A holder that
  // does not renew still ages past it within the section, which outlasts two windows.
  const STALE = 500
  const PIDLESS = STALE * PIDLESS_STALE_FACTOR
  const OWN = ownPidNs()
  const slowbin = path.join(tmp, 'slowbin')
  fs.mkdirSync(slowbin)
  fs.writeFileSync(path.join(slowbin, 'herdr'), `#!/bin/sh\nsleep "\${DCTR_TEST_HERDR_SLEEP:-0.3}"\necho '{}'\n`, { mode: 0o755 })
  const BW = ['--ro-bind', '/', '/', '--dev', '/dev', '--bind', tmp, tmp, '--unshare-pid', '--die-with-parent']
  // Clause 3 for every sandboxed case, without the lock code: inside the sandbox the shell is pid 2
  // and the namespace link is readable, and a sandbox given no /proc of its own sees the host's.
  const probe = spawnSync('bwrap', [...BW, '--proc', '/proc', 'sh', '-c', 'echo $$; readlink /proc/self/ns/pid'], { encoding: 'utf8', timeout: 30000 })
  const [probePid, probeNs] = (probe.stdout || '').trim().split('\n')
  const sandboxed = probe.status === 0 && probePid === '2' && /^pid:\[\d+\]$/.test(probeNs ?? '')
  if (!sandboxed) console.log(`  note: bwrap --unshare-pid does not run here (${probe.error?.code || (probe.stderr || '').trim().split('\n')[0] || `exit ${probe.status}`}); the namespace clauses are skipped and the renewal clauses use a written foreign namespace`)
  else {
    check('inside the sandbox the command is pid 2 and the namespace link is readable', true)
    check('and the sandbox is a namespace this process is not in', !OWN || !OWN.startsWith(`${probeNs}@`), `${probeNs} vs ${OWN}`)
  }

  // One process in a sandbox (or on this host), running `body` with dctr-state's exports in scope.
  const run = (body, args, { proc = true, async = false } = {}) => {
    const script = `import fs from 'node:fs'; import path from 'node:path'; const S = await import(${JSON.stringify(STATE)}); const argv = process.argv.slice(1); ${body}`
    const cmd = sandboxed ? 'bwrap' : 'node'
    const argvFull = sandboxed ? [...BW, ...(proc ? ['--proc', '/proc'] : []), 'node', '--input-type=module', '-e', script, ...args] : ['--input-type=module', '-e', script, ...args]
    const opts = { encoding: 'utf8', env: { ...process.env, PATH: `${slowbin}:${process.env.PATH}` } }
    return async ? spawn(cmd, argvFull, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] }) : spawnSync(cmd, argvFull, { ...opts, timeout: 60000 })
  }
  const exited = (child) => new Promise((resolve) => child.on('exit', (code) => resolve(code)))
  const until = async (pred, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (pred()) return true; await new Promise((r) => setTimeout(r, 25)) } return pred() }

  // The holder: take the lock, (off-sandbox) name a foreign namespace, then make `calls` herdr calls,
  // each one slow. It reports whether the lock still carries its pid at the end.
  const HOLDER = `if (!S.acquireLock(argv[0])) process.exit(3)
    if (argv[2]) { fs.rmSync(path.join(argv[0], 'ns'), { force: true }); fs.writeFileSync(path.join(argv[0], 'ns'), argv[2]) }
    fs.writeFileSync(argv[0] + '.entered', '')
    for (let i = 0; i < Number(argv[1]); i++) { try { S.herdr(['pane', 'list']) } catch { /* only the wait matters */ } }
    process.stdout.write(fs.readFileSync(path.join(argv[0], 'pid'), 'utf8') === String(process.pid) ? 'held' : 'lost')`
  const FAKE = sandboxed ? '' : 'pid:[1]@0'

  {
    const lk = path.join(tmp, 'renew-live.lock')
    const child = run(HOLDER, [lk, '24', FAKE], { async: true })
    let out = ''; child.stdout.on('data', (d) => { out += d })
    const done = exited(child)
    const entered = await until(() => fs.existsSync(`${lk}.entered`), 20000)
    const t0 = Date.now()
    let broken = 0, mtimes = new Set(), finished = false
    done.then(() => { finished = true })
    while (!finished) {
      try { mtimes.add(fs.statSync(lk).mtimeMs) } catch { /* gone */ }
      if (breakIfOrphaned(lk, STALE)) broken++
      await new Promise((r) => setTimeout(r, 40))
    }
    const section = Date.now() - t0
    // Clause 3: the section really outlasted the pid-less window, so only renewal could have kept it.
    check('the live holder\'s section outlasts the pid-less window', entered && section > PIDLESS * 2, `${section}ms vs ${PIDLESS}ms`)
    check('a live holder in another namespace keeps its lock through a section longer than the pid-less window',
      entered && broken === 0 && out === 'held', `broken ${broken} times, holder said ${JSON.stringify(out)}`)
    check('and its lock\'s mtime moved while it waited on herdr', mtimes.size > 2, `${mtimes.size} distinct mtimes`)
    fs.rmSync(lk, { recursive: true, force: true }); fs.rmSync(`${lk}.entered`, { force: true })
  }
  {
    const lk = path.join(tmp, 'renew-dead.lock')
    const child = run(HOLDER, [lk, '1000', FAKE], { async: true })
    const done = exited(child)
    const entered = await until(() => fs.existsSync(`${lk}.entered`), 20000)
    child.kill('SIGKILL'); await done
    // Clause 3: nothing renews it any more. Its mtime stands still across more than the window.
    await new Promise((r) => setTimeout(r, 400))
    let m1 = null, m2 = null
    try { m1 = fs.statSync(lk).mtimeMs } catch { /* checked below */ }
    await new Promise((r) => setTimeout(r, PIDLESS + 200))
    try { m2 = fs.statSync(lk).mtimeMs } catch { /* checked below */ }
    check('a killed holder stops renewing its lock', entered && m1 !== null && m1 === m2, `${m1} then ${m2}`)
    const broke = await until(() => breakIfOrphaned(lk, STALE), 3000)
    check('and a holder that stopped renewing is still broken after the window', broke && !fs.existsSync(lk))
    fs.rmSync(lk, { recursive: true, force: true }); fs.rmSync(`${lk}.entered`, { force: true })
  }
  {
    // A released lock is not renewed: the name may belong to someone else by the next herdr call.
    const lk = path.join(tmp, 'renew-released.lock')
    const oldPath = process.env.PATH
    process.env.PATH = `${slowbin}:${oldPath}`; process.env.DCTR_TEST_HERDR_SLEEP = '0'
    let took; try { took = acquireLock(lk) } catch (e) { took = e.message }
    const released = releaseLock(lk)
    fs.mkdirSync(lk); fs.writeFileSync(path.join(lk, 'ns'), 'pid:[1]@0'); fs.writeFileSync(path.join(lk, 'pid'), '2')
    const t = new Date(Date.now() - 60000); fs.utimesSync(lk, t, t)
    const before = fs.statSync(lk).mtimeMs
    try { herdr(['pane', 'list']) } catch { /* only the renewal matters */ }
    process.env.PATH = oldPath; delete process.env.DCTR_TEST_HERDR_SLEEP
    check('a lock this process released is not renewed by its next herdr call', took === true && released && fs.statSync(lk).mtimeMs === before)
    fs.rmSync(lk, { recursive: true, force: true })
  }

  if (sandboxed) {
    // B2, the reuse: a sandboxed holder takes a lock and dies without releasing it. A later sandbox
    // whose namespace got the SAME inode is the judge. The kernel's reuse cannot be forced, so the
    // judge makes the published link its own before judging, which is exactly what reuse leaves on
    // disk; the start time the holder published is left as the holder wrote it.
    const lk = path.join(tmp, 'reuse.lock')
    const initStart = `const st = fs.readFileSync('/proc/1/stat', 'utf8'); const start = st.slice(st.lastIndexOf(')') + 2).split(' ')[19]`
    const first = run(`${initStart}; if (!S.acquireLock(argv[0])) process.exit(3); process.stdout.write(start); process.exit(0)`, [lk])
    const judge = run(`${initStart}; const ns = path.join(argv[0], 'ns'); const mine = fs.readlinkSync('/proc/self/ns/pid')
      const published = fs.readFileSync(ns, 'utf8'); fs.rmSync(ns); fs.writeFileSync(ns, published.replace(/^pid:\\[\\d+\\]/, mine))
      const pid = fs.readFileSync(path.join(argv[0], 'pid'), 'utf8')
      const t = new Date(Date.now() - ${PIDLESS * 3}); fs.utimesSync(argv[0], t, t)
      const alive = S.holderAlive(S.lockHolder(argv[0]), S.ownPidNs())
      process.stdout.write(JSON.stringify({ self: process.pid, pid, mine, start, own: S.ownPidNs(), rewritten: fs.readFileSync(ns, 'utf8'), alive, broke: S.breakIfOrphaned(argv[0], ${STALE}) }))`, [lk])
    let j = {}; try { j = JSON.parse(judge.stdout) } catch { /* reported below */ }
    // Clause 3, without the lock code's verdict: the dead holder's pid is 2, which is the judge itself,
    // and the rewritten lock names the judge's own inode.
    check('the reuse fixture: the dead holder and the judge are both pid 2, and the lock names the judge\'s inode',
      first.status === 0 && j.self === 2 && j.pid === '2' && typeof j.rewritten === 'string' && j.rewritten.startsWith(`${j.mine}`), `${first.status} ${first.stderr} ${judge.stderr} ${judge.stdout}`)
    check('and the two sandboxes\' inits started at different times', /^\d+$/.test(first.stdout) && /^\d+$/.test(j.start ?? '') && first.stdout !== j.start, `${first.stdout} vs ${j.start}`)
    check('a dead sandboxed holder in a reused namespace is not judged alive by the judge\'s own pid 2', j.alive === null, JSON.stringify(j))
    check('and its lock is broken past the pid-less window', j.broke === true && !fs.existsSync(lk), JSON.stringify(j))
    fs.rmSync(lk, { recursive: true, force: true })

    // A sandbox whose /proc is the HOST's reads the host's pid 1, which says nothing about the
    // sandbox's namespace, so its identity must be one nothing else can match.
    const hostProc = run(`let self = null; try { self = fs.readlinkSync('/proc/self') } catch {}
      process.stdout.write(JSON.stringify({ pid: process.pid, self, link: fs.readlinkSync('/proc/self/ns/pid'), own: S.ownPidNs(), again: S.ownPidNs() }))`, [], { proc: false })
    let h = {}; try { h = JSON.parse(hostProc.stdout) } catch { /* reported below */ }
    check('the host-/proc fixture: /proc/self there is not the sandbox\'s pid', h.pid === 2 && h.self !== null && h.self !== '2', hostProc.stdout + hostProc.stderr)
    check('a namespace whose /proc is not its own gets an identity nothing else can match', typeof h.own === 'string' && h.own.startsWith(`${h.link}@unknown:`) && h.own === h.again, JSON.stringify(h))
  }
  // The start time is read after the LAST `)`: a command name may carry `) ` itself.
  const stat = `7 (a) (b c) S 1 ${Array.from({ length: 17 }, (_, i) => i + 5).join(' ')} 424242 99`
  check('a stat line is split after its last parenthesis, so field 22 is the start time', statFields(stat)[0] === 'S' && statFields(stat)[19] === '424242', JSON.stringify(statFields(stat).slice(0, 3)))
  check('the stat fixture really has a `) ` inside its command name', stat.indexOf(') ') < stat.lastIndexOf(') '))
  if (OWN !== null && OWN.includes('@')) {
    // Runs on any host with /proc: the same inode under an init that started at another time is foreign.
    const reused = `${OWN.slice(0, OWN.indexOf('@'))}@1`
    check('a holder naming this inode under another init start time cannot be judged from here', holderAlive({ pid: String(process.pid), ns: reused }, OWN) === null)
  }
  check('no .dead leftovers remain from the liveness clauses', !fs.readdirSync(tmp).some((f) => f.includes('.dead.')))
}

console.log('the lock protocol — acquire, release, and break only what is provably orphaned')
{
  // A holder that cannot publish its pid must NOT enter: to every waiter it is indistinguishable
  // from an orphan, and past the staleness window it gets stolen from while it is still running.
  // The fixture is a umask that makes the directory acquireLock itself creates unwritable, so the
  // failure happens on the very lock under test. An earlier version of this clause broke one lock,
  // called acquireLock on a DIFFERENT healthy one, and asserted nothing — removing the production
  // guard left it green, which is the whole failure mode this file exists to catch.
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    console.log('  skip publication-failure clause: running as root, which ignores directory modes')
  } else {
    const noWrite = path.join(tmp, 'unpublishable.lock')
    fs.rmSync(noWrite, { recursive: true, force: true })
    const oldUmask = process.umask(0o777)
    let refused = false
    try { acquireLock(noWrite) } catch { refused = true }
    process.umask(oldUmask)
    check('a lock whose pid cannot be published refuses to enter', refused)
    // Clause 3: prove the fixture really makes publication impossible, without calling acquireLock.
    const probe = path.join(tmp, 'probe.lock')
    fs.rmSync(probe, { recursive: true, force: true })
    process.umask(0o777)
    fs.mkdirSync(probe)
    process.umask(oldUmask)
    let writeFails = false
    try { fs.writeFileSync(path.join(probe, 'pid'), '1') } catch { writeFails = true }
    check('the fixture really makes the pid write fail', writeFails)
    for (const d of [noWrite, probe]) { try { fs.chmodSync(d, 0o700) } catch { /* already gone */ } ; fs.rmSync(d, { recursive: true, force: true }) }
  }

  const own = path.join(tmp, 'own.lock')
  fs.rmSync(own, { recursive: true, force: true })
  check('acquireLock takes a free lock', acquireLock(own) === true)
  check('acquireLock refuses one already held', acquireLock(own) === false)
  check('the holder publishes a readable pid', fs.readFileSync(path.join(own, 'pid'), 'utf8').trim() === String(process.pid))
  check('releaseLock removes what is ours', releaseLock(own) === true && !fs.existsSync(own))

  // A lock we no longer hold is someone else's. Removing it by pathname would take their section.
  fs.mkdirSync(own, { recursive: true })
  fs.writeFileSync(path.join(own, 'pid'), '2147483646')
  check('releaseLock will not remove another holder\'s lock', releaseLock(own) === false && fs.existsSync(own))
  fs.rmSync(own, { recursive: true, force: true })

  // The break is verified against the holder it condemned, so a replacement holder is not carried off.
  const rep = path.join(tmp, 'replacement.lock')
  fs.mkdirSync(rep, { recursive: true })
  fs.writeFileSync(path.join(rep, 'pid'), '999999')
  check('a lock whose pid is not the condemned one is put back', breakStaleLock(rep, { pid: '111111', ns: null }) === false)
  // Condemning a pid-less orphan must still verify. The bypass this replaces skipped the comparison
  // whenever the condemned holder was null, so breaking an orphan carried off whatever had replaced it.
  check('a lock that acquired a pid since being condemned as pid-less is put back',
    breakStaleLock(rep, null) === false && fs.existsSync(rep))
  check('and it is still there afterwards', fs.existsSync(rep))
  check('the same lock IS broken when the pid matches', breakStaleLock(rep, { pid: '999999', ns: null }) === true)
  check('and it is really gone', !fs.existsSync(rep))
  check('no .dead leftovers remain from the protocol clauses', !fs.readdirSync(tmp).some((f) => f.includes('.dead.')))
}

console.log('sideOccupants — the column count every placement decision now runs through')
{
  const oldTmp = process.env.TMPDIR
  process.env.TMPDIR = tmp
  const md = panesDir()
  fs.rmSync(md, { recursive: true, force: true })
  fs.mkdirSync(md, { recursive: true })
  fs.writeFileSync(path.join(md, 'w1_pIN.json'), JSON.stringify({ paneId: 'w1:pIN' }))
  fs.writeFileSync(path.join(md, 'w1_pOUT.json'), JSON.stringify({ paneId: 'w1:pOUT' }))
  const layout = [{ pane_id: 'w1:p1' }, { pane_id: 'w1:pIN' }, { pane_id: 'w1:sIN' }]

  check('a layout it could not read counts as unknown, never as an empty column',
    sideOccupants([], null) === null)

  // The tab marker carries a paneId, because that is what dctr-gate.mjs writes, and dctr-seat.mjs wrote before
  // cut-list C2: `paneId = tab.result.root_pane.pane_id`. The previous fixture omitted it, so it certified
  // a shape no code in this repo produces.
  const seats = [{ agent: 'a', paneId: 'w1:sIN' }, { agent: 'b', paneId: 'w1:sGONE' }, { agent: 'c', tabId: 't1', paneId: 'w9:root' }]
  const occ = sideOccupants(seats, layout)
  check('a pane the layout carries is counted', occ.some((o) => o.paneId === 'w1:pIN'))
  check('a pane the layout does not carry is not', !occ.some((o) => o.paneId === 'w1:pOUT'))
  check('a seat the layout carries is counted', occ.some((o) => o.paneId === 'w1:sIN'))
  check('a STALE seat is not — seats are narrowed too, which the docstring claimed and the code did not do',
    !occ.some((o) => o.paneId === 'w1:sGONE'))
  check('a tab seat is narrowed out like any pane the layout does not carry', !occ.some((o) => o.tabId === 't1'))
  check('a marker with no paneId at all is kept', sideOccupants([{ agent: 'reserved' }], layout).some((o) => o.agent === 'reserved'))

  // An unreadable marker must make the count unknown. Dropping it silently is how six panes counted
  // as five and a seventh was split onto a full column.
  fs.writeFileSync(path.join(md, 'w1_pBAD.json'), 'not json at all')
  check('an unparseable marker makes the column unknown, not smaller', sideOccupants([], layout) === null)
  // Clause 3: prove the fixture really is unparseable, without the reader under test.
  let parseFails = false
  try { JSON.parse(fs.readFileSync(path.join(md, 'w1_pBAD.json'), 'utf8')) } catch { parseFails = true }
  check('the bad-marker fixture really does not parse', parseFails)

  fs.rmSync(md, { recursive: true, force: true })
  if (oldTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = oldTmp
}

console.log('the session id — the cap is counted against it, so its absence must refuse')
{
  writeTee('banner\n')
  writeState(goodState())
  fs.writeFileSync(calls, '')
  const r = run(['open', 'nosession', path.join(tmp, 'nosession.log'), 'true'], { CLAUDE_CODE_SESSION_ID: undefined })
  check('no session id refuses', r.code === 1 && /no CLAUDE_CODE_SESSION_ID/.test(r.err), r.err.trim())
  check('no session id calls herdr zero times', herdrCalls() === 0)
  // The alias was removed so the launcher and the gate cannot lock two different sessions. Re-adding
  // it would leave every clause above green, so it gets one of its own.
  const alias = run(['open', 'aliased', path.join(tmp, 'aliased.log'), 'true'], { CLAUDE_CODE_SESSION_ID: undefined, DCTR_SESSION_ID: 'x' })
  check('DCTR_SESSION_ID is not accepted in its place', alias.code === 1 && /no CLAUDE_CODE_SESSION_ID/.test(alias.err), alias.err.trim())
  // Clause 3: prove the fixture really removes the variable, without running the launcher.
  const seen = execFileSync('node', ['-e', 'process.stdout.write(String(process.env.CLAUDE_CODE_SESSION_ID))'],
    { encoding: 'utf8', env: (() => { const e = { ...process.env }; delete e.CLAUDE_CODE_SESSION_ID; return e })() })
  check('the fixture really unsets it', seen === 'undefined', seen)
}

console.log('a pane herdr reports as gone is GONE — the lifecycle the user actually follows')
{
  const oldTmp = process.env.TMPDIR
  process.env.TMPDIR = tmp
  // NOT wiped: production `open` writes a marker, and wiping the directory here meant the marker
  // path this block exists to pin was never taken. A marker naming this tee is planted instead.
  fs.mkdirSync(panesDir(), { recursive: true })
  fs.writeFileSync(path.join(panesDir(), 'w1_pOLD.json'), JSON.stringify({ paneId: 'w1:pOLD', tee: path.join(tmp, 'reopen.log'), label: 'reopen' }))
  const t = path.join(tmp, 'reopen.log')
  fs.writeFileSync(t, 'a transcript from a session the user has finished with\n')
  fs.writeFileSync(`${t}.state.json`, JSON.stringify({ paneId: 'w1:pOLD', tee: t, label: 'reopen', owner: 'user', cursor: 0 }))

  // The user closed the pane, which SKILL.md tells them to do. herdr answers pane_not_found.
  const reopened = run(['open', 'reopen', t, 'true'], { DCTR_TEST_PANE_GONE: '1' })
  check('a transcript whose pane the user closed can be reopened',
    reopened.code === 0 && /pane=w1:pNEW/.test(reopened.out), `${reopened.err.trim()} ${reopened.out.trim()}`)

  // The other half must keep working: a lookup that genuinely could not answer still refuses.
  fs.writeFileSync(t, 'a transcript from a session that may still be running\n')
  fs.writeFileSync(`${t}.state.json`, JSON.stringify({ paneId: 'w1:pOLD', tee: t, label: 'reopen', owner: 'user', cursor: 0 }))
  const before = fs.statSync(t).size
  const opaque = run(['open', 'reopen', t, 'true'])
  check('a lookup that could not answer still refuses', opaque.code === 1 && /could not be looked up/.test(opaque.err), opaque.err.trim())
  check('and that transcript still holds its bytes', fs.statSync(t).size === before)

  // Clause 3: prove the two fixtures really differ, without the launcher.
  // `2>&1 1>/dev/null` keeps ONLY stderr, so this proves the stream as well as the payload. The
  // fixture used to answer on stdout while the real tool answers on stderr, and the two agreed only
  // because isPaneNotFound read both — so a narrowing to one stream would have stayed green here.
  const errOnly = (gone) => execFileSync('bash', ['-c', `${bin}/herdr pane get x 2>&1 1>/dev/null || true`],
    { encoding: 'utf8', env: { ...process.env, DCTR_TEST_PANE_GONE: gone } })
  check('the gone fixture really carries a pane_not_found code, on stderr', /pane_not_found/.test(errOnly('1')), errOnly('1').trim())
  check('the opaque fixture really carries no code at all', !/pane_not_found/.test(errOnly('')), errOnly('').trim())

  fs.rmSync(panesDir(), { recursive: true, force: true })
  if (oldTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = oldTmp
}

console.log('the overflow ruling, driven through open rather than asserted around it')
{
  const oldTmp = process.env.TMPDIR
  process.env.TMPDIR = tmp
  const md = panesDir()
  fs.rmSync(md, { recursive: true, force: true }); fs.mkdirSync(md, { recursive: true })

  // Under the cap: a pane.
  const CWD_RE = process.cwd().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const t1 = path.join(tmp, 'underCap.log')
  fs.rmSync(`${t1}.state.json`, { force: true }); fs.rmSync(t1, { force: true })
  fs.writeFileSync(calls, '')
  const pane = run(['open', 'underCap', t1, 'true'])
  check('under the cap, open splits a pane', pane.code === 0 && /pane=w1:pNEW/.test(pane.out) && !/overflow=tab/.test(pane.out), pane.out.trim() || pane.err.trim())
  // The pane shell starts where herdr is told to, and the launcher runs in the session's cwd.
  check('and the split carries the launcher cwd', herdrSaw(new RegExp(`^pane split .* --cwd ${CWD_RE}( |$)`, 'm')), fs.readFileSync(calls, 'utf8').trim())

  // Fill the column: six markers for panes the layout carries.
  fs.rmSync(md, { recursive: true, force: true }); fs.mkdirSync(md, { recursive: true })
  for (let i = 0; i < SIDE_CAP; i += 1) fs.writeFileSync(path.join(md, `w1_i${i}.json`), JSON.stringify({ paneId: `w1:i${i}`, tee: `/t/i${i}.log`, label: `i${i}` }))
  const t2 = path.join(tmp, 'overflow.log')
  fs.rmSync(`${t2}.state.json`, { force: true }); fs.rmSync(t2, { force: true })
  fs.writeFileSync(calls, '')
  const tab = run(['open', 'router7', t2, 'true'])
  check('past the cap, open creates a tab instead of refusing', tab.code === 0 && /overflow=tab w1:t7/.test(tab.out), tab.out.trim() || tab.err.trim())
  check('and the tab create carries the launcher cwd', herdrSaw(new RegExp(`^tab create .* --cwd ${CWD_RE}( |$)`, 'm')), fs.readFileSync(calls, 'utf8').trim())

  // The property that keeps the ruling honest: a tab session takes no column slot. Read from the
  // marker open actually wrote, not from a literal.
  const written = JSON.parse(fs.readFileSync(path.join(md, 'w1_p7.json'), 'utf8'))
  check('the overflow marker records its tab id', written.tabId === 'w1:t7', JSON.stringify(written))
  check('and therefore occupies no column slot', !isSideSeat(written))
  // Clause 3: prove the fixture really filled the column, without open.
  check('the fixture really put the column at the cap',
    fs.readdirSync(md).filter((f) => /^w1_i\d\.json$/.test(f)).length === SIDE_CAP)

  // The sweep that removes a CLOSED overflow tab's marker. It had never executed in any run: its
  // fixture used an id from another workspace, so the launcher's workspace filter excluded it every
  // time and the branch was dead. The tab's pane now answers pane_not_found, so the sweep must take
  // it — a tab marker is not a side seat, and nothing but this branch ever offers one.
  // A tab marker with an id the tripwire will NOT hand back. Asserting on the marker the previous
  // open wrote could not tell "swept" from "swept and then written again by the new tab", because
  // the fixture answers with one constant pane id — the assertion would have passed either way.
  fs.writeFileSync(path.join(md, 'w1_pTAB.json'), JSON.stringify({ paneId: 'w1:pTAB', tabId: 'w1:tOLD', tee: '/t/closed-tab.log', label: 'closed' }))
  check('the closed tab\'s marker exists before the sweep', fs.existsSync(path.join(md, 'w1_pTAB.json')))
  const t3 = path.join(tmp, 'after-tab-closed.log')
  fs.rmSync(`${t3}.state.json`, { force: true }); fs.rmSync(t3, { force: true })
  run(['open', 'later', t3, 'true'], { DCTR_TEST_PANE_GONE: '1' })
  check('a closed overflow tab\'s marker is swept', !fs.existsSync(path.join(md, 'w1_pTAB.json')),
    fs.readdirSync(md).join(','))
  // Clause 3: prove the six side markers were NOT swept, so this measured the tab branch and not a
  // sweep of everything.
  check('and the side markers the layout still carries are untouched',
    fs.readdirSync(md).filter((f) => /^w1_i\d\.json$/.test(f)).length === SIDE_CAP)

  // A gate another session's SessionEnd moved to the unowned directory holds a slot when this layout
  // carries its pane (B2), and is dropped only when a server-wide lookup answers not-found (B3).
  const gd = path.join(tmp, 'dctr-gates')
  fs.rmSync(gd, { recursive: true, force: true }); fs.mkdirSync(gd, { recursive: true })
  for (const f of fs.readdirSync(md)) fs.rmSync(path.join(md, f), { force: true })
  for (let i = 0; i < SIDE_CAP - 1; i += 1) fs.writeFileSync(path.join(md, `w1_i${i}.json`), JSON.stringify({ paneId: `w1:i${i}`, tee: `/t/i${i}.log`, label: `i${i}` }))
  const movedGate = path.join(gd, 'old.dctr-gate-1.json')
  fs.writeFileSync(movedGate, JSON.stringify({ agent: 'dctr-gate-1', role: 'gate', paneId: `w1:i${SIDE_CAP - 1}`, tabId: null }))
  const t4 = path.join(tmp, 'moved-gate.log')
  fs.rmSync(`${t4}.state.json`, { force: true }); fs.rmSync(t4, { force: true })
  const counted = run(['open', 'movedGate', t4, 'true'])
  check('five interactive panes plus a moved gate in this layout fill the column, so open takes a tab',
    counted.code === 0 && /overflow=tab/.test(counted.out) && fs.existsSync(movedGate), counted.out.trim() || counted.err.trim())
  check('the moved-gate fixture really leaves the column one short without the gate',
    fs.readdirSync(md).filter((f) => /^w1_i\d\.json$/.test(f)).length === SIDE_CAP - 1)
  fs.rmSync(`${t4}.state.json`, { force: true }); fs.rmSync(t4, { force: true })
  fs.writeFileSync(calls, '')
  run(['open', 'movedGone', t4, 'true'], { DCTR_TEST_PANE_GONE: '1' })
  check('and a moved gate whose pane the server says is gone is dropped by the next open',
    !fs.existsSync(movedGate) && herdrSaw(new RegExp(`^pane get w1:i${SIDE_CAP - 1}$`, 'm')), fs.readFileSync(calls, 'utf8').trim())
  fs.rmSync(gd, { recursive: true, force: true })

  fs.rmSync(md, { recursive: true, force: true })
  if (oldTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = oldTmp
}

console.log('the decision table — every cell, driven, with herdr injected')
{
  // The whole of "may this transcript be replaced?", enumerated. Each row is a cell of the table in
  // the run record. Before this existed the prologue was a chain of predicates nobody had written
  // down, and each round found the next cell by accident.
  const ask = (m) => (id) => m[id] ?? 'unknowable'
  const cell = (name, input, want) => {
    const got = openDecision(input)
    check(name, got.proceed === want.proceed && (want.stale === undefined || JSON.stringify(got.stale) === JSON.stringify(want.stale)),
      `${JSON.stringify(got)} vs ${JSON.stringify(want)}`)
  }

  cell('state file records a LIVE pane -> refuse',
    { stateRecord: { paneId: 'P' }, markerPanes: [], teeBytes: 10, ask: ask({ P: 'live' }) }, { proceed: false })
  cell('state file records a GONE pane -> proceed, and that record is stale',
    { stateRecord: { paneId: 'P' }, markerPanes: [], teeBytes: 10, ask: ask({ P: 'gone' }) }, { proceed: true, stale: ['P'] })
  cell('state file records an UNKNOWABLE pane -> refuse',
    { stateRecord: { paneId: 'P' }, markerPanes: [], teeBytes: 10, ask: ask({ P: 'unknowable' }) }, { proceed: false })
  cell('an invalid state file -> refuse',
    { stateRecord: 'invalid', markerPanes: [], teeBytes: 0, ask: ask({}) }, { proceed: false })
  cell('a marker names a LIVE pane -> refuse',
    { stateRecord: null, markerPanes: ['M'], teeBytes: 10, ask: ask({ M: 'live' }) }, { proceed: false })
  cell('a marker names an UNKNOWABLE pane -> refuse',
    { stateRecord: null, markerPanes: ['M'], teeBytes: 10, ask: ask({ M: 'unknowable' }) }, { proceed: false })
  // THE ROUND-12 DEFECT. A record that answered "gone" is still a record: this used to fall through
  // to "nothing records which pane wrote it" and refuse, after deleting the marker that said so.
  cell('a marker names a GONE pane, transcript non-empty -> proceed, marker stale',
    { stateRecord: null, markerPanes: ['M'], teeBytes: 10, ask: ask({ M: 'gone' }) }, { proceed: true, stale: ['M'] })
  cell('a record answers PARKED, its program running with no pane -> refuse',
    { stateRecord: { paneId: 'P' }, markerPanes: [], teeBytes: 10, ask: ask({ P: 'parked' }) }, { proceed: false })
  cell('several markers, one still live -> refuse',
    { stateRecord: null, markerPanes: ['M1', 'M2'], teeBytes: 10, ask: ask({ M1: 'gone', M2: 'live' }) }, { proceed: false })
  cell('records disagree, the strictest answer wins',
    { stateRecord: { paneId: 'P' }, markerPanes: ['M'], teeBytes: 10, ask: ask({ P: 'gone', M: 'live' }) }, { proceed: false })
  cell('nothing names a pane and the transcript has bytes -> refuse',
    { stateRecord: null, markerPanes: [], teeBytes: 10, ask: ask({}) }, { proceed: false })
  cell('nothing names a pane and there is nothing to lose -> proceed',
    { stateRecord: null, markerPanes: [], teeBytes: 0, ask: ask({}) }, { proceed: true, stale: [] })
  // Clause 3: the decision must not read or write anything. It is handed records, never paths, which
  // is what lets every cell above be driven with no herdr, no pane and no subprocess.
  //
  // The previous form of this clause was `/openDecision\(\{ stateRecord/.test(...) === false || true`.
  // `X === false || true` is true for EVERY X, so it printed ok against any implementation at all,
  // including one that took a path and read it. It reported the method change's central property as
  // pinned while asserting nothing. Assert the property itself: the parameter list, and the absence
  // of any filesystem call in the body.
  {
    const src = openDecision.toString()
    const params = src.slice(src.indexOf('('), src.indexOf(')') + 1)
    check('the decision takes exactly the four injected records, and no path',
      params === '({ stateRecord, markerPanes, teeBytes, ask })', params)
    const fsUse = src.match(/\bfs\.\w+|readFileSync|writeFileSync|existsSync|rmSync|mkdirSync|statePath/g)
    check('the decision touches no filesystem', fsUse === null, fsUse ? fsUse.join(', ') : '')
  }
}

console.log('the shared state helpers the SessionEnd rewrite rests on')
{
  const sd = path.join(tmp, 'seatstate')
  const oldTmp = process.env.TMPDIR
  process.env.TMPDIR = tmp
  const dir = seatsDir('unit-session')
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })

  writeMarker(path.join(dir, 'good.json'), { agent: 'good', paneId: 'w1:g' })
  check('writeMarker leaves a complete record', JSON.parse(fs.readFileSync(path.join(dir, 'good.json'), 'utf8')).paneId === 'w1:g')
  check('and no temp sibling behind it', !fs.readdirSync(dir).some((f) => f.includes('.tmp.')))

  reserveMarker(path.join(dir, 'held.json'))
  check('reserveMarker creates the name', fs.existsSync(path.join(dir, 'held.json')))
  check('and it is parseable the instant it exists, not empty', fs.readFileSync(path.join(dir, 'held.json'), 'utf8') === '{}')
  let twice = false
  try { reserveMarker(path.join(dir, 'held.json')) } catch { twice = true }
  check('and a second reservation of the same name fails, so it is still a mutex', twice)

  fs.writeFileSync(path.join(dir, 'broken.json'), 'not json')
  const partial = liveSeatsPartial('unit-session')
  check('liveSeatsPartial returns the readable seats', partial.seats.length === 2, JSON.stringify(partial.seats))
  check('and names the ones it could not read', partial.unreadable.length === 1 && partial.unreadable[0].endsWith('broken.json'), JSON.stringify(partial.unreadable))
  // Clause 3: prove the fixture really is unreadable, without the reader under test.
  let reallyBad = false
  try { JSON.parse(fs.readFileSync(path.join(dir, 'broken.json'), 'utf8')) } catch { reallyBad = true }
  check('the broken fixture really does not parse', reallyBad)
  fs.rmSync(dir, { recursive: true, force: true })
  if (oldTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = oldTmp
}

console.log('isPaneNotFound is an ANSWER, read exactly, not a string found anywhere')
{
  check('herdr\'s real reply on stderr is an answer', isPaneNotFound({ stderr: '{"error":{"code":"pane_not_found","message":"x"},"id":"cli:pane:get"}' }))
  check('the same code nested under another error is NOT', !isPaneNotFound({ stderr: '{"error":{"code":"transport_error","cause":{"code":"pane_not_found"}}}' }))
  check('the string echoed in a command line is NOT', !isPaneNotFound({ message: 'Command failed: herdr pane get pane_not_found' }))
  check('an empty failure is NOT', !isPaneNotFound({}))
}

console.log('run through a symlinked hooks directory, the launcher still dispatches (ORC7-1)')
{
  // Node resolves symlinks in the main module's URL; a guard comparing the unresolved argv path to it dispatched nothing.
  const linkDir = path.join(tmp, 'linked-hooks'); fs.symlinkSync(HERE, linkDir)
  const r = spawnSync('node', [path.join(linkDir, 'dctr-pane.mjs')], { encoding: 'utf8', timeout: 30000 })
  check('the fixture link is a symlink to this suite\'s hooks directory', fs.lstatSync(linkDir).isSymbolicLink() && fs.realpathSync(linkDir) === fs.realpathSync(HERE))
  check('no arguments through the link print the usage and exit 1', r.status === 1 && r.stderr.includes('usage: dctr-pane.mjs open'), `status ${r.status}: ${r.stderr}`)
}

console.log('both hosts — one table over the fake host, every row in the herdr TUI and in herdr-core (issue #111, phase B)')
{
  const fakeBin = path.join(tmp, 'fakebin'); fs.mkdirSync(fakeBin)
  for (const name of ['herdr', 'herdr-app', 'hc']) fs.writeFileSync(path.join(fakeBin, name), `#!/bin/sh\nexec node ${JSON.stringify(path.join(HERE, 'dctr-host.fake.mjs'))} "$0" "$@"\n`, { mode: 0o755 })
  // script(1) in either argument shape, so the recorder does not depend on this host's own with no terminal on its stdin.
  fs.writeFileSync(path.join(fakeBin, 'script'), '#!/bin/sh\nif [ "$2" = -F ]; then f=$3; shift 3; "$@" >> "$f" 2>&1; else sh -c "$4" >> "$5" 2>&1; fi\n', { mode: 0o755 })
  // A PATH carrying every command the rows need except python3.
  const bare = path.join(tmp, 'barebin'); fs.mkdirSync(bare)
  for (const c of ['sh', 'bash', 'chmod', 'sleep', 'node', 'dirname']) fs.symlinkSync(c === 'node' ? process.execPath : execFileSync('sh', ['-c', `command -v ${c}`], { encoding: 'utf8' }).trim(), path.join(bare, c))
  const ENV = {
    herdr: { TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'S1', HERDR_PANE_ID: 'P1', HERDR_TAB_ID: 'T1' },
    // The leaked TUI variables a core first started from a TUI pane hands every terminal.
    hc: { TERM_PROGRAM: 'ghostty', HC_TERMINAL_ID: 't1', HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w2Z', HERDR_PANE_ID: 'w2Z:p1', HERDR_TAB_ID: 'w2Z:t1' },
  }
  const CREATE = { herdr: { split: 'herdr pane split', tab: 'herdr tab create' }, hc: { split: 'herdr-app do pane.split', tab: 'herdr-app do tab.new' } }
  const LOOK = { herdr: 'herdr pane get', hc: 'herdr-app status' }
  const READ_REC = { herdr: 'herdr pane process-info', hc: 'hc get' }, TYPE = { herdr: 'herdr pane send-text', hc: 'hc attach' }, ENTER = { herdr: 'herdr pane send-keys', hc: 'hc attach' }
  const TAG = { herdr: {}, hc: { host: 'herdr-core' } }, OTHER = { herdr: { host: 'herdr-core', terminal: 't2', recorder: 'r' }, hc: {} }
  let n = 0, W
  /** A fresh model and TMPDIR: session pane P1 in tab T1, a second tab T2 holding P2, `stacked` panes X0.. beside the
   *  session, each with a marker of host `h`. */
  const fresh = (h, stacked = 0, extra = {}) => {
    n += 1
    const dir = path.join(tmp, `both-${n}`); fs.mkdirSync(dir)
    W = { h, dir, state: path.join(dir, 'model'), calls: path.join(dir, 'calls'), md: path.join(dir, 'dctr-panes'), tee: path.join(dir, 'session.log') }
    fs.mkdirSync(W.md)
    const xs = Array.from({ length: stacked }, (_, i) => ({ pane: `X${i}`, terminal: `x${i}` }))
    fs.writeFileSync(W.state, JSON.stringify({ n: 1000 * n, exec: true, focus: { tab: 'T1', pane: 'P1' },
      spaces: [{ id: 'S1', name: 'proj', tabs: [{ id: 'T1', name: '1', panes: [{ pane: 'P1', terminal: 't1' }, ...xs] }, { id: 'T2', name: 'two', panes: [{ pane: 'P2', terminal: 't2' }] }] }],
      terminals: { t1: 'live', t2: 'live', ...Object.fromEntries(xs.map((x) => [x.terminal, 'live'])) }, ...extra }))
    fs.writeFileSync(W.calls, '')
    for (const x of xs) plant(x.pane, { ...TAG[h], tee: `/t/${x.pane}.log` })
  }
  const plant = (paneId, rest) => fs.writeFileSync(path.join(W.md, `${paneId.replace(':', '_')}.json`), JSON.stringify({ paneId, label: paneId, ...rest }))
  const marker = (paneId) => { try { return JSON.parse(fs.readFileSync(path.join(W.md, `${paneId.replace(':', '_')}.json`), 'utf8')) } catch { return null } }
  const model = () => JSON.parse(fs.readFileSync(W.state, 'utf8'))
  const allTabs = () => model().spaces.flatMap((x) => x.tabs)
  const panes = (tab) => allTabs().find((t) => t.id === tab)?.panes ?? []
  const callsOf = () => fs.readFileSync(W.calls, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  const count = (what) => callsOf().filter((c) => `${c.bin} ${c.args.join(' ')}`.startsWith(what)).length
  const creates = () => count(CREATE[W.h].split) + count(CREATE[W.h].tab)
  const go = (args, { fail = {}, ...env } = {}) => {
    const r = spawnSync('node', [LAUNCHER, ...args], { encoding: 'utf8', timeout: 60000, cwd: tmp, env: (() => {
      const e = { ...process.env, PATH: `${fakeBin}:${process.env.PATH}`, ...ENV[W.h], TMPDIR: W.dir, CLAUDE_CODE_SESSION_ID: 'both', DCTR_VIEW_REQUEST_DIR: '',
        DCTR_FAKE_STATE: W.state, DCTR_FAKE_CALLS: W.calls, DCTR_FAKE_OWNER: String(process.pid), DCTR_FAKE_FAIL: JSON.stringify(fail), DCTR_FAKE_TEE: W.tee, DCTR_FAKE_FAIL_IN_PANE: '{}', ...env }
      for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k]
      return e
    })() })
    return { code: r.status, out: r.stdout, err: r.stderr }
  }
  const readState_ = () => { try { return JSON.parse(fs.readFileSync(`${W.tee}.state.json`, 'utf8')) } catch { return null } }
  const putState = (o) => fs.writeFileSync(`${W.tee}.state.json`, JSON.stringify(o))
  const teeText = () => { try { return fs.readFileSync(W.tee, 'utf8') } catch { return null } }
  const OLD = 'the last session, which nothing may lose\n'
  /** A session already open in P2, profiled and the agent's, with nothing unread. */
  const ready = (over = {}) => {
    fs.writeFileSync(W.tee, 'banner\n')
    putState({ paneId: 'P2', tee: W.tee, label: 'r', owner: 'agent', cursor: 7, profile: 'x'.repeat(120), ...(W.h === 'hc' ? { ...TAG.hc, terminal: 't2', recorder: 'script r' } : {}), ...over })
    if (W.h === 'hc') { const m = model(); m.spaces[0].tabs[1].panes[0].argv = ['sh', '-c', 'script r']; fs.writeFileSync(W.state, JSON.stringify(m)) }
  }
  const typedInto = () => (W.h === 'hc' ? (() => { try { return fs.readFileSync(`${W.state}.t2.typed`, 'utf8') } catch { return null } })() : callsOf().find((c) => c.args[1] === 'send-text')?.args[3] ?? null)
  const reap = () => { for (const x of allTabs().flatMap((t) => t.panes)) if (x.pid) try { process.kill(-x.pid, 'SIGKILL') } catch { /* gone */ } }
  const raw = (b, a, fail = {}) => spawnSync(path.join(fakeBin, b), a, { encoding: 'utf8', env: { ...process.env, DCTR_FAKE_STATE: W.state, DCTR_FAKE_CALLS: W.calls, DCTR_FAKE_FAIL: JSON.stringify(fail) } })
  const CONNECT = 'echo "it\'s a banner"; sleep 60'
  const TABLE = [
    { row: 'open splits right beside the session, shows its label, records the pane and its host, and empties the last transcript',
      run(h) {
        fs.writeFileSync(W.tee, OLD); fs.chmodSync(W.tee, 0o644)
        putState({ paneId: 'GONE', tee: W.tee, label: 'x', owner: 'user', cursor: 0, ...(h === 'hc' ? { ...TAG.hc, terminal: 't9', recorder: 'r' } : {}) })
        return go(['open', "r'1", W.tee, CONNECT])
      },
      ok(r, h) {
        const x = panes('T1')[1], m = marker(x?.pane), s = readState_()
        const shown = h === 'hc' ? fs.readFileSync(`${W.state}.${x?.pane}.out`, 'utf8').split('\n')[0] === "r'1" : x?.name === "r'1"
        return r.code === 0 && x?.split === 'right' && shown && model().focus.pane === 'P1' && r.out.includes("it's a banner") && !r.out.includes('last session') && teeText().includes("it's a banner") && !teeText().includes('last session') &&
          (fs.statSync(W.tee).mode & 0o777) === 0o600 && m?.tee === W.tee && m.tabId === null && s.owner === 'user' && s.cursor === 0 && s.paneId === x.pane &&
          (h === 'hc' ? m.host === 'herdr-core' && m.terminal === x.terminal && s.host === 'herdr-core' && s.terminal === x.terminal && s.recorder === x.argv[2]
            : !('host' in m) && !('terminal' in m) && !('host' in s) && !('recorder' in s))
      } },
    { row: 'five panes beside the session: open stacks down; six: it takes a named, unfocused tab in the session\'s space whose marker holds no slot',
      run(h) {
        fresh(h, SIDE_CAP - 1); const five = go(['open', 'six', W.tee, CONNECT]), down = panes('T1').filter((x) => x.split).map((x) => x.split); reap()
        fresh(h, SIDE_CAP); const six = go(['open', 'seven', W.tee, CONNECT])
        return { five, down, six }
      },
      ok: ({ five, down, six }) => {
        const tab = allTabs().find((t) => t.name === 'seven'), m = marker(tab?.panes[0].pane)
        return five.code === 0 && JSON.stringify(down) === '["down"]' && six.code === 0 && six.out.includes(`overflow=tab ${tab?.id}`) && panes('T1').length === SIDE_CAP + 1 && m?.tabId === tab.id && !isSideSeat(m) && readState_().recorder === tab.panes[0].argv?.[2] && model().focus.pane === 'P1'
      } },
    { row: 'a contained session, and a shell with no session id, refuse every host subcommand with no host call at all',
      run() {
        ready()
        const c = [['open', 'x', path.join(W.dir, 'c.log'), CONNECT], ['type', W.tee, 'x'], ['enter', W.tee]].map((a) => go(a, { DCTR_VIEW_REQUEST_DIR: W.dir }))
        return { c, none: go(['open', 'x', path.join(W.dir, 'c.log'), CONNECT], { CLAUDE_CODE_SESSION_ID: undefined, CODEX_SESSION_ID: undefined }) }
      },
      ok: ({ c, none }) => c.every((r) => r.code === 1 && /contained session/.test(r.err)) && /no CLAUDE_CODE_SESSION_ID/.test(none.err) && callsOf().length === 0 },
    { row: 'a create call that failed opens nothing twice: the transcript is whole, no marker, one create, and no tab in its place',
      run(h) { const t = path.join(W.dir, 'old.log'); fs.writeFileSync(t, OLD)
        fs.writeFileSync(`${t}.state.json`, JSON.stringify({ paneId: 'GONE', tee: t, label: 'x', owner: 'user', cursor: 0, ...(h === 'hc' ? { ...TAG.hc, terminal: 't9', recorder: 'r' } : {}) }))
        const r = go(['open', 'x', t, CONNECT], { fail: { [CREATE[h].split]: 'transport' } }); return { r, t } },
      ok: ({ r, t }, h) => r.code === 1 && fs.readFileSync(t, 'utf8') === OLD && creates() === 1 && fs.readdirSync(W.md).length === 0 && (h === 'hc' ? /was not tried again/.test(r.err) : /nothing was opened/.test(r.err)) },
    { row: 'a split or a tab whose create call failed after it existed is made once, never retried, and on herdr-core the refusal says it may exist',
      run(h) {
        const a = go(['open', 'x', W.tee, CONNECT], { fail: { [CREATE[h].split]: 'after' } }), one = creates(); reap()
        fresh(h, SIDE_CAP); const b = go(['open', 'x', W.tee, CONNECT], { fail: { [CREATE[h].tab]: 'after' } })
        return { a, one, b, two: creates(), state: readState_() }
      },
      ok: ({ a, one, b, two, state }, h) => a.code === 1 && b.code === 1 && one === 1 && two === 1 && !state && (h === 'hc' ? [a, b].every((r) => /may exist all the same/.test(r.err) && /first line is "x"/.test(r.err)) : /nothing was opened/.test(a.err)) },
    { row: 'a tab made whose pane cannot be named is reported as on screen and recorded nowhere, and no state is written',
      // herdr-core only: the TUI's reply names its root pane. The TUI half runs the same open with no fault.
      run(h) { fresh(h, SIDE_CAP, h === 'hc' ? { lsJunk: [{ nopane: `P${1000 * (n + 1) + 2}` }] } : {}); return go(['open', 'x', W.tee, CONNECT]) },
      ok: (r, h) => (h === 'hc' ? r.code === 1 && /pane in tab T\d+ was created and then the open failed \(its tab was made and the pane in it could not be read\)/.test(r.err) && !readState_() && creates() === 1 : r.code === 0) },
    { row: 'a session whose own pane cannot be named places nothing',
      run(h) { return go(['open', 'x', W.tee, CONNECT], h === 'hc' ? { fail: { 'herdr-app ls': 'transport' } } : { HERDR_PANE_ID: undefined }) },
      ok: (r, h) => r.code === 1 && (h === 'hc' ? /could not place this terminal/ : /no HERDR_PANE_ID/).test(r.err) && creates() === 0 },
    { row: 'a layout that could not be read, or is partial, places nothing',
      run(h) { fs.writeFileSync(W.tee, ''); const m = model(); m.lsJunk = h === 'hc' ? [{ tab: 'T2' }] : []; fs.writeFileSync(W.state, JSON.stringify(m)); return go(['open', 'x', W.tee, CONNECT], { fail: h === 'hc' ? {} : { 'herdr pane layout': 'empty' } }) },
      ok: (r) => r.code === 1 && /not splitting blind/.test(r.err) && creates() === 0 },
    { row: 'a transcript a live pane records, by its state file or by a marker, is refused and kept whole; a lookup that failed or answered nothing is refused as not looked up',
      run(h) {
        const rec = { paneId: 'P2', tee: W.tee, label: 'x', owner: 'user', cursor: 0, ...(h === 'hc' ? { ...TAG.hc, terminal: 't2', recorder: 'r' } : {}) }
        fs.writeFileSync(W.tee, OLD); putState(rec)
        const open = (o) => go(['open', 'x', W.tee, CONNECT], o)
        const live = open(), failed = open({ fail: { [LOOK[h]]: 'transport' } }), empty = open({ fail: { [LOOK[h]]: 'empty' } })
        fs.rmSync(`${W.tee}.state.json`); plant('P2', { ...TAG[h], tee: W.tee })
        return { live, failed, empty, marked: open() }
      },
      ok: ({ live, failed, empty, marked }) => [live, marked].every((r) => /recorded by live pane P2/.test(r.err)) && [failed, empty].every((r) => r.code === 1 && /could not be looked up/.test(r.err)) && teeText() === OLD && marker('P2') && creates() === 0 },
    { row: 'the sweep takes this host\'s markers whose pane is gone, a tab\'s too, and keeps one it could not look up, one that is live elsewhere and the other host\'s',
      run(h) {
        // P1: is the session pane's workspace as a TUI pane id spells it; OTHERWS is a pane of another one.
        const all = ['P1:GONE', 'P1:GONETAB', 'P1:LIVE', 'P1:FOREIGN', 'OTHERWS']
        const m = model(); m.spaces[0].tabs[1].panes.push({ pane: 'P1:LIVE', terminal: 't3' }); fs.writeFileSync(W.state, JSON.stringify(m))
        plant(all[0], { ...TAG[h], tee: '/t/a' }); plant(all[1], { ...TAG[h], tabId: 'T9', tee: '/t/b' }); plant(all[2], { ...TAG[h], tee: '/t/c' }); plant(all[3], { ...OTHER[h], tee: '/t/d' }); plant(all[4], { ...TAG[h], tee: '/t/e' })
        const blind = h === 'hc' ? null : go(['open', 'x', path.join(W.dir, 'b.log'), CONNECT], { fail: { 'herdr pane get': 'transport' } })
        const empty = h === 'hc' ? null : go(['open', 'x', path.join(W.dir, 'c.log'), CONNECT], { fail: { 'herdr pane get': 'empty' } })
        const kept = all.filter(marker).length
        return { r: go(['open', 'x', W.tee, CONNECT]), blind, empty, kept, left: all.filter(marker) }
      },
      // herdr-core's one listing answers both the layout and the lookup, and one it cannot read places nothing at all. Its
      // ids are global, so a marker of another space is its to look up.
      ok: ({ r, kept, left }, h) => r.code === 0 && kept === 5 && JSON.stringify(left) === JSON.stringify(['P1:LIVE', 'P1:FOREIGN', ...(h === 'hc' ? [] : ['OTHERWS'])]) },
    { row: 'a transcript the other host recorded is refused, never looked up and never swept, and its session is not typed into',
      run(h) {
        fs.writeFileSync(W.tee, OLD); putState({ paneId: 'GONE', tee: W.tee, label: 'x', owner: 'agent', cursor: 0, profile: 'x', ...OTHER[h] })
        const byState = go(['open', 'x', W.tee, CONNECT])
        fs.rmSync(`${W.tee}.state.json`); plant('GONE', { ...OTHER[h], tee: W.tee })
        const byMarker = go(['open', 'x', W.tee, CONNECT])
        const looked = count('herdr pane get GONE')
        ready(OTHER[h].host ? OTHER[h] : { host: undefined, terminal: undefined, recorder: undefined })
        const before = callsOf().length
        return { byState, byMarker, looked, type: go(['type', W.tee, 'x']), enter: go(['enter', W.tee]), quiet: callsOf().length === before, read: go(['read', W.tee]) }
      },
      ok: ({ byState, byMarker, looked, type, enter, quiet, read }) => [byState, byMarker].every((r) => r.code === 1 && /other terminal host opened GONE/.test(r.err)) && looked === 0 && marker('GONE') && creates() === 0 && [type, enter].every((r) => r.code === 1 && /this session was opened in/.test(r.err)) && quiet && read.code === 0 },
    { row: 'type types exactly the text with no Enter, enter sends Enter alone, once',
      run() { ready(); const text = 'echo "$HOME" | cat_x:(~+) &*'; const t = go(['type', W.tee, text]), at = typedInto(), keys = count('herdr pane send-keys'); return { t, text, at, keys, e: go(['enter', W.tee]), then: typedInto(), after: count('herdr pane send-keys') } },
      ok: ({ t, text, at, keys, e, then, after }, h) => t.code === 0 && /ENTER NOT SENT/.test(t.out) && at === text && keys === 0 && e.code === 0 && (h === 'hc' ? then === `${text}\r` && count('hc attach') === 2 : after === 1) },
    { row: 'type and enter refuse on unread output, the user\'s pane, no profile, a control character, an exited recorder and a lookup that failed, with nothing sent',
      run(h) {
        const each = (over, args = [['type', W.tee, 'x'], ['enter', W.tee]], o = {}) => { ready(over); return args.map((a) => go(a, o)) }
        const unread = each({ cursor: 0 }), user = each({ owner: 'user' }), bare_ = each({ profile: undefined }), cr = each({}, [['type', W.tee, 'a\rb']]), lost = each({}, undefined, { fail: { [READ_REC[h]]: 'transport' } }), blank = each({}, undefined, { fail: { [READ_REC[h]]: 'empty' } })
        ready(); const m = model(); m.recorderGone = true; fs.writeFileSync(W.state, JSON.stringify(m))
        const exited = [['type', W.tee, 'x'], ['enter', W.tee]].map((a) => go(a))
        return { unread, user, bare_, cr, lost, blank, exited }
      },
      ok: (r) => Object.entries({ unread: /unread output/, user: /the pane is the user's/, bare_: /no platform profile/, cr: /control characters/, lost: /cannot read the pane's processes/, blank: /cannot read the pane's processes/, exited: /recorder has exited/ })
        .every(([k, re]) => r[k].every((x) => x.code === 1 && re.test(x.err))) && count(TYPE[W.h]) === 0 && count(ENTER[W.h]) === 0 },
    { row: 'a write whose call failed is reported as maybe sent, is sent once, and leaves the state as it was; only an attach that never happened says nothing was typed',
      run(h) {
        ready(); const before = fs.readFileSync(`${W.tee}.state.json`, 'utf8')
        const never = go(['type', W.tee, 'x'], { fail: { [TYPE[h]]: 'transport' } }), one = count(TYPE[h])
        const late = go(['type', W.tee, 'abc'], { fail: { [TYPE[h]]: h === 'hc' ? 'after' : 'transport' } }), two = count(TYPE[h])
        const noKey = go(['enter', W.tee], { fail: { [ENTER[h]]: 'transport' } }), three = count(ENTER[h])
        const key = go(['enter', W.tee], { fail: { [ENTER[h]]: h === 'hc' ? 'after' : 'transport' } })
        return { never, one, late, two, noKey, three, key, keys: count(ENTER[h]), same: fs.readFileSync(`${W.tee}.state.json`, 'utf8') === before }
      },
      ok: ({ never, one, late, two, noKey, three, key, keys, same }, h) => [never, late, noKey, key].every((r) => r.code === 1) && /may have been typed/.test(late.err) && /`read`/.test(late.err) && /may have been sent/.test(key.err) &&
        (h === 'hc' ? /nothing was typed/.test(never.err) : /may have been typed/.test(never.err)) && (h === 'hc' ? /nothing was sent/ : /may have been sent/).test(noKey.err) && one === 1 && two === 2 && three === (h === 'hc' ? 3 : 1) && keys === three + 1 && same },
    { row: 'output that arrives while the text is being attached is never typed over: nothing is typed, the state is as it was, the next read shows it, and a quiet session is typed into; a transcript that vanishes refuses',
      // The TUI types in one call, with nothing to attach: its half is the same writes with no fault.
      run(h) {
        ready(); const before = fs.readFileSync(`${W.tee}.state.json`, 'utf8')
        const f = (n) => ({ fail: h === 'hc' ? { 'hc attach': n } : {} })
        const over = go(['type', W.tee, 'x'], f('output')), at = typedInto(), same = fs.readFileSync(`${W.tee}.state.json`, 'utf8') === before
        const shown = go(['read', W.tee]), quiet = go(['type', W.tee, 'y']), then = typedInto()
        const lost = go(['type', W.tee, 'z'], f('vanish'))
        return { over, at, same, shown, quiet, then, lost, gone: !fs.existsSync(W.tee) }
      },
      ok: ({ over, at, same, shown, quiet, then, lost, gone }, h) => quiet.code === 0 && (h === 'hc'
        ? over.code === 1 && /nothing was typed/.test(over.err) && /while attaching/.test(over.err) && at === null && same && /---\(more\)---/.test(shown.out) && then === 'y' && lost.code === 1 && /nothing was typed/.test(lost.err) && gone && typedInto() === 'y'
        : over.code === 0 && lost.code === 0) },
    { row: 'output that arrives while Enter is being attached stops it: nothing is sent, the state is as it was, the next read shows it, and a quiet session gets its Enter; the herdr TUI sends its key as it always did',
      run(h) {
        ready(); const before = fs.readFileSync(`${W.tee}.state.json`, 'utf8')
        const over = go(['enter', W.tee], { fail: h === 'hc' ? { 'hc attach': 'output' } : {} }), at = typedInto(), same = fs.readFileSync(`${W.tee}.state.json`, 'utf8') === before
        return { over, at, same, shown: go(['read', W.tee]), quiet: go(['enter', W.tee]), then: typedInto(), keys: count('herdr pane send-keys P2 enter') }
      },
      ok: ({ over, at, same, shown, quiet, then, keys }, h) => quiet.code === 0 && (h === 'hc'
        ? over.code === 1 && /nothing was sent/.test(over.err) && /then `enter` again/.test(over.err) && at === null && same && /---\(more\)---/.test(shown.out) && then === '\r'
        : over.code === 0 && keys === 2) },
    { row: 'a transcript whose pane is gone but whose terminal still runs (a parked pane) is refused and kept whole, and the sweep keeps its marker; a finished or removed terminal is gone, a failed look refuses; the herdr TUI has no park and reads the pane gone',
      run(h) {
        const T = h === 'hc' ? { ...TAG.hc, terminal: 't2', recorder: 'r' } : {}
        const set = (st) => { const m = model(); m.terminals.t2 = st; fs.writeFileSync(W.state, JSON.stringify(m)) }
        const open = (tee = W.tee, o) => { const r = go(['open', 'x', tee, CONNECT], o); reap(); return r }
        fs.writeFileSync(W.tee, OLD); putState({ paneId: 'P2', tee: W.tee, label: 'x', owner: 'user', cursor: 0, ...T })
        if (h === 'hc') raw('herdr-app', ['do', 'terminal.park', '--terminal', 't2']); else raw('herdr', ['pane', 'close', 'P2'])
        const byState = open(), text1 = teeText()
        const mt = path.join(W.dir, 'marked.log'); plant('P1:PARK', { ...T, tee: mt }); fs.writeFileSync(mt, OLD)
        const byMarker = open(mt), text2 = fs.readFileSync(mt, 'utf8'), blind = open(mt, { fail: { 'hc get': 'transport' } })
        plant('P1:PARK', { ...T, tee: path.join(W.dir, 'parked.log') })
        const sweep = open(path.join(W.dir, 'other.log')), kept = Boolean(marker('P1:PARK'))
        // With hc unable to answer, the sweep keeps the marker too, and its own session opens all the same.
        const sweepBlind = open(path.join(W.dir, 'blind.log'), { fail: { 'hc get': 'transport' } }), keptBlind = Boolean(marker('P1:PARK'))
        const over = ['finished', 'removed', 'bare'].map((how, i) => {
          const tee = path.join(W.dir, `over-${i}.log`); fs.writeFileSync(tee, OLD)
          if (how === 'bare') set('live'); else set(how)
          // 'bare' names no terminal, so only its pane can be asked about.
          plant('P1:PARK', how === 'bare' ? { ...TAG[h], tee } : { ...T, tee })
          return open(tee).code === 0 && !marker('P1:PARK')
        })
        return { byState, text1, byMarker, text2, blind, sweep, kept, sweepBlind, keptBlind, over }
      },
      ok: (r, h) => r.over.every(Boolean) && r.sweep.code === 0 && (h === 'hc'
        ? [r.byState, r.byMarker].every((x) => x.code === 1 && /still running/.test(x.err) && /no pane shows it/.test(x.err)) && r.text1 === OLD && r.text2 === OLD && r.blind.code === 1 && /could not be looked up/.test(r.blind.err) && r.kept && r.sweepBlind.code === 0 && r.keptBlind
        : r.byState.code === 0 && r.byMarker.code === 0 && !r.kept) },
    { row: 'a split answered with no pane id is reported as made and recorded nowhere, naming no tab that was never made',
      run(h) { return go(['open', 'x', W.tee, CONNECT], { fail: { [CREATE[h].split]: 'noid' } }) },
      ok: (r, h) => r.code === 1 && !/tab null|undefined/.test(r.err) && creates() === 1 && !readState_() && fs.readdirSync(W.md).length === 0 && (h === 'hc' ? /may exist all the same/ : /was created and then the open failed \(the split was answered with no pane id\)/).test(r.err) },
    { row: 'a text over 1000 bytes is refused on herdr-core with nothing typed, naming the limit; the herdr TUI types it',
      run() { ready(); return { long: go(['type', W.tee, 'y'.repeat(1001)]), at: typedInto() } },
      ok: ({ long, at }, h) => (h === 'hc' ? long.code === 1 && /1000 bytes/.test(long.err) && /shorter pieces/.test(long.err) && at === null && count('hc attach') === 0 : long.code === 0 && at?.length === 1001) },
    { row: 'with no python3, herdr-core refuses to open, type or enter and names it, placing and sending nothing; the herdr TUI needs none',
      run() { ready(); const PATH = `${fakeBin}:${bare}`; const t = path.join(W.dir, 'p.log'); return { enter: go(['enter', W.tee], { PATH }), type: go(['type', W.tee, 'x'], { PATH }), open: go(['open', 'x', t, CONNECT], { PATH }) } },
      ok: ({ enter, type, open }, h) => (h === 'hc' ? [enter, type, open].every((r) => r.code === 1 && /python3/.test(r.err)) && creates() === 0 && typedInto() === null && /nothing was sent/.test(enter.err) : enter.code === 0 && type.code === 0 && open.code === 0) },
    { row: 'a pane whose recorder never empties the transcript is refused on herdr-core: the last session is not shown as this one\'s and no state is written; the herdr TUI empties it itself and opens',
      // `exec` off is a pane whose program never ran.
      run(h) {
        const m = model(); m.exec = false; fs.writeFileSync(W.state, JSON.stringify(m))
        fs.writeFileSync(W.tee, OLD); putState({ paneId: 'GONE', tee: W.tee, label: 'x', owner: 'user', cursor: 0, ...(h === 'hc' ? { ...TAG.hc, terminal: 't9', recorder: 'r' } : {}) })
        return go(['open', 'x', W.tee, CONNECT])
      },
      ok: (r, h) => !r.out.includes('last session') && Boolean(marker(panes('T1')[1]?.pane)) && (h === 'hc' ? r.code === 1 && /its recorder has not started/.test(r.err) && readState_().paneId === 'GONE' && teeText() === OLD
        : r.code === 0 && readState_().paneId === panes('T1')[1].pane && teeText() === '') },
    { row: 'open into a tab whose foreground names the recorder late returns once it does, so a type straight after goes through; the herdr TUI looks up no recorder at open',
      run(h) {
        const lag = ['none', 'shell', 'shell']
        fresh(h, SIDE_CAP, h === 'hc' ? { lag } : {})
        const open = go(['open', 'late', W.tee, CONNECT]), looked = count(READ_REC[h]), left = model().lag?.length ?? 0
        const steps = [['own', W.tee, 'agent'], ['read', W.tee], ['profile', W.tee, 'x'.repeat(120)], ['type', W.tee, 'x']].map((a) => go(a))
        return { open, looked, left, steps }
      },
      ok: ({ open, looked, left, steps }, h) => open.code === 0 && /overflow=tab/.test(open.out) && left === 0 && looked === (h === 'hc' ? 4 : 0) && steps.every((r) => r.code === 0) },
    { row: 'open on a connection that ends at once, or whose recorder cannot be looked up, shows its output and writes its state within the bound; the herdr TUI does as it always did',
      run(h) {
        const t0 = Date.now(), one = (o) => { const r = go(['open', 'brief', W.tee, 'echo refused'], o); return { r, s: readState_() } }
        fresh(h, 0, { recorderGone: true }); const ended = one({}); reap()
        fresh(h); const failed = one({ fail: { [READ_REC[h]]: 'transport' } }); reap()
        fresh(h); const empty = one({ fail: { [READ_REC[h]]: 'empty' } })
        return { all: [ended, failed, empty], ms: Date.now() - t0 }
      },
      ok: ({ all, ms }) => ms < 55000 && all.every(({ r, s }) => r.code === 0 && /refused/.test(r.out) && /owner=user/.test(r.out) && s?.owner === 'user') },
    { row: 'a herdr-core record that names no terminal or no recorder is refused before any host call',
      run(h) { const bad = (over) => { ready(h === 'hc' ? over : { host: 'herdr-core', terminal: 't2', recorder: 'r', ...over }); return go(['type', W.tee, 'x']) }; return [bad({ terminal: '' }), bad({ recorder: undefined })] },
      ok: (rs) => rs.every((r) => r.code === 1 && /names no terminal or no recorder/.test(r.err)) && callsOf().length === 0 },
  ]
  for (const t of TABLE) {
    const res = {}
    for (const h of ['herdr', 'hc']) {
      fresh(h)
      const r = t.run(h)
      let ok = false
      try { ok = Boolean(t.ok(r, h)) } catch (e) { r.threw = e.message }
      const bins = new Set(callsOf().map((c) => c.bin))
      const own = h === 'hc' ? !bins.has('herdr') : !bins.has('herdr-app') && !bins.has('hc')
      res[h] = ok && own ? true : JSON.stringify({ ok, own, r }).slice(0, 1500)
      reap()
    }
    check(`${t.row} — in both hosts, each calling only its own`, res.herdr === true && res.hc === true, JSON.stringify(res))
  }

  // The last row's and the python3 row's fixtures, and the fake's own answers the rows stand on, with no launcher.
  fresh('hc')
  check('the no-python3 PATH really has none', spawnSync('python3', ['-V'], { env: { ...process.env, PATH: `${fakeBin}:${bare}` } }).error?.code === 'ENOENT')
  check('the fake really answers an unlisted pane as gone, a failed status on exit 1 and an empty one as {}',
    !JSON.parse(raw('herdr-app', ['ls']).stdout).spaces[0].tabs.some((t) => t.terminals.some((x) => x.pane === 'GONE')) && raw('herdr', ['pane', 'get', 'GONE']).status === 1 && raw('herdr-app', ['status'], { 'herdr-app status': 'transport' }).status === 1 && raw('herdr-app', ['status'], { 'herdr-app status': 'empty' }).stdout.trim() === '{}')
  check('the fake\'s recorder is really the foreground program until `recorderGone`, in both hosts', (() => {
    const read = () => [JSON.parse(raw('herdr', ['pane', 'process-info', '--pane', 'P2']).stdout).result.process_info.foreground_processes[0].name, JSON.parse(raw('hc', ['get', 't2']).stdout).foreground.argv[0]]
    const m = model(); m.spaces[0].tabs[1].panes[0].argv = ['sh', '-c', 'script r']; fs.writeFileSync(W.state, JSON.stringify(m))
    const a = read(); m.recorderGone = true; fs.writeFileSync(W.state, JSON.stringify(m)); const b = read()
    return JSON.stringify([a, b]) === '[["script","sh"],["zsh","/bin/zsh"]]'
  })())
  check('the fake\'s late foreground is really missing, then the shell, then the launched line, proved without the launcher', (() => {
    const m = model(); delete m.recorderGone; m.lag = ['none', 'shell']; fs.writeFileSync(W.state, JSON.stringify(m))
    return JSON.stringify([1, 2, 3].map(() => JSON.parse(raw('hc', ['get', 't2']).stdout).foreground?.argv[0] ?? null)) === '[null,"/bin/zsh","sh"]'
  })())
  const order = fs.mkdtempSync(path.join(tmp, 'emptied-')), f = path.join(order, 't'); fs.writeFileSync(f, OLD)
  const ino = fs.statSync(f, { bigint: true }).mtimeNs; spawnSync('sh', ['-c', `: > '${f}'`])
  check('emptying a transcript really moves its modification time, which is what open waits for', fs.statSync(f, { bigint: true }).mtimeNs !== ino && fs.statSync(f).size === 0)
}

fs.rmSync(tmp, { recursive: true, force: true })
console.log(failures ? `\n${failures} FAILED` : '\nall clauses passed')
process.exit(failures ? 1 : 0)
