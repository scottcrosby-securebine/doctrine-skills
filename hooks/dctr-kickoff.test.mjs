// node:test suite over hooks/dctr-kickoff.mjs: each export tested at its own seam, each stand-down beside its
// known-good twin. Pure: no tmp dir, no process, no herdr; followKickoff and resolveRecordPath read a fake filesystem.
// Every module-scope table, emptied, trips a test. Titles name the cases each test runs and the outcome it asserts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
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
  'no event name': [{ source: 'clear', session_id: 's1' }, 'not a SessionStart event (none)'],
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

test('restoreSkip stands down with the reason naming the event, the source or the missing session_id, for no payload, no event name, a non-SessionStart event, an unknown source, and a clear with no or an empty session_id', () => {
  for (const [name, [p, why]] of rows(SKIP_OTHER)) assert.equal(restoreSkip(p), why, name)
})

test('the SKIP_AGENT rows carry a non-empty, an empty and a null agent_id, read as data without restoreSkip', () => {
  assert.deepEqual(rows(SKIP_AGENT).map(([, [p]]) => p.agent_id), ['ad1a7dbb0d453a08d', '', null])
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

test('resolveRecordPath returns the first candidate that exists without probing the next, and throws the very error the project-dir probe or, after a miss there, the parent probe throws', () => {
  const probed = []
  assert.equal(resolveRecordPath('r.md', '/w/proj', (p) => { probed.push(p); return p === '/w/proj/r.md' }), '/w/proj/r.md')
  assert.deepEqual(probed, ['/w/proj/r.md'])
  const E = Object.assign(new Error('probe failed'), { code: 'EIO' })
  assert.throws(() => resolveRecordPath('r.md', '/w/proj', (p) => { if (p === '/w/proj/r.md') throw E; return true }), (e) => e === E)
  assert.throws(() => resolveRecordPath('r.md', '/w/proj', (p) => { if (p === '/w/r.md') throw E; return false }), (e) => e === E)
})

// ---------------------------------------------------------------- followKickoff

const P = '/w/proj'
const HANDOFF = 'docs/handoffs/h.md'
const memory = (ho = HANDOFF) => `# State\n\n## Resume\nx\n\n## Next Session Kickoff\nhandoff: ${ho} | state: open\n`
const handoff = (record = '.doctrine/records/r.md', { phase = 'e8-fixture', wrapper = 'doctrine-code' } = {}) =>
  `supersedes: none\n${phase === null ? '' : `phase: ${phase} Open\n`}${record === null ? '' : `record: ${record} line 3 "- State: Open"\n`}${wrapper === null ? '' : `wrapper: ${wrapper}\n`}\n# t\n\n## 1. State\n`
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

const RICH = '# r\n\n- **State:** Open\n\nwrapper: doctrine-debug\n\n## Orchestrator-only\n- auto-cycle: on cap 10 tier 60%\n- auto-cycle: off\n'
const TWO = '# r\n\n- State: Open\n- State: Blocked. Q2 open\n'
// A parsed record as parseRecord returns it, written out by hand: its entries, its last state entry, its wrapper.
const st = (line, value, raw = `- State: ${value}`) => ({ kind: 'state', line, raw, value })
const parsed = (entries, wrapper = 'doctrine-code') => ({ entries, state: entries.filter((e) => e.kind === 'state').at(-1), wrapper })
const HEADER = { phase: 'e8-fixture', record: '.doctrine/records/r.md', wrapper: 'doctrine-code' }
// Each chain that reaches an Open or Blocked record, with what the result must hold; dir, handoffPath, header and
// record default to the project dir P, P's handoff, HEADER and one Open state line at line 3 under doctrine-code.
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
  'a stale handoff line above the kickoff': { files: chain({ [`${P}/SESSION_MEMORY.md`]: `handoff: old.md | state: open\n${memory()}` }), recordPath: `${P}/.doctrine/records/r.md`, state: 'Open' },
  'a handoff naming another phase and wrapper': {
    files: chain({ [`${P}/${HANDOFF}`]: handoff(undefined, { phase: 'e21', wrapper: 'doctrine-debug' }) }),
    recordPath: `${P}/.doctrine/records/r.md`, state: 'Open', header: { phase: 'e21', record: '.doctrine/records/r.md', wrapper: 'doctrine-debug' } },
  'a second kickoff section below the first': {
    files: chain({ [`${P}/SESSION_MEMORY.md`]: `${memory()}\n## Next Session Kickoff\nhandoff: old.md | state: open\n`, [`${P}/old.md`]: handoff('old-rec.md'), [`${P}/old-rec.md`]: record('Exited') }),
    recordPath: `${P}/.doctrine/records/r.md`, state: 'Open' },
  'a handoff with a record line and no phase line': {
    files: chain({ [`${P}/${HANDOFF}`]: handoff(undefined, { phase: null }) }),
    recordPath: `${P}/.doctrine/records/r.md`, state: 'Open', header: { ...HEADER, phase: null } },
  'a handoff with no wrapper line': {
    files: chain({ [`${P}/${HANDOFF}`]: handoff(undefined, { wrapper: null }) }),
    recordPath: `${P}/.doctrine/records/r.md`, state: 'Open', header: { ...HEADER, wrapper: null } },
  'an absolute record path beside a decoy under the project dir': {
    files: chain({ [`${P}/${HANDOFF}`]: handoff('/archive/r.md'), '/archive/r.md': record('Open'), [`${P}/archive/r.md`]: record('Blocked') }),
    recordPath: '/archive/r.md', state: 'Open', header: { ...HEADER, record: '/archive/r.md' } },
  'a Blocked record with text after the state': {
    files: chain({ [`${P}/.doctrine/records/r.md`]: record('Blocked. Q1 open') }), recordPath: `${P}/.doctrine/records/r.md`, state: 'Blocked',
    record: parsed([st(3, 'Blocked. Q1 open')]) },
  'a lowercase open with text after it': {
    files: chain({ [`${P}/.doctrine/records/r.md`]: record('open, limiter') }), recordPath: `${P}/.doctrine/records/r.md`, state: 'open',
    record: parsed([st(3, 'open, limiter')]) },
  'an Open state line then a Blocked one': {
    files: chain({ [`${P}/.doctrine/records/r.md`]: TWO }), recordPath: `${P}/.doctrine/records/r.md`, state: 'Blocked',
    record: parsed([st(3, 'Open'), st(4, 'Blocked. Q2 open')], null) },
  'a record with a bold state line, auto-cycle on then off, and a wrapper of its own': {
    files: chain({ [`${P}/.doctrine/records/r.md`]: RICH }), recordPath: `${P}/.doctrine/records/r.md`, state: 'Open',
    record: parsed([st(3, 'Open', '- **State:** Open'), { kind: 'auto-cycle', sub: 'on', cap: 10, tier: '60%', line: 8 }, { kind: 'auto-cycle', sub: 'off', line: 9 }], 'doctrine-debug') },
  'an Open record in a sibling repo': {
    files: { [`${P}/SESSION_MEMORY.md`]: memory(), [`${P}/${HANDOFF}`]: handoff('track/.doctrine/records/r.md'), '/w/track/.doctrine/records/r.md': record('Open') },
    recordPath: '/w/track/.doctrine/records/r.md', state: 'Open', header: { ...HEADER, record: 'track/.doctrine/records/r.md' } },
}

test('followKickoff returns the handoff path the kickoff section names under the project dir it is given, the whole handoff header, the record path, the record parsed whole (every entry with its fields, the last state entry and the record wrapper) and the state as its first word, for every REACHES chain: an Open record, a handoff of another name, an absolute handoff path, another project dir, a stale handoff line above the kickoff, a second kickoff section below the first, a handoff naming another phase and wrapper, one with a record line and no phase line, one with no wrapper line, an absolute record path beside a decoy, a Blocked record, a lowercase open, an Open line then a Blocked one, a bold state line with auto-cycle on then off and its own wrapper, and a record in a sibling repo', () => {
  for (const [name, c] of rows(REACHES)) {
    const { dir = P, handoffPath = `${dir}/${HANDOFF}`, header = HEADER, record: want = parsed([st(3, 'Open')]) } = c
    const r = followKickoff({ projectDir: dir, ...fsOf(c.files) })
    assert.equal(r.why, undefined, `${name}: ${r.why}`)
    assert.equal(r.handoffPath, handoffPath, name)
    assert.deepEqual(r.header, header, name)
    assert.equal(r.recordPath, c.recordPath, name)
    assert.equal(r.state, c.state, name)
    assert.deepEqual(r.record, want, name)
  }
})

test('REACHES holds exactly its fifteen named rows, and the two-state record, the bold auto-cycle record, the decoy pair, the stale-line memory, the two-kickoff memory, the absolute-handoff and other-name memories, the other project dir, and the phase-less, wrapper-less and other-phase handoffs carry the lines their names say, read as text without followKickoff', () => {
  assert.deepEqual(Object.keys(REACHES), [
    'an Open record in the repo', 'a handoff of another name', 'an absolute handoff path', 'another project dir',
    'a stale handoff line above the kickoff', 'a handoff naming another phase and wrapper', 'a second kickoff section below the first',
    'a handoff with a record line and no phase line', 'a handoff with no wrapper line', 'an absolute record path beside a decoy under the project dir',
    'a Blocked record with text after the state', 'a lowercase open with text after it', 'an Open state line then a Blocked one',
    'a record with a bold state line, auto-cycle on then off, and a wrapper of its own', 'an Open record in a sibling repo',
  ])
  const ho = (n) => REACHES[n].files[`${P}/${HANDOFF}`]
  assert.ok(headerValue(ho('a handoff naming another phase and wrapper'), 'phase') === 'e21' && headerValue(ho('a handoff naming another phase and wrapper'), 'wrapper') === 'doctrine-debug')
  assert.ok(!headerHas(ho('a handoff with a record line and no phase line'), 'phase') )
  assert.ok(headerHas(ho('a handoff with a record line and no phase line'), 'record'))
  assert.ok(!headerHas(ho('a handoff with no wrapper line'), 'wrapper') )
  assert.equal(kickoffMachine(REACHES['an absolute handoff path'].files[`${P}/SESSION_MEMORY.md`]), '/w/archive/h.md')
  assert.equal(HANDOFF, 'docs/handoffs/h.md')
  assert.equal(kickoffMachine(REACHES['a handoff of another name'].files[`${P}/SESSION_MEMORY.md`]), 'current/new.md')
  const other = REACHES['another project dir']
  assert.ok(other.dir !== P && Object.keys(other.files).every((k) => k.startsWith(`${other.dir}/`)))
  const two = REACHES['a second kickoff section below the first'].files[`${P}/SESSION_MEMORY.md`]
  assert.ok(kickoffMachine(two) === HANDOFF && kickoffSections(two).length === 2 && machineOf(kickoffSections(two)[1]) === 'old.md')
  const text = (n) => { const c = REACHES[n]; return c.files[c.recordPath] }
  assert.deepEqual(stateValues(text('an Open state line then a Blocked one')), ['Open', 'Blocked. Q2 open'])
  const rich = text('a record with a bold state line, auto-cycle on then off, and a wrapper of its own')
  assert.ok(JSON.stringify(stateValues(rich)) === JSON.stringify(['Open']) && rich.split('\n').some((l) => l.trim() === '- **State:** Open'))
  assert.ok(recordWrappers(rich).at(-1) === 'doctrine-debug' && JSON.stringify(autoCycleLines(rich)) === JSON.stringify(['auto-cycle: on cap 10 tier 60%', 'auto-cycle: off']))
  const decoy = REACHES['an absolute record path beside a decoy under the project dir'].files
  assert.deepEqual(stateValues(decoy['/archive/r.md']), ['Open'])
  assert.deepEqual(stateValues(decoy[`${P}/archive/r.md`]), ['Blocked'])
  const stale = REACHES['a stale handoff line above the kickoff'].files[`${P}/SESSION_MEMORY.md`]
  assert.ok(kickoffMachine(stale) === HANDOFF && machineOf(aboveKickoff(stale)) === 'old.md')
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

const STOPS = ['Opening', 'Not Open', 'Not Blocked', '']

test('followKickoff stops on a last state line reading Opening, Not Open, Not Blocked or nothing after the key, quoting it (an empty value as "") and returning the record path', () => {
  assert.deepEqual(STOPS, ['Opening', 'Not Open', 'Not Blocked', ''])
  for (const value of STOPS) {
    const text = value ? record(value) : '# r\n\n- State:\n'
    assert.deepEqual(stateValues(text), [value])
    const r = follow(chain({ [`${P}/.doctrine/records/r.md`]: text }))
    assert.equal(r.why, `the record ${P}/.doctrine/records/r.md last state line reads "${value}", not Open or Blocked`, value)
    assert.equal(r.recordPath, `${P}/.doctrine/records/r.md`, value)
  }
})

test('followKickoff throws the very error the injected exists throws while resolving the record, and does not report the record as not found', () => {
  const E = Object.assign(new Error('probe failed'), { code: 'EACCES' })
  assert.throws(() => followKickoff({ projectDir: P, read: fsOf(chain()).read, exists: () => { throw E } }), (e) => e === E)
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
  'a kickoff handoff line with no state half': [chain({ [`${P}/SESSION_MEMORY.md`]: '# State\n\n## Next Session Kickoff\nhandoff: docs/handoffs/h.md\n' }), 'the kickoff names no handoff'],
  'a record line only under a ## section': [chain({ [`${P}/${HANDOFF}`]: `${handoff(null)}\n## Notes\nrecord: .doctrine/records/r.md\n` }), `the handoff ${P}/${HANDOFF} names no record`],
}

test('followKickoff returns only a reason naming where it stopped, for no memory file, handoff: none, no kickoff, a missing handoff, no record line, a record found nowhere, an unreadable record, a read error with no code, a kickoff handoff line with no state half and a record line only under a ## section', () => {
  for (const [name, [files, phrase]] of rows(BROKEN)) {
    const clean = Object.fromEntries(Object.entries(files).filter(([, v]) => v !== undefined))
    const r = follow(clean)
    assert.equal(r.why, phrase, name)
    assert.deepEqual(Object.keys(r), ['why'], name)
  }
})

// Fixture proofs pick the line a record reader picks, without calling it. A kickoff heading is a line that, trimmed,
// reads ## next session kickoff in any case, and its section runs to the next line starting ##; the handoff is the
// first machine line (handoff: <path> | state:) of the first such section. A handoff's header part runs to its first
// trimmed ## line, and a key's value is its first line there, trimmed, in any case, as a list item or in bold, with a
// word after the key. A record's state lines and wrapper lines are every such line, trimmed, in any case.
// A fixture's text, refused unless it is a string, so a missing fixture is never read as the text "undefined".
const textOf = (text) => { assert.equal(typeof text, 'string', `fixture text is ${typeof text}`); return text }
const isKickoffHeading = (l) => /^##\s+next session kickoff\s*$/i.test(l.trim())
const kickoffSections = (text) => {
  const lines = textOf(text).split('\n'), out = []
  lines.forEach((l, i) => {
    if (!isKickoffHeading(l)) return
    const end = lines.slice(i + 1).findIndex((x) => /^##\s/.test(x))
    out.push(lines.slice(i + 1, end < 0 ? undefined : i + 1 + end).join('\n'))
  })
  return out
}
const firstKickoff = (text) => kickoffSections(text)[0] ?? null
const machineOf = (section) => {
  for (const l of (section ?? '').split('\n')) {
    const m = /^handoff:\s*`?([^`|\s]+)`?\s*\|\s*state:/i.exec(l.trim())
    if (m) return m[1]
  }
  return null
}
const kickoffMachine = (text) => machineOf(firstKickoff(text))
const aboveKickoff = (text) => { const lines = textOf(text).split('\n'); const at = lines.findIndex(isKickoffHeading); return lines.slice(0, at < 0 ? undefined : at).join('\n') }
const headerLines = (text) => { const lines = textOf(text).split('\n').map((l) => l.trim()); const end = lines.findIndex((l) => /^##\s/.test(l)); return lines.slice(0, end < 0 ? undefined : end) }
const keyLine = (key) => new RegExp(`^(?:-\\s+)?(?:\\*\\*)?${key}(?:\\*\\*)?:(?:\\*\\*)?\\s*(.*)$`, 'i')
const headerHas = (text, key) => headerLines(text).some((l) => keyLine(key).test(l))
const headerValue = (text, key) => {
  for (const l of headerLines(text)) {
    const tok = (keyLine(key).exec(l)?.[1] ?? '').split(/\s+/)[0].replace(/[`'"*]/g, '').replace(/[.,;]+$/, '')
    if (tok) return tok
  }
  return null
}
const recordWrappers = (text) => textOf(text).split('\n').map((l) => /^(?:-\s+)?(?:\*\*)?wrapper:\s*(?:\*\*)?\s*(\S+)/i.exec(l.trim())?.[1]).filter(Boolean)
const autoCycleLines = (text) => textOf(text).split('\n').map((l) => l.trim().replace(/^-\s+/, '')).filter((l) => /^auto-cycle:/i.test(l))
const stateValues = (text) => textOf(text).split('\n').map((l) => l.trim()).filter((l) => /^(?:-\s+)?(?:\*\*)?state:/i.test(l))
  .map((l) => l.replace(/^(?:-\s+)?(?:\*\*)?state:\s*/i, '').replace(/\*\*/g, '').trim())

// What each BROKEN and NOT_OPEN row carries, checked on the row itself as text, without followKickoff.
const MEM = `${P}/SESSION_MEMORY.md`, HO = `${P}/${HANDOFF}`, REC = `${P}/.doctrine/records/r.md`
const CARRIES = {
  'no memory file': (f) => !(MEM in f) && HO in f && REC in f,
  'a kickoff naming handoff: none': (f) => kickoffMachine(f[MEM]) === 'none',
  'a memory file with no kickoff': (f) => kickoffSections(f[MEM]).length === 0,
  'a named handoff that is missing': (f) => kickoffMachine(f[MEM]) === HANDOFF && !(HO in f),
  'a handoff with no record line': (f) => !headerHas(f[HO], 'record') && headerHas(f[HO], 'phase'),
  'a named record found nowhere': (f) => headerValue(f[HO], 'record') === '.doctrine/records/r.md' && !(path.posix.resolve(P, '.doctrine/records/r.md') in f) && !(path.posix.resolve(P, '..', '.doctrine/records/r.md') in f),
  'a record that exists and cannot be read': (f) => f[REC] instanceof Error && f[REC].code === 'EACCES',
  'a read error with no code': (f) => f[HO] instanceof Error && f[HO].code === undefined,
  'a kickoff handoff line with no state half': (f) => kickoffMachine(f[MEM]) === null && (firstKickoff(f[MEM]) ?? '').split('\n').some((l) => l.trim() === 'handoff: docs/handoffs/h.md') && HO in f,
  'a record line only under a ## section': (f) => !headerHas(f[HO], 'record') && /^## Notes\nrecord: \.doctrine\/records\/r\.md$/m.test(f[HO]) && REC in f,
}
const STATES = {
  'an Exited record': (t) => JSON.stringify(stateValues(t)) === JSON.stringify(['Exited.']),
  'a Shipped record': (t) => JSON.stringify(stateValues(t)) === JSON.stringify(['Shipped at an escalation']),
  'a record with no state line': (t) => stateValues(t).length === 0,
  'a record whose last state line is Exited after an Open one': (t) => JSON.stringify(stateValues(t)) === JSON.stringify(['Open', 'Exited']),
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

test('the module exports kickoffHandoff, handoffHeader and restoreState, which return docs/handoffs/h.md for a kickoff naming it, a header whose record is .doctrine/records/r.md, Open for Open and null for Exited', () => {
  assert.equal(kickoffHandoff(memory()), HANDOFF)
  assert.equal(handoffHeader(handoff()).record, '.doctrine/records/r.md')
  assert.equal(restoreState('Open'), 'Open')
  assert.equal(restoreState('Exited'), null)
})

// What each row of the other tables a title names carries, read as data without the function it feeds.
const inDir = (dir, ref) => path.posix.resolve(dir, ref), inParent = (dir, ref) => path.posix.resolve(dir, '..', ref)
const INPUTS = {
  SKIP_SOURCE: [SKIP_SOURCE, {
    'source startup': ([p]) => p.source === 'startup' && p.hook_event_name === 'SessionStart' && !!p.session_id,
    'source resume': ([p]) => p.source === 'resume' && p.hook_event_name === 'SessionStart' && !!p.session_id,
    'source compact': ([p]) => p.source === 'compact' && p.hook_event_name === 'SessionStart' && !!p.session_id,
    'no source': ([p]) => !('source' in p) && p.hook_event_name === 'SessionStart' && !!p.session_id,
  }],
  SKIP_OTHER: [SKIP_OTHER, {
    'no payload': ([p]) => p === null,
    'no event name': ([p]) => p !== null && !('hook_event_name' in p) && p.source === 'clear' && !!p.session_id,
    'a Stop event': ([p]) => p.hook_event_name === 'Stop' && p.source === 'clear' && !!p.session_id,
    'an unknown source': ([p]) => p.source === 'other' && p.hook_event_name === 'SessionStart' && !!p.session_id,
    'no session_id': ([p]) => !('session_id' in p) && p.source === 'clear' && p.hook_event_name === 'SessionStart',
    'an empty session_id': ([p]) => p.session_id === '' && p.source === 'clear' && p.hook_event_name === 'SessionStart',
  }],
  RESOLVE: [RESOLVE, {
    'an absolute path that exists is returned as written': ([ref, , there]) => ref.startsWith('/') && there.includes(ref),
    'an absolute path that does not exist is null, with no relative try': ([ref, dir, there]) => ref.startsWith('/') && !there.includes(ref) && there.includes(path.posix.join(dir, ref)),
    'a relative path under the project dir resolves there': ([ref, dir, there]) => !ref.startsWith('/') && there.length === 1 && there[0] === inDir(dir, ref) && !there.includes(inParent(dir, ref)),
    "a relative path only under the project dir's parent resolves there": ([ref, dir, there]) => !ref.startsWith('/') && there.length === 1 && there[0] === inParent(dir, ref) && !there.includes(inDir(dir, ref)),
    'a relative path under both resolves under the project dir, not its parent': ([ref, dir, there]) => !ref.startsWith('/') && there.includes(inDir(dir, ref)) && there.includes(inParent(dir, ref)) && inDir(dir, ref) !== inParent(dir, ref),
    'a relative path under neither is null': ([ref, , there]) => !!ref && !ref.startsWith('/') && there.length === 0,
    'an empty ref is null': ([ref]) => ref === '',
    'a null ref is null': ([ref]) => ref === null,
  }],
  VARIANTS: [VARIANTS, {
    'wrapper none': ([o]) => o.wrapper === 'none',
    'wrapper NONE': ([o]) => o.wrapper === 'NONE',
    'wrapper None': ([o]) => o.wrapper === 'None',
    'no wrapper': ([o]) => o.wrapper === null,
    'no phase': ([o]) => o.phase === null,
    'a Blocked state': ([o]) => o.state === 'Blocked' && /^Blocked\b/.test(stateValues(o.stateLine)[0] ?? ''),
    'another phase and wrapper': ([o]) => !!o.phase && o.phase !== FACTS.phase && !!o.wrapper && o.wrapper !== FACTS.wrapper,
    'another record and handoff': ([o]) => !!o.recordPath && o.recordPath !== FACTS.recordPath && !!o.handoffPath && o.handoffPath !== FACTS.handoffPath,
  }],
}

test('SKIP_SOURCE, SKIP_OTHER, RESOLVE and VARIANTS hold exactly their named rows, and each row input carries what its name says, read as data without the function it feeds', () => {
  assert.deepEqual(Object.keys(INPUTS), ['SKIP_SOURCE', 'SKIP_OTHER', 'RESOLVE', 'VARIANTS'])
  for (const [table, [rowsOf, carries]] of rows(INPUTS)) {
    assert.deepEqual(Object.keys(rowsOf), Object.keys(carries), table)
    for (const [name, row] of rows(rowsOf)) assert.ok(carries[name](row), `${table}: ${name}`)
  }
})
