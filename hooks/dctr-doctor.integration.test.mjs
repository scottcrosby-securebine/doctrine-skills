// node:test suite running hooks/dctr-doctor.mjs, the doctor, as a process: its --save argument, and its cleanup when it
// is interrupted. Ported from the process clauses of the old dctr-doctor.selftest.mjs, in their order; the doctor's
// decisions are tested in process by hooks/dctr-doctor.test.mjs. No live host. The two --save tests run the doctor with
// a PATH holding only sh, in a dir under os.tmpdir(). Every RUNS row but spawnFail (whose herdr cannot start) runs it
// with a stub herdr on its PATH that plays the server (a shell holding a child, neither ever stopped by `server stop`, and, in the runs whose row sets orphan,
// an orphan re-parented away from it), a stub claude or codex that answers --version, and the system tools linked into
// a dir under os.tmpdir() without herdr, codex or claude, with fake credentials in a scratch HOME; each run's own files
// go under a dir this file makes in /tmp and removes, also when the run throws. Each run is interrupted while the drive
// waits for the host, unless its row says otherwise. What it left running is read from /proc where the host has it and
// from the pids the stub recorded; before the run returns, every process still carrying its marker, where /proc shows
// it, and every recorded pid still running one of that run's stub commands is killed.
//
// A test title names the doctor run (its RUNS row, or the arguments it is started with) and the outcome the test
// asserts for it; a title starting "fixture proof" names a fixture and the fact the test reads from it without the
// doctor's own judgement (the stub's records, ps, the file system).

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a case means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { shq } from './dctr-naming.mjs'

const DOCTOR = path.join(import.meta.dirname, 'dctr-doctor.mjs')

// --save takes no path: it writes inside the run's scratch dir only. The doctor runs with a PATH holding only
// sh, so a doctor that took the path would stop at its prerequisites, never reaching a host.
const shOnly = (fn) => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-doctor-st-'))
  try { fs.symlinkSync('/bin/sh', path.join(bin, 'sh')); return fn(bin) } finally { fs.rmSync(bin, { recursive: true, force: true }) }
}
test('dctr-doctor.mjs --save <path>, PATH holding only sh: exit 2, the usage line naming --save with no FILE on stderr, nothing written at the path', () => shOnly((bin) => {
  const outside = path.join(bin, 'outside.json')
  const r = spawnSync(process.execPath, [DOCTOR, '--save', outside], { encoding: 'utf8', env: { PATH: bin, HOME: bin, TMPDIR: bin }, timeout: 30000 })
  assert.equal(r.status, 2, r.stderr)
  assert.match(r.stderr, /^usage: .*--save\b(?! FILE)/)
  assert.equal(fs.existsSync(outside), false)
}))
test('dctr-doctor.mjs --save, PATH holding only sh: exit 2, "cannot run: no herdr on PATH"', () => shOnly((bin) => {
  const r = spawnSync(process.execPath, [DOCTOR, '--save'], { encoding: 'utf8', env: { PATH: bin, HOME: bin, TMPDIR: bin }, timeout: 30000 })
  assert.equal(r.status, 2, r.stderr)
  assert.match(r.stderr, /cannot run: no herdr on PATH/)
}))

