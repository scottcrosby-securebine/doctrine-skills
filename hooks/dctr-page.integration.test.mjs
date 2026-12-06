// node:test suite driving hooks/dctr-page.mjs as the server it is, spawned with node over a fixture tracking root whose
// name holds <, & and >: the loopback server's start line, its page compared with what `dctr-project.mjs status` prints
// for the same tree in the same environment, a fresh read per request, unreadable Records, and an unreadable project file
// answered 503 with a page holding status's message escaped and nothing else; refusals of a GET or POST request
// (405 with Allow: GET, HEAD, 404, 421) whose body is their status line alone; every refusal before listening, each exiting non-zero with its one stderr line, whole, and leaving no listener
// at 127.0.0.1 or ::1 on the port its argv names (127.0.0.1 always, ::1 where it refused a connection before the
// start), or on the default port 8787 where it names none (each address checked where it refused a connection before
// the start, the test skipped where neither did), and a port already in use; a non-loopback bind on this host's LAN address, where it has one, with its warning
// line and Basic auth; the canonical URL line of shorthand and mixed-case binds; the handler's herdr snapshot calls
// counted through a logging herdr shim, one per statusFor that reaches its seat reader (a read of a file by any other
// path, or a statusFor that throws first, is not counted); an ::1 bind (where a plain listener at ::1 gets
// EADDRNOTAVAIL or EAFNOSUPPORT, the server must exit naming that error, and the test then skips); and a tripwire herdr on PATH called zero times with HERDR_ENV unset. Tests run in file order and share the servers
// they start. Every server left running when the file ends is killed with SIGKILL, and each HTTP request has a deadline
// of 5 seconds from its start. Files go under a temp directory this file makes and removes. Every module-scope table,
// emptied, trips a test. Titles name the cases each test runs and the outcome it asserts.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import http from 'node:http'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'

const PAGE = path.join(import.meta.dirname, 'dctr-page.mjs')
const PROJECT = path.join(import.meta.dirname, 'dctr-project.mjs')
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-page-int-')))
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
// A path as one single-quoted shell word, so no character in TMPDIR is expanded by the shim's shell.
const sq = (p) => `'${p.replace(/'/g, `'\\''`)}'`
const trip = path.join(tmp, 'herdr-was-called')
fs.writeFileSync(path.join(bin, 'herdr'), `#!/bin/sh\ntouch ${sq(trip)}\nexit 0\n`); fs.chmodSync(path.join(bin, 'herdr'), 0o755)
const home = path.join(tmp, 'home')
// An empty codex state dir: codex jobs read as (none), while live seats, outside herdr, read as unknown.
fs.mkdirSync(path.join(home, '.claude', 'plugins', 'data', 'codex-openai-codex', 'state'), { recursive: true })
const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, HOME: home, HERDR_WORKSPACE_ID: '', HERDR_PANE_ID: '', DCTR_VIEW_REQUEST_DIR: '', DCTR_PAGE_PASSWORD: '', CLAUDE_CODE_SESSION_ID: '', CLAUDE_CONFIG_DIR: '' }
delete env.HERDR_ENV

const children = []
after(async () => {
  for (const s of children) if (s.code === undefined) s.child.kill('SIGKILL')
  fs.rmSync(tmp, { recursive: true, force: true })
})

// ---------------------------------------------------------------- the fixture tracking root
// The root's name holds <, & and >, so a message naming it shows whether HTTP escaped it.
const root = path.join(tmp, 'track<&>')
const P = path.join(root, 'docs/PROJECT.md')
const write = (f, body) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body) }
write(P, '# Project: page\nState: Ruled\nCurrent epic: E7\nCertification target: none\nRecords: docs/records\n\n## Epics\n| ID | Title | Record |\n|---|---|---|\n| E7 | One | docs/epics/E7.md |\n')
write(path.join(root, 'docs/epics/E7.md'), '# Epic E7: One\nState: Open\n')
write(path.join(root, 'docs/records/alpha.md'), '# Phase alpha <i>&amp;</i> "q"\nstate: Open\n')
// Values the page shows and no refusal body may carry.
const VALUES = ['project: Ruled', '  E7 ', 'current epic: E7', 'Phase alpha', 'state: Open']
const carriesValue = (body) => VALUES.some((v) => body.includes(v))
// A refusal's whole body: its status line, as the server writes it, and nothing read from the tree.
const refusalBody = (status) => `${status} ${http.STATUS_CODES[status]}\n`

const cliStatus = () => spawnSync('node', [PROJECT, 'status', root], { env, encoding: 'utf8' })
// The page the server must send for status's stdout: the document, its lines escaped in one <pre>.
const escHtml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const statusPage = (stdout) => `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>doctrine status</title></head>\n<body><pre>\n${escHtml(stdout.replace(/\n$/, ''))}</pre></body></html>\n`
const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
// The text inside the one <pre>, unescaped, less the newline after <pre> the HTML parser drops.
const preText = (html) => { const m = /<pre>\n?([\s\S]*?)<\/pre>/.exec(html); return m ? unescape(m[1]) : null }

