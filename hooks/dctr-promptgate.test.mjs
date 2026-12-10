// node:test suite over hooks/dctr-promptgate.mjs, the auto-cycle prompt gate: RESUME_MARK, carriesMark and gate, each
// at its own seam, in process. gate runs with the env it is handed and process.env.TMPDIR pointed at one temp directory
// this file makes under os.tmpdir() and removes, where the pane's restore and gated files live; no process is spawned
// and no herdr is called (the integration file spawns the hook). The decision gate applies, promptGate in
// dctr-pauses.mjs, belongs to another unit and is not tested here: these test what gate hands it and does with its answer.
// Every module-scope table, emptied, trips a test. Each title names the inputs its test runs and the outcome it asserts.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { RESUME_MARK, carriesMark, gate } from './dctr-promptgate.mjs'
import { restoreFile, gatedFile } from './dctr-state.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// JSON text with the marker's opening parenthesis written as a JSON escape, so the raw text does not hold the marker.
const escaped = (v) => JSON.stringify(v).replaceAll('(typed by doctrine', '\\u0028typed by doctrine')
// Whether a decoded JSON value holds the marker in any key or string, written apart from carriesMark for the proofs.
const holds = (x) => typeof x === 'string' ? x.includes(RESUME_MARK)
  : Array.isArray(x) ? x.some(holds) : x !== null && typeof x === 'object' ? Object.entries(x).some(([k, y]) => k.includes(RESUME_MARK) || holds(y)) : false
