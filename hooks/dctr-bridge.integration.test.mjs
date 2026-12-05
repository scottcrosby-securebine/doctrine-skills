// node:test suite driving hooks/dctr-bridge.mjs as the CLI it is installed as: the statusLine passthrough
// (`node dctr-bridge.mjs -- <command>`), concurrent writers, `install` on each settings shape and its refusals, and the
// usage exit. Every child spawnSync starts runs under a timeout that kills it with SIGKILL, and each race writer under a
// deadline that does the same. Files go under a temp directory this file makes, sets as TMPDIR and removes, and the one sequential test at the end under a second one of its own. Every module-scope table and fixture constant, emptied, trips a test. Titles name the
// inputs their test runs and the outcome it asserts for them, nothing beyond those inputs.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { bridgeFile, readBridge, bridgeRecord, installStatusLine } from './dctr-bridge.mjs'
import { stateDir } from './dctr-state.mjs'

const bridge = path.join(import.meta.dirname, 'dctr-bridge.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-bridge-int-'))
process.env.TMPDIR = tmp
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const env = process.env
const LIMIT = 30000

const stdinFor = (id, extra = {}) => JSON.stringify({ session_id: id, model: { display_name: 'M' },
  context_window: { context_window_size: 200000, total_input_tokens: 15500, used_percentage: 8, current_usage: null, ...extra } })
// Multi-line, ANSI escapes, a byte that is not valid UTF-8, no trailing newline, exit 3, and a compound command whose
// second part prints the first byte of stdin: what a re-encoding or an unquoted wrap loses, since unquoted the bridge
// takes stdin and the second part runs outside it.
const INNER = `printf '\\033[1;32mline one\\033[0m\\n'; head -c 1; printf 'line two \\377\\n  tail'; exit 3`
const EXISTING = { statusLine: { type: 'command', command: 'echo "hi there" | tr a-z A-Z', padding: 0, refreshInterval: 5 }, theme: 'dark', hooks: { Stop: [] } }
const UNSUP = { statusLine: { type: 'script', path: '/x' }, theme: 'light' }
// A config dir name the shell would expand or split: $X, a double quote, a backtick and a space.
const HOSTILE = 'host $X "q" `b` sp'