// A non-internal IPv4 address of this host, where it has one: what a wildcard answers on and a loopback bind does not.
const LAN = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address
const NO_LAN = !LAN && 'this host has no non-internal IPv4 address'

// The refusal lines, whole, as the server prints them on stderr.
const MSG = {
  contained: 'dctr-page: refused: a contained session (DCTR_VIEW_REQUEST_DIR set) must reach nothing on the host',
  usage: 'usage: node dctr-page.mjs <tracking root> [--port N] [--host ADDR]',
  port: (p) => `dctr-page: refused: --port ${JSON.stringify(p)} is not a port from 0 to 65535`,
  notDir: (r) => `dctr-page: refused: tracking root ${JSON.stringify(r)} is not a directory`,
  notHost: (h) => `dctr-page: refused: --host ${JSON.stringify(h)} is not a host: give an address or a name, with no port`,
  wildcard: (h) => `dctr-page: refused: --host ${JSON.stringify(h)} is a wildcard bind; name a specific address`,
  password: (h) => `dctr-page: refused: --host ${JSON.stringify(h)} is not loopback and DCTR_PAGE_PASSWORD is unset or empty`,
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const waitFor = async (pred, ms = 5000) => { const t = Date.now(); while (!pred() && Date.now() - t < ms) await sleep(20); return pred() }
const startServer = (args, extra = {}) => {
  const child = spawn('node', [PAGE, ...args], { env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] })
  const s = { child, out: '', err: '', code: undefined }
  child.stdout.on('data', (d) => { s.out += d }); child.stderr.on('data', (d) => { s.err += d })
  // close, not exit: the child's piped stdout and stderr are drained by then, so a test reading them whole reads all.
  child.on('close', (c, sig) => { s.code = c ?? sig })
  children.push(s)
  return s
}
const stop = async (s) => { if (s.code === undefined) { s.child.kill('SIGTERM'); await waitFor(() => s.code !== undefined) } }
const request = (port, { method = 'GET', path: p = '/', headers = {}, host = '127.0.0.1' } = {}) => new Promise((resolve) => {
  const r = http.request({ host, port, method, path: p, headers }, (res) => {
    let body = ''; res.setEncoding('utf8'); res.on('data', (d) => { body += d })
    res.on('end', () => done({ status: res.statusCode, headers: res.headers, body }))
    res.on('aborted', () => done({ error: 'ABORTED' })); res.on('error', (e) => done({ error: e.code ?? e.message }))
  })
  // A deadline from the start of the request, so a response that never ends fails its test instead of hanging the suite.
  const timer = setTimeout(() => { r.destroy(); done({ error: 'TIMEOUT after 5s' }) }, 5000)
  const done = (v) => { clearTimeout(timer); resolve(v) }
  r.on('error', (e) => done({ error: e.code })); r.end()
})
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)) }) })
// true when the connection opens, else the error's code, or 'timeout' when it neither opens nor fails within 2 seconds.
// Only 'ECONNREFUSED' proves nothing listens: another error (EMFILE, say) proves nothing either way.
const connects = (port, host = '127.0.0.1') => new Promise((resolve) => {
  const c = net.connect(port, host); c.setTimeout(2000, () => { c.destroy(); resolve('timeout') })
  c.on('connect', () => { c.destroy(); resolve(true) }); c.on('error', (e) => resolve(e.code ?? e.message))
})
test('connects, without the server: a free port reads ECONNREFUSED, and a failure that is not a refusal (a name that does not resolve) reads neither ECONNREFUSED nor false', async () => {
  assert.equal(await connects(await freePort()), 'ECONNREFUSED')
  const other = await connects(1, 'no-such-host.invalid')
  assert.notEqual(other, 'ECONNREFUSED'); assert.notEqual(other, false)
})
// Which of the two loopback addresses answer on the port.
const loopbackAnswers = async (port) => ({ v4: await connects(port), v6: await connects(port, '::1') })
// Whether this host has no IPv6, read from a plain listener rather than from the server under test: EADDRNOTAVAIL or
// EAFNOSUPPORT at ::1, as the old selftest read it; any other error runs the test, which then fails.
const NO_V6 = await new Promise((r) => { const srv = net.createServer(); srv.once('error', (e) => r((e.code === 'EADDRNOTAVAIL' || e.code === 'EAFNOSUPPORT') && e.code)); srv.listen(0, '::1', () => srv.close(() => r(false))) })

