// node:test suite, in process, over the names hooks/dctr-restore.mjs imports and calls: restoreSkip, followKickoff and
// restoreContext from dctr-kickoff.mjs, hostOf, codexUnderClaude and UNDER_CLAUDE_WHY from dctr-codexhost.mjs and
// sessionPane from dctr-naming.mjs; and over kickoffHandoff, handoffHeader, resolveRecordPath and RESTORE_MAX, the
// helpers followKickoff and restoreContext route through, which the hook does not import. A title starting with an old
// clause id ports that clause of the deleted hooks/dctr-restore.selftest.mjs, one of its pure clauses (1m, 1n, 1o, 1o2,
// 1p, 1q) or its fixture proofs that need no hook run (3d, 3e), each old clause's conjuncts asserted one by one in its
// order; a title with no clause id ports no clause. The chain the hook follows is run here over a
// fake filesystem holding the old selftest's fixture texts, with each call made as the hook makes it. No process is
// spawned and no file is read or written. Every module-scope table, emptied, trips a test. A title names the inputs its
// test runs and the outcome it asserts for each, nothing beyond those inputs.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { restoreSkip, followKickoff, restoreContext, kickoffHandoff, handoffHeader, resolveRecordPath, RESTORE_MAX } from './dctr-kickoff.mjs'
import { hostOf, codexUnderClaude, UNDER_CLAUDE_WHY } from './dctr-codexhost.mjs'
import * as naming from './dctr-naming.mjs'
import { parseRecord } from './dctr-record.mjs'
import * as F from './dctr-codex.fixtures.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the table is empty'); return r }

// ---------------------------------------------------------------- the old selftest's fixture texts, copied verbatim

const recordText = (state, wrapper = 'Wrapper: doctrine:doctrine-code. Opened 2026-09-20T09:00:00Z.') =>
  ['# e8-fixture record', wrapper, '', '- State: Open', '- round: 1 closed 2026-09-23T10:00:00Z at abc1234 blockers 0 alarm 0', `- State: ${state}`, ''].join('\n')
const memoryText = (handoff) => ['# Session memory', '', '## Next Session Kickoff', `handoff: ${handoff} | state: none`, 'Pick up the phase.', ''].join('\n')
const handoffText = (record) => ['supersedes: none', 'phase: `e8-fixture`, state: Open', `record: \`${record}\` last state line 6`,
  'wrapper: doctrine-code', 'invoke doctrine:doctrine first', '', '# Handoff', 'body', ''].join('\n')
const clear = (cwd, more = {}) => ({ hook_event_name: 'SessionStart', source: 'clear', session_id: 'sess-1', transcript_path: '/t.jsonl', cwd, ...more })

// The two terminal hosts the old selftest stood each run in. CORE is herdr-core as measured 2026-11-21 (hc 0.1.21,
// herdr 0.9.5): a core first started from a herdr TUI pane hands that pane's HERDR_* variables to every terminal it runs.
const TUI = { HERDR_ENV: '1', TERM_PROGRAM: 'herdr' }
const CORE = { HC_TERMINAL_ID: 't17', TERM_PROGRAM: 'ghostty', HERDR_ENV: '1', HERDR_PANE_ID: 'w2Z:p1', HERDR_TAB_ID: 'w2Z:t1', HERDR_WORKSPACE_ID: 'w2Z', HERDR_SOCKET_PATH: '/u/.config/herdr/herdr.sock' }

// ---------------------------------------------------------------- restoreSkip (old clause 1m)

test('1m: restoreSkip on a clear with session sess-1 is null; with an empty session_id, "no session_id in the payload"; on a SessionEnd, "not a SessionStart event (SessionEnd)"', () => {
  assert.equal(restoreSkip(clear('/p')), null)
  assert.notEqual(restoreSkip(clear('/p', { session_id: '' })), null)
  assert.notEqual(restoreSkip({ ...clear('/p'), hook_event_name: 'SessionEnd' }), null)
  assert.deepEqual([restoreSkip(clear('/p', { session_id: '' })), restoreSkip({ ...clear('/p'), hook_event_name: 'SessionEnd' })],
    ['no session_id in the payload', 'not a SessionStart event (SessionEnd)'])
})

// ---------------------------------------------------------------- kickoffHandoff (old clause 1n)

