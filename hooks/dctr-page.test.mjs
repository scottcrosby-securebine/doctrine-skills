// node:test suite over hooks/dctr-page.mjs's exported seams, in process: startRefusal (start arguments and env to the
// one refusal line or null; it stats the tracking root, so the fixture root exists), requestDecision (one request's
// method, url, Host and Authorization to a refusal or null, with the fs and fs.promises readers COUNTED and
// COUNTED_PROMISES list counted, so a decision that reads a file through one of them fails), and pageHtml and errorHtml (lines to escaped HTML). Every return is compared whole. Each seam has its refused
// or escaped cases beside its known-good twins, and the fixtures are proved without calling the unit, the --host
// spellings among them by what a plain net listener in this process reports and answers on. No child process: files go
// under a temp directory this file makes and removes. Every module-scope table, emptied, trips a test. Titles name the
// cases each test runs and the outcome it asserts.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import { startRefusal, requestDecision, pageHtml, errorHtml } from './dctr-page.mjs'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-page-test-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const root = path.join(tmp, 'track'); fs.mkdirSync(root)
const file = path.join(tmp, 'a-file'); fs.writeFileSync(file, 'x')
const missing = path.join(tmp, 'no-such-dir')

// ---------------------------------------------------------------- spellings of --host (P1-B1, P1-B2, N6)
// Every --host is judged on one canonical form, so each spelling below must get the verdict its address gets.
const WILDCARD_SPELLINGS = ['0.0.0.0', '0', '0x0', '0.0', '00.0.0.0', '::', '::0', '0:0:0:0:0:0:0:0', '::ffff:0.0.0.0', '[::]']
const LOOPBACK_SPELLINGS = ['127.0.0.1', '127.1', '127.9.9.9', '0177.0.0.1', '2130706433', '::1', '0:0:0:0:0:0:0:1', '[::1]', 'localhost', 'LOCALHOST', 'LocalHost']
// ::ffff:127.0.0.1 stays non-loopback: the spec's list is 127.0.0.0/8, ::1 and localhost (G5).
const NONLOOP_SPELLINGS = ['192.0.2.1', '10.0.0.1', '128.0.0.1', '1.127.0.0', '::ffff:127.0.0.1', 'mymac.local', 'MyMac.local', 'localhost.', '127.0.0.1.example']
const MALFORMED_HOSTS = ['127.0.0.1:80', '127.0.0.1:8080', '[::1]:80', 'a b', 'a/b', 'u@h', 'h?x', 'h#x', '256.0.0.1',
  // Each of these but the last the URL parser normalises to a clean 127.0.0.1, so only the raw text shows it is not one
  // host (P2-C1); the URL parser rejects the last, holding a NUL, by itself.
  '127.0.0.1/a/..', '127.0.0.1/..', '@127.0.0.1', '//127.0.0.1', '\\127.0.0.1', '127.0.0.1\t', '127.0.0.1\n', '\n127.0.0.1', '127.0.0.1\u0000']
const NONLOOP = ['192.0.2.1', '10.0.0.1', '128.0.0.1', '1.127.0.0']
const BAD_PORTS = ['abc', '65536', '-1', '', '1.5', ' 80', '8e3']

// The refusal lines, whole, as the server prints them.
const MSG = {
  contained: 'dctr-page: refused: a contained session (DCTR_VIEW_REQUEST_DIR set) must reach nothing on the host',
  usage: 'usage: node dctr-page.mjs <tracking root> [--port N] [--host ADDR]',
  port: (p) => `dctr-page: refused: --port ${JSON.stringify(p)} is not a port from 0 to 65535`,
  emptyHost: 'dctr-page: refused: --host is empty',
  notDir: (r) => `dctr-page: refused: tracking root ${JSON.stringify(r)} is not a directory`,
  notHost: (h) => `dctr-page: refused: --host ${JSON.stringify(h)} is not a host: give an address or a name, with no port`,
  wildcard: (h) => `dctr-page: refused: --host ${JSON.stringify(h)} is a wildcard bind; name a specific address`,
  password: (h) => `dctr-page: refused: --host ${JSON.stringify(h)} is not loopback and DCTR_PAGE_PASSWORD is unset or empty`,
}