// ---------------------------------------------------------------- the loopback server
const lo = {}
test('loopback start with no --host: stdout is exactly one line http://127.0.0.1:<real port>/ and stderr is empty', async () => {
  lo.s = startServer([root, '--port', '0'])
  await waitFor(() => lo.s.out.includes('\n') || lo.s.code !== undefined)
  await sleep(150)
  const m = /^http:\/\/127\.0\.0\.1:(\d+)\/\n$/.exec(lo.s.out)
  assert.ok(m, JSON.stringify([lo.s.out, lo.s.err, lo.s.code]))
  lo.port = Number(m[1]); lo.host = `127.0.0.1:${lo.port}`
  assert.ok(lo.port > 0)
  assert.equal(lo.s.err, '')
})
const need = (o, what) => assert.ok(o.port > 0, `${what} did not start`)
const needPort = () => need(lo, 'the loopback server')

test('loopback GET / with Host <bind>:<port>: 200, Content-Type text/html; charset=utf-8, Cache-Control no-store, and no access-control-* header', async () => {
  needPort()
  lo.want1 = cliStatus()
  lo.r1 = await request(lo.port, { headers: { Host: lo.host } })
  assert.equal(lo.r1.status, 200)
  assert.equal(lo.r1.headers['content-type'], 'text/html; charset=utf-8')
  assert.equal(lo.r1.headers['cache-control'], 'no-store')
  assert.equal(Object.keys(lo.r1.headers).some((k) => k.startsWith('access-control-')), false)
})
test('loopback GET /: the <pre> is exactly what status prints for the same tree in the same environment, status exiting 0, and the whole page is that text in the page document', () => {
  needPort()
  assert.equal(lo.want1.status, 0)
  assert.equal(preText(lo.r1.body ?? ''), lo.want1.stdout.replace(/\n$/, ''))
  assert.equal(lo.r1.body, statusPage(lo.want1.stdout))
})
test('loopback GET /: the record heading\'s <i> and &amp; arrive escaped as &lt;i&gt;&amp;amp;&lt;/i&gt;, never as markup', () => {
  needPort()
  assert.equal(lo.r1.body?.includes('<i>'), false)
  assert.ok(lo.r1.body?.includes('&lt;i&gt;&amp;amp;&lt;/i&gt;'))
})
test('loopback GET /: the status run the page was compared with printed the raw heading Phase alpha <i>&amp;</i> "q": state: Open, live seats: unknown and codex jobs (none)', () => {
  needPort()
  assert.ok(lo.want1.stdout.includes('Phase alpha <i>&amp;</i> "q": state: Open'))
  assert.ok(lo.want1.stdout.includes('live seats: unknown'))
  assert.match(lo.want1.stdout, /codex jobs[^\n]*:\n {2}\(none\)/)
})
test('loopback fixtures, without the server: status prints the raw heading Phase alpha <i>&amp;</i> "q": state: Open, live seats: unknown and codex jobs (none)', () => {
  const st = cliStatus()
  assert.ok(st.stdout.includes('Phase alpha <i>&amp;</i> "q": state: Open'))
  assert.ok(st.stdout.includes('live seats: unknown'))
  assert.match(st.stdout, /codex jobs[^\n]*:\n {2}\(none\)/)
})
test('loopback HEAD /: 200 with an empty body', async () => {
  needPort()
  const r = await request(lo.port, { method: 'HEAD', headers: { Host: lo.host } })
  assert.equal(r.status, 200)
  assert.equal(r.body, '')
})
test('loopback GET / with Host localhost:<port>: 200', async () => {
  needPort()
  assert.equal((await request(lo.port, { headers: { Host: `localhost:${lo.port}` } })).status, 200)
})

// No state between requests: the next request reads the changed file.
test('loopback fresh read: after the project State changes from Ruled to Done, the next GET shows project: Done, matches status, and differs from the first page', async () => {
  needPort()
  fs.writeFileSync(P, fs.readFileSync(P, 'utf8').replace('State: Ruled', 'State: Done'))
  const want2 = cliStatus(), r2 = await request(lo.port, { headers: { Host: lo.host } })
  assert.equal(r2.status, 200)
  assert.equal(preText(r2.body ?? ''), want2.stdout.replace(/\n$/, ''))
  assert.equal(r2.body, statusPage(want2.stdout))
  assert.notEqual(preText(r2.body ?? ''), preText(lo.r1.body ?? ''))
  assert.ok(r2.body.includes('project: Done'))
})
test('loopback fresh read fixtures, without the server: the project file reads State: Done between the two requests, and the first status printed project: Ruled', () => {
  try {
    assert.match(fs.readFileSync(P, 'utf8'), /^State: Done$/m)
    assert.ok(lo.want1?.stdout.includes('project: Ruled'))
  } finally { fs.writeFileSync(P, fs.readFileSync(P, 'utf8').replace('State: Done', 'State: Ruled')) }
})

