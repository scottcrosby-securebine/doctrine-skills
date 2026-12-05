// node:test suite over hooks/dctr-kickoff.mjs: each export tested at its own seam, each stand-down beside its
// known-good twin. Pure: no tmp dir, no process, no herdr; followKickoff and resolveRecordPath read a fake filesystem.
// Every module-scope table, emptied, trips a test. Titles name the cases each test runs and the outcome it asserts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  restoreSkip, resolveRecordPath, followKickoff, RESTORE_MAX, restoreContext, kickoffHandoff, handoffHeader, restoreState,
} from './dctr-kickoff.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// An error whose message differs from its code, so a reason that names the code is told from one naming the message.
const errno = (code) => Object.assign(new Error(`message of ${code}`), { code })

// ---------------------------------------------------------------- restoreSkip

const CLEAR = { hook_event_name: 'SessionStart', source: 'clear', session_id: 's1' }
// Payloads restoreSkip stands down on, each with a phrase its reason must hold.
const SKIP_SOURCE = {
  'source startup': [{ ...CLEAR, source: 'startup' }, 'source is startup, not clear'],
  'source resume': [{ ...CLEAR, source: 'resume' }, 'source is resume, not clear'],
  'source compact': [{ ...CLEAR, source: 'compact' }, 'source is compact, not clear'],
  'no source': [{ hook_event_name: 'SessionStart', session_id: 's1' }, 'source is missing, not clear'],
}
const SKIP_AGENT = {
  'a non-empty agent_id': [{ ...CLEAR, agent_id: 'ad1a7dbb0d453a08d' }, 'a subagent event'],
  'an empty agent_id': [{ ...CLEAR, agent_id: '' }, 'a subagent event'],
  'a null agent_id': [{ ...CLEAR, agent_id: null }, 'a subagent event'],
}
const SKIP_OTHER = {
  'no payload': [null, 'not a SessionStart event (none)'],
  'a Stop event': [{ ...CLEAR, hook_event_name: 'Stop' }, 'not a SessionStart event (Stop)'],
  'no session_id': [{ hook_event_name: 'SessionStart', source: 'clear' }, 'no session_id in the payload'],
}

test('restoreSkip returns null for a main-session clear carrying a session_id', () => {
  assert.equal(restoreSkip(CLEAR), null)
})

test('restoreSkip stands down naming the source for a startup, resume or compact source and for no source', () => {
  for (const [name, [p, why]] of rows(SKIP_SOURCE)) assert.equal(restoreSkip(p), why, name)
})

test('restoreSkip stands down as a subagent event for a clear carrying agent_id, non-empty, empty or null', () => {
  for (const [name, [p, why]] of rows(SKIP_AGENT)) assert.equal(restoreSkip(p), why, name)
})

test('restoreSkip stands down for no payload, a non-SessionStart event and a clear with no session_id', () => {
  for (const [name, [p, why]] of rows(SKIP_OTHER)) assert.equal(restoreSkip(p), why, name)
})

// ---------------------------------------------------------------- resolveRecordPath

// Each case: [ref, projectDir, the paths that exist, the path expected or null].
const RESOLVE = {
  'an absolute path that exists is returned as written': ['/a/rec.md', '/w/proj', ['/a/rec.md'], '/a/rec.md'],
  'an absolute path that does not exist is null, with no relative try': ['/a/rec.md', '/w/proj', ['/w/proj/a/rec.md', '/w/a/rec.md'], null],
  'a relative path under the project dir resolves there': ['.doctrine/records/r.md', '/w/proj', ['/w/proj/.doctrine/records/r.md'], '/w/proj/.doctrine/records/r.md'],
  "a relative path only under the project dir's parent resolves there": ['track/.doctrine/records/r.md', '/w/proj', ['/w/track/.doctrine/records/r.md'], '/w/track/.doctrine/records/r.md'],
  "a relative path under both resolves under the project dir, not its parent": ['r.md', '/w/proj', ['/w/proj/r.md', '/w/r.md'], '/w/proj/r.md'],
  'a relative path under neither is null': ['r.md', '/w/proj', [], null],
  'an empty ref is null': ['', '/w/proj', ['/w/proj'], null],
  'a null ref is null': [null, '/w/proj', ['/w/proj'], null],
}

test("resolveRecordPath takes an absolute path as written, else the project dir, else its parent (the sibling repo), else null, and null for an empty or null ref", () => {
  for (const [name, [ref, dir, there, want]] of rows(RESOLVE)) {
    const set = new Set(there)
    assert.equal(resolveRecordPath(ref, dir, (p) => set.has(p)), want, name)
  }
})

// ---------------------------------------------------------------- followKickoff

const P = '/w/proj'
const HANDOFF = 'docs/handoffs/h.md'
const memory = (ho = HANDOFF) => `# State\n\n## Resume\nx\n\n## Next Session Kickoff\nhandoff: ${ho} | state: open\n`
const handoff = (record = '.doctrine/records/r.md') => `supersedes: none\nphase: e8-fixture Open\n${record === null ? '' : `record: ${record} line 3 "- State: Open"\n`}wrapper: doctrine-code\n\n# t\n\n## 1. State\n`
const record = (state) => `# r\n\n${state === null ? '' : `- State: ${state}\n`}\nwrapper: doctrine-code\n`