// ---------------------------------------------------------------- startRefusal
const ok = { host: '127.0.0.1', port: '8787', root }
const START_GOODS = [
  ['the default bind', ok, {}],
  ['--port 0', { ...ok, port: '0' }, {}],
  ['--port 65535, the highest port', { ...ok, port: '65535' }, {}],
  ['another 127/8 address with no password', { ...ok, host: '127.9.9.9' }, {}],
  ['::1 with no password', { ...ok, host: '::1' }, {}],
  ['localhost with no password', { ...ok, host: 'localhost' }, {}],
  ['a non-loopback host with a password', { ...ok, host: '192.0.2.1' }, { DCTR_PAGE_PASSWORD: 'pw' }],
  ['a relative root that is a directory', { ...ok, root: path.relative(process.cwd(), root) }, {}],
  ...LOOPBACK_SPELLINGS.map((h) => [`loopback spelling --host ${h} with no password`, { ...ok, host: h }, {}]),
  ...NONLOOP_SPELLINGS.map((h) => [`non-loopback spelling --host ${h} with a password`, { ...ok, host: h }, { DCTR_PAGE_PASSWORD: 'pw' }]),
]
for (const [name, args, env] of START_GOODS) {
  test(`startRefusal on ${name}: not refused (null)`, () => assert.equal(startRefusal(args, env), null))
}

const START_REFUSALS = [
  ['a contained session', ok, { DCTR_VIEW_REQUEST_DIR: tmp }, () => MSG.contained],
  ['a contained session with every other argument bad too', { host: '192.0.2.1', port: 'x' }, { DCTR_VIEW_REQUEST_DIR: tmp }, () => MSG.contained],
  ...NONLOOP.flatMap((h) => [
    [`--host ${h} with DCTR_PAGE_PASSWORD unset`, { ...ok, host: h }, {}, () => MSG.password(h)],
    [`--host ${h} with DCTR_PAGE_PASSWORD empty`, { ...ok, host: h }, { DCTR_PAGE_PASSWORD: '' }, () => MSG.password(h)],
  ]),
  ...BAD_PORTS.map((p) => [`--port ${JSON.stringify(p)}`, { ...ok, port: p }, {}, () => MSG.port(p)]),
  ...WILDCARD_SPELLINGS.flatMap((h) => [
    [`--host ${h}, a wildcard bind, with no password`, { ...ok, host: h }, {}, () => MSG.wildcard(h)],
    [`--host ${h}, a wildcard bind, with DCTR_PAGE_PASSWORD set`, { ...ok, host: h }, { DCTR_PAGE_PASSWORD: 'pw' }, () => MSG.wildcard(h)],
  ]),
  ...NONLOOP_SPELLINGS.map((h) => [`non-loopback spelling --host ${h} with no password`, { ...ok, host: h }, {}, () => MSG.password(h)]),
  ...MALFORMED_HOSTS.map((h) => [`--host ${JSON.stringify(h)}, which is not one host, with a password`, { ...ok, host: h }, { DCTR_PAGE_PASSWORD: 'pw' }, () => MSG.notHost(h)]),
  ['an empty --host', { ...ok, host: '' }, {}, () => MSG.emptyHost],
  ['no tracking root', { host: ok.host, port: ok.port }, {}, () => MSG.usage],
  ['a tracking root that is a file', { ...ok, root: file }, {}, () => MSG.notDir(file)],
  ['a tracking root that does not exist', { ...ok, root: missing }, {}, () => MSG.notDir(missing)],
  ['a tracking root whose name holds a newline', { ...ok, root: `${missing}\nsecond line` }, {}, () => MSG.notDir(`${missing}\nsecond line`)],
]
// Each row's line is built when its test runs, so an emptied MSG fails an assertion rather than the file's load.
for (const [name, args, env, want] of START_REFUSALS) {
  test(`startRefusal on ${name}: refused with its one line, whole`, () => {
    const r = startRefusal(args, env)
    assert.equal(r, want())
    assert.ok(!r.includes('\n'), 'the refusal is one line')
  })
}