const REFUSED_METHODS = ['POST', 'PUT', 'DELETE']
for (const method of REFUSED_METHODS) {
  test(`loopback ${method} /: 405 with Allow: GET, HEAD and no status value in the body (the body is its status line alone)`, async () => {
    needPort()
    const r = await request(lo.port, { method, headers: { Host: lo.host } })
    assert.equal(r.status, 405)
    assert.equal(r.headers.allow, 'GET, HEAD')
    assert.equal(r.body, refusalBody(405))
    assert.equal(carriesValue(r.body), false)
  })
}
test('loopback GET /status: 404 with no status value in the body (the body is its status line alone)', async () => {
  needPort()
  const r = await request(lo.port, { path: '/status', headers: { Host: lo.host } })
  assert.equal(r.status, 404)
  assert.equal(r.body, refusalBody(404))
  assert.equal(carriesValue(r.body), false)
})
test('loopback GET / with Host attacker.example:<port>: 421 with no status value in the body (the body is its status line alone) (E5-S18)', async () => {
  needPort()
  const r = await request(lo.port, { headers: { Host: `attacker.example:${lo.port}` } })
  assert.equal(r.status, 421)
  assert.equal(r.body, refusalBody(421))
  assert.equal(carriesValue(r.body), false)
})
test('loopback refusal fixtures: the first served body does carry the status values, so their absence above is a refusal', () => {
  needPort()
  assert.equal(carriesValue(lo.r1.body ?? ''), true)
})

// Records unreadable (E5-S9): the page says what status says.
const recs = path.join(root, 'docs/records'), away = path.join(root, 'docs/records-away')
test('loopback with Records renamed away: the page matches status, which prints open records: unknown with no entry', async () => {
  needPort()
  fs.renameSync(recs, away)
  const want3 = cliStatus(), r3 = await request(lo.port, { headers: { Host: lo.host } })
  assert.equal(preText(r3.body ?? ''), want3.stdout.replace(/\n$/, ''))
  assert.equal(r3.body, statusPage(want3.stdout))
  assert.match(want3.stdout, /^open records: unknown\nobsolete/m)
})
test('loopback Records fixtures, without the server: the Records folder is gone', () => {
  try { assert.equal(fs.existsSync(recs), false) } finally { if (fs.existsSync(away)) fs.renameSync(away, recs) }
})

// docs/PROJECT.md unreadable: 503 carrying status's own message.
test('loopback with no docs/PROJECT.md: 503 carrying exactly the message status prints on stderr with exit 2, escaped (the <&> in the root\'s name arrives as &lt;&amp;&gt;), the page holding that message and nothing else', async () => {
  needPort()
  fs.renameSync(P, `${P}.away`)
  const want4 = cliStatus(), r4 = await request(lo.port, { headers: { Host: lo.host } })
  assert.equal(r4.status, 503)
  assert.equal(want4.status, 2)
  assert.equal(preText(r4.body ?? ''), want4.stderr.replace(/\n$/, ''))
  assert.equal(carriesValue(r4.body), false)
  const raw = /<pre>\n?([\s\S]*?)<\/pre>/.exec(r4.body ?? '')?.[1] ?? ''
  assert.ok(raw.includes('track&lt;&amp;&gt;'), raw)
  assert.doesNotMatch(raw, /[<>]/)
  assert.equal(r4.body, `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>doctrine status unavailable</title></head>\n<body><pre>\n${escHtml(want4.stderr.replace(/\n$/, ''))}</pre></body></html>\n`)
})
test('loopback unreadable-project fixtures, without the server: the project file is absent', () => {
  try { assert.equal(fs.existsSync(P), false) } finally { if (fs.existsSync(`${P}.away`)) fs.renameSync(`${P}.away`, P) }
})
test('loopback with docs/PROJECT.md back: GET / is 200 again', async () => {
  needPort()
  assert.equal((await request(lo.port, { headers: { Host: lo.host } })).status, 200)
})
test('loopback after every request above: the server wrote nothing more, stdout still the one URL line and stderr empty', async () => {
  needPort()
  await sleep(100)
  assert.equal(lo.s.out, `http://127.0.0.1:${lo.port}/\n`)
  assert.equal(lo.s.err, '')
  await stop(lo.s)
})