test('1n: kickoffHandoff gives docs/handoffs/a.md for a kickoff naming it, null for handoff: none, null for a handoff line above the kickoff, docs/b.md for a backticked path, and null for a handoff line with no | state: half', () => {
  assert.equal(kickoffHandoff(memoryText('docs/handoffs/a.md')), 'docs/handoffs/a.md')
  assert.equal(kickoffHandoff(memoryText('none')), null)
  assert.equal(kickoffHandoff('handoff: docs/x.md | state: open\n## Next Session Kickoff\nprose only'), null)
  assert.equal(kickoffHandoff('## Next Session Kickoff\nhandoff: `docs/b.md` | state: open'), 'docs/b.md')
  assert.equal(kickoffHandoff('## Next Session Kickoff\nhandoff: ../x.md\nmore'), null)
})

// ---------------------------------------------------------------- handoffHeader (old clauses 1o, 1o2, 3d)

test('1o: handoffHeader reads the fixture handoff to phase e8-fixture, record track/r.md and wrapper doctrine-code with no state key, ignoring a later record line under ## 1. State; a list-item header above the # title to phase p1, record a/b.md and no wrapper; and a header below the # title to phase p2, record r2.md, not late.md, and wrapper doctrine-code', () => {
  const hh = handoffHeader(handoffText('track/r.md') + '\n## 1. State\nrecord: `later.md`\n')
  assert.equal(hh.phase, 'e8-fixture')
  assert.equal(hh.record, 'track/r.md')
  assert.equal(hh.wrapper, 'doctrine-code')
  assert.equal('state' in hh, false)
  assert.deepEqual(hh, { phase: 'e8-fixture', record: 'track/r.md', wrapper: 'doctrine-code' })
  assert.equal(handoffHeader('- phase: p1\n- record: a/b.md, line 4\n# h').record, 'a/b.md')
  assert.deepEqual(handoffHeader('- phase: p1\n- record: a/b.md, line 4\n# h'), { phase: 'p1', record: 'a/b.md', wrapper: null })
  assert.equal(handoffHeader('# Handoff\nsupersedes: none\nphase: p2\nrecord: `r2.md`\nwrapper: doctrine-code\n\n## 1. State\nrecord: `late.md`').record, 'r2.md')
  assert.deepEqual(handoffHeader('# Handoff\nsupersedes: none\nphase: p2\nrecord: `r2.md`\nwrapper: doctrine-code\n\n## 1. State\nrecord: `late.md`'), { phase: 'p2', record: 'r2.md', wrapper: 'doctrine-code' })
})