const block = (why) => JSON.stringify({ decision: 'block', reason: `doctrine auto-cycle: not sent, ${why}` })

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-promptgate-')))
const oldTmp = process.env.TMPDIR
process.env.TMPDIR = tmp
after(() => { if (oldTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = oldTmp; fs.rmSync(tmp, { recursive: true, force: true }) })

// The environments gate is handed: a herdr TUI pane, a herdr-core terminal that inherited a pane's HERDR_* variables, none.
const TUI = (pane) => ({ TERM_PROGRAM: 'herdr', HERDR_ENV: '1', HERDR_PANE_ID: pane })
const CORE = (pane) => ({ HERDR_ENV: '1', HERDR_PANE_ID: pane, HC_TERMINAL_ID: 'term-1' })
const restore = (pane, session) => { fs.writeFileSync(restoreFile(pane), JSON.stringify({ session_id: session })) }
const gated = (pane) => { try { return JSON.parse(fs.readFileSync(gatedFile(pane), 'utf8')) } catch (e) { if (e.code === 'ENOENT') return null; throw e } }

// ---------------------------------------------------------------- RESUME_MARK

test('RESUME_MARK is the words "(typed by doctrine auto-cycle, not a ruling)"', () => {
  assert.equal(RESUME_MARK, '(typed by doctrine auto-cycle, not a ruling)')
})

// ---------------------------------------------------------------- carriesMark

const MARKED = {
  'plain text holding the marker, not JSON': `/doctrine:doctrine-resume ${RESUME_MARK}`,
  'a string prompt holding the marker': JSON.stringify({ prompt: `/x ${RESUME_MARK}` }),
  'a string prompt holding the marker JSON-escaped': escaped({ prompt: `/x ${RESUME_MARK}` }),
  'an array prompt holding the marker JSON-escaped': escaped({ prompt: [`/x ${RESUME_MARK}`] }),
  'an object prompt holding the marker JSON-escaped': escaped({ prompt: { text: `/x ${RESUME_MARK}` } }),
  'a string prompt without it beside another field holding the marker JSON-escaped': escaped({ prompt: 'hello', extra: { deep: [RESUME_MARK] } }),
  'a key holding the marker JSON-escaped': escaped({ prompt: 'hello', [RESUME_MARK]: 1 }),
}
const UNMARKED = {
  'undefined': undefined,
  'null': null,
  'a number': 7,
  'an object holding the marker, not text': { prompt: RESUME_MARK },
  'the empty string': '',
  'JSON whose strings and keys lack the marker': JSON.stringify({ prompt: 'hello', session_id: 's1', n: [1, null, true] }),
  'text that is not JSON and lacks the marker': '{not json',
  'the marker cut short by its last character': JSON.stringify({ prompt: RESUME_MARK.slice(0, -1) }),
}

test('carriesMark returns true for plain text, a string prompt, a string prompt JSON-escaped, an array and an object prompt JSON-escaped, another field JSON-escaped and a key JSON-escaped, each holding the marker', () => {
  for (const [name, raw] of rows(MARKED)) assert.equal(carriesMark(raw), true, name)
})

test('carriesMark returns false for undefined, null, a number, an object, the empty string, walkable JSON lacking the marker, text not JSON lacking it and the marker cut short', () => {
  for (const [name, raw] of rows(UNMARKED)) assert.equal(carriesMark(raw), false, name)
})

// A JSON array nested this deep parses, and walking it overflows the stack.
const DEEP = '['.repeat(100000) + ']'.repeat(100000)

test('carriesMark returns true for a JSON array nested 100000 deep, holding no string, which it cannot walk', () => {
  assert.equal(carriesMark(DEEP), true)
})

test('fixture proof: DEEP parses as JSON, holds no marker as written, and a recursive walk of it throws RangeError', () => {
  const v = JSON.parse(DEEP)
  assert.equal(DEEP.includes(RESUME_MARK), false)
  assert.throws(() => holds(v), RangeError)
})

test('fixture proof: each JSON-escaped MARKED raw text lacks the marker as written and decodes to a value holding it; each UNMARKED string lacks it', () => {
  for (const [name, raw] of rows(MARKED)) {
    if (!name.includes('JSON-escaped')) continue
    assert.equal(raw.includes(RESUME_MARK), false, name)
    assert.equal(holds(JSON.parse(raw)), true, name)
  }
  for (const [name, raw] of rows(UNMARKED)) if (typeof raw === 'string') assert.equal(raw.includes(RESUME_MARK), false, name)
})

// ---------------------------------------------------------------- gate

test('gate on text that is not JSON returns the block naming the parse error, as one JSON line', async () => {
  const raw = `not json ${RESUME_MARK}`
  let message = ''
  try { JSON.parse(raw) } catch (e) { message = e.message.split('\n')[0] }
  assert.ok(message, 'the fixture is not JSON')
  assert.equal(await gate(raw, {}), block(`the gate could not check this line (${message})`))
})

test('gate on an array prompt holding the marker JSON-escaped, with no pane, returns the block saying the prompt is not text', async () => {
  const raw = escaped({ prompt: [RESUME_MARK], session_id: 's1' })
  assert.equal(await gate(raw, {}), block('the payload is marked but its prompt is not text the gate can read'))
})

test('gate on a walkable payload with a string prompt and no marker anywhere, in a herdr TUI pane returns the empty string and writes no gated marker', async () => {
  assert.equal(await gate(JSON.stringify({ prompt: 'hello', session_id: 's1' }), TUI('pu1')), '')
  assert.equal(gated('pu1'), null)
})

test('gate on a marked string prompt with no herdr variables returns the block saying the session has no herdr pane', async () => {
  assert.equal(await gate(JSON.stringify({ prompt: RESUME_MARK, session_id: 's1' }), {}), block('this session has no herdr pane'))
})

test('gate on a marked string prompt in a herdr TUI pane whose restore file names its session returns the empty string and writes no gated marker', async () => {
  restore('pok', 's-new')
  assert.equal(await gate(JSON.stringify({ prompt: RESUME_MARK, session_id: 's-new' }), TUI('pok')), '')
  assert.equal(gated('pok'), null)
})

test('gate on a marked string prompt in a herdr TUI pane whose restore file names another session returns that block and writes the gated marker naming the prompt\'s session', async () => {
  restore('pold', 's-new')
  assert.equal(await gate(JSON.stringify({ prompt: RESUME_MARK, session_id: 's-old' }), TUI('pold')),
    block('the auto-cycle\'s /clear started session s-new in this pane, not this one'))
  const m = gated('pold')
  assert.ok(Number.isInteger(m?.at) && m.at > 0, 'at is a time in milliseconds')
  assert.deepEqual(m, { session_id: 's-old', at: m.at })
})

test('gate on a marked string prompt naming a session, in a herdr TUI pane with no restore file returns that block and writes the gated marker naming the prompt\'s session', async () => {
  assert.equal(await gate(JSON.stringify({ prompt: RESUME_MARK, session_id: 's1' }), TUI('pnone')),
    block('no session was started in this pane by the auto-cycle\'s /clear'))
  assert.deepEqual(gated('pnone'), { session_id: 's1', at: gated('pnone').at })
})

test('gate on a marked string prompt with no session_id field in a herdr TUI pane returns that block and writes the gated marker with session_id null', async () => {
  restore('pnos', 's1')
  assert.equal(await gate(JSON.stringify({ prompt: RESUME_MARK }), TUI('pnos')), block('the prompt names no session'))
  assert.deepEqual(gated('pnos'), { session_id: null, at: gated('pnos').at })
})

test('gate on a marked string prompt s1 in herdr-core terminal term-1 that inherited pane id pcore, term-1\'s restore file naming s1: returns the empty string and writes no gated marker for term-1 or pcore (E20-R48)', async () => {
  restore('term-1', 's1')
  assert.equal(await gate(JSON.stringify({ prompt: RESUME_MARK, session_id: 's1' }), CORE('pcore')), '')
  assert.equal(gated('term-1'), null)
  assert.equal(gated('pcore'), null)
  fs.rmSync(restoreFile('term-1'))
})

test('gate on a marked string prompt s1 in herdr-core terminal term-1 that inherited pane id pcore2, pcore2\'s restore file naming s1 and term-1\'s s-new: returns the another-session block and writes the gated marker for term-1 naming s1, none for pcore2 (E20-R48)', async () => {
  restore('pcore2', 's1')
  restore('term-1', 's-new')
  assert.equal(await gate(JSON.stringify({ prompt: RESUME_MARK, session_id: 's1' }), CORE('pcore2')),
    block('the auto-cycle\'s /clear started session s-new in this pane, not this one'))
  assert.deepEqual(gated('term-1'), { session_id: 's1', at: gated('term-1').at })
  assert.equal(gated('pcore2'), null)
})

test('fixture proof: restore writes, under this file\'s temp directory, a file naming the session it is given, and gated reads null for a pane gate never ran in', () => {
  restore('pproof', 's-proof')
  assert.deepEqual(JSON.parse(fs.readFileSync(restoreFile('pproof'), 'utf8')), { session_id: 's-proof' })
  assert.equal(path.dirname(restoreFile('pproof')).startsWith(tmp), true)
  assert.equal(gated('pproof'), null)
})