// ---------------------------------------------------------------- refusals before listening
// Non-zero, the one refusal line on stderr, no stdout, and nothing listening at 127.0.0.1 or ::1 on the port its argv
// names, or on the default port 8787 where its argv names none.
const REFUSED_STARTS = [
  ['a contained session (E5-S19)', [root, '--port', '<port>'], { DCTR_VIEW_REQUEST_DIR: tmp }, () => MSG.contained],
  ['a non-loopback --host 192.0.2.1 with no password (E5-S16)', [root, '--host', '192.0.2.1', '--port', '<port>'], {}, () => MSG.password('192.0.2.1')],
  ['a non-loopback --host 192.0.2.1 with an empty password', [root, '--host', '192.0.2.1', '--port', '<port>'], { DCTR_PAGE_PASSWORD: '' }, () => MSG.password('192.0.2.1')],
  // A wildcard bind answers on loopback too, so "no listener on 127.0.0.1:<port>" is what it would have broken.
  ['--host 0.0.0.0 with a password set (a wildcard bind)', [root, '--host', '0.0.0.0', '--port', '<port>'], { DCTR_PAGE_PASSWORD: 'pw' }, () => MSG.wildcard('0.0.0.0')],
  ['--host :: with a password set (a wildcard bind)', [root, '--host', '::', '--port', '<port>'], { DCTR_PAGE_PASSWORD: 'pw' }, () => MSG.wildcard('::')],
  ...['0', '::0', '0:0:0:0:0:0:0:0', '::ffff:0.0.0.0'].map((h) => [`--host ${h} with a password set (a wildcard spelling)`, [root, '--host', h, '--port', '<port>'], { DCTR_PAGE_PASSWORD: 'pw' }, () => MSG.wildcard(h)]),
  ['--host 127.0.0.1:80, which is not one host', [root, '--host', '127.0.0.1:80', '--port', '<port>'], { DCTR_PAGE_PASSWORD: 'pw' }, () => MSG.notHost('127.0.0.1:80')],
  ['--port given twice (N1)', [root, '--port', '<port>', '--port', '<port>'], {}, () => MSG.usage],
  ['--host given twice (N1)', [root, '--host', '127.0.0.1', '--host', '127.0.0.1', '--port', '<port>'], {}, () => MSG.usage],
  ['a malformed --port abc', [root, '--port', 'abc'], {}, () => MSG.port('abc')],
  ['an unknown flag --bogus', [root, '--port', '<port>', '--bogus'], {}, () => MSG.usage],
  ['a flag with no value', [root, '--port'], {}, () => MSG.usage],
  ['two tracking roots', [root, root, '--port', '<port>'], {}, () => MSG.usage],
  ['no tracking root', ['--port', '<port>'], {}, () => MSG.usage],
  ['a tracking root that is a file', [P, '--port', '<port>'], {}, () => MSG.notDir(P)],
  // A value holding a newline is printed escaped, so the refusal stays one stderr line (P2-C2).
  ['a --host holding a newline', [root, '--host', '127.0.0.1\nsecond line', '--port', '<port>'], {}, () => MSG.notHost('127.0.0.1\nsecond line')],
  ['a tracking root holding a newline', [`${root}\nsecond line`, '--port', '<port>'], {}, () => MSG.notDir(`${root}\nsecond line`)],
]
const DEFAULT_PORT = 8787
for (const [name, args, extra, want] of REFUSED_STARTS) {
  const run = {}
  test(`refused start on ${name}: exits non-zero with its one refusal line on stderr, whole, and no stdout`, async () => {
    run.port = args.includes('<port>') ? await freePort() : DEFAULT_PORT
    run.before = await loopbackAnswers(run.port)
    const s = run.s = startServer(args.map((a) => (a === '<port>' ? String(run.port) : a)), extra)
    await waitFor(() => s.code !== undefined)
    assert.equal(typeof s.code, 'number', JSON.stringify([s.code, s.out, s.err]))
    assert.notEqual(s.code, 0)
    assert.equal(s.err, `${want()}\n`)
    assert.equal(s.out, '')
  })
  test(`refused start on ${name}: leaves no listener at 127.0.0.1 or ::1 on ${args.includes('<port>') ? 'the port its argv names' : 'the default port 8787'}`, async (t) => {
    try {
      assert.ok(run.port > 0, 'the refused start never ran')
      // Only an address that refused a connection before the start is checked after it; a timeout or another error is unknown.
      // On the port its argv names, freshly free, 127.0.0.1 is checked whatever its probe before said, as the old selftest did.
      const named = args.includes('<port>')
      if (!named && run.before.v4 !== 'ECONNREFUSED' && run.before.v6 !== 'ECONNREFUSED') return t.skip(`port ${run.port} did not refuse a connection at either address before the start`)
      const after = await loopbackAnswers(run.port)
      if (named || run.before.v4 === 'ECONNREFUSED') assert.equal(after.v4, 'ECONNREFUSED', 'something answers on the port at 127.0.0.1')
      if (run.before.v6 === 'ECONNREFUSED') assert.equal(after.v6, 'ECONNREFUSED', 'something answers on the port at ::1')
    } finally { if (run.s) await stop(run.s) }
  })
}
test('refused start fixtures, without the server: both newline values hold a newline, the root with one does not exist, and the file root is a file', () => {
  assert.ok('127.0.0.1\nsecond line'.includes('\n'))
  assert.equal(fs.existsSync(`${root}\nsecond line`), false)
  assert.equal(fs.statSync(P).isFile(), true)
})