test('startRefusal fixtures, without the unit: every NONLOOP host is outside 127.0.0.0/8 and ::1, and 127.9.9.9 and ::1 are inside, by net.BlockList', () => {
  const loop = new net.BlockList(); loop.addSubnet('127.0.0.0', 8, 'ipv4'); loop.addAddress('::1', 'ipv6')
  for (const h of NONLOOP) assert.equal(loop.check(h, net.isIPv6(h) ? 'ipv6' : 'ipv4'), false, h)
  for (const h of ['127.9.9.9', '::1']) assert.equal(loop.check(h, net.isIPv6(h) ? 'ipv6' : 'ipv4'), true, h)
})
// The first eight P2-C1 spellings; the NUL one the parser rejects by itself.
test('startRefusal fixtures, without the unit: MALFORMED_HOSTS[9..16] are eight spellings, each carrying a /, \\, @, whitespace or control character, that the URL parser alone reads as 127.0.0.1', () => {
  const eight = MALFORMED_HOSTS.slice(9, 17)
  assert.equal(eight.length, 8)
  for (const h of eight) {
    assert.match(h, /[/\\@\s\u0000-\u001f]/)
    assert.equal(new URL(`http://${h}/`).hostname, '127.0.0.1', JSON.stringify(h))
  }
})
test('startRefusal fixtures, without the unit: the file root is a regular file, the missing root does not exist, the good root is a directory', () => {
  assert.equal(fs.statSync(file).isFile(), true)
  assert.equal(fs.existsSync(missing), false)
  assert.equal(fs.statSync(root).isDirectory(), true)
})

// ---------------------------------------------------------------- requestDecision
const L = { bind: '127.0.0.1', port: 8787, password: '' }
const N = { bind: '192.0.2.1', port: 8787, password: 's3cret' }
const V6 = { bind: '::1', port: 8787, password: '' }
const basic = (user, pw) => `Basic ${Buffer.from(`${user}:${pw}`).toString('base64')}`
const req = (over) => ({ method: 'GET', url: '/', host: '127.0.0.1:8787', authorization: undefined, ...over })
const nreq = (over) => req({ host: '192.0.2.1:8787', authorization: basic('anyone', 's3cret'), ...over })
const R405 = { status: 405, headers: { Allow: 'GET, HEAD' } }
const R404 = { status: 404, headers: {} }
const R421 = { status: 421, headers: {} }
const R401 = { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="doctrine"' } }

// requestDecision with the fs readers counted: a decision that reads a file is a reader call. A throw from the unit
// propagates as the error it is.
// The readers of node:fs and fs.promises this file counts: their sync, callback and promise forms; titles say "counted file reads" for this list. A reader not
// listed (statfs, glob, copyFile, cp, openAsBlob, a reference taken before countReads runs) is not counted.
const COUNTED = ['readFileSync', 'readdirSync', 'statSync', 'lstatSync', 'fstatSync', 'existsSync', 'realpathSync', 'accessSync', 'openSync', 'readSync', 'readvSync', 'opendirSync', 'readlinkSync',
  'readFile', 'readdir', 'stat', 'lstat', 'fstat', 'exists', 'realpath', 'access', 'open', 'read', 'readv', 'opendir', 'readlink', 'createReadStream']
const COUNTED_PROMISES = ['readFile', 'readdir', 'stat', 'lstat', 'realpath', 'access', 'open', 'opendir', 'readlink']
const countReads = (fn) => {
  const real = Object.fromEntries(COUNTED.map((k) => [k, fs[k]])), realP = Object.fromEntries(COUNTED_PROMISES.map((k) => [k, fs.promises[k]]))
  let reads = 0
  for (const k of COUNTED) fs[k] = (...a) => { reads++; return real[k](...a) }
  for (const k of COUNTED_PROMISES) fs.promises[k] = (...a) => { reads++; return realP[k](...a) }
  try { return { got: fn(), reads } } finally {
    for (const k of COUNTED) fs[k] = real[k]
    for (const k of COUNTED_PROMISES) fs.promises[k] = realP[k]
  }
}
const decide = (r, cfg) => countReads(() => requestDecision(r, cfg))

const SERVED = [
  ['GET / on the bind address', req({}), L],
  ['HEAD /', req({ method: 'HEAD' }), L],
  ['Host localhost:<port> on a loopback bind', req({ host: 'localhost:8787' }), L],
  ['a query string on /', req({ url: '/?x=1' }), L],
  ['a loopback bind with no credentials at all', req({ authorization: undefined }), L],
  ['[::1]:<port> on an ::1 bind', req({ host: '[::1]:8787' }), V6],
  ['localhost:<port> on an ::1 bind', req({ host: 'localhost:8787' }), V6],
  ['the right password under any username', nreq({}), N],
  ['the right password with an empty username', nreq({ authorization: basic('', 's3cret') }), N],
  ['the right password under a lowercase basic scheme', nreq({ authorization: basic('u', 's3cret').replace('Basic', 'basic') }), N],
  ['a password holding a colon, read as the whole text after the first colon', nreq({ authorization: basic('u', 'a:b') }), { ...N, password: 'a:b' }],
  // Mixed-case and shorthand binds (P1-B2): the bind is judged on its canonical form, the Host header case-blind.
  ...['mymac.local:8787', 'MYMAC.LOCAL:8787', 'MyMac.local:8787'].map((h) => [`Host ${h} on bind MyMac.local`, nreq({ host: h }), { ...N, bind: 'MyMac.local' }]),
  ...['localhost:8787', 'LocalHost:8787'].map((h) => [`Host ${h} on bind LOCALHOST`, req({ host: h }), { ...L, bind: 'LOCALHOST' }]),
  ['Host 127.0.0.1:<port> on bind 127.1', req({ host: '127.0.0.1:8787' }), { ...L, bind: '127.1' }],
  ['Host [::1]:<port> on bind 0:0:0:0:0:0:0:1', req({ host: '[::1]:8787' }), { ...L, bind: '0:0:0:0:0:0:0:1' }],
  ['no credentials on bind LOCALHOST, which is loopback', req({ host: 'localhost:8787', authorization: undefined }), { ...L, bind: 'LOCALHOST' }],
]
const METHODS = ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'get']
const NOT_FOUND = ['/x', '//', '/index.html', '/favicon.ico', 'http://127.0.0.1:8787/']
const WRONG_HOSTS = [['attacker.example:8787', L], ['127.0.0.1:9999', L], ['127.0.0.1', L], [undefined, L], ['', L], ['127.0.0.1:8787.evil', L],
  ['localhost:8787', N], ['::1:8787', V6], ['[::1]', V6], ['127.0.0.1:8787', V6],
  ['othermac.local:8787', { ...N, bind: 'MyMac.local' }], ['mymac.local:9999', { ...N, bind: 'MyMac.local' }], ['other:8787', { ...L, bind: 'LOCALHOST' }]]