const shQ = (s) => `'${s.replace(/'/g, `'\\''`)}'`
const sh = (cmd, input, e = env) => spawnSync('sh', ['-c', cmd], { input, env: e, timeout: LIMIT, killSignal: 'SIGKILL' })
const cli = (args, extraEnv = {}, input = '') => spawnSync('node', [bridge, ...args], { input, env: { ...env, ...extraEnv }, encoding: 'utf8', timeout: LIMIT, killSignal: 'SIGKILL' })
// A regular file where TMPDIR should be a directory, so the bridge cannot make its session dir.
const blocker = path.join(tmp, 'not-a-dir'); fs.writeFileSync(blocker, 'x')
let cfgN = 0
const cfg = (name, settings) => {
  const d = path.join(tmp, 'cfg', `${cfgN++}`, name); fs.mkdirSync(d, { recursive: true })
  if (settings !== undefined) fs.writeFileSync(path.join(d, 'settings.json'), typeof settings === 'string' ? settings : JSON.stringify(settings, null, 2))
  return d
}
const settingsPath = (d) => path.join(d, 'settings.json')
const settingsOf = (d) => JSON.parse(fs.readFileSync(settingsPath(d), 'utf8'))
const copyOf = (d) => path.join(d, 'doctrine', 'dctr-bridge.mjs')
const sameBytes = (d) => fs.existsSync(copyOf(d)) && Buffer.compare(fs.readFileSync(copyOf(d)), fs.readFileSync(bridge)) === 0
const install = (d) => cli(['install'], { CLAUDE_CONFIG_DIR: d })
// The statusLine command installStatusLine writes for `command` with this file as the copy.
const wrapOf = (command) => installStatusLine({ statusLine: { type: 'command', command } }, bridge).statusLine.command

test('the installed wrap of INNER, run through sh -c with the pass-1 payload on stdin, prints the bytes INNER alone prints, the first stdin byte included, exits 3 as INNER alone does, and writes bridge.json that readBridge(\'pass-1\') returns with window 200000 and used 15500', () => {
  const direct = sh(INNER, stdinFor('pass-1'))
  const through = sh(wrapOf(INNER), stdinFor('pass-1'))
  assert.equal(through.stdout.toString('latin1'), direct.stdout.toString('latin1'))
  assert.ok(direct.stdout.toString('latin1').includes('{'))
  assert.equal(direct.status, 3)
  assert.equal(through.status, 3)
  const rec = readBridge('pass-1')
  assert.equal(rec?.session_id, 'pass-1')
  assert.equal(rec.window, 200000)
  assert.equal(rec.used, 15500)
})

test('the installed wrap of INNER, run through sh -c, exits 3 as INNER does', () => {
  assert.equal(sh(INNER, stdinFor('pass-1b')).status, 3)
  assert.equal(sh(wrapOf(INNER), stdinFor('pass-1b')).status, 3)
})

test('the installed wrap of kill -9 $$, whose shell dies by a signal, exits 1', () => {
  assert.equal(sh(wrapOf('kill -9 $$'), stdinFor('pass-sig')).status, 1)
})

test('a -- run of the three arguments echo, a and b prints a b', () => {
  const r = cli(['--', 'echo', 'a', 'b'], {}, stdinFor('pass-args'))
  assert.equal(r.stdout, 'a b\n')
})

test('a -- cat run with the pass-cat payload prints the whole payload', () => {
  const payload = stdinFor('pass-cat')
  assert.equal(cli(['--', 'cat'], {}, payload).stdout, payload)
})

test('with TMPDIR a regular file, the installed wrap of INNER run with the pass-2 payload prints the bytes INNER alone prints for the pass-1 payload, exits 3, and says the bridge file was not written on stderr', () => {
  const direct = sh(INNER, stdinFor('pass-1'))
  const failing = sh(wrapOf(INNER), stdinFor('pass-2'), { ...env, TMPDIR: blocker })
  assert.equal(failing.stdout.toString('latin1'), direct.stdout.toString('latin1'))
  assert.equal(failing.status, 3)
  assert.match(failing.stderr.toString(), /bridge file not written/)
})

test('with bridgeFile(\'sess-B\') holding a record naming sess-A, readBridge(\'sess-B\') is null; a -- true run with the sess-A payload then writes bridge.json that readBridge(\'sess-A\') returns naming sess-A with window 200000, and the file at sess-B\'s path, under dctr-sess-B, still names sess-A; a -- true run after it with stdin {} adds no dctr-* entry under TMPDIR, changes, adds or removes no file under an existing dctr-* dir, says nothing was recorded on stderr, and exits 0', () => {
  fs.mkdirSync(path.dirname(bridgeFile('sess-B')), { recursive: true })
  fs.writeFileSync(bridgeFile('sess-B'), JSON.stringify({ session_id: 'sess-A', window: 1000000, used: 5, pct: 0, t: 'x' }))
  assert.equal(readBridge('sess-B'), null)
  cli(['--', 'true'], {}, stdinFor('sess-A'))
  assert.equal(readBridge('sess-A')?.session_id, 'sess-A')
  assert.equal(readBridge('sess-A').window, 200000)
  assert.equal(JSON.parse(fs.readFileSync(bridgeFile('sess-B'), 'utf8')).session_id, 'sess-A')
  assert.ok(bridgeFile('sess-B').includes('dctr-sess-B'))
  const dctrs = () => fs.readdirSync(tmp).filter((f) => f.startsWith('dctr-')).sort()
  // Every file under a dctr-* dir, by path, with its content.
  const files = () => Object.fromEntries(dctrs().flatMap((d) => fs.readdirSync(path.join(tmp, d)).map((f) => [path.join(d, f), fs.readFileSync(path.join(tmp, d, f), 'utf8')])))
  const before = dctrs(), filesBefore = files()
  assert.ok(Object.keys(filesBefore).length > 0)
  const r = cli(['--', 'true'], {}, '{}')
  assert.equal(r.status, 0)
  assert.match(r.stderr, /nothing recorded/)
  assert.deepEqual(dctrs(), before)
  assert.deepEqual(files(), filesBefore)
})

test('a -- run with no command and the bare-0 payload prints nothing, exits 0 and records bare-0', () => {
  const r = cli(['--'], {}, stdinFor('bare-0'))
  assert.equal(r.status, 0)
  assert.equal(r.stdout, '')
  assert.equal(readBridge('bare-0')?.window, 200000)
})

// Each writer has a deadline: one that never exits is killed and named in `stuck`, so the race ends in a verdict.
const race = (stuck, id, script = bridge, ms = 60000) => new Promise((resolve) => {
  const c = spawn('node', [script, '--', 'cat >/dev/null'], { env, stdio: ['pipe', 'ignore', 'ignore'] })
  const k = setTimeout(() => { stuck.push(id); c.kill('SIGKILL') }, ms)
  c.on('exit', (code) => { clearTimeout(k); resolve(code) })
  c.stdin.on('error', () => { /* a writer that died early: its exit settles the race */ })
  c.stdin.end(stdinFor(id, { total_input_tokens: 1000 + id.length, pad: 'p'.repeat(200000) }))
})

test('40 bridge processes for race-a and race-bb writing at once, then one more write for race-a alone, then one more for each at once, all exit 0 with none stuck; after the 40, after the race-a write and after the two, each file is complete and names its own session and neither session dir holds a .tmp file; a reader polling during the 40 reads no partial file; the race-a write gives race-a\'s path a new inode, and the two further writes give both paths a new inode', { timeout: 180000 }, async () => {
  const stuck = [], ids = ['race-a', 'race-bb']
  let torn = 0, reads = 0, racing = true
  const poll = () => {
    for (const id of ids) {
      let text = null
      try { text = fs.readFileSync(bridgeFile(id), 'utf8') } catch { /* not written yet */ }
      if (text !== null) { reads++; try { JSON.parse(text) } catch { torn++ } }
    }
    if (racing) setImmediate(poll)
  }
  poll()
  const codes = await Promise.all(Array.from({ length: 40 }, (_, i) => race(stuck, i % 2 ? 'race-bb' : 'race-a')))
  racing = false
  const complete = () => {
    for (const id of ids) {
      let j = null
      try { j = JSON.parse(fs.readFileSync(bridgeFile(id), 'utf8')) } catch { /* asserted below */ }
      assert.equal(j?.session_id, id)
      assert.equal(j.used, 1000 + id.length)
      assert.equal(j.window, 200000)
      assert.equal(j.pct, 8)
      assert.equal(new Date(j.t).toISOString(), j.t)
      assert.deepEqual(fs.readdirSync(path.dirname(bridgeFile(id))).filter((f) => f.includes('.tmp')), [], id)
    }
  }
  assert.deepEqual(codes.filter((c) => c !== 0), [])
  complete()
  assert.equal(torn, 0, `torn reads ${torn} of ${reads}`)
  assert.ok(reads > 0)
  const inoA = fs.statSync(bridgeFile('race-a')).ino
  assert.equal(await race(stuck, 'race-a'), 0)
  assert.deepEqual(stuck, [])
  complete()
  assert.notEqual(fs.statSync(bridgeFile('race-a')).ino, inoA)
  const inoBefore = ids.map((id) => fs.statSync(bridgeFile(id)).ino)
  assert.deepEqual(await Promise.all(ids.map((id) => race(stuck, id))), [0, 0])
  assert.deepEqual(stuck, [])
  complete()
  ids.forEach((id, i) => assert.notEqual(fs.statSync(bridgeFile(id)).ino, inoBefore[i], id))
})

test('a writer script that never exits is killed at its 500 ms deadline, no sooner than 450 ms and within 10 s, and named in stuck', { timeout: 20000 }, async () => {
  const never = path.join(tmp, 'never.mjs')
  fs.writeFileSync(never, 'setInterval(() => {}, 1000)\n')
  const stuck = [], t0 = Date.now()
  await race(stuck, 'never-exits', never, 500)
  const elapsed = Date.now() - t0
  assert.deepEqual(stuck, ['never-exits'])
  assert.ok(elapsed >= 450 && elapsed < 10000, `${elapsed} ms`)
})

test("without the bridge: a file rewritten in place reads empty between truncate and write and keeps its inode, and a rename over it gives the path a new inode", () => {
  const f = path.join(tmp, 'torn.json'); fs.writeFileSync(f, '{"ok":1}')
  const fd = fs.openSync(f, 'w'); const between = fs.readFileSync(f, 'utf8'); fs.closeSync(fd)
  assert.equal(between, '')
  assert.throws(() => JSON.parse(between), SyntaxError)
  const ino = fs.statSync(f).ino; fs.writeFileSync(f, '{"ok":2}')
  assert.equal(fs.statSync(f).ino, ino)
  fs.writeFileSync(`${f}.tmp`, '{"ok":3}'); fs.renameSync(`${f}.tmp`, f)
  assert.notEqual(fs.statSync(f).ino, ino)
})

test("install with no settings.json exits 0, writes the copy, and writes settings that are exactly {statusLine: {type: command, command: node '<copy>' --}}, keys in that order, whose command prints nothing and records bare-1", () => {
  const d = cfg('none')
  const r = install(d)
  assert.equal(r.status, 0, r.stderr)
  assert.ok(sameBytes(d))
  assert.equal(JSON.stringify(settingsOf(d)), JSON.stringify({ statusLine: { type: 'command', command: `node ${shQ(copyOf(d))} --` } }))
  assert.equal(sh(settingsOf(d).statusLine.command, stdinFor('bare-1')).stdout.length, 0)
  assert.equal(readBridge('bare-1')?.window, 200000)
})

test("install over settings {theme: dark} and over {theme: dark, statusLine: null} exits 0, writes the copy, and writes settings equal to {theme: dark, statusLine: {type: command, command: node '<copy>' --}}", () => {
  for (const [name, s] of [['no-sl', { theme: 'dark' }], ['null-sl', { theme: 'dark', statusLine: null }]]) {
    const d = cfg(name, s)
    assert.equal(fs.existsSync(copyOf(d)), false)
    const r = install(d)
    assert.equal(r.status, 0, r.stderr)
    assert.ok(sameBytes(d), JSON.stringify(s))
    assert.deepEqual(settingsOf(d), { theme: 'dark', statusLine: { type: 'command', command: `node ${shQ(copyOf(d))} --` } })
  }
})

test('install over EXISTING wraps its command, keeps refreshInterval 5, padding 0, theme and hooks, and the wrap prints HI THERE and records inst-1', () => {
  const d = cfg('cmd', EXISTING)
  const r = install(d)
  assert.equal(r.status, 0, r.stderr)
  assert.ok(sameBytes(d))
  const s = settingsOf(d)
  assert.equal(s.statusLine.command, `node ${shQ(copyOf(d))} -- ${shQ(EXISTING.statusLine.command)}`)
  assert.equal(s.statusLine.refreshInterval, 5)
  assert.equal(s.statusLine.padding, 0)
  assert.equal(s.theme, 'dark')
  assert.deepEqual(s.hooks, { Stop: [] })
  assert.equal(sh(s.statusLine.command, stdinFor('inst-1')).stdout.toString(), 'HI THERE\n')
  assert.equal(readBridge('inst-1')?.session_id, 'inst-1')
})

test('a second install over EXISTING exits 0, prints "no change" and "is current", and leaves the bytes and inode of settings.json and the inode of the copy unchanged; an install over settings written without indentation whose statusLine is node \'<copy>\' -- \'x\' exits 0, prints "no change", and leaves the bytes and inode of settings.json unchanged', () => {
  const d = cfg('again', EXISTING)
  assert.equal(install(d).status, 0)
  const settingsBefore = fs.readFileSync(settingsPath(d)), settingsIno = fs.statSync(settingsPath(d)).ino, copyIno = fs.statSync(copyOf(d)).ino
  const r = install(d)
  assert.equal(r.status, 0)
  assert.deepEqual(fs.readFileSync(settingsPath(d)), settingsBefore)
  assert.equal(fs.statSync(settingsPath(d)).ino, settingsIno)
  assert.equal(fs.statSync(copyOf(d)).ino, copyIno)
  assert.match(r.stdout, /no change/)
  assert.match(r.stdout, /is current/)
  const c = cfg('compact')
  fs.writeFileSync(settingsPath(c), JSON.stringify({ statusLine: { type: 'command', command: `node ${shQ(copyOf(c))} -- 'x'` } }))
  const compactBefore = fs.readFileSync(settingsPath(c)), compactIno = fs.statSync(settingsPath(c)).ino
  const rc = install(c)
  assert.equal(rc.status, 0)
  assert.deepEqual(fs.readFileSync(settingsPath(c)), compactBefore)
  assert.equal(fs.statSync(settingsPath(c)).ino, compactIno)
  assert.match(rc.stdout, /no change/)
})

test('install over EXISTING with a copy whose bytes differ from the plugin file re-copies it, prints "copied", and leaves settings equal to EXISTING with only statusLine.command replaced by node \'<copy>\' -- \'<EXISTING command>\'', () => {
  const d = cfg('stale', EXISTING)
  assert.equal(install(d).status, 0)
  fs.writeFileSync(copyOf(d), '// stale copy from an older plugin\n')
  const r = install(d)
  assert.equal(r.status, 0)
  assert.ok(sameBytes(d))
  assert.match(r.stdout, /copied/)
  assert.deepEqual(settingsOf(d), { ...EXISTING, statusLine: { ...EXISTING.statusLine, command: `node ${shQ(copyOf(d))} -- ${shQ(EXISTING.statusLine.command)}` } })
})

// Removes a session's bridge dir an earlier test wrote, so a test's readBridge sees only its own run.
const forget = (id) => fs.rmSync(path.join(tmp, `dctr-${id}`), { recursive: true, force: true })

// Every key and string value in a parsed JSON value.
const strings = (v) => typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...strings(x)]) : []

test('install with no settings.json, over {theme: dark} and over EXISTING writes the statusLine command node \'<copy>\' --, for EXISTING followed by its quoted command, neither a key or string value in the settings written holds the plugin file path, and the text of settings.json holds it neither plain nor JSON-escaped', () => {
  for (const [d, tail] of [[cfg('n2'), ''], [cfg('t2', { theme: 'dark' }), ''], [cfg('e2', EXISTING), ` ${shQ(EXISTING.statusLine.command)}`]]) {
    assert.equal(install(d).status, 0)
    const s = settingsOf(d), command = s.statusLine.command
    assert.equal(command, `node ${shQ(copyOf(d))} --${tail}`)
    assert.ok(strings(s).includes(command), command)
    assert.deepEqual(strings(s).filter((v) => v.includes(bridge)), [], d)
    const raw = fs.readFileSync(settingsPath(d), 'utf8')
    assert.ok(!raw.includes(bridge), d)
    assert.ok(!raw.includes(JSON.stringify(bridge).slice(1, -1)), d)
  }
})

test('install without CLAUDE_CONFIG_DIR and with HOME set exits 0, writes the copy under HOME/.claude, and writes HOME/.claude/settings.json whose statusLine is node \'<copy>\' --', () => {
  const home = path.join(tmp, 'home'); fs.mkdirSync(home)
  const { CLAUDE_CONFIG_DIR, ...rest } = env
  const r = spawnSync('node', [bridge, 'install'], { env: { ...rest, HOME: home }, encoding: 'utf8', timeout: LIMIT, killSignal: 'SIGKILL' })
  assert.equal(r.status, 0, r.stderr)
  const c = path.join(home, '.claude')
  assert.ok(sameBytes(c))
  assert.ok(fs.existsSync(settingsPath(c)))
  assert.equal(settingsOf(c).statusLine.command, `node ${shQ(copyOf(c))} --`)
})

test('install of INNER into a config dir named host $X "q" `b` sp: the installed statusLine run through sh -c with X set and b a no-op shell function records host-1, prints INNER\'s bytes and exits 3, and a second install exits 0, prints "no change", leaves the copy byte-identical to the plugin file, and readBridge(\'host-1\') still names host-1 after it', () => {
  forget('host-1')
  const d = cfg(HOSTILE, { statusLine: { type: 'command', command: INNER } })
  const r = install(d)
  assert.equal(r.status, 0, r.stderr)
  assert.ok(sameBytes(d))
  const direct = sh(INNER, stdinFor('host-1'))
  // b is defined as a shell function so a command that expands the backticks in the path runs nothing from the host PATH.
  const run = sh(`b() { :; }; ${settingsOf(d).statusLine.command}`, stdinFor('host-1'), { ...env, X: 'expanded' })
  assert.equal(run.stdout.toString('latin1'), direct.stdout.toString('latin1'))
  assert.equal(run.status, 3)
  assert.equal(readBridge('host-1')?.session_id, 'host-1')
  const again = install(d)
  assert.equal(again.status, 0, again.stderr)
  assert.match(again.stdout, /no change/)
  assert.ok(sameBytes(d))
  assert.equal(readBridge('host-1')?.session_id, 'host-1')
})

test('without the installer: the config dir whose own name is host $X "q" `b` sp exists as named, and with b a no-op shell function, node "<copy>" -- true run through sh -c with X set exits non-zero and leaves no bridge file for naive-1', () => {
  const d = cfg(HOSTILE, {})
  fs.mkdirSync(path.dirname(copyOf(d)), { recursive: true }); fs.copyFileSync(bridge, copyOf(d))
  assert.equal(path.basename(d), HOSTILE)
  for (const c of ['$X', '"', '`', ' ']) assert.ok(path.basename(d).includes(c), c)
  assert.ok(fs.existsSync(copyOf(d)))
  // b is defined as a shell function so the backticks in the path run nothing from the host PATH.
  const naive = sh(`b() { :; }; node "${copyOf(d)}" -- true`, stdinFor('naive-1'), { ...env, X: 'expanded' })
  assert.equal(typeof naive.status, 'number', `signal ${naive.signal}`)
  assert.notEqual(naive.status, 0)
  assert.equal(fs.existsSync(path.join(tmp, 'dctr-naive-1', 'bridge.json')), false)
})