// The bind fails: the port is held by another listener.
const held = {}
test('a --port already in use: exits non-zero with the one line dctr-page: cannot listen on 127.0.0.1:<port> (EADDRINUSE) on stderr, and no URL line', async () => {
  held.holder = net.createServer().listen(0, '127.0.0.1'); await waitFor(() => held.holder.address())
  held.port = held.holder.address().port
  const s = held.s = startServer([root, '--port', String(held.port)])
  await waitFor(() => s.code !== undefined)
  assert.equal(typeof s.code, 'number', JSON.stringify([s.code, s.out, s.err]))
  assert.notEqual(s.code, 0)
  assert.equal(s.err, `dctr-page: cannot listen on 127.0.0.1:${held.port} (EADDRINUSE)\n`)
  assert.equal(s.out, '')
})
test('a --port already in use, fixture: that port really was held by another listener', async () => {
  try { assert.equal(await connects(held.port), true, 'nothing on the port') } finally { await stop(held.s); held.holder.close() }
})

// ---------------------------------------------------------------- a non-loopback bind (E5-S17)
const nl = {}
const PW = `pw-${process.pid}-secret`
const auth = (pw) => `Basic ${Buffer.from(`u:${pw}`).toString('base64')}`
test('non-loopback start on --host <this host\'s LAN address> with DCTR_PAGE_PASSWORD set: stdout is http://<that address>:<port>/ and then the one line warning that plain-HTTP Basic auth sends the password unencrypted and naming a TLS reverse proxy', { skip: NO_LAN }, async () => {
  nl.s = startServer([root, '--host', LAN, '--port', '0'], { DCTR_PAGE_PASSWORD: PW })
  await waitFor(() => nl.s.out.split('\n').length >= 3 || nl.s.code !== undefined)
  await sleep(150)
  const lines = nl.s.out.split('\n'), m = new RegExp(`^http://${LAN.replace(/\./g, '\\.')}:(\\d+)/$`).exec(lines[0])
  assert.ok(m, JSON.stringify([nl.s.out, nl.s.err]))
  nl.port = Number(m[1]); nl.host = `${LAN}:${nl.port}`
  assert.equal(lines.length, 3)
  assert.equal(lines[2], '')
  assert.equal(lines[1], 'Basic auth over plain HTTP sends the password unencrypted; on an open network put a TLS reverse proxy in front of this server')
})
test('non-loopback start: the password appears nowhere on stdout or stderr', { skip: NO_LAN }, () => {
  assert.ok(nl.s, 'the non-loopback server never started')
  assert.equal(nl.s.out.includes(PW), false)
  assert.equal(nl.s.err.includes(PW), false)
})
test('non-loopback GET / with no credentials: 401 with WWW-Authenticate: Basic realm="doctrine" and no status value in the body (the body is its status line alone)', { skip: NO_LAN }, async () => {
  need(nl, 'the non-loopback server')
  const r = await request(nl.port, { host: LAN, headers: { Host: nl.host } })
  assert.equal(r.status, 401)
  assert.equal(r.body, refusalBody(401))
  assert.equal(r.headers['www-authenticate'], 'Basic realm="doctrine"')
  assert.equal(carriesValue(r.body), false)
})
test('non-loopback GET / with a wrong password: 401 with no status value in the body (the body is its status line alone)', { skip: NO_LAN }, async () => {
  need(nl, 'the non-loopback server')
  const r = await request(nl.port, { host: LAN, headers: { Host: nl.host, Authorization: auth('nope') } })
  assert.equal(r.status, 401)
  assert.equal(r.body, refusalBody(401))
  assert.equal(carriesValue(r.body), false)
})
test('non-loopback GET / with the right password: 200 and the page matches status', { skip: NO_LAN }, async () => {
  need(nl, 'the non-loopback server')
  const r = await request(nl.port, { host: LAN, headers: { Host: nl.host, Authorization: auth(PW) } })
  assert.equal(r.status, 200)
  const want = cliStatus()
  assert.equal(preText(r.body ?? ''), want.stdout.replace(/\n$/, ''))
  assert.equal(r.body, statusPage(want.stdout))
})
test('non-loopback GET / with the right password and Host localhost:<port>: 421, since only <bind>:<port> is the server\'s own', { skip: NO_LAN }, async () => {
  need(nl, 'the non-loopback server')
  const r = await request(nl.port, { host: LAN, headers: { Host: `localhost:${nl.port}`, Authorization: auth(PW) } })
  assert.equal(r.status, 421)
  assert.equal(r.body, refusalBody(421))
})
test('non-loopback fixture: the wrong password nope differs from the one the server was started with', { skip: NO_LAN }, async () => {
  try { assert.notEqual('nope', PW) } finally { if (nl.s) await stop(nl.s) }
})

