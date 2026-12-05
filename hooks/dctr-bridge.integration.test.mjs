// node:test suite driving hooks/dctr-bridge.mjs as the CLI it is installed as: the statusLine passthrough
// (`node dctr-bridge.mjs -- <command>`), concurrent writers, `install` on each settings shape and its refusals, and the
// usage exit. Every child spawnSync starts runs under a timeout that kills it with SIGKILL, and each race writer under a
// deadline that does the same. Files go under a temp directory this file makes, sets as TMPDIR and removes. Every module-scope table and fixture constant, emptied, trips a test. Titles name the
// inputs their test runs and the outcome it asserts for them, nothing beyond those inputs.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { bridgeFile, readBridge, installStatusLine } from './dctr-bridge.mjs'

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

// A config dir at <TMPDIR>/cfg/<name>, the path old clause 2's cfg made, for the literal replays below.
const cfgAt = (name, settings) => {
  const d = path.join(tmp, 'cfg', name); fs.mkdirSync(d, { recursive: true })
  if (settings !== undefined) fs.writeFileSync(settingsPath(d), JSON.stringify(settings, null, 2))
  return d
}
// Removes a session's bridge dir an earlier test wrote, so a replay's readBridge sees only its own run.
const forget = (id) => fs.rmSync(path.join(tmp, `dctr-${id}`), { recursive: true, force: true })

test("old clause 2's install sequence on <TMPDIR>/cfg/none with no settings.json, cfg/no-sl holding {theme: dark} and cfg/cmd holding EXISTING: the three installs exit 0 and write the copy; none's settings stringify as {statusLine: {type: command, command: node '<copy>' --}}, whose command prints nothing and records bare-1; no-sl's keep theme dark with the command node '<copy>' --; cmd's command starts node '<copy>' -- , keeps refreshInterval 5, padding 0, theme dark and hooks {Stop: []}, prints HI THERE and records inst-1; a second install on cmd exits 0, prints no change and leaves settings.json's bytes; a stale copy on cmd is re-copied by a third install that exits 0; after it, the text of none's, no-sl's and cmd's settings.json holds the plugin file path neither plain nor JSON-escaped", () => {
  forget('bare-1'); forget('inst-1')
  const cNone = cfgAt('none'), cNoSl = cfgAt('no-sl', { theme: 'dark' }), cCmd = cfgAt('cmd', EXISTING)
  const rNone = install(cNone), rNoSl = install(cNoSl), rCmd = install(cCmd)
  assert.equal(rNone.status, 0, rNone.stderr)
  assert.ok(sameBytes(cNone))
  assert.equal(JSON.stringify(settingsOf(cNone)), JSON.stringify({ statusLine: { type: 'command', command: `node ${shQ(copyOf(cNone))} --` } }))
  assert.equal(sh(settingsOf(cNone).statusLine.command, stdinFor('bare-1')).stdout.length, 0)
  assert.equal(readBridge('bare-1')?.window, 200000)
  assert.equal(rNoSl.status, 0, rNoSl.stderr)
  assert.ok(sameBytes(cNoSl))
  assert.equal(settingsOf(cNoSl).theme, 'dark')
  assert.equal(settingsOf(cNoSl).statusLine.command, `node ${shQ(copyOf(cNoSl))} --`)
  const sl = settingsOf(cCmd).statusLine
  assert.equal(rCmd.status, 0, rCmd.stderr)
  assert.ok(sameBytes(cCmd))
  assert.ok(sl.command.startsWith(`node ${shQ(copyOf(cCmd))} -- `), sl.command)
  assert.equal(sl.refreshInterval, 5)
  assert.equal(sl.padding, 0)
  assert.equal(settingsOf(cCmd).theme, 'dark')
  assert.equal(JSON.stringify(settingsOf(cCmd).hooks), '{"Stop":[]}')
  assert.equal(sh(sl.command, stdinFor('inst-1')).stdout.toString(), 'HI THERE\n')
  assert.equal(readBridge('inst-1')?.session_id, 'inst-1')
  const before = fs.readFileSync(settingsPath(cCmd))
  const rAgain = install(cCmd)
  assert.equal(rAgain.status, 0)
  assert.deepEqual(fs.readFileSync(settingsPath(cCmd)), before)
  assert.match(rAgain.stdout, /no change|unchanged/i)
  fs.writeFileSync(copyOf(cCmd), '// stale copy from an older plugin\n')
  const rStale = install(cCmd)
  assert.equal(rStale.status, 0)
  assert.ok(sameBytes(cCmd))
  for (const d of [cNone, cNoSl, cCmd]) {
    const raw = fs.readFileSync(settingsPath(d), 'utf8')
    assert.ok(!raw.includes(bridge), d)
    assert.ok(!raw.includes(JSON.stringify(bridge).slice(1, -1)), d)
  }
})

test('old clauses 2n then 3f on <TMPDIR>/cfg/host $X "q" `b` sp holding a statusLine of INNER: an install exits 0; the installed statusLine run through sh -c with X set and b a no-op shell function, with the host-1 payload, prints the bytes INNER alone prints for the pass-1 payload and exits 3; a second install exits 0 and prints no change; after it the copy is byte-identical to the plugin file and readBridge(\'host-1\') names host-1; then the dir\'s own name is host $X "q" `b` sp, the installed copy exists, and with b a no-op shell function node "<copy>" -- true run through sh -c with X set exits non-zero and readBridge(\'naive-1\') is null', () => {
  forget('host-1'); forget('naive-1')
  const cHost = cfgAt(HOSTILE, { statusLine: { type: 'command', command: INNER } })
  const direct = sh(INNER, stdinFor('pass-1'))
  const rHost = install(cHost)
  assert.equal(rHost.status, 0, rHost.stderr)
  // b is defined so a command that expands the backticks in the path runs nothing from the host PATH (round 2's D1).
  const hostRun = sh(`b() { :; }; ${settingsOf(cHost).statusLine.command}`, stdinFor('host-1'), { ...env, X: 'expanded' })
  const rHostAgain = install(cHost)
  assert.ok(sameBytes(cHost))
  assert.equal(hostRun.stdout.toString('latin1'), direct.stdout.toString('latin1'))
  assert.equal(hostRun.status, 3)
  assert.equal(readBridge('host-1')?.session_id, 'host-1')
  assert.equal(rHostAgain.status, 0, rHostAgain.stderr)
  assert.match(rHostAgain.stdout, /no change/)
  assert.ok(fs.existsSync(copyOf(cHost)))
  assert.equal(path.basename(cHost), HOSTILE)
  for (const c of ['$X', '"', '`', ' ']) assert.ok(path.basename(cHost).includes(c), c)
  // b is defined as a shell function so the backticks in the path run nothing from the host PATH (round 1's C10 control).
  const naive = sh(`b() { :; }; node "${copyOf(cHost)}" -- true`, stdinFor('naive-1'), { ...env, X: 'expanded' })
  assert.equal(typeof naive.status, 'number', `signal ${naive.signal}`)
  assert.notEqual(naive.status, 0)
  assert.equal(readBridge('naive-1'), null)
})

// Every key and string value in a parsed JSON value.
const strings = (v) => typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...strings(x)]) : []

test('install with no settings.json, over {theme: dark} and over EXISTING writes the statusLine command node \'<copy>\' --, for EXISTING followed by its quoted command, and neither a key or string value in the settings written nor the text of settings.json holds the plugin file path, plain or JSON-escaped', () => {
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