// Each row: name, header text, the key read, the value handoffHeader must give, and the proof that the text carries what
// the name says, checked without the parser. Copied verbatim from the old selftest's HDRS.
const HDRS = [
  ['bold list-item key, backticked path, trailing comma', '- **record**: `a/r.md`, line 4', 'record', 'a/r.md', (h) => /^- \*\*record\*\*: `a\/r\.md`,/.test(h)],
  ['bold key with the colon inside, bare path', '**Record:** a/r.md', 'record', 'a/r.md', (h) => /^\*\*Record:\*\* a\/r\.md$/.test(h)],
  ['path joined to its line number', 'record: a/r.md:19, which reads', 'record', 'a/r.md', (h) => /r\.md:19,/.test(h)],
  ['backticked path joined to its line number', 'record: `a/r.md:19`', 'record', 'a/r.md', (h) => /`a\/r\.md:19`/.test(h)],
  ['wrapper followed by a comma', 'wrapper: doctrine-code, the E8 wrapper', 'wrapper', 'doctrine-code', (h) => /^wrapper: doctrine-code, \S/.test(h)],
  ['bold wrapper key', '**wrapper:** doctrine-code', 'wrapper', 'doctrine-code', (h) => /^\*\*wrapper:\*\* doctrine-code$/.test(h)],
  ['bold phase key', '**phase:** p3, state Open', 'phase', 'p3', (h) => /^\*\*phase:\*\* p3, /.test(h)],
  ['second record line for a key already read', 'record: `first.md`\nrecord: `second.md`', 'record', 'first.md', (h) => h === 'record: `first.md`\nrecord: `second.md`'],
  ['second phase line for a key already read', 'phase: p1, x\nphase: p2', 'phase', 'p1', (h) => h === 'phase: p1, x\nphase: p2'],
  ['phase with no comma', 'phase: e8-restore Open', 'phase', 'e8-restore', (h) => !h.includes(',') && h.split(' ').length === 3],
  ['backticked phase then a parenthesis', 'phase: `e8-restore` (Open)', 'phase', 'e8-restore', (h) => /`e8-restore` \(/.test(h)],
  ['bare path before backticked text', 'record: a/r.md, last state line at `:19`, which reads: "x"', 'record', 'a/r.md', (h) => /^record: a\/r\.md, .*`:19`/.test(h)],
  ['bare path before a backticked state line', 'record: a/r.md line 12: `- State: Open`', 'record', 'a/r.md', (h) => /a\/r\.md line 12: `- State: Open`/.test(h)],
  ['quoted path', 'record: "a/r.md"', 'record', 'a/r.md', (h) => /^record: "a\/r\.md"$/.test(h)],
  ['phase with the state joined by a space', 'phase: e8-fixture state: Open', 'phase', 'e8-fixture', (h) => /^phase: e8-fixture state:/.test(h)],
  ['bare path before backticked state and a line number', 'record: .doctrine/records/r.md last state `State: Open` line 2', 'record', '.doctrine/records/r.md', (h) => /r\.md last state `State: Open` line 2$/.test(h)],
  ['a record line only inside a ## section', '# Handoff\n## Notes\nrecord: unrelated.md', 'record', null, (h) => h === '# Handoff\n## Notes\nrecord: unrelated.md'],
]

test('1o2: handoffHeader reads each of the 17 HDRS shapes to the value its row names for its key and null for the other two keys, null for the record line only inside a ## section', () => {
  assert.equal(HDRS.length, 17)
  for (const [name, h, key, want] of rows(HDRS)) {
    assert.equal(handoffHeader(h)[key], want, name)
    assert.deepEqual(handoffHeader(h), { phase: null, record: null, wrapper: null, [key]: want }, name)
  }
})

test('3d: each of the 17 HDRS header texts carries the property its row name says, read as text without handoffHeader', () => {
  assert.equal(HDRS.length, 17)
  for (const [name, h, , , carries] of rows(HDRS)) assert.equal(carries(h), true, name)
})

// ---------------------------------------------------------------- resolveRecordPath (old clause 1p)

const has = (set) => (p) => set.includes(p)

test('1p: resolveRecordPath gives /abs/r.md as written, /w/proj/r.md before /w/r.md, /w/t/r.md from the parent when the project dir lacks it, and null when nothing exists', () => {
  assert.equal(resolveRecordPath('/abs/r.md', '/w/proj', has(['/abs/r.md'])), '/abs/r.md')
  assert.equal(resolveRecordPath('r.md', '/w/proj', has(['/w/proj/r.md', '/w/r.md'])), '/w/proj/r.md')
  assert.equal(resolveRecordPath('t/r.md', '/w/proj', has(['/w/t/r.md'])), '/w/t/r.md')
  assert.equal(resolveRecordPath('t/r.md', '/w/proj', has([])), null)
})

// ---------------------------------------------------------------- restoreContext (old clause 1q)

test('1q: restoreContext for phase p, Open, record /r.md, wrapper none and handoff /h.md holds no order word and says wrapper: none, and is exactly its five sentences', () => {
  const rc = restoreContext({ phase: 'p', state: 'Open', stateLine: 'Open', recordPath: '/r.md', wrapper: 'none', handoffPath: '/h.md' })
  assert.equal(/\b(you must|must|invoke|run|read the|do not|always|never)\b/i.test(rc), false, rc)
  assert.equal(rc.includes('wrapper: none'), true, rc)
  assert.equal(rc, 'doctrine restore: this session was cleared while doctrine phase p was Open. The phase record is /r.md; its last state line reads: "Open". The phase runs under no wrapper (wrapper: none). The current handoff is /h.md. The record is the authority for phase state; doctrine-resume reads it and routes on it.')
})

// ---------------------------------------------------------------- the chain the hook follows, over a fake filesystem

// A fake filesystem: read throws ENOENT for a path it does not hold, exists answers from the same map.
const fakeFs = (files) => ({
  read: (f) => { if (!(f in files)) throw Object.assign(new Error(`ENOENT: ${f}`), { code: 'ENOENT' }); return files[f] },
  exists: (f) => f in files,
})
// The old selftest's fixture layout under /w: proj holds the memory file and the handoff; the record sits in proj or, as
// a sibling tracking repo's, in /w/track.
const chainFs = ({ state = 'Open', where = 'in-repo', memory = true, handoff = 'docs/handoffs/h.md', writeHandoff = true, writeRecord = true } = {}) => {
  const ref = where === 'sibling' ? 'track/.doctrine/records/r.md' : '.doctrine/records/r.md'
  const recordAbs = where === 'sibling' ? `/w/${ref}` : `/w/proj/${ref}`
  const files = {}
  if (memory) files['/w/proj/SESSION_MEMORY.md'] = memoryText(handoff)
  if (writeHandoff && handoff !== 'none') files[`/w/proj/${handoff}`] = handoffText(ref)
  if (writeRecord) files[recordAbs] = recordText(state)
  return { files, ref, recordAbs }
}
// followKickoff called as the hook calls it, and restoreContext on its return as the hook builds the facts.
const hookFacts = (files) => {
  const chain = followKickoff({ projectDir: '/w/proj', ...fakeFs(files) })
  if (chain.why) return chain
  const { header, handoffPath, recordPath, record, state } = chain
  return { additionalContext: restoreContext({ phase: header.phase, state, stateLine: record.state.raw, recordPath, wrapper: record.wrapper || header.wrapper, handoffPath }) }
}
const factsText = (state, recordAbs, stateLine) =>
  `doctrine restore: this session was cleared while doctrine phase e8-fixture was ${state}. The phase record is ${recordAbs}; its last state line reads: "${stateLine}". The phase runs under wrapper doctrine:doctrine-code. The current handoff is /w/proj/docs/handoffs/h.md. The record is the authority for phase state; doctrine-resume reads it and routes on it.`

// Each chain that reaches an Open or Blocked record, with the state word and the state line the facts must quote.
const REACHES = {
  'Open in-repo': [{}, 'Open', '- State: Open'],
  'Open in a sibling repo': [{ where: 'sibling' }, 'Open', '- State: Open'],
  'Blocked in-repo': [{ state: 'Blocked. Q1 open' }, 'Blocked', '- State: Blocked. Q1 open'],
  'Blocked in a sibling repo': [{ state: 'Blocked. Q1 open', where: 'sibling' }, 'Blocked', '- State: Blocked. Q1 open'],
}

test('the chain as the hook follows it, for an Open and a Blocked record in-repo and in a sibling repo: the five facts naming e8-fixture, the record path, the quoted last state line, wrapper doctrine:doctrine-code and the handoff, under RESTORE_MAX', () => {
  for (const [name, [opts, state, stateLine]] of rows(REACHES)) {
    const { files, recordAbs } = chainFs(opts)
    const got = hookFacts(files)
    assert.deepEqual(got, { additionalContext: factsText(state, recordAbs, stateLine) }, name)
    assert.ok(got.additionalContext.length < RESTORE_MAX, name)
  }
})

test('followKickoff over the Blocked sibling fixture returns exactly the handoff path, the whole header, the sibling record path, the record parsed whole (its entries, its last state entry and its wrapper) and Blocked', () => {
  const { files } = chainFs({ state: 'Blocked. Q1 open', where: 'sibling' })
  const c = followKickoff({ projectDir: '/w/proj', ...fakeFs(files) })
  assert.deepEqual(c, {
    handoffPath: '/w/proj/docs/handoffs/h.md',
    header: { phase: 'e8-fixture', record: 'track/.doctrine/records/r.md', wrapper: 'doctrine-code' },
    recordPath: '/w/track/.doctrine/records/r.md',
    record: parseRecord(recordText('Blocked. Q1 open')),
    state: 'Blocked',
  })
  assert.deepEqual(c.record.state, { kind: 'state', line: 6, raw: '- State: Blocked. Q1 open', value: 'Blocked. Q1 open' })
  assert.equal(c.record.wrapper, 'doctrine-code')
  assert.equal(c.record.entries.length, 3)
})

// Each chain the hook stands down on, with the reason followKickoff gives.
const STOPS = {
  'an Exited record': [{ state: 'Exited.' }, { why: 'the record /w/proj/.doctrine/records/r.md last state line reads "Exited.", not Open or Blocked', recordPath: '/w/proj/.doctrine/records/r.md' }],
  'no memory file': [{ memory: false }, { why: 'could not read the memory file /w/proj/SESSION_MEMORY.md (ENOENT)' }],
  'handoff: none': [{ handoff: 'none' }, { why: 'the kickoff names no handoff' }],
  'a named handoff that is missing': [{ writeHandoff: false }, { why: 'could not read the handoff /w/proj/docs/handoffs/h.md (ENOENT)' }],
  'a named record that is missing': [{ writeRecord: false }, { why: 'the record .doctrine/records/r.md named by /w/proj/docs/handoffs/h.md was not found' }],
}

test('the chain as the hook follows it stops with followKickoff\'s return whole, its reason and, for the Exited record alone, the record path, for an Exited record, no memory file, handoff: none, a missing handoff and a missing record', () => {
  for (const [name, [opts, want]] of rows(STOPS)) assert.deepEqual(hookFacts(chainFs(opts).files), want, name)
})

test('restoreContext on the facts of an Open record whose state line is Open followed by 5,000 x\'s is the five facts with the quoted line cut from its end to an ellipsis, RESTORE_MAX - 1 characters in all, keeping e8-fixture, the record path and doctrine:doctrine-code', () => {
  const { files, recordAbs } = chainFs()
  files[recordAbs] = recordText(`Open ${'x'.repeat(5000)}`)
  const t = hookFacts(files).additionalContext
  assert.ok(t.length > 0 && t.length < RESTORE_MAX, String(t.length))
  for (const part of ['e8-fixture', recordAbs, 'doctrine:doctrine-code', '…']) assert.ok(t.includes(part), part)
  const kept = RESTORE_MAX - 1 - factsText('Open', recordAbs, '').length - '- State: Open '.length - 1
  assert.equal(t, factsText('Open', recordAbs, `- State: Open ${'x'.repeat(kept)}…`))
})

// ---------------------------------------------------------------- the host and pane reads

test('hostOf: codex for the captured Codex SessionStart clear (a rollout- transcript), claude for /t.jsonl, for no transcript_path and for no payload', () => {
  assert.equal(hostOf(F.SS_CLEAR), 'codex')
  assert.equal(hostOf(clear('/p')), 'claude')
  assert.equal(hostOf({}), 'claude')
  assert.equal(hostOf(undefined), 'claude')
})

test('codexUnderClaude: true for host codex with CLAUDE_CODE_SESSION_ID set; false for codex without it or with it empty, and for host claude with it set; UNDER_CLAUDE_WHY is its one reason text', () => {
  assert.equal(codexUnderClaude({ CLAUDE_CODE_SESSION_ID: 'c1' }, 'codex'), true)
  assert.equal(codexUnderClaude({}, 'codex'), false)
  assert.equal(codexUnderClaude({ CLAUDE_CODE_SESSION_ID: '' }, 'codex'), false)
  assert.equal(codexUnderClaude({ CLAUDE_CODE_SESSION_ID: 'c1' }, 'claude'), false)
  assert.equal(UNDER_CLAUDE_WHY, 'a Codex process under a Claude Code session (CLAUDE_CODE_SESSION_ID set), whose own hooks own its pane and record')
})

test('sessionPane, which keys the restore file: w7:p3 for the herdr TUI with pane id w7:p3, t17 for the herdr-core fixture (HC_TERMINAL_ID t17) and never its leaked pane id w2Z:p1, and null with no herdr variables (E20-R48)', () => {
  const sessionPane = (env) => naming.sessionPane?.(env)
  assert.equal(sessionPane({ ...TUI, HERDR_PANE_ID: 'w7:p3' }), 'w7:p3')
  assert.equal(sessionPane(CORE), 't17')
  assert.equal(sessionPane({}), null)
})

test('3e: the herdr-core fixture carries HC_TERMINAL_ID, a TERM_PROGRAM other than herdr, HERDR_ENV 1 and the leaked pane id w2Z:p1, and the TUI fixture TERM_PROGRAM herdr, read as data without sessionPane', () => {
  assert.equal(Boolean(CORE.HC_TERMINAL_ID), true)
  assert.notEqual(CORE.TERM_PROGRAM, 'herdr')
  assert.equal(CORE.HERDR_ENV, '1')
  assert.equal(CORE.HERDR_PANE_ID, 'w2Z:p1')
  assert.equal(TUI.TERM_PROGRAM, 'herdr')
})

test('the fake-filesystem fixtures carry what their rows say, read as text without followKickoff: the sibling record is under /w/track and not /w/proj, the Exited record ends Exited after an earlier Open, the no-memory row has no memory file, the handoff: none row\'s kickoff says handoff: none, the missing-handoff row has no handoff, and the missing-record row has its handoff and no record', () => {
  const sib = chainFs({ where: 'sibling' })
  assert.deepEqual(Object.keys(sib.files).filter((f) => f.endsWith('/r.md')), ['/w/track/.doctrine/records/r.md'])
  const ex = chainFs({ state: 'Exited.' }).files['/w/proj/.doctrine/records/r.md']
  assert.ok(ex.includes('- State: Open\n') && ex.trimEnd().endsWith('- State: Exited.'))
  assert.equal('/w/proj/SESSION_MEMORY.md' in chainFs({ memory: false }).files, false)
  assert.ok(chainFs({ handoff: 'none' }).files['/w/proj/SESSION_MEMORY.md'].includes('handoff: none |'))
  assert.equal('/w/proj/docs/handoffs/h.md' in chainFs({ writeHandoff: false }).files, false)
  const noRec = chainFs({ writeRecord: false }).files
  assert.ok('/w/proj/docs/handoffs/h.md' in noRec && !('/w/proj/.doctrine/records/r.md' in noRec))
  assert.equal(F.SS_CLEAR.source, 'clear')
  assert.match(F.SS_CLEAR.transcript_path, /\/rollout-[^/]+\.jsonl$/)
})
