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
  'an unknown source': [{ ...CLEAR, source: 'other' }, 'source is other, not clear'],
  'no session_id': [{ hook_event_name: 'SessionStart', source: 'clear' }, 'no session_id in the payload'],
  'an empty session_id': [{ ...CLEAR, session_id: '' }, 'no session_id in the payload'],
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

test('restoreSkip stands down with the reason naming the event, the source or the missing session_id, for no payload, a non-SessionStart event, an unknown source, and a clear with no or an empty session_id', () => {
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

test('resolveRecordPath returns the first candidate that exists without probing the next, and throws an error a probe throws', () => {
  const probed = []
  const stopAt = (p) => { probed.push(p); if (p === '/w/r.md') throw errno('EACCES'); return p === '/w/proj/r.md' }
  assert.equal(resolveRecordPath('r.md', '/w/proj', stopAt), '/w/proj/r.md')
  assert.deepEqual(probed, ['/w/proj/r.md'])
  const firstThrows = (p) => { if (p === '/w/proj/r.md') throw errno('EACCES'); return p === '/w/r.md' }
  assert.throws(() => resolveRecordPath('r.md', '/w/proj', firstThrows), { code: 'EACCES' })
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

const RICH = '# r\n\n- State: Open\n\nwrapper: doctrine-debug\n\n## Orchestrator-only\n- auto-cycle: on cap 10 tier 60%\n'
const TWO = '# r\n\n- State: Open\n- State: Blocked. Q2 open\n'
// Each chain that reaches an Open or Blocked record, with what the result must hold; dir, handoffPath, line, wrapper
// and kinds default to the project dir P, P's handoff, line 3, doctrine-code and one state entry.
const REACHES = {
  'an Open record in the repo': { files: chain(), recordPath: `${P}/.doctrine/records/r.md`, state: 'Open' },
  'a handoff of another name': {
    files: { [`${P}/SESSION_MEMORY.md`]: memory('current/new.md'), [`${P}/current/new.md`]: handoff(), [`${P}/.doctrine/records/r.md`]: record('Open') },
    recordPath: `${P}/.doctrine/records/r.md`, state: 'Open', handoffPath: `${P}/current/new.md` },
  'an absolute handoff path': {
    files: { [`${P}/SESSION_MEMORY.md`]: memory('/w/archive/h.md'), '/w/archive/h.md': handoff(), [`${P}/.doctrine/records/r.md`]: record('Open') },
    recordPath: `${P}/.doctrine/records/r.md`, state: 'Open', handoffPath: '/w/archive/h.md' },
  'another project dir': {
    dir: '/second/project',
    files: { '/second/project/SESSION_MEMORY.md': memory(), [`/second/project/${HANDOFF}`]: handoff(), '/second/project/.doctrine/records/r.md': record('Open') },
    recordPath: '/second/project/.doctrine/records/r.md', state: 'Open', handoffPath: `/second/project/${HANDOFF}` },
  'a Blocked record with text after the state': { files: chain({ [`${P}/.doctrine/records/r.md`]: record('Blocked. Q1 open') }), recordPath: `${P}/.doctrine/records/r.md`, state: 'Blocked' },
  'an Open state line then a Blocked one': { files: chain({ [`${P}/.doctrine/records/r.md`]: TWO }), recordPath: `${P}/.doctrine/records/r.md`, state: 'Blocked', line: 4, wrapper: null, kinds: ['state', 'state'] },
  'a record with an auto-cycle line and a wrapper of its own': { files: chain({ [`${P}/.doctrine/records/r.md`]: RICH }), recordPath: `${P}/.doctrine/records/r.md`, state: 'Open', wrapper: 'doctrine-debug', kinds: ['state', 'auto-cycle'] },
  'an Open record in a sibling repo': {
    files: { [`${P}/SESSION_MEMORY.md`]: memory(), [`${P}/${HANDOFF}`]: handoff('track/.doctrine/records/r.md'), '/w/track/.doctrine/records/r.md': record('Open') },
    recordPath: '/w/track/.doctrine/records/r.md', state: 'Open', record: 'track/.doctrine/records/r.md' },
}

test('followKickoff returns the handoff path the kickoff names under the project dir it is given, the handoff header, the record path, the record parsed whole (its last state line, its own wrapper and every entry) and the state, for an Open record, a handoff of another name, an absolute handoff path, another project dir, a Blocked record, an Open line then a Blocked one, a record with an auto-cycle line and its own wrapper, and a record in a sibling repo', () => {
  for (const [name, c] of rows(REACHES)) {
    const { dir = P, handoffPath = `${dir}/${HANDOFF}`, line = 3, wrapper = 'doctrine-code', kinds = ['state'], record: ref = '.doctrine/records/r.md' } = c
    const r = followKickoff({ projectDir: dir, ...fsOf(c.files) })
    assert.equal(r.why, undefined, `${name}: ${r.why}`)
    assert.equal(r.handoffPath, handoffPath, name)
    assert.deepEqual(r.header, { phase: 'e8-fixture', record: ref, wrapper: 'doctrine-code' }, name)
    assert.equal(r.recordPath, c.recordPath, name)
    assert.equal(r.state, c.state, name)
    assert.equal(r.record.state.line, line, name)
    assert.equal(r.record.state.raw, c.files[c.recordPath].split('\n')[line - 1], name)
    assert.equal(r.record.wrapper, wrapper, name)
    assert.deepEqual(r.record.entries.map((e) => e.kind), kinds, name)
  }
})

// Each record a chain reaches that is not Open or Blocked: [record text, the phrase the reason quotes].
const NOT_OPEN = {
  'an Exited record': [record('Exited.'), '"Exited."'],
  'a Shipped record': [record('Shipped at an escalation'), '"Shipped at an escalation"'],
  'a record with no state line': [record(null), 'nothing'],
  'a record whose last state line is Exited after an Open one': [`${record('Open')}- State: Exited\n`, '"Exited"'],
}

test('followKickoff stops with a reason quoting the state, and still names the record path, for an Exited, a Shipped, a stateless record and one Exited after Open', () => {
  for (const [name, [text, phrase]] of rows(NOT_OPEN)) {
    const r = follow(chain({ [`${P}/.doctrine/records/r.md`]: text }))
    assert.equal(r.why, `the record ${P}/.doctrine/records/r.md last state line reads ${phrase}, not Open or Blocked`, name)
    assert.equal(r.recordPath, `${P}/.doctrine/records/r.md`, name)
    assert.equal(r.state, undefined, name)
  }
})

test('followKickoff stops on a record whose last state line reads Opening, quoting it, since Opening is not Open', () => {
  const text = record('Opening')
  assert.match(text, /^- State: Opening$/m)
  const r = follow(chain({ [`${P}/.doctrine/records/r.md`]: text }))
  assert.equal(r.why, `the record ${P}/.doctrine/records/r.md last state line reads "Opening", not Open or Blocked`)
  assert.equal(r.recordPath, `${P}/.doctrine/records/r.md`)
})

test('followKickoff stops on an Exited record in a sibling repo, its reason and its record path both naming the sibling path', () => {
  const files = { [`${P}/SESSION_MEMORY.md`]: memory(), [`${P}/${HANDOFF}`]: handoff('track/rec.md'), '/w/track/rec.md': record('Exited') }
  assert.ok(!(`${P}/track/rec.md` in files))
  const r = follow(files)
  assert.equal(r.why, 'the record /w/track/rec.md last state line reads "Exited", not Open or Blocked')
  assert.equal(r.recordPath, '/w/track/rec.md')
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
  'a read error with no code': [chain({ [`${P}/${HANDOFF}`]: new Error('offline') }), `could not read the handoff ${P}/${HANDOFF} (offline)`],
}

test('followKickoff returns only a reason naming where it stopped, for no memory file, handoff: none, no kickoff, a missing handoff, no record line, a record found nowhere, an unreadable record and a read error with no code', () => {
  for (const [name, [files, phrase]] of rows(BROKEN)) {
    const clean = Object.fromEntries(Object.entries(files).filter(([, v]) => v !== undefined))
    const r = follow(clean)
    assert.equal(r.why, phrase, name)
    assert.deepEqual(Object.keys(r), ['why'], name)
  }
})

// What each BROKEN and NOT_OPEN row carries, checked on the row itself as text, without followKickoff.
const MEM = `${P}/SESSION_MEMORY.md`, HO = `${P}/${HANDOFF}`, REC = `${P}/.doctrine/records/r.md`
const CARRIES = {
  'no memory file': (f) => !(MEM in f) && HO in f && REC in f,
  'a kickoff naming handoff: none': (f) => /^## Next Session Kickoff\nhandoff: none \| state:/m.test(f[MEM]),
  'a memory file with no kickoff': (f) => !/Next Session Kickoff/.test(f[MEM]) && !/handoff:/.test(f[MEM]),
  'a named handoff that is missing': (f) => /^handoff: docs\/handoffs\/h\.md \|/m.test(f[MEM]) && !(HO in f),
  'a handoff with no record line': (f) => !/^record:/m.test(f[HO]) && /^phase:/m.test(f[HO]),
  'a named record found nowhere': (f) => /^record: \.doctrine\/records\/r\.md /m.test(f[HO]) && !(REC in f) && !Object.keys(f).some((k) => k.endsWith('/records/r.md')),
  'a record that exists and cannot be read': (f) => f[REC] instanceof Error && f[REC].code === 'EACCES',
  'a read error with no code': (f) => f[HO] instanceof Error && f[HO].code === undefined,
}
const STATES = {
  'an Exited record': (t) => /^- State: Exited\.$/m.test(t) && (t.match(/State:/g) || []).length === 1,
  'a Shipped record': (t) => /^- State: Shipped at an escalation$/m.test(t) && (t.match(/State:/g) || []).length === 1,
  'a record with no state line': (t) => !/State:/i.test(t),
  'a record whose last state line is Exited after an Open one': (t) => /^- State: Open$[\s\S]*^- State: Exited\n$(?![\s\S])/m.test(t),
}

test('each BROKEN row carries the break its name says and each NOT_OPEN record the state lines its name says, read as text without followKickoff', () => {
  const broken = rows(BROKEN), notOpen = rows(NOT_OPEN)
  assert.deepEqual(broken.map(([n]) => n).sort(), Object.keys(CARRIES).sort())
  assert.deepEqual(notOpen.map(([n]) => n).sort(), Object.keys(STATES).sort())
  for (const [name, [files]] of broken) {
    const clean = Object.fromEntries(Object.entries(files).filter(([, v]) => v !== undefined))
    assert.ok(CARRIES[name](clean), name)
  }
  for (const [name, [text]] of notOpen) assert.ok(STATES[name](text), name)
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

// The five sentences of the text for FACTS, which each variant replaces some of by index.
const SENTENCES = [
  'doctrine restore: this session was cleared while doctrine phase e8-fixture was Open.',
  'The phase record is /w/proj/.doctrine/records/r.md; its last state line reads: "- State: Open".',
  'The phase runs under wrapper doctrine:doctrine-code.',
  'The current handoff is /w/proj/docs/handoffs/h.md.',
  'The record is the authority for phase state; doctrine-resume reads it and routes on it.',
]
const NO_WRAPPER = 'The phase runs under no wrapper (wrapper: none).'
// Each variant: [the facts changed, { sentence index: the sentence expected there }].
const VARIANTS = {
  'wrapper none': [{ wrapper: 'none' }, { 2: NO_WRAPPER }],
  'wrapper NONE': [{ wrapper: 'NONE' }, { 2: NO_WRAPPER }],
  'wrapper None': [{ wrapper: 'None' }, { 2: NO_WRAPPER }],
  'no wrapper': [{ wrapper: null }, { 2: 'The phase runs under wrapper (none named in the record or the handoff).' }],
  'no phase': [{ phase: null }, { 0: 'doctrine restore: this session was cleared while doctrine phase (unnamed in the handoff) was Open.' }],
  'a Blocked state': [{ state: 'Blocked', stateLine: '- State: Blocked. Q1 open' }, {
    0: 'doctrine restore: this session was cleared while doctrine phase e8-fixture was Blocked.',
    1: 'The phase record is /w/proj/.doctrine/records/r.md; its last state line reads: "- State: Blocked. Q1 open".' }],
  'another phase and wrapper': [{ phase: 'e21', wrapper: 'doctrine-debug' }, {
    0: 'doctrine restore: this session was cleared while doctrine phase e21 was Open.', 2: 'The phase runs under wrapper doctrine:doctrine-debug.' }],
  'another record and handoff': [{ recordPath: '/x/rec.md', handoffPath: '/real/h.md' }, {
    1: 'The phase record is /x/rec.md; its last state line reads: "- State: Open".', 3: 'The current handoff is /real/h.md.' }],
}

test('restoreContext is exactly the five sentences, saying no wrapper for wrapper none, NONE or None, naming none for a missing wrapper, marking a missing phase unnamed, and naming a Blocked state line, another phase and wrapper, another record and another handoff', () => {
  for (const [name, [over, at]] of rows(VARIANTS)) {
    const want = SENTENCES.map((s, i) => at[i] ?? s).join(' ')
    assert.equal(restoreContext({ ...FACTS, ...over }), want, name)
  }
})

test('RESTORE_MAX is 2000', () => assert.equal(RESTORE_MAX, 2000))

test('restoreContext cuts a 5,000-character state line with an ellipsis to under RESTORE_MAX, keeping the phase, record path, wrapper, handoff and closing sentence', () => {
  const long = `- State: Open ${'x'.repeat(5000 - 14)}`
  assert.equal(long.length, 5000)
  const t = restoreContext({ ...FACTS, stateLine: long })
  assert.ok(t.length < RESTORE_MAX, `length ${t.length}`)
  assert.ok(t.includes('xxx…"'), 'no ellipsis after the cut state line')
  for (const f of [FACTS.phase, FACTS.recordPath, 'doctrine:doctrine-code', FACTS.handoffPath]) assert.ok(t.includes(f), f)
  assert.ok(t.endsWith(` ${SENTENCES[4]}`), 'the closing sentence was cut')
})

test('restoreContext cuts a long state line from its end to a text of exactly RESTORE_MAX - 1 characters, the quote being the head of the line', () => {
  const long = `- State: Open ${'0123456789'.repeat(500)}`
  const t = restoreContext({ ...FACTS, stateLine: long })
  assert.equal(t.length, RESTORE_MAX - 1)
  const q = /its last state line reads: "([^"]*)…"\./.exec(t)
  assert.ok(q, `no cut quote in: ${t.slice(0, 200)}`)
  assert.ok(q[1].length > 0 && long.startsWith(q[1]), `the quote is not the head of the line: ${q[1].slice(0, 40)}`)
})

// The text for FACTS with the quoted state line q in place of "- State: Open".
const withQuote = (q, over = {}) => SENTENCES.map((s, i) => (i === 1 ? `The phase record is ${over.recordPath ?? FACTS.recordPath}; its last state line reads: "${q}".` : i === 3 ? `The current handoff is ${over.handoffPath ?? FACTS.handoffPath}.` : s)).join(' ')

test('restoreContext returns a text one character under RESTORE_MAX whole and exactly, and one at RESTORE_MAX with the last two characters of the state line replaced by an ellipsis', () => {
  const base = withQuote('').length
  const under = 'y'.repeat(RESTORE_MAX - 1 - base)
  assert.equal(restoreContext({ ...FACTS, stateLine: under }), withQuote(under))
  assert.equal(withQuote(under).length, RESTORE_MAX - 1)
  assert.equal(restoreContext({ ...FACTS, stateLine: `${under}y` }), withQuote(`${under.slice(0, -1)}…`))
})

test('restoreContext empties the state quote to an ellipsis before it cuts the other facts, when a long handoff path alone is over the limit', () => {
  const handoffPath = `/h/${'q'.repeat(2200)}`
  const t = restoreContext({ ...FACTS, handoffPath, stateLine: '- State: Open' })
  assert.equal(t, withQuote('…', { handoffPath }).slice(0, RESTORE_MAX - 1))
})

test('restoreContext cuts the whole text to RESTORE_MAX - 1 characters when the other facts alone are over the limit', () => {
  const recordPath = `/r/${'p'.repeat(3000)}`
  const t = restoreContext({ ...FACTS, recordPath, stateLine: '- State: Open' })
  assert.equal(t, `${SENTENCES[0]} The phase record is ${recordPath}`.slice(0, RESTORE_MAX - 1))
})

// ---------------------------------------------------------------- re-exports

test('the module exports kickoffHandoff, handoffHeader and restoreState, each answering as that reader on one input', () => {
  assert.equal(kickoffHandoff(memory()), HANDOFF)
  assert.equal(handoffHeader(handoff()).record, '.doctrine/records/r.md')
  assert.equal(restoreState('Open'), 'Open')
})
