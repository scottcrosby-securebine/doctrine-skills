// node:test suite over the exports of hooks/dctr-bridge.mjs, each at its own seam: bridgeFile, readBridge, bridgeRecord
// and installStatusLine. No process and no herdr; the reader's fixtures are files under a temp directory this file makes,
// sets as TMPDIR and removes. The CLI (the statusLine passthrough and install) is hooks/dctr-bridge.integration.test.mjs.
// Every module-scope table and fixture constant, emptied, trips a test. Titles name the inputs their test hands the
// export and what it returns for them, nothing beyond those inputs.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { bridgeFile, readBridge, bridgeRecord, installStatusLine } from './dctr-bridge.mjs'
import { stateDir } from './dctr-state.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-bridge-test-'))
process.env.TMPDIR = tmp
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
const stdinFor = (id) => JSON.stringify({ session_id: id, model: { display_name: 'M' },
  context_window: { context_window_size: 200000, total_input_tokens: 15500, used_percentage: 8, current_usage: null } })
// Plants a bridge file at its literal path, not through bridgeFile, so the fixture proof below does not rest on it.
const store = (id, text) => { const f = path.join(tmp, `dctr-${id}`, 'bridge.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
const noT = (r) => { const { t, ...rest } = r; return rest }

// Bridge files at each session's path: its own record, another session's record, and a truncated one.
const STORED = {
  'sess-A': JSON.stringify({ session_id: 'sess-A', window: 200000, used: 15500, pct: 8, t: 'x' }),
  'sess-B': JSON.stringify({ session_id: 'sess-A', window: 1000000, used: 5, pct: 0, t: 'x' }),
  'sess-C': '{"session_id":"sess-C","win',
}
// Statusline payloads bridgeRecord reduces to a record, each with the record less its t.
const PAYLOADS = {
  usageSum: { in: { session_id: 'r2', context_window: { context_window_size: 1000000, current_usage: { input_tokens: 5, cache_creation_input_tokens: 10, cache_read_input_tokens: 100, output_tokens: 7 } } },
    out: { session_id: 'r2', window: 1000000, used: 115, pct: null } },
  stringToken: { in: { session_id: 'r3', context_window: { context_window_size: 1000000, current_usage: { input_tokens: '5', cache_creation_input_tokens: 10, cache_read_input_tokens: 100 } } },
    out: { session_id: 'r3', window: 1000000, used: 110, pct: null } },
  nullUsage: { in: { session_id: 'r4', context_window: { context_window_size: 1000000, current_usage: null } },
    out: { session_id: 'r4', window: 1000000, used: null, pct: null } },
  numberUsage: { in: { session_id: 'r6', context_window: { context_window_size: 1000000, current_usage: 7 } },
    out: { session_id: 'r6', window: 1000000, used: null, pct: null } },
}
// Payloads bridgeRecord returns null for.
const NULL_PAYLOADS = {
  noSession: { context_window: { context_window_size: 200000 } },
  emptyWindow: { session_id: 'n1', context_window: {} },
  stringWindow: { session_id: 'n2', context_window: { context_window_size: '200000' } },
  infiniteWindow: { session_id: 'n4', context_window: { context_window_size: Infinity } },
  noContextWindow: { session_id: 'n3' },
  notJson: '{not json',
}
const COPY = '/c/doctrine/dctr-bridge.mjs'
const HOSTILE_COPY = "/h/host $X \"q\" `b` it's/doctrine/dctr-bridge.mjs"
const EXISTING = { statusLine: { type: 'command', command: 'echo "hi there" | tr a-z A-Z', padding: 0, refreshInterval: 5 }, theme: 'dark', hooks: { Stop: [] } }
const UNSUP = { statusLine: { type: 'script', path: '/x' }, theme: 'light' }

test('bridgeFile of sess-x, sess-A, sess-B and sess-C is <TMPDIR>/dctr-<id>/bridge.json, the bridge.json in stateDir(<id>)', () => {
  for (const id of ['sess-x', 'sess-A', 'sess-B', 'sess-C']) {
    assert.equal(bridgeFile(id), path.join(tmp, `dctr-${id}`, 'bridge.json'))
    assert.equal(bridgeFile(id), path.join(stateDir(id), 'bridge.json'))
  }
})

test("readBridge returns the record at sess-A's path naming sess-A, and null at sess-B's path holding a record naming sess-A", () => {
  for (const [id, text] of rows(STORED)) store(id, text)
  assert.deepEqual(readBridge('sess-A'), JSON.parse(STORED['sess-A']))
  assert.equal(readBridge('sess-B'), null)
})

test('readBridge returns null for a session with no bridge file and for a file holding truncated JSON', () => {
  for (const [id, text] of rows(STORED)) store(id, text)
  for (const id of ['sess-none', 'sess-C']) {
    let got
    assert.doesNotThrow(() => { got = readBridge(id) }, id)
    assert.equal(got, null, id)
  }
})

test("without readBridge: the file at sess-B's path, under dctr-sess-B, names sess-A, and the sess-C file is not JSON", () => {
  for (const [id, text] of rows(STORED)) store(id, text)
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'dctr-sess-B', 'bridge.json'), 'utf8')).session_id, 'sess-A')
  assert.throws(() => JSON.parse(fs.readFileSync(path.join(tmp, 'dctr-sess-C', 'bridge.json'), 'utf8')), SyntaxError)
})