test('install over a statusLine of type script exits 1, names "script" on stderr, and leaves settings.json byte-identical', () => {
  const d = cfg('unsupported', UNSUP)
  const before = fs.readFileSync(settingsPath(d))
  const r = install(d)
  assert.equal(r.status, 1)
  assert.match(r.stderr, /refused.*"script"/)
  assert.deepEqual(fs.readFileSync(settingsPath(d)), before)
  assert.equal(fs.existsSync(copyOf(d)), false)
})

test('install over a settings.json holding { "theme": , [], null, or {"statusLine":{"type":"command"}} with no command string exits 1, prints a refusal on stderr and leaves the file as it was', () => {
  for (const text of ['{ "theme": ', '[]', 'null', '{"statusLine":{"type":"command"}}']) {
    const d = cfg('bad', text)
    const r = install(d)
    assert.equal(r.status, 1, text)
    assert.match(r.stderr, /dctr-bridge install refused/, text)
    assert.equal(fs.readFileSync(settingsPath(d), 'utf8'), text)
  }
})

test('install into a config dir whose settings.json is a directory exits 1, prints a refusal on stderr and leaves the directory in place', () => {
  const d = cfg('dir-settings')
  fs.mkdirSync(settingsPath(d))
  const r = install(d)
  assert.equal(r.status, 1)
  assert.match(r.stderr, /dctr-bridge install refused/)
  assert.ok(fs.statSync(settingsPath(d)).isDirectory())
})