const BAD_AUTHS = [['no Authorization', undefined], ['a wrong password', basic('u', 'wrong')], ['the password with a character added', basic('u', 's3cret!')],
  ['a prefix of the password', basic('u', 's3cre')], ['a Bearer token carrying the password', 'Bearer s3cret'], ['Basic with no colon', `Basic ${Buffer.from('s3cret').toString('base64')}`],
  ['the password as the username', basic('s3cret', '')], ['Basic with nothing after it', 'Basic '],
  // A scheme other than Basic is refused even when its token decodes to user:password.
  ['a Bearer token that is base64 of u:s3cret', `Bearer ${Buffer.from('u:s3cret').toString('base64')}`]]

const REQUEST_CASES = [
  ...SERVED.map(([name, r, cfg]) => [name, r, cfg, null]),
  ...METHODS.map((m) => [`${m} /`, req({ method: m }), L, R405]),
  ['POST to a wrong path with a wrong Host (method checked first)', req({ method: 'POST', url: '/x', host: 'evil:1' }), L, R405],
  ...NOT_FOUND.map((u) => [`GET ${u}`, req({ url: u }), L, R404]),
  ['a wrong path with a wrong Host (path checked before Host)', req({ url: '/x', host: 'evil:1' }), L, R404],
  ...WRONG_HOSTS.map(([h, cfg]) => [`Host ${JSON.stringify(h)} on bind ${cfg.bind}`, (cfg === N ? nreq : req)({ host: h }), cfg, R421]),
  // Missing credentials too, so an auth check moved ahead of the Host check would answer 401 here (P1-C5).
  ['a wrong Host with NO credentials on a non-loopback bind (Host checked before credentials)', nreq({ host: 'evil:8787', authorization: undefined }), N, R421],
  ['a wrong Host with the right password', nreq({ host: 'evil:8787' }), N, R421],
  ...BAD_AUTHS.map(([name, a]) => [`${name} on a non-loopback bind`, nreq({ authorization: a }), N, R401]),
]
const outcome = (want) => (want === null ? 'served (null)' : want.status === 405 ? '405 with Allow: GET, HEAD'
  : want.status === 401 ? '401 with WWW-Authenticate: Basic realm="doctrine"' : `${want.status} with no headers`)