test('bridgeRecord of a JSON string with window 200000, total_input_tokens 15500 and used_percentage 8 returns its session id and those values as session_id, window, used and pct in that order, and an ISO time t', () => {
  const r = bridgeRecord(stdinFor('r1'))
  assert.equal(JSON.stringify(noT(r)), JSON.stringify({ session_id: 'r1', window: 200000, used: 15500, pct: 8 }))
  assert.match(r.t, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
  const d = new Date(r.t)
  assert.ok(!Number.isNaN(d.getTime()), r.t)
  assert.equal(d.toISOString(), r.t)
})

test('bridgeRecord with no total_input_tokens gives used 115 for input 5, cache creation 10, cache read 100 and output 7, used 110 when input is the string "5", and used null for current_usage null or the number 7', () => {
  for (const [name, c] of rows(PAYLOADS)) assert.deepEqual(noT(bridgeRecord(c.in)), c.out, name)
})

test('bridgeRecord takes total_input_tokens 50 over a current_usage sum of 115', () => {
  const r = bridgeRecord({ session_id: 'r5', context_window: { context_window_size: 1000000, total_input_tokens: 50, current_usage: { input_tokens: 5, cache_creation_input_tokens: 10, cache_read_input_tokens: 100 } } })
  assert.equal(r.used, 50)
})

test("old clause 2f's inputs: bridgeRecord of the r1 JSON string returns session_id r1, window 200000, used 15500 and pct 8 in that order and a string t; of r2's current_usage input 5, cache creation 10, cache read 100 and output 7 returns used 115; of r3's current_usage null returns used null; and of a payload with no session_id, of r4's empty context_window and of the text {not json returns null", () => {
  const r1 = bridgeRecord(stdinFor('r1'))
  assert.equal(JSON.stringify(noT(r1)), JSON.stringify({ session_id: 'r1', window: 200000, used: 15500, pct: 8 }))
  assert.equal(typeof r1.t, 'string')
  assert.equal(bridgeRecord({ session_id: 'r2', context_window: { context_window_size: 1000000, current_usage: { input_tokens: 5, cache_creation_input_tokens: 10, cache_read_input_tokens: 100, output_tokens: 7 } } }).used, 115)
  assert.equal(bridgeRecord({ session_id: 'r3', context_window: { context_window_size: 1000000, current_usage: null } }).used, null)
  assert.equal(bridgeRecord({ context_window: { context_window_size: 200000 } }), null)
  assert.equal(bridgeRecord({ session_id: 'r4', context_window: {} }), null)
  assert.equal(bridgeRecord('{not json'), null)
})

test('bridgeRecord returns null for a payload with no session_id, an empty context_window, a string window size, an Infinity window size, no context_window, and text that is not JSON', () => {
  for (const [name, p] of rows(NULL_PAYLOADS)) assert.equal(bridgeRecord(p), null, name)
})

test("installStatusLine with statusLine absent or null sets the command node '/c/doctrine/dctr-bridge.mjs' -- and keeps theme", () => {
  for (const s of [{ theme: 'dark' }, { theme: 'dark', statusLine: null }]) {
    let got
    assert.doesNotThrow(() => { got = installStatusLine(s, COPY) }, JSON.stringify(s))
    assert.deepEqual(got, { theme: 'dark', statusLine: { type: 'command', command: "node '/c/doctrine/dctr-bridge.mjs' --" } })
  }
})

test("installStatusLine over the command echo \"hi there\" | tr a-z A-Z single-quotes the copy and the command after --, and keeps padding, refreshInterval, theme and hooks", () => {
  assert.deepEqual(installStatusLine(EXISTING, COPY), {
    statusLine: { type: 'command', command: `node '/c/doctrine/dctr-bridge.mjs' -- 'echo "hi there" | tr a-z A-Z'`, padding: 0, refreshInterval: 5 },
    theme: 'dark', hooks: { Stop: [] },
  })
})

test("installStatusLine over the command printf 'x' writes its single quotes as '\\''", () => {
  assert.equal(installStatusLine({ statusLine: { type: 'command', command: "printf 'x'" } }, COPY).statusLine.command,
    `node '/c/doctrine/dctr-bridge.mjs' -- 'printf '\\''x'\\'''`)
})

test('installStatusLine with a copy path holding $X, a double quote, a backtick, a space and a single quote single-quotes it, the single quote as \'\\\'\'', () => {
  assert.equal(installStatusLine({}, HOSTILE_COPY).statusLine.command, `node '/h/host $X "q" \`b\` it'\\''s/doctrine/dctr-bridge.mjs' --`)
})

test("installStatusLine returns the very settings object it was given for the commands node '/c/doctrine/dctr-bridge.mjs', node '/c/doctrine/dctr-bridge.mjs' -- and node '/c/doctrine/dctr-bridge.mjs' -- 'x', the last its own wrap of x", () => {
  const once = installStatusLine({ statusLine: { type: 'command', command: 'x' } }, COPY)
  assert.equal(once.statusLine.command, "node '/c/doctrine/dctr-bridge.mjs' -- 'x'")
  assert.equal(installStatusLine(once, COPY), once)
  for (const command of ["node '/c/doctrine/dctr-bridge.mjs'", "node '/c/doctrine/dctr-bridge.mjs' --"]) {
    const s = { statusLine: { type: 'command', command } }
    assert.equal(installStatusLine(s, COPY), s, command)
  }
})

test("installStatusLine wraps a command that runs another copy, node '/other/dctr-bridge.mjs' -- 'x'", () => {
  assert.equal(installStatusLine({ statusLine: { type: 'command', command: "node '/other/dctr-bridge.mjs' -- 'x'" } }, COPY).statusLine.command,
    `node '/c/doctrine/dctr-bridge.mjs' -- 'node '\\''/other/dctr-bridge.mjs'\\'' -- '\\''x'\\'''`)
})

test('installStatusLine throws naming "script" for statusLine type script, and throws for type command with no command string, leaving each settings object as it was', () => {
  const unsup = structuredClone(UNSUP)
  assert.throws(() => installStatusLine(unsup, COPY), /"script" is not "command"/)
  assert.deepEqual(unsup, UNSUP)
  const noCmd = { statusLine: { type: 'command' } }
  assert.throws(() => installStatusLine(noCmd, COPY), /no command string/)
  assert.deepEqual(noCmd, { statusLine: { type: 'command' } })
})

test("installStatusLine of UNSUP itself with the copy path /c/dctr-bridge.mjs throws a message naming script", () => {
  assert.throws(() => installStatusLine(UNSUP, '/c/dctr-bridge.mjs'), /script/)
})

test("installStatusLine with the copy path /c/b.mjs, given its own wrap of the command x, returns settings that stringify the same as that wrap", () => {
  const once = installStatusLine({ statusLine: { type: 'command', command: 'x' } }, '/c/b.mjs')
  assert.equal(JSON.stringify(installStatusLine(once, '/c/b.mjs')), JSON.stringify(once))
})

test('without installStatusLine: EXISTING is a command statusLine with refreshInterval 5 and padding 0, and UNSUP has type script', () => {
  assert.equal(EXISTING.statusLine?.type, 'command')
  assert.equal(EXISTING.statusLine?.refreshInterval, 5)
  assert.equal(EXISTING.statusLine?.padding, 0)
  assert.equal(UNSUP.statusLine?.type, 'script')
})