// A fake filesystem: path -> text, or an Error to throw on read.
function fsOf(files) {
  return {
    read: (f) => {
      if (!(f in files)) throw errno('ENOENT')
      if (files[f] instanceof Error) throw files[f]
      return files[f]
    },
    exists: (f) => f in files,
  }
}
const chain = (over = {}) => ({
  [`${P}/SESSION_MEMORY.md`]: memory(),
  [`${P}/${HANDOFF}`]: handoff(),
  [`${P}/.doctrine/records/r.md`]: record('Open'),
  ...over,
})
const follow = (files) => followKickoff({ projectDir: P, ...fsOf(files) })

// Each chain that reaches an Open or Blocked record: [files, recordPath, state].
const REACHES = {
  'an Open record in the repo': [chain(), `${P}/.doctrine/records/r.md`, 'Open'],
  'a Blocked record with text after the state': [chain({ [`${P}/.doctrine/records/r.md`]: record('Blocked. Q1 open') }), `${P}/.doctrine/records/r.md`, 'Blocked'],
  'an Open record in a sibling repo': [
    { [`${P}/SESSION_MEMORY.md`]: memory(), [`${P}/${HANDOFF}`]: handoff('track/.doctrine/records/r.md'), '/w/track/.doctrine/records/r.md': record('Open') },
    '/w/track/.doctrine/records/r.md', 'Open'],
}

test('followKickoff returns the handoff path, header, record path, parsed record and state for an Open record, a Blocked one and one in a sibling repo', () => {
  for (const [name, [files, recordPath, state]] of rows(REACHES)) {
    const r = follow(files)
    assert.equal(r.why, undefined, `${name}: ${r.why}`)
    assert.equal(r.handoffPath, `${P}/${HANDOFF}`, name)
    assert.equal(r.header.phase, 'e8-fixture', name)
    assert.equal(r.header.wrapper, 'doctrine-code', name)
    assert.equal(r.recordPath, recordPath, name)
    assert.equal(r.state, state, name)
    assert.equal(r.record.state.line, 3, name)
  }
})

// Each record a chain reaches that is not Open or Blocked: [record text, the phrase the reason quotes].
const NOT_OPEN = {
  'an Exited record': [record('Exited.'), 'last state line reads "Exited.", not Open or Blocked'],
  'a Shipped record': [record('Shipped at an escalation'), 'last state line reads "Shipped at an escalation", not Open or Blocked'],
  'a record with no state line': [record(null), 'last state line reads nothing, not Open or Blocked'],
  'a record whose last state line is Exited after an Open one': [`${record('Open')}- State: Exited\n`, 'last state line reads "Exited", not Open or Blocked'],
}

test('followKickoff stops with a reason quoting the state, and still names the record path, for an Exited, a Shipped, a stateless record and one Exited after Open', () => {
  for (const [name, [text, phrase]] of rows(NOT_OPEN)) {
    const r = follow(chain({ [`${P}/.doctrine/records/r.md`]: text }))
    assert.ok(r.why?.includes(phrase), `${name}: ${r.why}`)
    assert.equal(r.recordPath, `${P}/.doctrine/records/r.md`, name)
    assert.equal(r.state, undefined, name)
  }
})

// Each chain broken before its record is read: [files, the phrase the reason holds].
const BROKEN = {
  'no memory file': [chain({ [`${P}/SESSION_MEMORY.md`]: undefined }), `could not read the memory file ${P}/SESSION_MEMORY.md (ENOENT)`],
  'a kickoff naming handoff: none': [chain({ [`${P}/SESSION_MEMORY.md`]: memory('none') }), 'the kickoff names no handoff'],
  'a memory file with no kickoff': [chain({ [`${P}/SESSION_MEMORY.md`]: '# State\n\n## Resume\nx\n' }), 'the kickoff names no handoff'],
  'a named handoff that is missing': [chain({ [`${P}/${HANDOFF}`]: undefined }), `could not read the handoff ${P}/${HANDOFF} (ENOENT)`],
  'a handoff with no record line': [chain({ [`${P}/${HANDOFF}`]: handoff(null) }), `the handoff ${P}/${HANDOFF} names no record`],
  'a named record found nowhere': [chain({ [`${P}/.doctrine/records/r.md`]: undefined }), `the record .doctrine/records/r.md named by ${P}/${HANDOFF} was not found`],
  'a record that exists and cannot be read': [chain({ [`${P}/.doctrine/records/r.md`]: errno('EACCES') }), `could not read the record ${P}/.doctrine/records/r.md (EACCES)`],
}

test('followKickoff stops with a reason naming where, and no record path, for no memory file, handoff: none, no kickoff, a missing handoff, no record line, a record found nowhere and an unreadable record', () => {
  for (const [name, [files, phrase]] of rows(BROKEN)) {
    const clean = Object.fromEntries(Object.entries(files).filter(([, v]) => v !== undefined))
    const r = follow(clean)
    assert.equal(r.why, phrase, name)
    assert.deepEqual(Object.keys(r), ['why'], name)
  }
})