// The old selftest's S-C block, replayed as it ran and before any other requestDecision call in this file: with the fs
// readers patched, every case of its tables in its order, then the colon-password clause, asserted at once; the readers
// restored; every saved return checked; then POST / and an unauthenticated non-loopback request, both read after the
// second; and only then its one read counter checked for zero. The readers are restored before that pair, as in the
// old file, but the counter is a live variable, so a patched reader a decision kept still counts on it until the
// check. countReads cannot serve here: it returns the count as it stood when its function returned. Rows this file
// added (the lowercase basic scheme, the base64 Bearer token) run after the replay, each checked whole.
const COLON_ROW = 'a password holding a colon, read as the whole text after the first colon'
const NEW_ROWS = ['the right password under a lowercase basic scheme', 'a Bearer token that is base64 of u:s3cret on a non-loopback bind']
test(`requestDecision, first in this file, on the old selftest's request block in its order (the other ${REQUEST_CASES.length - 3} cases, then the colon-password success, then POST / and no Authorization on a non-loopback bind), one read counter live through all of it: every return whole, the 405 and 401 headers read after both, zero counted file reads; then the lowercase basic and base64 Bearer rows, each whole`, () => {
  const idx = (n) => REQUEST_CASES.findIndex(([name]) => name === n)
  const colon = idx(COLON_ROW), added = NEW_ROWS.map(idx)
  assert.deepEqual([colon, ...added].map((i) => i >= 0), [true, true, true])
  const old = [...REQUEST_CASES.keys()].filter((i) => i !== colon && !added.includes(i))
  const real = Object.fromEntries(COUNTED.map((k) => [k, fs[k]])), realP = Object.fromEntries(COUNTED_PROMISES.map((k) => [k, fs.promises[k]]))
  let reads = 0
  for (const k of COUNTED) fs[k] = (...a) => { reads++; return real[k](...a) }
  for (const k of COUNTED_PROMISES) fs.promises[k] = (...a) => { reads++; return realP[k](...a) }
  const got = []
  try {
    for (const i of old) got[i] = requestDecision(REQUEST_CASES[i][1], REQUEST_CASES[i][2])
    assert.equal(requestDecision(REQUEST_CASES[colon][1], REQUEST_CASES[colon][2]), null)
  } finally {
    for (const k of COUNTED) fs[k] = real[k]
    for (const k of COUNTED_PROMISES) fs.promises[k] = realP[k]
  }
  for (const i of old) assert.deepEqual(got[i], REQUEST_CASES[i][3], REQUEST_CASES[i][0])
  const r405 = requestDecision(req({ method: 'POST' }), L), r401 = requestDecision(nreq({ authorization: undefined }), N)
  assert.deepEqual(r405, R405)
  assert.deepEqual(r401, R401)
  assert.equal(reads, 0)
  for (const i of added) assert.deepEqual(requestDecision(REQUEST_CASES[i][1], REQUEST_CASES[i][2]), REQUEST_CASES[i][3], REQUEST_CASES[i][0])
})
for (const [name, r, cfg, want] of REQUEST_CASES) {
  test(`requestDecision on ${name}: ${outcome(want)}, whole, with zero counted file reads`, () => {
    const { got, reads } = decide(r, cfg)
    assert.deepEqual(got, want)
    assert.equal(reads, 0)
  })
}