// R2-B8: an interrupted doctor stops what it started and removes its scratch dir, which holds copies of the user's
// credentials, on a host with /proc and on one without (macOS, here /proc made unreadable to the doctor alone).
// The server also starts, unless STUB_TREE is empty, a child in a session of its own: in the server's tree and out of its
// process group, so, where no /proc shows its marker, only the ps walk of that tree stops it; and a child that leaves its tree and drops the run marker
// while staying in its process group, so only the group kill stops it. The orphan is in a session of its own too, so neither the
// tree nor the group reaches it and only the /proc scan does.
// Each sleep the stub starts carries the run's STUB_TAG as its fraction (sleep 301.<tag>), so its command names the run
// that started it. The stub's own settings (STUB_DIR, STUB_SAVE, STUB_ORPHAN, STUB_TREE, STUB_TAG) are written into the script, since the doctor passes
// none of them through to it; the server records the environment it was started with, and `environ`
// prints the one the stub is run with.
const STUB_HERDR = `#!/bin/sh
echo "$*" >> "$STUB_DIR/calls"
case "$1" in
  --version) echo "herdr 0.0.0-stub" ;;
  environ) env ;;
  server) [ "$2" = stop ] && exit 0
    env > "$STUB_DIR/env"; ls -ld "$XDG_RUNTIME_DIR" > "$STUB_DIR/runtime" 2>&1
    mkdir -p "$XDG_CONFIG_HOME/herdr" && : > "$XDG_CONFIG_HOME/herdr/herdr.sock"
    [ -n "$STUB_SAVE" ] && echo '{}' > "$DCTR_DOCTOR_RUN/observations.json"
    [ -n "$STUB_ORPHAN" ] && ( perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' sleep "301.$STUB_TAG" & echo $! > "$STUB_DIR/orphan.pid" )
    [ -n "$STUB_TREE" ] && { perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' sleep "302.$STUB_TAG" & echo $! > "$STUB_DIR/tree.pid"; }
    [ -n "$STUB_TREE" ] && ( env -u DCTR_DOCTOR_RUN sleep "303.$STUB_TAG" & echo $! > "$STUB_DIR/group.pid" )
    echo "$DCTR_DOCTOR_RUN" > "$STUB_DIR/root"; sleep "300.$STUB_TAG" & echo "$$ $!" > "$STUB_DIR/server.pid"; wait ;;
  integration) if [ "$3" = codex ]; then mkdir -p "$CODEX_HOME"; else mkdir -p "$CLAUDE_CONFIG_DIR" && echo '{}' > "$CLAUDE_CONFIG_DIR/settings.json"; fi ;;
  workspace) echo '{"result":{"root_pane":{"pane_id":"p1"}}}' ;;
  *) echo '{}' ;;
esac
`
const NO_PROC = 'data:text/javascript,' + encodeURIComponent(`import fs from 'node:fs'
const gone = (p) => { if (String(p).startsWith('/proc')) { const e = new Error('ENOENT: no /proc'); e.code = 'ENOENT'; throw e } }
const rd = fs.readdirSync, rf = fs.readFileSync
fs.readdirSync = (p, ...a) => { gone(p); return rd(p, ...a) }
fs.readFileSync = (p, ...a) => { gone(p); return rf(p, ...a) }`)
// A /proc for a host without one: it lists the pid the stub server recorded for its orphan, while ps shows that pid
// running the run's tagged sleep 301, and gives that pid the environment entry the orphan really inherits, the run's
// marker, and nothing else. FAKE_PROC_STUB is read when the
// module loads, before the doctor replaces its environment.
const FAKE_PROC = 'data:text/javascript,' + encodeURIComponent(`import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
const stub = process.env.FAKE_PROC_STUB, rd = fs.readdirSync, rf = fs.readFileSync
// The recorded pid, only while ps shows it running this run's tagged sleep 301, so a reused pid is never listed.
const orphan = () => { try { const pid = rf(stub + '/orphan.pid', 'utf8').trim(), r = spawnSync('ps', ['-o', 'command=', '-p', pid], { encoding: 'utf8' }); return r.status === 0 && r.stdout.trim() === 'sleep 301.' + rf(stub + '/tag', 'utf8').trim() ? pid : null } catch { return null } }
fs.readdirSync = (p, ...a) => (String(p) === '/proc' ? [orphan()].filter(Boolean) : rd(p, ...a))
fs.readFileSync = (p, ...a) => { const m = /^\\/proc\\/(\\d+)\\/environ$/.exec(String(p)); if (m && m[1] === orphan()) return 'DCTR_DOCTOR_RUN=' + rf(stub + '/root', 'utf8').trim() + '\\0'; return rf(p, ...a) }`)
// The system tools the fixtures run, linked into one dir without herdr, codex or claude: a stub whose exec fails must
// not fall through PATH to a real host binary, which would start a real server.
const SYS = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-doctor-sys-'))
for (const d of ['/usr/bin', '/bin']) {
  let names = []
  try { names = fs.readdirSync(d) } catch { /* no such dir on this host */ }
  for (const n of names) if (!['herdr', 'codex', 'claude'].includes(n)) try { fs.symlinkSync(path.join(d, n), path.join(SYS, n)) } catch { /* already linked from the other dir */ }
}
after(() => fs.rmSync(SYS, { recursive: true, force: true }))
// What is left running is the processes carrying the run's marker, where /proc shows it, and the pids the stub server
// recorded that ps still shows running one of that run's stub commands, which also covers the group child that dropped
// the marker. Without /proc (macOS) the marker cannot be read
// from the stub's processes, which are platform binaries whose environment ps does not show, so the plain run stages no
// orphan there, and RUNS.fakeProc stages one on every host under the stand-in /proc above.
const hasProc = fs.existsSync('/proc/self'), REAL_TMP = fs.realpathSync('/tmp')
const stubPids = (stub) => ['server.pid', 'tree.pid', 'group.pid', 'orphan.pid'].flatMap((f) => { try { return fs.readFileSync(path.join(stub, f), 'utf8').trim().split(' ') } catch (e) { if (e.code === 'ENOENT') return []; throw e } })
/** pid, ppid and pgid as ps gives them, or null for a pid ps does not know. */
const psIds = (pid) => { const r = spawnSync('ps', ['-o', 'pid=,ppid=,pgid=', '-p', String(pid)], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim().split(/\s+/).map(Number) : null }
/** The pids from `pid`'s parent up to pid 1, as ps gives them: { chain, complete }, complete only when the walk read
 *  every parent and reached the row of pid 1 itself. */
const ancestors = (pid) => {
  const chain = []
  for (let ids = psIds(pid); ids && chain.length < 64; ids = psIds(ids[1])) {
    if (ids[0] === 1) return { chain, complete: true }
    if (!(ids[1] > 0)) break
    chain.push(ids[1])
  }
  return { chain, complete: false }
}
/** Whether `pid` runs one of this run's own stub commands: a sleep 300 to 303 carrying the run's tag (or, unless
 *  `settled`, the perl or env that is about to exec it, whose arguments end with that sleep), or a shell running the run's stub
 *  herdr as its script. A pid ps does not list reads as not owned; a ps that cannot run throws. */
let runCount = 0
const owned = (pid, base, tag, settled = false) => {
  const r = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })
  if (r.error) throw r.error // ps itself did not run: nothing was measured, as the old selftest's reader threw
  if (r.status !== 0 || typeof r.stdout !== 'string') return false // ps does not list it: gone
  const cmd = r.stdout.trim().split(/\s+/)
  const tagged = cmd.at(-2) === 'sleep' && new RegExp(`^30[0-3]\\.${tag}$`).test(cmd.at(-1))
  return (tagged && (cmd.length === 2 ? cmd[0] === 'sleep' : !settled && /(^|\/)(perl|env)$/.test(cmd[0]))) || (/(^|\/)sh$/.test(cmd[0]) && cmd[1] === path.join(base, 'bin', 'herdr'))
}
/** Whether ps knows `pid` and it is not a zombie. */
const alive = (pid) => { const r = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }); return r.status === 0 && !/^Z/.test(r.stdout.trim()) }
const markerProcs = (root) => fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)).filter((pid) => {
  try { return fs.readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').includes(`DCTR_DOCTOR_RUN=${root}`) } catch { return false }
})
const waitFor = async (fn, ms) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) { const v = fn(); if (v) return v } return null }
const DECOYS = ['XDG_RUNTIME_DIR', 'XDG_STATE_HOME', 'SSH_AUTH_SOCK', 'FOO_SECRET', 'CLAUDE_CODE_SESSION_ID', 'HERDR_PANE_ID']
const envOf = (text) => Object.fromEntries(String(text ?? '').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
/** One interrupted doctor run: { code, roots (the doctor dirs left under its TMPDIR), left (files left in the run's dir),
 *  procs (processes still carrying the run's marker), started (the stub server ran), stderr, decoys (the decoy
 *  variables the doctor was started with), parent (the environment the stub reads when run with the doctor's own),
 *  seen (the environment the stub server was started with), runtime (ls -ld of its XDG_RUNTIME_DIR), tmp (the real dir
 *  the doctor's TMPDIR names), window (a versionSleep run's state at the signal), shape (the tree and group children's
 *  places), trustKeys (the project keys each host's trust lines name), linked (a tmpLink run's TMPDIR is a symlink to
 *  tmp), calls (what the stub herdr was asked), path (the doctor's PATH), pathSh (each kept root's path.sh) }. */
async function interrupted({ sig = 'SIGINT', args = [], noProc = false, fakeProc = false, save = false, orphan = false, herdrScript = STUB_HERDR, signal = true, tmpLen = 0, versionSleep = 0, tmpLink = false, host = 'claude' }) {
  // Under /tmp, not os.tmpdir(): macOS's is a /var/folders path long enough that the doctor rightly refuses its sockets.
  // Its real path, since the doctor measures its own (macOS's /tmp is a link to /private/tmp).
  const base = fs.mkdtempSync(path.join(REAL_TMP, 'dctr-doctor-int-')), stub = path.join(base, 'stub'), bin = path.join(base, 'bin')
  // tmpLen: the doctor's TMPDIR made exactly that many bytes long, under /tmp where the caller's TMPDIR leaves no room.
  const outer = tmpLen && base.length + 2 > tmpLen ? fs.mkdtempSync(path.join(REAL_TMP, 'dctr-doctor-len-')) : null
  let child = null
  // The suite's pid at a fixed width, then the run's count: no two runs of any two suites share a tag.
  const tag = `${String(process.pid).padStart(10, '0')}${++runCount}`
  try {
    const tmp = tmpLen ? path.join(outer ?? base, 't'.repeat(tmpLen - (outer ?? base).length - 1)) : path.join(base, 't')
    for (const d of [stub, bin, tmp, path.join(base, 'home', '.claude')]) fs.mkdirSync(d, { recursive: true })
    fs.writeFileSync(path.join(stub, 'tag'), tag)
    fs.writeFileSync(path.join(bin, 'herdr'), herdrScript.replace('\n', `\nSTUB_DIR='${stub}' STUB_SAVE=${save ? 1 : ''} STUB_ORPHAN=${orphan ? 1 : ''} STUB_TREE=${versionSleep ? '' : 1} STUB_TAG=${tag}\n`), { mode: 0o755 })
    // versionSleep: the stub claude marks that --version started, then holds its answer until the test has signalled the
    // doctor and written the release file, or for at most versionSleep times ten polls of a tenth of a second, marking
    // released when it saw the release file and timedout when it never came, then marks that it answered.
    fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\n${versionSleep ? `[ "$1" = --version ] && { : > '${stub}/versioning'; i=0; while [ ! -f '${stub}/release' ] && [ $i -lt ${versionSleep * 10} ]; do sleep 0.1; i=$((i+1)); done; if [ -f '${stub}/release' ]; then : > '${stub}/released'; else : > '${stub}/timedout'; fi; : > '${stub}/answered'; }\n` : ''}echo "0.0.0-stub (Claude Code)"\n`, { mode: 0o755 })
    fs.writeFileSync(path.join(base, 'home', '.claude', '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'stub', expiresAt: Date.now() + 864e5 } }))
    // A Codex host: a stub codex that answers --version, an API-key login with no token to expire or refresh, and this
    // suite's node, which the doctor runs the Codex install with.
    if (host === 'codex') {
      fs.symlinkSync(process.execPath, path.join(bin, 'node'))
      fs.writeFileSync(path.join(bin, 'codex'), '#!/bin/sh\necho "codex-cli 0.0.0-stub"\n', { mode: 0o755 })
      fs.mkdirSync(path.join(base, 'home', '.codex'))
      fs.writeFileSync(path.join(base, 'home', '.codex', 'auth.json'), JSON.stringify({ OPENAI_API_KEY: 'stub' }))
    }
    // Decoys in the doctor's own environment: two XDG dirs outside its scratch dir, and four names its hosts need none of.
    const decoys = Object.fromEntries(DECOYS.map((k) => [k, path.join(base, 'decoy', k)]))
    // tmpLink: the doctor is handed its TMPDIR through a symlink to that dir, as macOS hands /tmp and /var.
    if (tmpLink) fs.symlinkSync(tmp, path.join(base, 'tlink'))
    // Read without the doctor: the TMPDIR handed over is a symlink, and it resolves to the real dir the scratch dir lands in.
    const linked = tmpLink ? fs.lstatSync(path.join(base, 'tlink')).isSymbolicLink() && fs.realpathSync(path.join(base, 'tlink')) === fs.realpathSync(tmp) && path.join(base, 'tlink') !== fs.realpathSync(tmp) : null
    const env = { PATH: `${bin}:${SYS}`, HOME: path.join(base, 'home'), TMPDIR: tmpLink ? path.join(base, 'tlink') : tmp, ...decoys, ...(fakeProc ? { FAKE_PROC_STUB: stub } : {}) }
    const parent = envOf(spawnSync(path.join(bin, 'herdr'), ['environ'], { env, encoding: 'utf8', timeout: 30000 }).stdout)
    child = spawn(process.execPath, [...(noProc ? ['--import', NO_PROC] : []), ...(fakeProc ? ['--import', FAKE_PROC] : []), DOCTOR, '--host', host, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (d) => { stderr += d })
    child.stdout.resume()
    const exited = new Promise((r) => child.on('exit', (code, signal) => r(code ?? signal)))
    // A versionSleep run is signalled while the stub holds --version; window records what was there at that moment.
    const started = signal && Boolean(await waitFor(() => (versionSleep ? fs.existsSync(path.join(stub, 'versioning')) :
      fs.existsSync(path.join(stub, 'server.pid')) && /pane run/.test(fs.readFileSync(path.join(stub, 'calls'), 'utf8'))), 60000))
    const window = versionSleep && started ? { roots: fs.readdirSync(tmp).filter((d) => d.startsWith('dctr-doctor-')).length, server: fs.existsSync(path.join(stub, 'server.pid')), answered: fs.existsSync(path.join(stub, 'answered')) } : null
    // Read before the signal, and before the orphan and tree readings below, which need their setsid and exec done: whether ps shows each pid the stub recorded running one of this run's stub commands.
    // Settled: a child still in the perl or env that execs its sleep does not count yet, so the reading waits.
    const ownedReading = () => stubPids(stub).map((pid) => owned(pid, base, tag, true))
    const ownedBefore = started && !versionSleep ? ((await waitFor(() => { const v = ownedReading(); return v.every(Boolean) && v }, 10000)) || ownedReading()) : null
    // The orphan, seen before the signal: on the plain run, a sleep 301 carrying the run's marker where /proc shows it; on
    // every orphan run, the pid the stub recorded for it, alive, with its [pid, ppid, pgid] and its ancestors as ps gives them.
    let orphans = 0, orphanIds = null, orphanUp = null, orphanAlive = false
    if (started && orphan) orphanIds = await waitFor(() => { try { return psIds(fs.readFileSync(path.join(stub, 'orphan.pid'), 'utf8').trim()) } catch { return null } }, 20000)
    if (orphanIds && !fakeProc) await waitFor(() => { const r = fs.readFileSync(path.join(stub, 'root'), 'utf8').trim(); orphans = markerProcs(r).filter((pid) => { try { return Number(pid) === orphanIds[0] && fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('301') } catch { return false } }).length; return orphans }, 20000)
    if (orphanIds) { orphanAlive = alive(orphanIds[0]); orphanUp = ancestors(orphanIds[0]) }
    // The tree and group children's places, read before the signal: [pid, ppid, pgid] for each and the server, and, where
    // /proc shows it, whether the group child carries the run's marker.
    const shape = started && !versionSleep ? await waitFor(() => { try {
      const [sv] = fs.readFileSync(path.join(stub, 'server.pid'), 'utf8').trim().split(' '), read = (f) => fs.readFileSync(path.join(stub, f), 'utf8').trim()
      const t = psIds(read('tree.pid')), g = psIds(read('group.pid'))
      const gMarked = hasProc ? fs.readFileSync(`/proc/${g?.[0]}/environ`, 'utf8').split('\0').some((v) => v.startsWith('DCTR_DOCTOR_RUN=')) : null
      return t && g && { tree: t, group: g, gMarked, server: psIds(sv) }
    } catch { return null } }, 20000) : null
    if (signal && started) child.kill(sig)
    // The version stub answers only now, so the signal reached the doctor while --version was still running.
    if (versionSleep) fs.writeFileSync(path.join(stub, 'release'), '')
    let timer
    const code = await Promise.race([exited, new Promise((r) => { timer = setTimeout(() => r('timeout'), 60000) })])
    clearTimeout(timer) // a pending timer would hold the runner open for its full minute once every run has exited
    if (code === 'timeout') child.kill('SIGKILL')
    const roots = fs.readdirSync(tmp).filter((d) => d.startsWith('dctr-doctor-')).map((d) => path.join(tmp, d))
    // The run's dir as the server saw it, so processes are looked for whether or not the dir is still there.
    let runRoot = null
    try { runRoot = fs.readFileSync(path.join(stub, 'root'), 'utf8').trim() || null } catch { /* the server never ran */ }
    const procs = [...new Set([...(hasProc && runRoot ? markerProcs(runRoot) : []), ...stubPids(stub).filter((pid) => owned(pid, base, tag))])]
    const left = roots.flatMap((r) => fs.readdirSync(r))
    let calls = ''
    try { calls = fs.readFileSync(path.join(stub, 'calls'), 'utf8') } catch { /* the stub never ran */ }
    let pathSh = null
    try { pathSh = roots.map((r) => fs.readFileSync(path.join(r, 'path.sh'), 'utf8')) } catch { /* not written */ }
    // The project keys the doctor's trust lines name (Claude Code's .claude.json, Codex's [projects."..."] tables), read
    // while a --keep run's scratch dir is still there.
    let trustKeys = null
    try {
      trustKeys = roots.map((r) => host === 'codex'
        ? [...fs.readFileSync(path.join(r, 'codex-home', 'config.toml'), 'utf8').matchAll(/^\[projects\.("[^"]*")\]$/gm)].map((m) => JSON.parse(m[1]))
        : Object.keys(JSON.parse(fs.readFileSync(path.join(r, 'claude-cfg', '.claude.json'), 'utf8')).projects))
    } catch { /* not written */ }
    const timedOut = fs.existsSync(path.join(stub, 'timedout')), released = fs.existsSync(path.join(stub, 'released'))
    let seen = {}, runtime = ''
    try { seen = envOf(fs.readFileSync(path.join(stub, 'env'), 'utf8')); runtime = fs.readFileSync(path.join(stub, 'runtime'), 'utf8') } catch { /* the server never ran */ }
    // What the doctor's trust and hook config registered for the probe logger (a --keep run's scratch dir is still
    // there): for each event, how many groups run `node <scratch dir>/logger.mjs`, events with none left out. Then the
    // logger the doctor generated, run on one Stop payload, and the line it appended to hooklog.jsonl.
    let logged = null, loggerRun = null
    try {
      logged = roots.map((r) => {
        const doc = JSON.parse(fs.readFileSync(path.join(r, host === 'codex' ? 'codex-home/hooks.json' : 'claude-cfg/settings.json'), 'utf8'))
        const cmd = `node ${shq(path.join(r, 'logger.mjs'))}`
        return Object.fromEntries(Object.entries(doc.hooks ?? {}).map(([ev, gs]) => [ev, gs.filter((g) => g.hooks?.some((h) => h.command === cmd)).length]).filter(([, n]) => n > 0))
      })
    } catch { /* not written */ }
    if (roots.length === 1 && fs.existsSync(path.join(roots[0], 'logger.mjs'))) {
      const r = spawnSync(process.execPath, [path.join(roots[0], 'logger.mjs')], { input: JSON.stringify({ hook_event_name: 'Stop', session_id: 's1' }), env: { PATH: process.env.PATH, TMPDIR: path.join(roots[0], 'tmp') }, encoding: 'utf8', timeout: 30000 })
      let lines = null
      try { lines = fs.readFileSync(path.join(roots[0], 'hooklog.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) } catch { /* none */ }
      loggerRun = { status: r.status, stderr: r.stderr, lines }
    }
    return { code, roots, left, procs, started, runRoot, orphans, orphanIds, orphanUp, orphanAlive, ownedBefore, timedOut, released, logged, loggerRun, stderr, decoys, parent, seen, runtime, tmp, window, shape, trustKeys, linked, calls, path: env.PATH, pathSh }
  } finally {
    // Whatever the run left running is stopped here, also when it threw, so a failed case leaves nothing behind: the
    // doctor if it is still up, then, where /proc shows them, the processes carrying the run's marker, then every pid the
    // stub recorded that ps shows still running one of this run's stub commands.
    // Each step is guarded on its own, so one that throws never skips the removals.
    // A doctor still up is first given SIGINT and ten seconds to run its own cleanup, which needs no ps of this suite's.
    if (child && child.exitCode === null && child.signalCode === null) {
      const gone = new Promise((r) => child.once('exit', r))
      try { child.kill('SIGINT') } catch { /* gone */ }
      let timer
      await Promise.race([gone, new Promise((r) => { timer = setTimeout(r, 10000) })])
      clearTimeout(timer)
      if (child.exitCode === null && child.signalCode === null) try { child.kill('SIGKILL') } catch { /* gone */ }
    }
    try {
      let root = null
      try { root = fs.readFileSync(path.join(stub, 'root'), 'utf8').trim() || null } catch { /* the server never ran */ }
      if (hasProc && root) for (const pid of markerProcs(root)) try { process.kill(Number(pid), 'SIGKILL') } catch { /* gone */ }
    } catch { /* no /proc listing */ }
    for (const f of ['server.pid', 'tree.pid', 'group.pid', 'orphan.pid']) {
      let pids = []
      try { pids = fs.readFileSync(path.join(stub, f), 'utf8').trim().split(' ') } catch { /* not written, or unreadable: the other files still count */ }
      for (const pid of pids) try { if (owned(pid, base, tag)) process.kill(Number(pid), 'SIGKILL') } catch { /* gone, or ps failed */ }
    }
    fs.rmSync(base, { recursive: true, force: true })
    if (outer) fs.rmSync(outer, { recursive: true, force: true })
  }
}
const RUNS = {
  // TMPDIR handed through a symlink, kept so the trust key the doctor wrote can be read.
  linked: { args: ['--keep'], tmpLink: true }, linkedCodex: { args: ['--keep'], tmpLink: true, host: 'codex' },
  // Where the host has /proc, the plain run's server also leaves an orphan outside its tree, which only the /proc scan finds.
  plain: { orphan: hasProc }, noProc: { noProc: true },
  // The orphan staged on every host, under the stand-in /proc.
  fakeProc: { orphan: true, fakeProc: true }, term: { sig: 'SIGTERM', noProc: true }, keep: { args: ['--keep'] }, save: { args: ['--save'], save: true },
  // A herdr whose interpreter is missing: found on PATH, so the prerequisites pass, and its spawn fails.
  spawnFail: { herdrScript: '#!/nonexistent/sh\n', signal: false },
  // TMPDIRs of 62 and 60 bytes: at 62 herdr's socket path is 100 bytes and Claude Code's, at a 7-digit pid, 105; at 60
  // Claude Code's is 103, the most it binds inside XDG_RUNTIME_DIR.
  long62: { tmpLen: 62, signal: false }, long60: { tmpLen: 60 },
  // Interrupted while the stub claude answers --version, after the scratch dir exists and before the server starts.
  version: { versionSleep: 20 },
}
test('fixture proof: RUNS, DECOYS, SCRATCH and LOGGED_EVENTS are not empty', () => {
  for (const [name, t] of Object.entries({ RUNS: Object.keys(RUNS), DECOYS, SCRATCH, LOGGED_EVENTS })) assert.ok(t.length > 0, name)
})
let ints = {}
before(async () => {
  // A ps that cannot run or read a process here would fail every run part-way and leave its stub processes unkillable,
  // so none starts.
  // It must also read this process: its pid and a command line, the two columns the runs read.
  const ps = spawnSync('ps', ['-o', 'pid=,command=', '-p', String(process.pid)], { encoding: 'utf8' })
  const [psPid, ...psCmd] = String(ps.stdout ?? '').trim().split(/\s+/)
  if (ps.error || ps.status !== 0 || psPid !== String(process.pid) || psCmd.join('') === '') throw new Error(`ps cannot read processes here, so no run starts: ${ps.error?.message ?? `exit ${ps.status}, read ${JSON.stringify(ps.stdout)}`}`)
  // A known umask, under which a runtime dir left at the mode mkdir gives it is not 0700.
  process.umask(0o022)
  // Every run finishes, its teardown included, before a failed one fails the suite: the tool dir they share outlives them all.
  const settled = await Promise.allSettled(Object.entries(RUNS).map(async ([k, o]) => [k, await interrupted(o)]))
  const failed = settled.find((x) => x.status === 'rejected')
  if (failed) throw failed.reason
  ints = Object.fromEntries(settled.map((x) => x.value))
})
const show = (r) => JSON.stringify({ ...r, stderr: r.stderr.slice(-300) })

test('RUNS.fakeProc, the doctor interrupted with SIGINT under the stand-in /proc while the stub server\'s orphan runs outside its tree and group: exit 130, no scratch dir left, no process left, the orphan included', () => {
  const r = ints.fakeProc
  assert.equal(r.started, true, show(r))
  assert.equal(r.code, 130, show(r))
  assert.deepEqual(r.roots, [], show(r))
  assert.deepEqual(r.procs, [], show(r))
})
test('fixture proof: in RUNS.fakeProc, read with ps before the signal, the orphan was alive, a complete walk of its ancestors to pid 1 met no server, and its process group was not the server\'s, so neither the walk of the server\'s tree nor the group kill reaches it', () => {
  const r = ints.fakeProc, o = r.orphanIds, sv = r.shape?.server
  assert.ok(o && sv, show(r))
  assert.equal(r.orphanAlive, true, show(r))
  assert.equal(r.orphanUp?.complete, true, show(r))
  assert.equal(r.orphanUp.chain.includes(sv[0]), false, show(r))
  assert.notEqual(o[2], sv[2])
})
for (const [name, key] of [['plain', 'plain'], ['without /proc', 'noProc']]) {
  test(`RUNS.${key}, the doctor interrupted with SIGINT (${name}): exit 130, no scratch dir left, no process left carrying its run marker or recorded by the stub`, () => {
    const r = ints[key]
    assert.equal(r.started, true, show(r))
    assert.equal(r.code, 130, show(r))
    assert.deepEqual(r.roots, [], show(r))
    assert.deepEqual(r.procs, [], show(r))
  })
}
test('RUNS.term, the doctor without /proc interrupted with SIGTERM: exit 143, no scratch dir left, no process left', () => {
  const r = ints.term
  assert.equal(r.started, true, show(r))
  assert.equal(r.code, 143, show(r))
  assert.deepEqual(r.roots, [], show(r))
  assert.deepEqual(r.procs, [], show(r))
})
test('RUNS.keep, the doctor with --keep interrupted with SIGINT: exit 130, one scratch dir kept holding more than one file, no process left', () => {
  const r = ints.keep
  assert.equal(r.started, true, show(r))
  assert.equal(r.code, 130, show(r))
  assert.equal(r.roots.length, 1, show(r))
  assert.ok(r.left.length > 1, show(r))
  assert.deepEqual(r.procs, [], show(r))
})
test('RUNS.save, the doctor with --save interrupted with SIGINT after the stub wrote observations.json: exit 130, one scratch dir kept holding observations.json alone, no process left', () => {
  const r = ints.save
  assert.equal(r.started, true, show(r))
  assert.equal(r.code, 130, show(r))
  assert.equal(r.roots.length, 1, show(r))
  assert.deepEqual(r.left, ['observations.json'], show(r))
  assert.deepEqual(r.procs, [], show(r))
})
test('fixture proof: the tool dir the runs put on PATH holds sh and no herdr, codex or claude', () => {
  assert.equal(fs.existsSync(path.join(SYS, 'sh')), true)
  assert.deepEqual(fs.readdirSync(SYS).filter((n) => ['herdr', 'codex', 'claude'].includes(n)), [])
})
test('RUNS.spawnFail, a herdr whose interpreter is missing: exit 2, "cannot run" on stderr, no scratch dir left', () => {
  const r = ints.spawnFail
  assert.equal(r.code, 2, show(r))
  assert.deepEqual(r.roots, [], show(r))
  assert.match(r.stderr, /cannot run/)
})

// What the doctor runs gets an allowlisted environment: no variable of the caller's steers where a host writes.
const SCRATCH = ['HOME', 'TMPDIR', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_RUNTIME_DIR']
test('RUNS.plain: the stub herdr server starts with HOME, TMPDIR and every XDG_* variable inside the scratch dir, and its XDG_RUNTIME_DIR inside it at mode drwx------', () => {
  const p = ints.plain, inside = (v) => Boolean(p.runRoot) && String(v ?? '').startsWith(p.runRoot + '/')
  const outside = [...new Set([...SCRATCH, ...Object.keys(p.seen).filter((k) => k.startsWith('XDG_'))])].filter((k) => !inside(p.seen[k]))
  assert.deepEqual(outside, [], JSON.stringify({ seen: p.seen, runRoot: p.runRoot }))
  assert.equal(inside(p.runtime.trim().split(' ').at(-1)), true, p.runtime)
  assert.ok(p.runtime.startsWith('drwx------'), p.runtime)
})
test('RUNS.plain: the stub herdr server starts with an environment holding none of the six DECOYS: no decoy value, and no non-XDG decoy name', () => {
  const p = ints.plain
  assert.ok(Object.keys(p.seen).length > 0, 'the stub server recorded no environment')
  assert.deepEqual(DECOYS.filter((k) => Object.values(p.seen).includes(p.decoys[k]) || (!k.startsWith('XDG_') && k in p.seen)), [])
})
test('fixture proof: the environment the doctor was started with in RUNS.plain held each of the six DECOYS, read by the stub run without the doctor', () => {
  assert.equal(DECOYS.length, 6)
  for (const k of DECOYS) assert.equal(ints.plain.parent[k], ints.plain.decoys[k], k)
})
test('fixture proof: in RUNS.plain, noProc and term, read with ps before the signal, the tree child is the server\'s child in a process group not the server\'s, the server leads its group, and the group child is no child of the server, in its group, and carries no run marker where /proc shows one', () => {
  for (const k of ['plain', 'noProc', 'term']) {
    const sh = ints[k].shape
    assert.ok(sh, `${k}: no shape read`)
    assert.equal(sh.tree[1], sh.server[0], k)
    assert.notEqual(sh.tree[2], sh.server[2], k)
    assert.equal(sh.server[2], sh.server[0], k)
    assert.notEqual(sh.group[1], sh.server[0], k)
    assert.equal(sh.group[2], sh.server[2], k)
    assert.notEqual(sh.gMarked, true, k)
  }
})
// Each host's command line sources the doctor's PATH, since the pane's login shell under the scratch HOME rebuilds it
// (macOS's path_helper puts /etc/paths first) and the host and its hooks would resolve other binaries.
for (const [k, re, cfg] of [['linked', / claude --model haiku /, 'CLAUDE_CONFIG_DIR='], ['linkedCodex', / codex --dangerously-bypass/, 'CODEX_HOME=']]) {
  test(`RUNS.${k}: the line the doctor runs in the pane sources <scratch dir>/path.sh just before ${cfg}, and path.sh is exactly "export PATH=<the doctor's PATH, quoted>"`, () => {
    const r = ints[k], launch = r.calls.split('\n').find((l) => re.test(l)) || ''
    assert.equal(r.started, true, show(r))
    assert.equal(r.roots.length, 1, show(r))
    assert.ok(launch.includes(`&& . ${shq(path.join(r.roots[0], 'path.sh'))} && ${cfg}`), launch)
    assert.deepEqual(r.pathSh, [`export PATH=${shq(r.path)}\n`])
  })
}
// D1: a TMPDIR reached through a symlink still gives each host a trust key under the real path it resolves.
for (const k of ['linked', 'linkedCodex']) {
  test(`RUNS.${k}, TMPDIR handed through a symlink: the host's one project trust key is <real scratch dir>/proj`, () => {
    const r = ints[k]
    assert.ok(r.roots[0], show(r))
    assert.deepEqual(r.trustKeys, [[path.join(r.roots[0], 'proj')]])
  })
}
// The probe logger the drive reads: one group per event in LOGGED_EVENTS on each host, and the generated logger loads
// its imports and appends a line for a payload.
const LOGGED_EVENTS = ['SessionStart', 'UserPromptSubmit', 'Stop', 'SessionEnd']
for (const [k, file] of [['linked', 'claude-cfg/settings.json'], ['linkedCodex', 'codex-home/hooks.json']]) {
  test(`RUNS.${k}: ${file} holds exactly one group running node <scratch dir>/logger.mjs for each of SessionStart, UserPromptSubmit, Stop and SessionEnd, and none for any other event`, () => {
    const r = ints[k]
    assert.equal(r.roots.length, 1, show(r))
    assert.deepEqual(r.logged, [Object.fromEntries(LOGGED_EVENTS.map((ev) => [ev, 1]))])
  })
  test(`RUNS.${k}: the logger.mjs the doctor wrote, run on the payload { hook_event_name: "Stop", session_id: "s1" } with no herdr variables, exits 0 and appends one line naming the event, the payload's keys, restored null and session s1`, () => {
    const lr = ints[k].loggerRun
    assert.ok(lr, show(ints[k]))
    assert.equal(lr.status, 0, lr.stderr)
    assert.equal(lr.lines?.length, 1, JSON.stringify(lr))
    const { t, ...rest } = lr.lines[0]
    assert.equal(typeof t, 'number')
    assert.deepEqual(rest, { event: 'Stop', keys: ['hook_event_name', 'session_id'], restored: null, session_id: 's1' })
  })
}
test('fixture proof: in RUNS.plain and fakeProc, read with ps before the signal, every pid the stub recorded (four, and a fifth in a run that stages the orphan) runs one of that run\'s stub commands, so teardown\'s ownership check matches them', () => {
  assert.deepEqual(ints.plain.ownedBefore, Array(hasProc ? 5 : 4).fill(true), show(ints.plain))
  assert.deepEqual(ints.fakeProc.ownedBefore, [true, true, true, true, true], show(ints.fakeProc))
})
test('fixture proof: the TMPDIR the linked and linkedCodex runs were handed was a symlink, not the real dir, that resolves to the real dir', () => {
  assert.equal(ints.linked.linked, true)
  assert.equal(ints.linkedCodex.linked, true)
})
test('fixture proof: RUNS.plain, noProc, term, keep and save reached the stub server before the signal and recorded the run\'s dir, the keep run\'s scratch dir held more than one file, and where /proc exists the plain run saw its orphan, by its recorded pid, carrying the run\'s marker with 301 in its command line', () => {
  for (const k of ['plain', 'noProc', 'term', 'keep', 'save']) {
    assert.equal(ints[k].started, true, k)
    assert.ok(ints[k].runRoot, k)
  }
  assert.ok(ints.keep.left.length > 1)
  assert.ok(!hasProc || ints.plain.orphans > 0)
})