test('no arguments, and the unknown mode frobnicate, each print the usage naming install on stderr and exit 2', () => {
  for (const args of [[], ['frobnicate']]) {
    const r = cli(args)
    assert.equal(r.status, 2, JSON.stringify(args))
    assert.match(r.stderr, /^usage: node dctr-bridge\.mjs install/, JSON.stringify(args))
  }
})

test('without the bridge: INNER prints three lines holding an ANSI escape and the byte 0xff that is not valid UTF-8, and exits 3', () => {
  const r = sh(INNER, '')
  assert.ok(r.stdout.includes(0x1b))
  assert.ok(r.stdout.includes(0xff))
  assert.equal(r.stdout.toString('latin1').split('\n').length, 3)
  assert.notDeepEqual(Buffer.from(r.stdout.toString('utf8')), r.stdout)
  assert.equal(r.status, 3)
  assert.equal(sh(INNER, '').status, 3)
})

test('without the bridge: INNER behind an unquoted sh -c wrapper that takes stdin prints line two but not the stdin byte {, which INNER alone prints', () => {
  const unquoted = sh(`sh -c 'cat >/dev/null' -- ${INNER}`, '{x').stdout.toString('latin1')
  assert.ok(unquoted.includes('line two'))
  assert.ok(!unquoted.includes('{'))
  assert.ok(sh(INNER, '{x').stdout.toString('latin1').includes('{'))
})