// ---------------------------------------------------------------- canonical binds (P1-B2)
// The URL line names the canonical address, and a client sending back exactly that Host is served.
const CANONICAL = [['127.1', '127.0.0.1'], ['0177.0.0.1', '127.0.0.1'], ['LOCALHOST', 'localhost']]
for (const [h, want] of CANONICAL) {
  test(`canonical bind --host ${h}: stdout is http://${want}:<port>/ and a GET with Host ${want}:<port> is 200`, async () => {
    const s = startServer([root, '--host', h, '--port', '0'])
    try {
      await waitFor(() => s.out.includes('\n') || s.code !== undefined)
      const m = new RegExp(`^http://${want.replace(/\./g, '\\.')}:(\\d+)/\n$`).exec(s.out)
      assert.ok(m, JSON.stringify([s.out, s.err]))
      assert.equal((await request(Number(m[1]), { host: want, headers: { Host: `${want}:${m[1]}` } })).status, 200)
    } finally { await stop(s) }
  })
}

// ---------------------------------------------------------------- the handler's herdr snapshot calls (P3-C2)
// Run inside herdr (HERDR_ENV=1) with a logging herdr shim first on PATH: each statusFor makes one
// `herdr api snapshot` through readSeats, so the log counts herdr snapshot calls (a read of a file by any other path is not
// counted). A refused request (405, 404, 421, 401) must add none, and an accepted one exactly one.
const shimBin = path.join(tmp, 'shim-bin'), log = path.join(tmp, 'herdr-shim-calls')
fs.mkdirSync(shimBin); fs.mkdirSync(log)
// Each file is named by the count of files before it and the shim's pid: sequential calls sort in call order, and
// overlapping calls, which can read the same count, never share a name, since no two live shims share a pid.
fs.writeFileSync(path.join(shimBin, 'herdr'), `#!/bin/sh\nn=$(ls ${sq(log)} | wc -l | tr -d ' '); for a in "$@"; do printf '%s:%s|' "\${#a}" "$a"; done > ${sq(log)}/$(printf %06d "$n").$$\necho '{"result":{"snapshot":{"panes":[]}}}'\n`)
fs.chmodSync(path.join(shimBin, 'herdr'), 0o755)
const inHerdr = { HERDR_ENV: '1', PATH: `${shimBin}:${env.PATH}` }
// One file per call, sequential calls sorted by name into call order, holding each argument as its length, a colon, the argument and |.
const logLines = () => fs.readdirSync(log).sort().map((f) => fs.readFileSync(path.join(log, f), 'utf8'))
const calls = () => logLines().length
test('reader fixture, without the server: the herdr shim run alone writes one file per call, each argument as its length, a colon, the argument and | (3:api|8:snapshot| for api snapshot; one entry for an argument holding a newline and one, empty, for no argument), and answers result.snapshot.panes as an empty list', () => {
  try {
    const run = (args) => spawnSync('herdr', args, { env: { ...env, ...inHerdr }, encoding: 'utf8' })
    const probe = run(['api', 'snapshot'])
    run(['api\nsnapshot']); run([])
    assert.equal(calls(), 3)
    assert.deepEqual(logLines(), ['3:api|8:snapshot|', '12:api\nsnapshot|', ''])
    assert.deepEqual(JSON.parse(probe.stdout).result.snapshot.panes, [])
  } finally { for (const f of fs.readdirSync(log)) fs.rmSync(path.join(log, f)) }
})
test('reader fixture, without the server: 20 overlapping herdr shim calls write 20 files, one per call', async () => {
  try {
    await Promise.all(Array.from({ length: 20 }, (_, i) => new Promise((r) => spawn('herdr', ['api', `call${i}`], { env: { ...env, ...inHerdr }, stdio: 'ignore' }).on('close', r))))
    assert.deepEqual(logLines().sort(), Array.from({ length: 20 }, (_, i) => `3:api|${`call${i}`.length}:call${i}|`).sort())
  } finally { for (const f of fs.readdirSync(log)) fs.rmSync(path.join(log, f)) }
})
const rd = {}
const counted = async (port, reqOpts, wantStatus, wantCalls) => {
  const before = logLines(), r = await request(port, reqOpts)
  assert.equal(r.status, wantStatus)
  assert.deepEqual(logLines(), [...before, ...Array(wantCalls).fill('3:api|8:snapshot|')])
  return r
}
test('reader count: the loopback server started inside herdr prints exactly the one line http://127.0.0.1:<port>/', async () => {
  rd.s = startServer([root, '--port', '0'], inHerdr)
  await waitFor(() => rd.s.out.includes('\n') || rd.s.code !== undefined)
  rd.port = Number(/^http:\/\/127\.0\.0\.1:(\d+)\/\n$/.exec(rd.s.out)?.[1]); rd.host = `127.0.0.1:${rd.port}`
  assert.ok(rd.port > 0, JSON.stringify([rd.s.out, rd.s.err]))
})
test('reader count: POST / is 405 and makes 0 herdr snapshot calls', async () => { need(rd, 'the loopback server inside herdr'); await counted(rd.port, { method: 'POST', headers: { Host: rd.host } }, 405, 0) })
test('reader count: GET /x is 404 and makes 0 herdr snapshot calls', async () => { need(rd, 'the loopback server inside herdr'); await counted(rd.port, { path: '/x', headers: { Host: rd.host } }, 404, 0) })
test('reader count: GET / with Host attacker.example is 421 and makes 0 herdr snapshot calls', async () => { need(rd, 'the loopback server inside herdr'); await counted(rd.port, { headers: { Host: `attacker.example:${rd.port}` } }, 421, 0) })
test('reader count: an accepted GET / is 200 and makes 1 herdr snapshot call', async () => { need(rd, 'the loopback server inside herdr'); rd.ok = await counted(rd.port, { headers: { Host: rd.host } }, 200, 1) })
test('reader count: the accepted page read the shim\'s empty pane list, live seats printing (none), not unknown', async () => {
  try {
    need(rd, 'the loopback server inside herdr')
    assert.match(preText(rd.ok?.body ?? '') ?? '', /^live seats:\n {2}\(none\)$/m)
  } finally { if (rd.s) await stop(rd.s) }
})
const rn = {}
const PW_READERS = 'pw-readers'
test('reader count: the non-loopback server on this host\'s LAN address started inside herdr prints its URL line', { skip: NO_LAN }, async () => {
  rn.s = startServer([root, '--host', LAN, '--port', '0'], { ...inHerdr, DCTR_PAGE_PASSWORD: PW_READERS })
  await waitFor(() => rn.s.out.split('\n').length >= 3 || rn.s.code !== undefined)
  rn.port = Number(new RegExp(`^http://${LAN.replace(/\./g, '\\.')}:(\\d+)/$`, 'm').exec(rn.s.out)?.[1])
  assert.ok(rn.port > 0, JSON.stringify([rn.s.out, rn.s.err]))
})
test('reader count: GET / with no credentials on a non-loopback bind is 401 and makes 0 herdr snapshot calls', { skip: NO_LAN }, async () => {
  need(rn, 'the non-loopback server inside herdr')
  await counted(rn.port, { host: LAN, headers: { Host: `${LAN}:${rn.port}` } }, 401, 0)
})
test('reader count: GET / with the right password on a non-loopback bind is 200 and makes 1 herdr snapshot call', { skip: NO_LAN }, async () => {
  try {
    need(rn, 'the non-loopback server inside herdr')
    await counted(rn.port, { host: LAN, headers: { Host: `${LAN}:${rn.port}`, Authorization: auth(PW_READERS) } }, 200, 1)
  } finally { if (rn.s) await stop(rn.s) }
})