// Claude Code binds its socket in XDG_RUNTIME_DIR only while the path is at most 103 bytes, so a TMPDIR that pushes it
// past that is cannot-run, while one that brings it to 103 runs.
const atRoot = (tmp, ...p) => Buffer.byteLength(path.join(tmp, 'dctr-doctor-XXXXXX', ...p))
test('RUNS.long62, a 62-byte TMPDIR: exit 2, "cannot run: Claude Code\'s socket path ... is too long", no scratch dir left, no server started', () => {
  const r = ints.long62
  // The stub server's record first: a doctor that started it is told apart from one that hung before it.
  assert.equal(r.runRoot, null, show(r))
  assert.equal(r.code, 2, show(r))
  assert.match(r.stderr, /cannot run: Claude Code's socket path .* is too long/)
  assert.deepEqual(r.roots, [], show(r))
})
test('RUNS.long60, a 60-byte TMPDIR: the doctor reaches the stub server, and SIGINT gives exit 130, no scratch dir left, no process left', () => {
  const r = ints.long60
  assert.equal(r.started, true, show(r))
  assert.equal(r.code, 130, show(r))
  assert.deepEqual(r.roots, [], show(r))
  assert.deepEqual(r.procs, [], show(r))
})
test('fixture proof: RUNS.long62\'s TMPDIR is 62 bytes, putting herdr\'s socket at 100 and Claude Code\'s at 105; RUNS.long60\'s is 60, putting Claude Code\'s at 103', () => {
  assert.equal(Buffer.byteLength(ints.long62.tmp), 62)
  assert.equal(Buffer.byteLength(ints.long60.tmp), 60)
  assert.equal(atRoot(ints.long62.tmp, 'x', 'herdr', 'herdr.sock'), 100)
  assert.equal(atRoot(ints.long62.tmp, 'r', 'cc-socks', '9999999.sock'), 105)
  assert.equal(atRoot(ints.long60.tmp, 'r', 'cc-socks', '9999999.sock'), 103)
})
// An interrupt between the scratch dir and the herdr server, here while a host answers --version, still cleans up.
test('RUNS.version, the doctor interrupted with SIGINT while the stub claude answers --version: exit 130, no scratch dir left, and no process the stub recorded still alive', () => {
  const r = ints.version
  assert.equal(r.started, true, show(r))
  assert.equal(r.code, 130, show(r))
  assert.deepEqual(r.roots, [], show(r))
  assert.deepEqual(r.procs, [], show(r))
})
test('fixture proof: RUNS.version was signalled with one scratch dir made, the stub server not yet started and the stub claude not yet answered --version, and the stub held until it saw the release file written after the signal, never timing out', () => {
  assert.deepEqual(ints.version.window, { roots: 1, server: false, answered: false })
  assert.equal(ints.version.released, true)
  assert.equal(ints.version.timedOut, false)
})