test('the BROKEN fixtures each carry their break, read as text without followKickoff', () => {
  const [, [noMem]] = rows(BROKEN)[0]
  assert.equal(noMem[`${P}/SESSION_MEMORY.md`], undefined)
  assert.match(memory('none'), /handoff: none \| state:/)
  assert.doesNotMatch(handoff(null), /^record:/m)
  assert.match(handoff(), /^record: \.doctrine\/records\/r\.md /m)
  assert.ok(chain({ [`${P}/.doctrine/records/r.md`]: errno('EACCES') })[`${P}/.doctrine/records/r.md`] instanceof Error)
})

// ---------------------------------------------------------------- restoreContext

const FACTS = { phase: 'e8-fixture', state: 'Open', stateLine: '- State: Open', recordPath: '/w/proj/.doctrine/records/r.md', wrapper: 'doctrine-code', handoffPath: '/w/proj/docs/handoffs/h.md' }

test('restoreContext states the phase, state, record path, quoted state line, wrapper and handoff, and that the record is the authority', () => {
  assert.equal(restoreContext(FACTS), [
    'doctrine restore: this session was cleared while doctrine phase e8-fixture was Open.',
    'The phase record is /w/proj/.doctrine/records/r.md; its last state line reads: "- State: Open".',
    'The phase runs under wrapper doctrine:doctrine-code.',
    'The current handoff is /w/proj/docs/handoffs/h.md.',
    'The record is the authority for phase state; doctrine-resume reads it and routes on it.',
  ].join(' '))
})

// Each variant: [the facts changed, a phrase the text holds].
const VARIANTS = {
  'wrapper none, any case': [{ wrapper: 'NONE' }, 'The phase runs under no wrapper (wrapper: none).'],
  'no wrapper': [{ wrapper: null }, 'The phase runs under wrapper (none named in the record or the handoff).'],
  'no phase': [{ phase: null }, 'doctrine phase (unnamed in the handoff) was Open.'],
  'a Blocked state': [{ state: 'Blocked', stateLine: '- State: Blocked. Q1 open' }, 'was Blocked. The phase record is /w/proj/.doctrine/records/r.md; its last state line reads: "- State: Blocked. Q1 open".'],
}

test('restoreContext says no wrapper for wrapper none in any case, names none for a missing wrapper, marks a missing phase unnamed, and quotes a Blocked state line', () => {
  for (const [name, [over, phrase]] of rows(VARIANTS)) assert.ok(restoreContext({ ...FACTS, ...over }).includes(phrase), name)
})

test('RESTORE_MAX is 2000', () => assert.equal(RESTORE_MAX, 2000))

test('restoreContext cuts a 5,000-character state line with an ellipsis to under RESTORE_MAX, keeping the phase, record path, wrapper, handoff and closing sentence', () => {
  const long = `- State: Open ${'x'.repeat(5000)}`
  const t = restoreContext({ ...FACTS, stateLine: long })
  assert.ok(t.length < RESTORE_MAX, `length ${t.length}`)
  assert.ok(t.includes('xxx…"'), 'no ellipsis after the cut state line')
  for (const f of [FACTS.phase, FACTS.recordPath, 'doctrine:doctrine-code', FACTS.handoffPath]) assert.ok(t.includes(f), f)
  assert.ok(t.endsWith('doctrine-resume reads it and routes on it.'), 'the closing sentence was cut')
})

test('restoreContext keeps a text one character under RESTORE_MAX whole, and cuts one at RESTORE_MAX', () => {
  const base = restoreContext({ ...FACTS, stateLine: '' }).length
  const under = 'y'.repeat(RESTORE_MAX - 1 - base)
  assert.equal(restoreContext({ ...FACTS, stateLine: under }).length, RESTORE_MAX - 1)
  assert.ok(restoreContext({ ...FACTS, stateLine: under }).includes(`"${under}"`))
  const at = restoreContext({ ...FACTS, stateLine: `${under}y` })
  assert.ok(at.length < RESTORE_MAX, `length ${at.length}`)
  assert.ok(at.includes('…"'))
})

test('restoreContext cuts the whole text to RESTORE_MAX - 1 characters when the other facts alone are over the limit', () => {
  const t = restoreContext({ ...FACTS, recordPath: `/r/${'p'.repeat(3000)}`, stateLine: '- State: Open' })
  assert.equal(t.length, RESTORE_MAX - 1)
  assert.ok(t.startsWith('doctrine restore: this session was cleared while doctrine phase e8-fixture was Open.'))
})

// ---------------------------------------------------------------- re-exports

test("kickoffHandoff, handoffHeader and restoreState are re-exported from dctr-record.mjs and read a kickoff, a header and a state", () => {
  assert.equal(kickoffHandoff(memory()), HANDOFF)
  assert.equal(handoffHeader(handoff()).record, '.doctrine/records/r.md')
  assert.equal(restoreState('Blocked. Q1 open'), 'Blocked')
  assert.equal(restoreState('Exited.'), null)
})