// ---------------------------------------------------------------- IPv6 loopback, where the host has it
test('::1 bind: stdout is http://[::1]:<port>/ and a GET with Host [::1]:<port> is 200; where a plain listener at ::1 gets EADDRNOTAVAIL or EAFNOSUPPORT, the server instead exits naming that error and the test skips', async (t) => {
  const s = startServer([root, '--host', '::1', '--port', '0'])
  try {
    await waitFor(() => s.out.includes('\n') || s.code !== undefined)
    if (NO_V6) {
      assert.ok(await waitFor(() => s.code !== undefined), `the server did not exit: ${JSON.stringify([s.out, s.err])}`)
      assert.match(s.err, new RegExp(NO_V6), JSON.stringify([s.out, s.err, s.code]))
      return t.skip(`this host cannot bind ::1 (${NO_V6})`)
    }
    const m = /^http:\/\/\[::1\]:(\d+)\/\n$/.exec(s.out)
    assert.ok(m, JSON.stringify([s.out, s.err]))
    assert.equal((await request(Number(m[1]), { host: '::1', headers: { Host: `[::1]:${m[1]}` } })).status, 200)
  } finally { await stop(s) }
})

test('the tripwire herdr on PATH was called zero times with HERDR_ENV unset', () => {
  assert.equal(fs.existsSync(trip), false, 'herdr was called')
  assert.equal('HERDR_ENV' in env, false)
})

test('the module-scope tables hold their cases: 5 values, 3 refused methods, 20 refused starts, 3 canonical binds, 7 refusal-line builders in MSG', () => {
  assert.deepEqual([VALUES.length, REFUSED_METHODS.length, REFUSED_STARTS.length, CANONICAL.length, Object.keys(MSG).length], [5, 3, 20, 3, 7])
})