// The old selftest read both refusals first and their headers after, so a headers object two decisions share fails.
test('requestDecision on POST / then on no Authorization on a non-loopback bind, both read after the second call: 405 still carries Allow: GET, HEAD and 401 WWW-Authenticate: Basic realm="doctrine", whole', () => {
  const r405 = requestDecision(req({ method: 'POST' }), L), r401 = requestDecision(nreq({ authorization: undefined }), N)
  assert.deepEqual(r405, R405)
  assert.deepEqual(r401, R401)
})
test('requestDecision fixtures, without the unit: the configs are L 127.0.0.1 port 8787 with no password, N 192.0.2.1 port 8787 with s3cret, V6 ::1 port 8787 with no password, and the refusals R405, R404, R421, R401 are whole', () => {
  assert.deepEqual([L, N, V6], [{ bind: '127.0.0.1', port: 8787, password: '' }, { bind: '192.0.2.1', port: 8787, password: 's3cret' }, { bind: '::1', port: 8787, password: '' }])
  assert.deepEqual([R405, R404, R421, R401], [{ status: 405, headers: { Allow: 'GET, HEAD' } }, { status: 404, headers: {} }, { status: 421, headers: {} }, { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="doctrine"' } }])
})
test('requestDecision fixtures, without the unit: the mixed-case names differ from the bind only in case, and the refused ones differ in name or port', () => {
  for (const n of ['MYMAC.LOCAL', 'MyMac.local']) { assert.notEqual(n, 'mymac.local'); assert.equal(n.toLowerCase(), 'mymac.local') }
  assert.notEqual('LocalHost', 'LOCALHOST'); assert.equal('LocalHost'.toLowerCase(), 'LOCALHOST'.toLowerCase())
  assert.notEqual('othermac.local', 'mymac.local'); assert.notEqual('other', 'localhost')
})
test('requestDecision fixtures, without the unit: the attacker Host names neither the bind nor localhost, and the wrong passwords differ from s3cret', () => {
  assert.equal(['127.0.0.1:8787', 'localhost:8787'].includes('attacker.example:8787'), false)
  for (const p of ['wrong', 's3cret!', 's3cre']) assert.notEqual(p, N.password)
})
test('requestDecision fixtures, without the unit: countReads replaces every COUNTED reader of fs and fs.promises, counts a call of readFileSync, of openSync, of readSync and of fs.promises.stat, each alone, and restores every one', async () => {
  const real = Object.fromEntries(COUNTED.map((k) => [k, fs[k]])), realP = Object.fromEntries(COUNTED_PROMISES.map((k) => [k, fs.promises[k]]))
  const { got: replaced } = countReads(() => [...COUNTED.filter((k) => fs[k] !== real[k]), ...COUNTED_PROMISES.filter((k) => fs.promises[k] !== realP[k])])
  assert.equal(replaced.length, COUNTED.length + COUNTED_PROMISES.length)
  const fd = fs.openSync(file, 'r')
  try {
    for (const [name, probe] of [['readFileSync', () => fs.readFileSync(file)], ['openSync', () => fs.closeSync(fs.openSync(file, 'r'))],
      ['readSync', () => fs.readSync(fd, Buffer.alloc(1), 0, 1, 0)], ['fs.promises.stat', () => fs.promises.stat(file)]]) {
      const { got, reads } = countReads(probe)
      await got
      assert.ok(reads >= 1, `${name} counted ${reads}`)
    }
  } finally { fs.closeSync(fd) }
  for (const k of COUNTED) assert.equal(fs[k], real[k], k)
  for (const k of COUNTED_PROMISES) assert.equal(fs.promises[k], realP[k], `promises.${k}`)
})

// ---------------------------------------------------------------- pageHtml and errorHtml
const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
// The text inside the one <pre>, unescaped, less the newline after <pre> the HTML parser drops.
const preText = (html) => { const m = /<pre>\n?([\s\S]*?)<\/pre>/.exec(html); return m ? unescape(m[1]) : null }
const LINES = ['project: <b>Ruled</b> & "x" \'y\'', 'a < b < c', '(none)', 'unknown', '']
const MESSAGE = 'dctr-project: cannot read docs/PROJECT.md under /x/<y> & z (ENOENT)'

const PAGE = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>doctrine status</title></head>\n<body><pre>\n'
  + 'project: &lt;b&gt;Ruled&lt;/b&gt; &amp; &quot;x&quot; &#39;y&#39;\na &lt; b &lt; c\n(none)\nunknown\n</pre></body></html>\n'
const LEADING_PAGE = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>doctrine status</title></head>\n<body><pre>\n\nsecond</pre></body></html>\n'
const ERROR_PAGE = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>doctrine status unavailable</title></head>\n<body><pre>\n'
  + 'dctr-project: cannot read docs/PROJECT.md under /x/&lt;y&gt; &amp; z (ENOENT)</pre></body></html>\n'
// The old selftest's S-D block, replayed as it ran: one pageHtml(LINES), every one of its checks on that one return,
// pageHtml(['', 'second']), then one errorHtml(MESSAGE) and its checks; each return also compared whole.
test('pageHtml and errorHtml on the old selftest\'s HTML block in its order, each check on one captured return: the lines escaped (the second < on a line included), the <pre> holding them exactly, a <title> and no script, resource or link; the empty first line kept; the error message escaped and whole with a <title> and no script; every return whole', () => {
  const html = pageHtml(LINES)
  assert.equal(html.includes('<b>'), false)
  assert.ok(html.includes('&lt;b&gt;Ruled&lt;/b&gt; &amp; &quot;x&quot; &#39;y&#39;') && html.includes('a &lt; b &lt; c'))
  assert.equal(preText(html), LINES.join('\n'))
  assert.match(html, /<title>[^<]+<\/title>/)
  assert.doesNotMatch(html, /<script|src=|href=|url\(|https?:|<link|<img|<iframe|<form/i)
  assert.equal(html, PAGE)
  const leading = pageHtml(['', 'second'])
  assert.equal(preText(leading), '\nsecond')
  assert.equal(leading, LEADING_PAGE)
  const err = errorHtml(MESSAGE)
  assert.equal(err.includes('<y>'), false)
  assert.equal(preText(err), MESSAGE)
  assert.match(err, /<title>[^<]+<\/title>/)
  assert.doesNotMatch(err, /<script|src=|href=|https?:/i)
  assert.equal(err, ERROR_PAGE)
})
test('pageHtml on lines carrying <, >, &, " and \', two < on one line, (none), unknown and a trailing empty line: the whole page, each line escaped in one <pre>', () => {
  assert.equal(pageHtml(LINES), PAGE)
})
test('pageHtml on the same lines: no raw <b>, every special character escaped, the second < on a line included', () => {
  const html = pageHtml(LINES)
  assert.equal(html.includes('<b>'), false)
  assert.ok(html.includes('&lt;b&gt;Ruled&lt;/b&gt; &amp; &quot;x&quot; &#39;y&#39;'))
  assert.ok(html.includes('a &lt; b &lt; c'))
  assert.equal(html, PAGE)
})
test('pageHtml on the same lines: the <pre> unescaped holds the lines exactly, (none) and unknown distinct, the trailing empty line kept', () => {
  const html = pageHtml(LINES)
  assert.equal(preText(html), LINES.join('\n'))
  assert.equal(html, PAGE)
})
test('pageHtml on the same lines: a <title>, and no script, external resource or link to another URL', () => {
  const html = pageHtml(LINES)
  assert.match(html, /<title>[^<]+<\/title>/)
  assert.doesNotMatch(html, /<script|src=|href=|url\(|https?:|<link|<img|<iframe|<form/i)
  assert.equal(html, PAGE)
})
test('pageHtml on an empty first line then "second": the empty line survives the newline the HTML parser drops after <pre>', () => {
  const leading = pageHtml(['', 'second'])
  assert.equal(leading, LEADING_PAGE)
  assert.equal(preText(leading), '\nsecond')
})
test('errorHtml on a message carrying <y> and &: the whole page, the message escaped and carried whole, no status value', () => {
  const err = errorHtml(MESSAGE)
  assert.equal(err, ERROR_PAGE)
  assert.equal(err.includes('<y>'), false)
  assert.equal(preText(err), MESSAGE)
})
test('errorHtml on the same message: a <title>, and no script, resource or link', () => {
  const err = errorHtml(MESSAGE)
  assert.match(err, /<title>[^<]+<\/title>/)
  assert.doesNotMatch(err, /<script|src=|href=|https?:/i)
  assert.equal(err, ERROR_PAGE)
})
test('pageHtml and errorHtml fixtures, without the unit: the lines carry raw <, &, " and \', two < on one line and a trailing empty line, and the message a raw <y>', () => {
  assert.ok(LINES[0].includes('<b>') && LINES[0].includes('&') && LINES[0].includes('"') && LINES[0].includes("'"))
  assert.equal((LINES[1].match(/</g) ?? []).length, 2)
  assert.equal(LINES.at(-1), '')
  assert.ok(MESSAGE.includes('<y>'))
})

// ---------------------------------------------------------------- the --host spellings, proved without the unit
// What a plain net listener bound to each one reports and answers on.
// A non-internal IPv4 address of this host, where it has one: what a wildcard answers on and a loopback bind does not.
const LAN = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address
const UNSPECIFIED = ['0.0.0.0', '::', '::ffff:0.0.0.0']
// true when the connection opens, else the error's code, or 'timeout' when it neither opens nor fails within 2 seconds, so a LAN that
// drops packets cannot hold the file and a timeout never passes as an answer or as its absence.
const connects = (port, host = '127.0.0.1') => new Promise((resolve) => {
  const c = net.connect(port, host); c.setTimeout(2000, () => { c.destroy(); resolve('timeout') })
  c.on('connect', () => { c.destroy(); resolve(true) }); c.on('error', (e) => resolve(e.code ?? e.message))
})
// The LAN probe runs only where the proof reads it, so a LAN that drops packets costs the loopback proofs nothing.
const plain = async (h, { lan = true } = {}) => {
  const srv = net.createServer()
  const a = await new Promise((r) => { srv.once('error', (e) => r({ error: e.code })); srv.listen(0, h, () => r(srv.address())) })
  const answers = a.error ? false : await connects(a.port)
  const answersLan = a.error || !LAN || !lan ? false : await connects(a.port, LAN)
  await new Promise((r) => srv.close(() => r()))
  return { ...a, answers, answersLan }
}
// A wildcard is proved by what only a wildcard has (P2-C3): it reports an unspecified address, in whichever of the
// three forms the platform uses (Linux keeps ::ffff:0.0.0.0, macOS reports ::), and where this host has a LAN
// address it answers there too. Answering on 127.0.0.1 alone proves nothing, since a loopback listener does that.
const isWildcardBind = (a) => UNSPECIFIED.includes(a.address) && (!LAN || a.answersLan === true)
const LOOP = new net.BlockList(); LOOP.addSubnet('127.0.0.0', 8, 'ipv4'); LOOP.addAddress('::1', 'ipv6')
test('spelling fixture: 0.0.0.0 is a wildcard, a plain listener there reporting an unspecified address and, where this host has a LAN address, answering on it', async () => {
  const any = await plain('0.0.0.0')
  assert.ok(isWildcardBind(any), JSON.stringify(any))
})
test('spelling fixture: the proof discriminates, a plain listener on 127.0.0.1 answering on 127.0.0.1 yet reporting no unspecified address and answering on no LAN address', async () => {
  const l = await plain('127.0.0.1')
  assert.equal(l.answers, true)
  assert.equal(isWildcardBind(l), false)
  assert.equal(l.answersLan, LAN ? 'ECONNREFUSED' : false)
})
// Only what holds on Linux and macOS alike. A loopback spelling is proved by its reported address falling in
// 127.0.0.0/8 or ::1, never by which one: LOCALHOST binds ::1 on macOS and 127.0.0.1 under a usual Linux /etc/hosts.
// The IPv6 spellings need IPv6, so where a plain listener at ::1 gets EADDRNOTAVAIL or EAFNOSUPPORT they skip, as the
// old selftest did, and any other error fails them; the verdict each one gets is still pinned by
// the startRefusal tables above, which need no socket.
const v6 = await plain('::1', { lan: false })
const NO_V6 = (v6.error === 'EADDRNOTAVAIL' || v6.error === 'EAFNOSUPPORT') && `this host cannot bind IPv6 (${v6.error})`
const WILDCARD_PROOFS = ['0', '0x0', '::0', '0:0:0:0:0:0:0:0', '::ffff:0.0.0.0']
const LOOPBACK_PROOFS = ['127.1', '2130706433', '0:0:0:0:0:0:0:1', 'LOCALHOST']
for (const h of WILDCARD_PROOFS) {
  test(`spelling fixture: --host ${h} is a wildcard, a plain listener there reporting an unspecified address and, where this host has a LAN address, answering on it`, { skip: h.includes(':') && NO_V6 }, async () => {
    const a = await plain(h)
    assert.ok(isWildcardBind(a), JSON.stringify(a))
  })
}
for (const h of LOOPBACK_PROOFS) {
  test(`spelling fixture: --host ${h} is loopback, a plain listener there reporting an address in 127.0.0.0/8 or ::1`, { skip: h.includes(':') && NO_V6 }, async () => {
    const a = await plain(h, { lan: false })
    assert.ok(a.address, JSON.stringify(a))
    assert.equal(LOOP.check(a.address, net.isIPv6(a.address) ? 'ipv6' : 'ipv4'), true, JSON.stringify(a))
  })
}

// ---------------------------------------------------------------- the tables
test('the module-scope tables hold their cases: 10 wildcard, 11 loopback, 9 non-loopback and 18 malformed spellings, 4 NONLOOP, 7 bad ports, 28 start goods, 69 start refusals, 19 served, 6 methods, 5 not-found paths, 13 wrong Hosts, 9 bad auths, 56 request cases, 27 counted readers, 9 counted promise readers, 5 lines, 3 unspecified addresses, 5 wildcard and 4 loopback proofs, 8 refusal-line builders in MSG', () => {
  assert.deepEqual([WILDCARD_SPELLINGS.length, LOOPBACK_SPELLINGS.length, NONLOOP_SPELLINGS.length, MALFORMED_HOSTS.length, NONLOOP.length, BAD_PORTS.length,
    START_GOODS.length, START_REFUSALS.length, SERVED.length, METHODS.length, NOT_FOUND.length, WRONG_HOSTS.length, BAD_AUTHS.length, REQUEST_CASES.length,
    COUNTED.length, COUNTED_PROMISES.length, LINES.length, UNSPECIFIED.length, WILDCARD_PROOFS.length, LOOPBACK_PROOFS.length, Object.keys(MSG).length], [10, 11, 9, 18, 4, 7, 28, 69, 19, 6, 5, 13, 9, 56, 27, 9, 5, 3, 5, 4, 8])
})