test('without the bridge: blocker, the TMPDIR of the failed-write case, is a regular file', () => {
  assert.ok(fs.statSync(blocker).isFile())
})

test('without the installer: EXISTING is a command statusLine with refreshInterval 5, and UNSUP has type script', () => {
  assert.equal(EXISTING.statusLine?.type, 'command')
  assert.equal(EXISTING.statusLine?.refreshInterval, 5)
  assert.equal(UNSUP.statusLine?.type, 'script')
})

// The clauses below run as one sequence in the order (clause 2, then 1, then 3) on a temp dir of their own,
// each clause's state, files and values carried into the next. INNER, EXISTING, UNSUP, stdinFor, shQ and bridge are the
// module-scope ones above. Where a command expands the hostile dir's backticks, b is first defined as a no-op shell
// function, so nothing on the host PATH named b runs.
test('the passthrough, race, install, reader and fixture clauses run as one sequence on a fresh TMPDIR: clause 2, then clause 1, then clause 3', { timeout: 300000 }, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-bridge-seq-'))
  const tmpWas = process.env.TMPDIR
  process.env.TMPDIR = tmp
  try {
    const env = { ...process.env, TMPDIR: tmp }
    const sh = (cmd, input, e = env) => spawnSync('sh', ['-c', cmd], { input, env: e, timeout: LIMIT, killSignal: 'SIGKILL' })
    const cli = (args, extraEnv = {}, input = '') => spawnSync('node', [bridge, ...args], { input, env: { ...env, ...extraEnv }, encoding: 'utf8', timeout: LIMIT, killSignal: 'SIGKILL' })

    const direct = sh(INNER, stdinFor('pass-1'))
    const wrapped = installStatusLine({ statusLine: { type: 'command', command: INNER } }, bridge).statusLine.command
    const through = sh(wrapped, stdinFor('pass-1'))
    await t.test('clause 2a — the installed wrap of a multi-line, ANSI, non-UTF-8, compound statusline passes stdout byte-identical and the exit code unchanged', () => {
      assert.equal(Buffer.compare(direct.stdout, through.stdout), 0)
      assert.equal(through.status, direct.status)
      assert.equal(through.status, 3)
    })
    await t.test('clause 2b — the same run wrote the bridge file for its session id with the window and used tokens', () => {
      assert.notEqual(JSON.stringify(readBridge('pass-1')), 'null')
      assert.equal(readBridge('pass-1').window, 200000)
      assert.equal(readBridge('pass-1').used, 15500)
    })

    const blocker = path.join(tmp, 'not-a-dir'); fs.writeFileSync(blocker, 'x')
    const failing = sh(wrapped, stdinFor('pass-2'), { ...env, TMPDIR: blocker })
    await t.test('clause 2c — a bridge write that fails changes neither the inner output nor its exit code', () => {
      assert.equal(Buffer.compare(direct.stdout, failing.stdout), 0)
      assert.equal(failing.status, 3)
    })

    const stuck = []
    const race = (id, script = bridge, ms = 60000) => new Promise((resolve) => {
      const c = spawn('node', [script, '--', 'cat >/dev/null'], { env, stdio: ['pipe', 'ignore', 'ignore'] })
      const k = setTimeout(() => { stuck.push(id); c.kill('SIGKILL') }, ms)
      c.on('exit', () => { clearTimeout(k); resolve() })
      c.stdin.on('error', () => { /* a writer that died early: its exit settles the race */ })
      c.stdin.end(stdinFor(id, { total_input_tokens: 1000 + id.length, pad: 'p'.repeat(200000) }))
    })
    let torn = 0, reads = 0, racing = true
    const poll = () => {
      for (const id of ['race-a', 'race-bb']) {
        let text = null
        try { text = fs.readFileSync(bridgeFile(id), 'utf8') } catch { /* not written yet */ }
        if (text !== null) { reads++; try { JSON.parse(text) } catch { torn++ } }
      }
      if (racing) setImmediate(poll)
    }
    poll()
    await Promise.all(Array.from({ length: 40 }, (_, i) => race(i % 2 ? 'race-bb' : 'race-a')))
    racing = false
    const complete = (id) => { try { const j = JSON.parse(fs.readFileSync(bridgeFile(id), 'utf8')); return j.session_id === id && j.used === 1000 + id.length && j.window === 200000 && j.pct === 8 && typeof j.t === 'string' && new Date(j.t).toISOString() === j.t } catch { return false } }
    const ino = (id) => { try { return fs.statSync(bridgeFile(id)).ino } catch { return null } }
    const inoBefore = ino('race-a')
    await race('race-a')
    const inoAfter = ino('race-a')
    await t.test('clause 2d — bridge processes for two sessions writing at once each leave a complete file carrying their own session id, a concurrent reader never sees a partial one, and a write replaces the file rather than rewriting it in place', () => {
      assert.ok(!stuck.length)
      assert.ok(complete('race-a'))
      assert.ok(complete('race-bb'))
      assert.equal(torn, 0)
      assert.ok(reads > 0)
      assert.ok(fs.readdirSync(path.dirname(bridgeFile('race-a'))).every((f) => !f.includes('.tmp')))
      assert.notEqual(inoBefore, null)
      assert.notEqual(inoAfter, null)
      assert.notEqual(inoAfter, inoBefore)
    })

    {
      const never = path.join(tmp, 'never.mjs')
      fs.writeFileSync(never, 'setInterval(() => {}, 1000)\n')
      const t0 = Date.now(); const before = stuck.length
      await race('never-exits', never, 500)
      await t.test('clause 2d2 — a writer that never exits is killed at its deadline and named, so the race settles with a verdict instead of hanging', () => {
        assert.equal(stuck.length, before + 1)
        assert.equal(stuck.at(-1), 'never-exits')
        assert.ok(Date.now() - t0 < 10000)
      })
      stuck.pop()
    }

    await t.test('clause 2e — bridgeFile(id) is the bridge.json in the state dir the hooks derive for that session', () => {
      assert.equal(bridgeFile('sess-x'), path.join(stateDir('sess-x'), 'bridge.json'))
    })

    await t.test('clause 2f — bridgeRecord reads the window, used tokens and percent; falls back to the current_usage sum; null without session or window', () => {
      assert.equal(JSON.stringify((({ t, ...r }) => r)(bridgeRecord(stdinFor('r1')))), JSON.stringify({ session_id: 'r1', window: 200000, used: 15500, pct: 8 }))
      assert.equal(typeof bridgeRecord(stdinFor('r1')).t, 'string')
      assert.equal(bridgeRecord({ session_id: 'r2', context_window: { context_window_size: 1000000, current_usage: { input_tokens: 5, cache_creation_input_tokens: 10, cache_read_input_tokens: 100, output_tokens: 7 } } }).used, 115)
      assert.equal(bridgeRecord({ session_id: 'r3', context_window: { context_window_size: 1000000, current_usage: null } }).used, null)
      assert.equal(bridgeRecord({ context_window: { context_window_size: 200000 } }), null)
      assert.equal(bridgeRecord({ session_id: 'r4', context_window: {} }), null)
      assert.equal(bridgeRecord('{not json'), null)
    })

    const cfg = (name, settings) => {
      const d = path.join(tmp, 'cfg', name); fs.mkdirSync(d, { recursive: true })
      if (settings !== undefined) fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify(settings, null, 2))
      return d
    }
    const settingsOf = (d) => JSON.parse(fs.readFileSync(path.join(d, 'settings.json'), 'utf8'))
    const copyOf = (d) => path.join(d, 'doctrine', 'dctr-bridge.mjs')

    const cNone = cfg('none'), cNoSl = cfg('no-sl', { theme: 'dark' }), cCmd = cfg('cmd', EXISTING)
    const rNone = cli(['install'], { CLAUDE_CONFIG_DIR: cNone }), rNoSl = cli(['install'], { CLAUDE_CONFIG_DIR: cNoSl }), rCmd = cli(['install'], { CLAUDE_CONFIG_DIR: cCmd })
    const sameBytes = (d) => fs.existsSync(copyOf(d)) && Buffer.compare(fs.readFileSync(copyOf(d)), fs.readFileSync(bridge)) === 0
    await t.test('clause 2g — install with no settings.json writes the copy and a statusline that runs only the copy, prints nothing and records the session', () => {
      assert.equal(rNone.status, 0)
      assert.ok(sameBytes(cNone))
      assert.equal(JSON.stringify(settingsOf(cNone)), JSON.stringify({ statusLine: { type: 'command', command: `node ${shQ(copyOf(cNone))} --` } }))
      assert.equal(sh(settingsOf(cNone).statusLine.command, stdinFor('bare-1')).stdout.length, 0)
      assert.equal(readBridge('bare-1')?.window, 200000)
    })
    await t.test('clause 2h — install over settings with no statusline adds one and keeps theme', () => {
      assert.equal(rNoSl.status, 0)
      assert.ok(sameBytes(cNoSl))
      assert.equal(settingsOf(cNoSl).theme, 'dark')
      assert.equal(settingsOf(cNoSl).statusLine.command, `node ${shQ(copyOf(cNoSl))} --`)
    })
    const wrappedCmd = settingsOf(cCmd).statusLine
    await t.test('clause 2i — install over a command statusline wraps it, keeps refreshInterval, padding, theme and hooks, and the wrap still prints the original output', () => {
      assert.equal(rCmd.status, 0)
      assert.ok(sameBytes(cCmd))
      assert.ok(wrappedCmd.command.startsWith(`node ${shQ(copyOf(cCmd))} -- `))
      assert.equal(wrappedCmd.refreshInterval, 5)
      assert.equal(wrappedCmd.padding, 0)
      assert.equal(settingsOf(cCmd).theme, 'dark')
      assert.equal(JSON.stringify(settingsOf(cCmd).hooks), '{"Stop":[]}')
      assert.equal(sh(wrappedCmd.command, stdinFor('inst-1')).stdout.toString(), 'HI THERE\n')
      assert.equal(readBridge('inst-1')?.session_id, 'inst-1')
    })
    const before = fs.readFileSync(path.join(cCmd, 'settings.json'))
    const rAgain = cli(['install'], { CLAUDE_CONFIG_DIR: cCmd })
    await t.test('clause 2j — a second install over an already-wrapped statusline exits 0, leaves settings.json byte-identical and prints no change or unchanged', () => {
      assert.equal(rAgain.status, 0)
      assert.equal(Buffer.compare(before, fs.readFileSync(path.join(cCmd, 'settings.json'))), 0)
      assert.match(rAgain.stdout, /no change|unchanged/i)
    })
    fs.writeFileSync(copyOf(cCmd), '// stale copy from an older plugin\n')
    const rStale = cli(['install'], { CLAUDE_CONFIG_DIR: cCmd })
    await t.test('clause 2k — install over a copy whose bytes differ from the plugin file re-copies it', () => {
      assert.equal(rStale.status, 0)
      assert.ok(sameBytes(cCmd))
    })
    await t.test('clause 2l — the text of the three settings.json files never names the plugin file the install ran from, plain or JSON-escaped', () => {
      assert.ok([cNone, cNoSl, cCmd].every((d) => !fs.readFileSync(path.join(d, 'settings.json'), 'utf8').includes(bridge)))
      assert.ok([cNone, cNoSl, cCmd].every((d) => !fs.readFileSync(path.join(d, 'settings.json'), 'utf8').includes(JSON.stringify(bridge).slice(1, -1))))
    })
    const home = path.join(tmp, 'home'); fs.mkdirSync(home)
    const envNoCfg = { HOME: home }; const rHome = spawnSync('node', [bridge, 'install'], { env: (({ CLAUDE_CONFIG_DIR, ...e }) => ({ ...e, ...envNoCfg }))(env), encoding: 'utf8', timeout: LIMIT, killSignal: 'SIGKILL' })
    await t.test('clause 2m — without CLAUDE_CONFIG_DIR the install exits 0 and writes the copy under ~/.claude', () => {
      assert.equal(rHome.status, 0)
      assert.ok(sameBytes(path.join(home, '.claude')))
    })

    const cHost = cfg('host $X "q" `b` sp', { statusLine: { type: 'command', command: INNER } })
    const rHost = cli(['install'], { CLAUDE_CONFIG_DIR: cHost })
    const hostRun = rHost.status === 0 ? sh(`b() { :; }; ${settingsOf(cHost).statusLine.command}`, stdinFor('host-1'), { ...env, X: 'expanded' }) : null
    const rHostAgain = cli(['install'], { CLAUDE_CONFIG_DIR: cHost })
    await t.test('clause 2n — install into a config dir whose path holds $X, a double quote, a backtick and a space: the installed statusLine run through sh -c records the session, passes the inner output and exit code 3 through, and a second install exits 0 and prints no change', () => {
      assert.equal(rHost.status, 0)
      assert.ok(sameBytes(cHost))
      assert.ok(hostRun)
      assert.equal(Buffer.compare(direct.stdout, hostRun.stdout), 0)
      assert.equal(hostRun.status, 3)
      assert.equal(readBridge('host-1')?.session_id, 'host-1')
      assert.equal(rHostAgain.status, 0)
      assert.match(rHostAgain.stdout, /no change/)
    })

    fs.mkdirSync(path.dirname(bridgeFile('sess-B')), { recursive: true })
    fs.writeFileSync(bridgeFile('sess-B'), JSON.stringify({ session_id: 'sess-A', window: 1000000, used: 5, pct: 0, t: 'x' }))
    await t.test('clause 1a — a bridge file whose session id is another session\'s is ignored by the reader', () => {
      assert.equal(readBridge('sess-B'), null)
    })
    cli(['--', 'true'], {}, stdinFor('sess-A'))
    await t.test('clause 1b — the reader returns the record for its own session', () => {
      assert.equal(readBridge('sess-A')?.session_id, 'sess-A')
      assert.equal(readBridge('sess-A').window, 200000)
    })
    fs.mkdirSync(path.dirname(bridgeFile('sess-C')), { recursive: true }); fs.writeFileSync(bridgeFile('sess-C'), '{"session_id":"sess-C","win')
    await t.test('clause 1c — a missing or truncated bridge file reads as null, never throws', () => {
      assert.equal(readBridge('sess-none'), null)
      assert.equal(readBridge('sess-C'), null)
    })

    const cUns = cfg('unsupported', UNSUP)
    const unsBefore = fs.readFileSync(path.join(cUns, 'settings.json'))
    const rUns = cli(['install'], { CLAUDE_CONFIG_DIR: cUns })
    let threw = ''; try { installStatusLine(UNSUP, '/c/dctr-bridge.mjs') } catch (e) { threw = e.message }
    await t.test('clause 1d — an unsupported statusline type is refused: exit 1, reason printed, settings byte-identical, installStatusLine throws', () => {
      assert.equal(rUns.status, 1)
      assert.match(rUns.stderr, /script/)
      assert.equal(Buffer.compare(unsBefore, fs.readFileSync(path.join(cUns, 'settings.json'))), 0)
      assert.match(threw, /script/)
    })
    const cBad = cfg('bad'); fs.writeFileSync(path.join(cBad, 'settings.json'), '{ "theme": ')
    const rBad = cli(['install'], { CLAUDE_CONFIG_DIR: cBad })
    await t.test('clause 1e — an unparseable settings.json is refused and left as it was', () => {
      assert.equal(rBad.status, 1)
      assert.equal(fs.readFileSync(path.join(cBad, 'settings.json'), 'utf8'), '{ "theme": ')
      assert.ok(rBad.stderr.length > 0)
    })
    const rUsage = cli([]), rUnknown = cli(['frobnicate'])
    await t.test('clause 1f — no arguments or an unknown mode exits 2, and no arguments prints usage naming install', () => {
      assert.equal(rUsage.status, 2)
      assert.equal(rUnknown.status, 2)
      assert.match(rUsage.stderr, /install/)
    })
    const once = installStatusLine({ statusLine: { type: 'command', command: 'x' } }, '/c/b.mjs')
    const onceText = JSON.stringify(once)
    await t.test('clause 1g — with the copy path /c/b.mjs, given its own wrap of the command x, installStatusLine returns settings that stringify the same as that wrap does after the call and did before it', () => {
      const resultText = JSON.stringify(installStatusLine(once, '/c/b.mjs'))
      assert.equal(resultText, JSON.stringify(once))
      assert.equal(resultText, onceText)
    })

    const raw = sh(INNER, '').stdout
    await t.test('clause 3a — without the bridge: the inner command really prints several lines, an ANSI escape and a non-UTF-8 byte, and exits 3', () => {
      assert.ok(raw.includes(0x1b))
      assert.ok(raw.includes(0xff))
      assert.equal(raw.toString('latin1').split('\n').length, 3)
      assert.equal(sh(INNER, '').status, 3)
      assert.notEqual(Buffer.compare(Buffer.from(raw.toString('utf8')), raw), 0)
    })
    const unquoted = sh(`sh -c 'cat >/dev/null' -- ${INNER}`, '{x').stdout.toString('latin1')
    await t.test('clause 3b — without the bridge: an unquoted wrap, whose wrapper takes stdin, leaves the second half no stdin byte to print', () => {
      assert.ok(!unquoted.includes('{'))
      assert.ok(unquoted.includes('line two'))
      assert.ok(sh(INNER, '{x').stdout.toString('latin1').includes('{'))
    })
    await t.test('clause 3c — without the reader: the other-session fixture names session A at session B\'s path, and the truncated one still exists and is not JSON, each at the literal path bridgeFile returns', () => {
      assert.equal(JSON.parse(fs.readFileSync(bridgeFile('sess-B'), 'utf8')).session_id, 'sess-A')
      assert.ok(bridgeFile('sess-B').includes('dctr-sess-B'))
      const bFile = path.join(tmp, 'dctr-sess-B', 'bridge.json')
      assert.equal(bridgeFile('sess-B'), bFile)
      assert.equal(JSON.parse(fs.readFileSync(bFile, 'utf8')).session_id, 'sess-A')
      assert.ok((() => { try { JSON.parse(fs.readFileSync(bridgeFile('sess-C'), 'utf8')); return false } catch { return true } })())
      const cFile = path.join(tmp, 'dctr-sess-C', 'bridge.json')
      assert.equal(bridgeFile('sess-C'), cFile)
      assert.ok(fs.existsSync(cFile))
      const cText = fs.readFileSync(cFile, 'utf8')
      assert.ok((() => { try { JSON.parse(cText); return false } catch { return true } })())
    })
    await t.test('clause 3d — without the installer: the command fixture has a statusline with refreshInterval, and the unsupported one a non-command type', () => {
      assert.equal(EXISTING.statusLine.type, 'command')
      assert.equal(EXISTING.statusLine.refreshInterval, 5)
      assert.notEqual(UNSUP.statusLine.type, 'command')
      assert.ok(fs.statSync(blocker).isFile())
    })
    const naive = sh(`b() { :; }; node "${copyOf(cHost)}" -- true`, stdinFor('naive-1'), { ...env, X: 'expanded' })
    await t.test('clause 3f — without the installer: the hostile config dir exists as named, and a double-quoted path to it, with b a no-op shell function, exits with a non-zero code and writes no bridge dir for naive-1', () => {
      assert.ok(fs.existsSync(copyOf(cHost)))
      assert.ok(cHost.includes('$X'))
      assert.ok(cHost.includes('"'))
      assert.ok(cHost.includes('`'))
      assert.ok(cHost.includes(' '))
      assert.equal(typeof naive.status, 'number')
      assert.notEqual(naive.status, 0)
      assert.equal(readBridge('naive-1'), null)
      assert.equal(fs.existsSync(path.join(tmp, 'dctr-naive-1')), false)
    })
    const tornFile = path.join(tmp, 'torn.json'); fs.writeFileSync(tornFile, '{"ok":1}')
    const fd = fs.openSync(tornFile, 'w'); const between = fs.readFileSync(tornFile, 'utf8'); fs.closeSync(fd)
    let tornParses = true; try { JSON.parse(between) } catch { tornParses = false }
    const inoInPlace = fs.statSync(tornFile).ino; fs.writeFileSync(tornFile, '{"ok":2}'); const inoRewritten = fs.statSync(tornFile).ino
    fs.writeFileSync(`${tornFile}.tmp`, '{"ok":3}'); fs.renameSync(`${tornFile}.tmp`, tornFile); const inoRenamed = fs.statSync(tornFile).ino
    await t.test('clause 3e — without the bridge: a file rewritten in place reads empty between truncate and write, which the race reader counts as torn, and keeps its inode, while a rename over it gives the path a new one', () => {
      assert.equal(between, '')
      assert.ok(!tornParses)
      assert.equal(inoRewritten, inoInPlace)
      assert.notEqual(inoRenamed, inoInPlace)
    })
  } finally {
    if (tmpWas === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = tmpWas
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
