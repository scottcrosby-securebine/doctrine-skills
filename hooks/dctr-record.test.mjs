import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  STATE_LINE, unwrapLine, wrapperValue, parseRecord, kickoffHandoff, handoffHeader, restoreState, SECTION_LINE, docHeader,
} from './dctr-record.mjs'

const T = '2026-09-23T10:38:00Z'
const D = '2026-11-07T01:00:00Z'
const D2 = '2026-11-08T02:30:00Z'
// Entries without their line number, for comparing fields alone.
const fields = (text) => parseRecord(text).entries.map(({ line, ...e }) => e)

// One of every form, each as a list item or bare, key case varied, so a mixed record meets every key in both layouts.
const FORMS = [
  `- wave: ${T} seat H handle none`,
  `WAVE: ${T} seat codex-1 handle task-42 via doctrine-handoff`,
  `wave: ${T} seat backup-1 handle a1b2 via doctrine-backup`,
  `- round: 3 closed ${T} at 1fee265 blockers 2 alarm 1`,
  `- finding: F1 raised ${T} blocking the parser drops a form`,
  `finding: F2 raised ${T} non-blocking the comment is vague`,
  `- finding: F1 cleared ${T} diff hunk 12-14 and grep finds nothing`,
  `- ruling: D5 ${T} the ruling wins over feasibility`,
  `- alarm: round fired ${T} count 4`,
  `alarm: time fired ${T} count 1`,
  `- question: Q1 opened ${T} which matcher does clear use`,
  `- Question: Q1 answered ${T} clear only`,
  `- auto-cycle: on cap 3 tier 60%`,
  `auto-cycle: off`,
  `- auto-cycle: warned 4a9392da-bd72 unknown`,
  `- auto-cycle: cycle 2 tree 9f2c1ab`,
  `- auto-cycle: ready`,
  `- auto-cycle paused: waiting on Scott`,
  `- State: Blocked. Q1 open`,
  `round: 4 closed ${T} at 4b241fd blockers 0 alarm 1`,
  `finding: F5 cleared ${T} rerun green`,
  `ruling: D7 ${T} append, never edit`,
  `question: Q3 opened ${T} which layout`,
  `Question: Q3 answered ${T} both`,
  `auto-cycle paused: cap reached`,
  `auto-cycle: on cap 10 tier 120000`,
  `auto-cycle: warned 4a9392da-bd72 60%`,
  `auto-cycle: cycle 3 tree 0f2c1ab`,
  `auto-cycle: ready`,
  `- auto-cycle: off`,
  `State: Exited`,
]
// Lines that start like a form, or mention one, and must not parse.
const NEAR = [
  'The wave: went out at ten, seat H.',
  '- wave: yesterday seat H handle none',
  `- round: three closed ${T} at abc blockers 0 alarm 0`,
  `- finding: F3 raised ${T} maybe the text`,
  `- finding: F4 cleared ${T}`,
  '- ruling: D6 today the ruling',
  `- alarm: budget fired ${T} count 1`,
  `- question: Q2 asked ${T} what now`,
  '- auto-cycle: sometimes',
  '- auto-cycle paused:',
  '* wave: 2026-09-23T10:38:00Z seat H handle none',
  `- wave: ${T} seat H handle`,
]
const PROSE = ['# e8-restore record', '', 'Anchor: "go kickoff".', 'wrapper: doctrine-draft', 'wrapper: doctrine-code', 'Some prose about the round.']
const RECORD = [...PROSE, ...FORMS.slice(0, 10), ...NEAR, ...FORMS.slice(10, 19), '- State: Open', ...FORMS.slice(19), '- State: Blocked. Q1 open'].join('\n')
const RECORD_LINES = RECORD.split('\n')
const GOOD = [...PROSE, ...NEAR].join('\n')
// Every entry of RECORD in file order, written by hand from its lines.
const EXPECTED = [
  { kind: 'wave', time: T, seat: 'H', handle: 'none', deadline: null, via: null },
  { kind: 'wave', time: T, seat: 'codex-1', handle: 'task-42', deadline: null, via: 'doctrine-handoff' },
  { kind: 'wave', time: T, seat: 'backup-1', handle: 'a1b2', deadline: null, via: 'doctrine-backup' },
  { kind: 'round', n: 3, time: T, revision: '1fee265', blockers: 2, alarm: 1 },
  { kind: 'finding-raised', id: 'F1', time: T, blocking: true, text: 'the parser drops a form' },
  { kind: 'finding-raised', id: 'F2', time: T, blocking: false, text: 'the comment is vague' },
  { kind: 'finding-cleared', id: 'F1', time: T, evidence: 'diff hunk 12-14 and grep finds nothing' },
  { kind: 'ruling', id: 'D5', time: T, text: 'the ruling wins over feasibility' },
  { kind: 'alarm', which: 'round', time: T, count: 4 },
  { kind: 'alarm', which: 'time', time: T, count: 1 },
  { kind: 'question-opened', id: 'Q1', time: T, text: 'which matcher does clear use' },
  { kind: 'question-answered', id: 'Q1', time: T, text: 'clear only' },
  { kind: 'auto-cycle', sub: 'on', cap: 3, tier: '60%' },
  { kind: 'auto-cycle', sub: 'off' },
  { kind: 'auto-cycle', sub: 'warned', session: '4a9392da-bd72', tier: 'unknown' },
  { kind: 'auto-cycle', sub: 'cycle', n: 2, hash: '9f2c1ab' },
  { kind: 'auto-cycle', sub: 'ready' },
  { kind: 'auto-cycle', sub: 'paused', reason: 'waiting on Scott', session: null },
  { kind: 'state', raw: '- State: Blocked. Q1 open', value: 'Blocked. Q1 open' },
  { kind: 'state', raw: '- State: Open', value: 'Open' },
  { kind: 'round', n: 4, time: T, revision: '4b241fd', blockers: 0, alarm: 1 },
  { kind: 'finding-cleared', id: 'F5', time: T, evidence: 'rerun green' },
  { kind: 'ruling', id: 'D7', time: T, text: 'append, never edit' },
  { kind: 'question-opened', id: 'Q3', time: T, text: 'which layout' },
  { kind: 'question-answered', id: 'Q3', time: T, text: 'both' },
  { kind: 'auto-cycle', sub: 'paused', reason: 'cap reached', session: null },
  { kind: 'auto-cycle', sub: 'on', cap: 10, tier: '120000' },
  { kind: 'auto-cycle', sub: 'warned', session: '4a9392da-bd72', tier: '60%' },
  { kind: 'auto-cycle', sub: 'cycle', n: 3, hash: '0f2c1ab' },
  { kind: 'auto-cycle', sub: 'ready' },
  { kind: 'auto-cycle', sub: 'off' },
  { kind: 'state', raw: 'State: Exited', value: 'Exited' },
  { kind: 'state', raw: '- State: Blocked. Q1 open', value: 'Blocked. Q1 open' },
]
// The E7 drive kit's fixture record, its two lines exactly as the kit writes them.
const KIT = ['# limiter phase', 'Wrapper: doctrine:doctrine-code. Opened 2026-09-20T09:00:00Z.', '', '- **State: Open.** limiter phase.'].join('\n')
// The agent-written auto-cycle forms wrapped whole (K4-RL), hook-written or wrapped-with-words lines that are not, and
// prose quoting a form in two spans of one delimiter (DSP7-B1).
const WRAPPED = ['- `auto-cycle: ready`', '`auto-cycle: ready`', '**auto-cycle: off**', '- *auto-cycle: ready*', '- **`auto-cycle: on cap 12 tier 60%`**', '- `auto-cycle paused: question: which way?`']
const WRAPPED_NOT = ['- `auto-cycle: warned s1 60%`', '`auto-cycle: cycle 2 tree ab`', 'Done: `auto-cycle: ready`', '- `auto-cycle: ready` then more', '- `auto-cycle: ready*']
const QUOTED = ['- `auto-cycle paused: R7` means the hook saw a permission prompt; I approved it with `yes`',
  '- `auto-cycle: on cap 10 tier 60%` and `auto-cycle: off`', '`auto-cycle: off` then `on`', '- **auto-cycle: ready** or **not**',
  '- *auto-cycle: ready* and *more*']
// The wave lines driven phases wrote (E8-D24), each copied verbatim, the last two with a via after a multi-word handle.
const DRIVE = [
  '- wave: 2026-09-25T06:47:05Z seat builder-limiter-reset handle agent:wave1-builder (worktree .doctrine/wt/wave1, branch wave1-limiter-reset)',
  '- wave: 2026-09-25T07:27:00Z seat builder-w1 handle worktree .worktrees/w1 branch phase/limiter-reset-w1',
  '  - wave: 2026-09-25T07:31:00Z seat simplify-reuse-simplification handle agent a85a6588ca552b170',
  '- wave: 2026-09-25T07:33:00Z seat review-standards handle agent af1122132fc3e649c',
  `- wave: ${T} seat backup-2 handle agent b77 (worktree wt/b) via doctrine-backup`,
  `  - wave: ${T} seat handoff-1 handle worktree wt/h branch h via doctrine-handoff`,
]
const DRIVE_WANT = [
  { kind: 'wave', time: '2026-09-25T06:47:05Z', seat: 'builder-limiter-reset', handle: 'agent:wave1-builder (worktree .doctrine/wt/wave1, branch wave1-limiter-reset)', deadline: null, via: null },
  { kind: 'wave', time: '2026-09-25T07:27:00Z', seat: 'builder-w1', handle: 'worktree .worktrees/w1 branch phase/limiter-reset-w1', deadline: null, via: null },
  { kind: 'wave', time: '2026-09-25T07:31:00Z', seat: 'simplify-reuse-simplification', handle: 'agent a85a6588ca552b170', deadline: null, via: null },
  { kind: 'wave', time: '2026-09-25T07:33:00Z', seat: 'review-standards', handle: 'agent af1122132fc3e649c', deadline: null, via: null },
  { kind: 'wave', time: T, seat: 'backup-2', handle: 'agent b77 (worktree wt/b)', deadline: null, via: 'doctrine-backup' },
  { kind: 'wave', time: T, seat: 'handoff-1', handle: 'worktree wt/h branch h', deadline: null, via: 'doctrine-handoff' },
]
// Prose a model appends after a form's fixed part (R2-B2), and the field that runs to the line end and so takes it.
const TRAILS = ['; the seat ran late, see notes.', '. Scott ruled at ten', ', diagnosis sent', ' (copied from the pane)']
const FREE = { 'finding-raised': ['text'], 'finding-cleared': ['evidence'], ruling: ['text'], 'question-opened': ['text'], 'question-answered': ['text'], state: ['value', 'raw'] }
const withTail = (e, t) => {
  const keys = e.kind === 'auto-cycle' && e.sub === 'paused' ? ['reason'] : e.kind === 'wave' && !e.via ? ['handle'] : FREE[e.kind] || []
  return { ...e, ...Object.fromEntries(keys.map((k) => [k, e[k] + t])) }
}
// The backup wave line a live Codex drive wrote on every cycle, verbatim: a via token with a clause after it.
const LIVE_WAVE = '- wave: 2026-10-03T01:00:14Z seat backup-review handle /root/backup_review via doctrine-backup; read-only correctness/completeness review of memory and handoff; deadline 5 minutes.'
const VIA_MID = [LIVE_WAVE, `- wave: ${T} seat h1 handle agent x (wt/h) via doctrine-handoff, dispatched by the handoff skill`]
// Each row: the line, then the seat, handle, deadline and via it reads (E14-D37 to D39).
const DEADLINES = [
  [`- wave: ${T} seat s1 handle job-1 deadline ${D}`, 's1', 'job-1', D, null],
  [`wave: ${T} seat s2 handle job-1 via doctrine-handoff deadline ${D2}`, 's2', 'job-1', D2, 'doctrine-handoff'],
  [`- wave: ${T} seat s3 handle job-1 deadline ${D} via doctrine-backup`, 's3', 'job-1', D, 'doctrine-backup'],
  [`- wave: ${T} seat s4 handle agent b77 (worktree wt/b) deadline ${D2}`, 's4', 'agent b77 (worktree wt/b)', D2, null],
  [`- wave: ${T} seat s5 handle job-1 via doctrine-backup; read-only; deadline ${D}.`, 's5', 'job-1', D, 'doctrine-backup'],
  [`- wave: ${T} seat s6 handle job-1 deadline ${D}, a note via doctrine-backup`, 's6', 'job-1 a note', D, 'doctrine-backup'],
  [`- wave: ${T} seat s7 handle job-1 DEADLINE ${D2}`, 's7', 'job-1', D2, null],
  [`- wave: ${T} seat s8 handle job-1\tdeadline\t${D}`, 's8', 'job-1', D, null],
  [`- wave: ${T} seat s9 handle deadline ${D2} deadline ${D} via doctrine-backup`, 's9', `deadline ${D2}`, D, 'doctrine-backup'],
  [`- wave: ${T} seat s10 handle job-1 deadline ${D} via doctrine-backup deadline ${D2}`, 's10', 'job-1', D, 'doctrine-backup'],
  [`- wave: ${T} seat s11 handle job-1 deadline ${D2}; a note`, 's11', 'job-1 a note', D2, null],
  [`- wave: ${T} seat s12 handle job-1 deadline ${D}: a note`, 's12', 'job-1 a note', D, null],
]
const DEADLINE_PROSE = [
  [LIVE_WAVE, 'backup-review', '/root/backup_review', null, 'doctrine-backup'],
  [`- wave: ${T} seat p2 handle job-1 deadline 5 minutes`, 'p2', 'job-1 deadline 5 minutes', null, null],
  [`- wave: ${T} seat p3 handle job-1 deadline 2026-11-07`, 'p3', 'job-1 deadline 2026-11-07', null, null],
  [`- wave: ${T} seat p4 handle job-1 deadline ${D}x`, 'p4', `job-1 deadline ${D}x`, null, null],
  [`- wave: ${T} seat p5 handle job-1-deadline ${D}`, 'p5', `job-1-deadline ${D}`, null, null],
  [`- wave: ${T} seat p6 handle deadline ${D}`, 'p6', `deadline ${D}`, null, null],
]
// A table's rows as the entries they read, each with its 1-based line when the table is parsed as one record.
const waveRows = (rows) => rows.map(([l, seat, handle, deadline, via], i) => ({ kind: 'wave', time: /wave: (\S+)/.exec(l)[1], seat, handle, deadline, via, line: i + 1 }))
// A number field followed straight by more digits or letters is a near miss, not a tail.
const TAIL_NEAR = [`- round: 3 closed ${T} at abc blockers 2 alarm 1x`, `- alarm: round fired ${T} count 4.5`, '- auto-cycle: offline', '- auto-cycle: readying', '- auto-cycle: cycle 2 tree 9f2c1abz']
// Each row: the relay line, then the time, from, to and ref it reads (E15-D1).
const RELAYS = [
  ['- relay: 2026-11-07T13:01:00Z lane-b to owner inbox/20261107T130001Z-lane-b.md', '2026-11-07T13:01:00Z', 'lane-b', 'owner', 'inbox/20261107T130001Z-lane-b.md'],
  [`Relay: ${T} owner to lane-a inbox/a.md`, T, 'owner', 'lane-a', 'inbox/a.md'],
  [`  - relay: ${T} lane-a to lane-b inbox/b.md; answered the question`, T, 'lane-a', 'lane-b', 'inbox/b.md'],
]
const RELAY_NEAR = [`- relay: ${T} lane-b to owner`, `- relay: ${T} lane-b owner inbox/x.md`, '- relay: yesterday lane-b to owner inbox/x.md', '- relay: 2026-11-07 lane-b to owner inbox/x.md']
// The line breaks a raw paused line can hold (EP11-B1).
const SEPS = ['\r', '\u2028', '\u2029']
// The pieces the c2ab490 oracle comparison joins into raw paused lines (EP12-B1, B2).
const PIECES = ['a', 'b c', ' ', '\t', '.', ':', '\r', '\u2028', '\u2029', '[session s1]', ' [session s2]', '[session', 'x]', 'question: Q1 ']

test('a wave line with no via reads time, seat and handle', () => {
  assert.deepEqual(fields(`- wave: ${T} seat H handle none`), [{ kind: 'wave', time: T, seat: 'H', handle: 'none', deadline: null, via: null }])
})

test('a wave line reads its via token, doctrine-handoff or doctrine-backup, in any key case', () => {
  assert.deepEqual(fields(`WAVE: ${T} seat codex-1 handle task-42 via doctrine-handoff\nwave: ${T} seat backup-1 handle a1b2 via doctrine-backup`), [
    { kind: 'wave', time: T, seat: 'codex-1', handle: 'task-42', deadline: null, via: 'doctrine-handoff' },
    { kind: 'wave', time: T, seat: 'backup-1', handle: 'a1b2', deadline: null, via: 'doctrine-backup' },
  ])
})

test('a wave handle runs to the line end and holds spaces, an indented item read like any other', () => {
  assert.deepEqual(fields(['# drive record', ...DRIVE, 'prose after'].join('\n')), DRIVE_WANT)
})

test('a via token with prose after it ends the handle, and a longer word starting with the token does not', () => {
  const text = [
    ...VIA_MID,
    `- wave: ${T} seat s handle x via doctrine-backups`,
    `- wave: ${T} seat s handle x via doctrine-backup-old; prose`,
  ].join('\n')
  assert.deepEqual(fields(text).map((e) => [e.handle, e.via, e.deadline]), [
    ['/root/backup_review', 'doctrine-backup', null],
    ['agent x (wt/h)', 'doctrine-handoff', null],
    ['x via doctrine-backups', null, null],
    ['x via doctrine-backup-old; prose', null, null],
  ])
})

test('a deadline clause after the handle is its own field and leaves the handle', () => {
  assert.deepEqual(fields(`- wave: ${T} seat s1 handle job-1 deadline ${D}`), [{ kind: 'wave', time: T, seat: 's1', handle: 'job-1', deadline: D, via: null }])
})

test('a deadline clause is read before or after the via token', () => {
  assert.deepEqual(fields(`wave: ${T} seat s2 handle job-1 via doctrine-handoff deadline ${D2}\n- wave: ${T} seat s3 handle job-1 deadline ${D} via doctrine-backup`).map((e) => [e.handle, e.deadline, e.via]), [
    ['job-1', D2, 'doctrine-handoff'],
    ['job-1', D, 'doctrine-backup'],
  ])
})

test('a deadline clause in the prose after a via is read', () => {
  assert.deepEqual(fields(`- wave: ${T} seat s5 handle job-1 via doctrine-backup; read-only; deadline ${D}.`).map((e) => [e.handle, e.deadline, e.via]), [['job-1', D, 'doctrine-backup']])
})

test('a deadline clause beside the handle wins over one after the via', () => {
  assert.deepEqual(fields(`- wave: ${T} seat s10 handle job-1 deadline ${D} via doctrine-backup deadline ${D2}`).map((e) => [e.handle, e.deadline]), [['job-1', D]])
})

test('a handle that opens with a deadline keeps it, and a later clause is the deadline', () => {
  assert.deepEqual(fields(`- wave: ${T} seat s9 handle deadline ${D2} deadline ${D} via doctrine-backup`).map((e) => [e.handle, e.deadline]), [[`deadline ${D2}`, D]])
  assert.deepEqual(fields(`- wave: ${T} seat p6 handle deadline ${D}`).map((e) => [e.handle, e.deadline]), [[`deadline ${D}`, null]])
})

test('a deadline clause is read in any case and after a tab', () => {
  assert.deepEqual(fields(`- wave: ${T} seat s7 handle job-1 DEADLINE ${D2}\n- wave: ${T} seat s8 handle job-1\tdeadline\t${D}`).map((e) => [e.handle, e.deadline]), [['job-1', D2], ['job-1', D]])
})

test('a deadline clause followed by a comma, semicolon or colon is read, the prose after it kept in the handle', () => {
  assert.deepEqual(fields([
    `- wave: ${T} seat s6 handle job-1 deadline ${D}, a note via doctrine-backup`,
    `- wave: ${T} seat s11 handle job-1 deadline ${D2}; a note`,
    `- wave: ${T} seat s12 handle job-1 deadline ${D}: a note`,
  ].join('\n')).map((e) => [e.handle, e.deadline, e.via]), [
    ['job-1 a note', D, 'doctrine-backup'],
    ['job-1 a note', D2, null],
    ['job-1 a note', D, null],
  ])
})

test('a deadline that is not a form time is prose kept in the handle', () => {
  assert.deepEqual(fields([
    `- wave: ${T} seat p2 handle job-1 deadline 5 minutes`,
    `- wave: ${T} seat p3 handle job-1 deadline 2026-11-07`,
    `- wave: ${T} seat p4 handle job-1 deadline ${D}x`,
  ].join('\n')).map((e) => [e.handle, e.deadline]), [
    ['job-1 deadline 5 minutes', null],
    ['job-1 deadline 2026-11-07', null],
    [`job-1 deadline ${D}x`, null],
  ])
})

test('a hyphenated token ending in deadline is not a deadline clause', () => {
  assert.deepEqual(fields(`- wave: ${T} seat p5 handle job-1-deadline ${D}`).map((e) => [e.handle, e.deadline]), [[`job-1-deadline ${D}`, null]])
})

test('a round line reads its counts as numbers', () => {
  assert.deepEqual(fields(`- round: 3 closed ${T} at 1fee265 blockers 2 alarm 1`), [{ kind: 'round', n: 3, time: T, revision: '1fee265', blockers: 2, alarm: 1 }])
})

test('a raised finding reads id, time, blocking and text', () => {
  assert.deepEqual(fields(`- finding: F1 raised ${T} blocking the parser drops a form\nfinding: F2 raised ${T} non-blocking the comment is vague`), [
    { kind: 'finding-raised', id: 'F1', time: T, blocking: true, text: 'the parser drops a form' },
    { kind: 'finding-raised', id: 'F2', time: T, blocking: false, text: 'the comment is vague' },
  ])
})

test('a cleared finding reads its evidence', () => {
  assert.deepEqual(fields(`- finding: F1 cleared ${T} diff hunk 12-14 and grep finds nothing`), [{ kind: 'finding-cleared', id: 'F1', time: T, evidence: 'diff hunk 12-14 and grep finds nothing' }])
})

test('a ruling line reads id, time and text', () => {
  assert.deepEqual(fields(`ruling: D7 ${T} append, never edit`), [{ kind: 'ruling', id: 'D7', time: T, text: 'append, never edit' }])
})

test('a round or time alarm reads which and its count', () => {
  assert.deepEqual(fields(`- alarm: round fired ${T} count 4\nalarm: time fired ${T} count 1`), [
    { kind: 'alarm', which: 'round', time: T, count: 4 },
    { kind: 'alarm', which: 'time', time: T, count: 1 },
  ])
})

test('a question opened and answered reads id, time and text', () => {
  assert.deepEqual(fields(`- question: Q1 opened ${T} which matcher does clear use\n- Question: Q1 answered ${T} clear only`), [
    { kind: 'question-opened', id: 'Q1', time: T, text: 'which matcher does clear use' },
    { kind: 'question-answered', id: 'Q1', time: T, text: 'clear only' },
  ])
})

test('a relay line reads time, from, to and ref, with prose after the ref', () => {
  assert.deepEqual(parseRecord(RELAYS.map(([l]) => l).join('\n')).entries, [
    { kind: 'relay', time: '2026-11-07T13:01:00Z', from: 'lane-b', to: 'owner', ref: 'inbox/20261107T130001Z-lane-b.md', line: 1 },
    { kind: 'relay', time: T, from: 'owner', to: 'lane-a', ref: 'inbox/a.md', line: 2 },
    { kind: 'relay', time: T, from: 'lane-a', to: 'lane-b', ref: 'inbox/b.md', line: 3 },
  ])
})

test('a relay line missing a part or with a near-miss time is not an entry', () => {
  assert.deepEqual(parseRecord(RELAY_NEAR.join('\n')).entries, [])
})

test('every auto-cycle sub-form reads its fields', () => {
  const text = ['- auto-cycle: on cap 3 tier 60%', 'auto-cycle: off', '- auto-cycle: warned 4a9392da-bd72 unknown', '- auto-cycle: cycle 2 tree 9f2c1ab', '- auto-cycle: ready', 'auto-cycle paused: cap reached'].join('\n')
  assert.deepEqual(fields(text), [
    { kind: 'auto-cycle', sub: 'on', cap: 3, tier: '60%' },
    { kind: 'auto-cycle', sub: 'off' },
    { kind: 'auto-cycle', sub: 'warned', session: '4a9392da-bd72', tier: 'unknown' },
    { kind: 'auto-cycle', sub: 'cycle', n: 2, hash: '9f2c1ab' },
    { kind: 'auto-cycle', sub: 'ready' },
    { kind: 'auto-cycle', sub: 'paused', reason: 'cap reached', session: null },
  ])
})

test('each entry carries the 1-based line it came from, in file order', () => {
  assert.deepEqual(parseRecord(`# r\n\n- auto-cycle: ready\nprose\nState: Open`).entries.map((e) => [e.kind, e.line]), [['auto-cycle', 3], ['state', 5]])
})

test('near misses of every form are not entries', () => {
  const text = [
    'The wave: went out at ten, seat H.',
    '- wave: yesterday seat H handle none',
    `- wave: ${T.slice(0, 10)} seat H handle none`,
    `- round: three closed ${T} at abc blockers 0 alarm 0`,
    `- finding: F3 raised ${T} maybe the text`,
    `- finding: F4 cleared ${T}`,
    '- ruling: D6 today the ruling',
    `- alarm: budget fired ${T} count 1`,
    `- question: Q2 asked ${T} what now`,
    '- auto-cycle: sometimes',
    '- auto-cycle paused:',
    `* wave: ${T} seat H handle none`,
    `- wave: ${T} seat H handle`,
  ].join('\n')
  assert.deepEqual(parseRecord(text), { entries: [], state: null, wrapper: null })
})

test('prose appended after a fixed part still parses, the prose in the free-text field only', () => {
  const text = [
    `- round: 3 closed ${T} at 1fee265 blockers 2 alarm 1; the seat ran late`,
    `- alarm: round fired ${T} count 4. Scott ruled at ten`,
    '- auto-cycle: off, diagnosis sent',
    '- auto-cycle: ready (copied from the pane)',
    `- ruling: D5 ${T} the ruling wins; see notes.`,
  ].join('\n')
  assert.deepEqual(fields(text), [
    { kind: 'round', n: 3, time: T, revision: '1fee265', blockers: 2, alarm: 1 },
    { kind: 'alarm', which: 'round', time: T, count: 4 },
    { kind: 'auto-cycle', sub: 'off' },
    { kind: 'auto-cycle', sub: 'ready' },
    { kind: 'ruling', id: 'D5', time: T, text: 'the ruling wins; see notes.' },
  ])
})

test('a fixed part run straight into more word characters is not a form', () => {
  assert.deepEqual(parseRecord(TAIL_NEAR.join('\n')).entries, [])
})

test('the state is the last state line, with raw and value', () => {
  const r = parseRecord('# r\n- State: Open\nprose\n- State: Blocked. Q1 open\nmore prose')
  assert.deepEqual(r.state, { kind: 'state', line: 4, raw: '- State: Blocked. Q1 open', value: 'Blocked. Q1 open' })
  assert.deepEqual(r.entries.map((e) => e.value), ['Open', 'Blocked. Q1 open'])
})

test('a bold list state line from the E7 kit is read', () => {
  const r = parseRecord('# limiter phase\n\n- **State: Open.** limiter phase.')
  assert.deepEqual(r.state, { kind: 'state', line: 3, raw: '- **State: Open.** limiter phase.', value: 'Open. limiter phase.' })
})

test('a state line with the key or value in bold reads its value with every bold marker removed', () => {
  assert.equal(parseRecord('- **State:** Open').state.value, 'Open')
  assert.equal(parseRecord('- **State:** Open').state.raw, '- **State:** Open')
  assert.equal(parseRecord('State: **Blocked**. Q1').state.value, 'Blocked. Q1')
})

test('a dash with no space before the key is not a state line', () => {
  assert.equal(STATE_LINE.test('-State: Open'), false)
  assert.equal(parseRecord('-State: Open').state, null)
  assert.equal(STATE_LINE.test('- State: Open'), true)
})

test('an auto-cycle paused line is not a state line', () => {
  const r = parseRecord('- State: Open\n- auto-cycle paused: waiting on Scott')
  assert.equal(r.state.value, 'Open')
  assert.deepEqual(r.entries.map((e) => e.kind), ['state', 'auto-cycle'])
})

test('a record with no state and no wrapper line reads null for both', () => {
  assert.deepEqual(parseRecord('# nothing\n\nprose only'), { entries: [], state: null, wrapper: null })
})

test('the wrapper is the last wrapper line', () => {
  assert.equal(parseRecord('wrapper: doctrine-draft\nprose\nwrapper: doctrine-code').wrapper, 'doctrine-code')
})

test('the kit wrapper line reads its first token with the prefix and period stripped', () => {
  assert.equal(parseRecord('# limiter phase\nWrapper: doctrine:doctrine-code. Opened 2026-09-20T09:00:00Z.').wrapper, 'doctrine-code')
})

test('wrapperValue strips backticks, bold, the doctrine prefix and trailing punctuation', () => {
  assert.equal(wrapperValue('`doctrine:doctrine-code`,'), 'doctrine-code')
  assert.equal(wrapperValue('**doctrine-write;'), 'doctrine-write')
  assert.equal(wrapperValue('``'), null)
})

test('the agent-written auto-cycle forms parse wrapped in inline code, bold or italics', () => {
  assert.deepEqual(fields(WRAPPED.join('\n')), [
    { kind: 'auto-cycle', sub: 'ready' },
    { kind: 'auto-cycle', sub: 'ready' },
    { kind: 'auto-cycle', sub: 'off' },
    { kind: 'auto-cycle', sub: 'ready' },
    { kind: 'auto-cycle', sub: 'on', cap: 12, tier: '60%' },
    { kind: 'auto-cycle', sub: 'paused', reason: 'question: which way?', session: null },
  ])
})

test('hook-written forms and wrapped lines with other words are not read through a wrapper', () => {
  assert.deepEqual(parseRecord([...WRAPPED_NOT, `\`- round: 3 closed ${T} at a blockers 0 alarm 0\``].join('\n')).entries, [])
})

test('prose quoting a form in two spans of one delimiter is not an entry', () => {
  assert.deepEqual(parseRecord(QUOTED.join('\n')).entries, [])
})

test('unwrapLine removes a list marker and one span over the whole rest of the line', () => {
  assert.equal(unwrapLine('- `auto-cycle: ready`'), 'auto-cycle: ready')
  assert.equal(unwrapLine('1. **`x y`**'), 'x y')
  assert.equal(unwrapLine('`a` then `b`'), '`a` then `b`')
  assert.equal(unwrapLine('- `auto-cycle: ready` then more'), '`auto-cycle: ready` then more')
  assert.equal(unwrapLine(undefined), '')
})

test('a paused line writer tag is split off as the session', () => {
  const text = ['- auto-cycle paused: session idle, waiting for you [session s-1]', '- auto-cycle paused: Claude API error: overloaded [session 1e90ba4f-0082]',
    '- auto-cycle paused: waiting on Scott', '- auto-cycle paused: question: [session x] first?', '- `auto-cycle paused: waiting for your permission approval [session s-2]`'].join('\n')
  assert.deepEqual(fields(text).map((e) => [e.reason, e.session]), [
    ['session idle, waiting for you', 's-1'],
    ['Claude API error: overloaded', '1e90ba4f-0082'],
    ['waiting on Scott', null],
    ['question: [session x] first?', null],
    ['waiting for your permission approval', 's-2'],
  ])
})

test('a paused line with a carriage return or Unicode separator cuts its reason at the break', () => {
  for (const s of SEPS) {
    assert.deepEqual(fields(`- auto-cycle paused: Claude API error: upstream unavailable${s}retry later\n`), [{ kind: 'auto-cycle', sub: 'paused', reason: 'Claude API error: upstream unavailable', session: null }])
    assert.deepEqual(fields(`- auto-cycle paused: question: Q1 which way?${s}more\n`), [{ kind: 'auto-cycle', sub: 'paused', reason: 'question: Q1 which way?', session: null }])
    assert.deepEqual(fields(`- auto-cycle paused: Claude API error: upstream unavailable${s}retry later`), [{ kind: 'auto-cycle', sub: 'paused', reason: 'Claude API error: upstream unavailable', session: null }])
    assert.deepEqual(fields(`- auto-cycle paused: Claude API error: upstream unavailable${s}`), [{ kind: 'auto-cycle', sub: 'paused', reason: 'Claude API error: upstream unavailable', session: null }])
  }
  assert.deepEqual(fields('- auto-cycle paused: session idle, waiting for you [session s-1]  \n'), [{ kind: 'auto-cycle', sub: 'paused', reason: 'session idle, waiting for you', session: 's-1' }])
  assert.deepEqual(fields('- auto-cycle paused: session idle [session s-1]  '), [{ kind: 'auto-cycle', sub: 'paused', reason: 'session idle', session: 's-1' }])
})

test('a paused line holding two line breaks is not an entry', () => {
  assert.deepEqual(parseRecord('- auto-cycle paused: a\rb\rc').entries, [])
  assert.deepEqual(parseRecord('- auto-cycle paused: a b c').entries, [])
})

test('a writer tag after a line break is not read as the session', () => {
  assert.deepEqual(fields('- auto-cycle paused: a\r[session s1]').map((e) => [e.reason, e.session]), [['a', null]])
  assert.deepEqual(fields('- auto-cycle paused: a\r [session s1]').map((e) => [e.reason, e.session]), [['a', null]])
})

test('kickoffHandoff reads the machine line under the kickoff heading, backticks stripped', () => {
  assert.equal(kickoffHandoff('# m\n## Next Session Kickoff\nprose\nhandoff: `docs/b.md` | state: open'), 'docs/b.md')
  assert.equal(kickoffHandoff('## next session kickoff\nhandoff: docs/handoffs/a.md | state: Open'), 'docs/handoffs/a.md')
})

test('kickoffHandoff returns null for none, no kickoff, a line outside it, or one without its state half', () => {
  assert.equal(kickoffHandoff('## Next Session Kickoff\nhandoff: none | state: none'), null)
  assert.equal(kickoffHandoff('# m\nprose'), null)
  assert.equal(kickoffHandoff('handoff: docs/x.md | state: open\n## Next Session Kickoff\nprose only'), null)
  assert.equal(kickoffHandoff('## Next Session Kickoff\nhandoff: ../x.md\nmore'), null)
  assert.equal(kickoffHandoff('## Next Session Kickoff\nprose\n## Other\nhandoff: x.md | state: open'), null)
})

test('handoffHeader reads phase, record and wrapper above or below the title', () => {
  assert.deepEqual(handoffHeader('- phase: p1\n- record: a/b.md, line 4\n# h'), { phase: 'p1', record: 'a/b.md', wrapper: null })
  assert.deepEqual(handoffHeader('# Handoff\nsupersedes: none\nphase: p2\nrecord: `r2.md`\nwrapper: doctrine:doctrine-code\n\n## 1. State\nrecord: `late.md`'), { phase: 'p2', record: 'r2.md', wrapper: 'doctrine-code' })
})

test('handoffHeader ignores a record line inside a section', () => {
  assert.deepEqual(handoffHeader('# Handoff\n## Notes\nrecord: unrelated.md'), { phase: null, record: null, wrapper: null })
})

test('handoffHeader keeps the first line for each key', () => {
  assert.equal(handoffHeader('record: `first.md`\nrecord: `second.md`').record, 'first.md')
  assert.equal(handoffHeader('phase: p1, x\nphase: p2').phase, 'p1')
})

test('handoffHeader cuts a line number joined to the record path', () => {
  assert.equal(handoffHeader('record: a/r.md:19, which reads').record, 'a/r.md')
  assert.equal(handoffHeader('record: `a/r.md:19`').record, 'a/r.md')
})

test('handoffHeader reads bold and quoted keys and values to their first word', () => {
  assert.equal(handoffHeader('- **record**: `a/r.md`, line 4').record, 'a/r.md')
  assert.equal(handoffHeader('**Record:** a/r.md').record, 'a/r.md')
  assert.equal(handoffHeader('record: "a/r.md"').record, 'a/r.md')
  assert.equal(handoffHeader('**wrapper:** doctrine-code').wrapper, 'doctrine-code')
  assert.equal(handoffHeader('**phase:** p3, state Open').phase, 'p3')
})

test('handoffHeader reads a phase with no comma as its first word', () => {
  assert.equal(handoffHeader('phase: e8-restore Open').phase, 'e8-restore')
  assert.equal(handoffHeader('phase: `e8-restore` (Open)').phase, 'e8-restore')
  assert.equal(handoffHeader('phase: e8-fixture state: Open').phase, 'e8-fixture')
})

test('restoreState is Open or Blocked as the first word, else null', () => {
  assert.equal(restoreState('Open'), 'Open')
  assert.equal(restoreState('Blocked. Q1 open'), 'Blocked')
  assert.equal(restoreState('open, limiter'), 'open')
  assert.equal(restoreState('Exited'), null)
  assert.equal(restoreState('Shipped at an escalation'), null)
  assert.equal(restoreState('Opened'), null)
  assert.equal(restoreState(null), null)
})

test('the section line pattern matches a level-two heading with a title only', () => {
  assert.deepEqual(SECTION_LINE.exec('## Phases')?.[1], 'Phases')
  assert.equal(SECTION_LINE.test('### Sub'), false)
  assert.equal(SECTION_LINE.test('##'), false)
})

test('docHeader reads the title and header lines, a repeated key keeping its last', () => {
  const h = docHeader('# Project X\nStatus: Open\nRecords: docs/epics\n\nStatus: Shipped\n')
  assert.deepEqual(h.title, { text: 'Project X', line: 1 })
  assert.deepEqual({ ...h.headers }, { Status: { value: 'Shipped', line: 5 }, Records: { value: 'docs/epics', line: 3 } })
})

test('docHeader stops at the first section heading', () => {
  assert.deepEqual({ ...docHeader('# P\nStatus: Open\n## Phases\nRecords: later\n').headers }, { Status: { value: 'Open', line: 2 } })
})

test('docHeader reads past a bare double hash or a deeper heading', () => {
  assert.deepEqual({ ...docHeader('# P\n##\n### Sub\nRecords: docs/epics\n').headers }, { Records: { value: 'docs/epics', line: 4 } })
})

test('docHeader keeps an empty header value empty', () => {
  assert.deepEqual({ ...docHeader('# P\nOwner:\nRecords: docs/epics\n').headers }, { Owner: { value: '', line: 2 }, Records: { value: 'docs/epics', line: 3 } })
})

test('docHeader with no title reads a null title', () => {
  assert.deepEqual(docHeader('prose\n## A'), { title: null, headers: Object.create(null) })
})

test('the mixed record returns each form once per line that carries it, no kind missing and none extra', () => {
  const want = {
    wave: 3, round: 2, 'finding-raised': 2, 'finding-cleared': 2, ruling: 2, alarm: 2,
    'question-opened': 2, 'question-answered': 2, 'auto-cycle': 12, state: 4,
  }
  const { entries } = parseRecord(RECORD)
  assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, entries.filter((e) => e.kind === k).length])), want)
  assert.equal(entries.length, 33)
})

test('no prose line and no near miss in the mixed record is an entry', () => {
  const at = (e) => RECORD_LINES[e.line - 1]
  assert.deepEqual(parseRecord(RECORD).entries.filter((e) => PROSE.includes(at(e)) || NEAR.includes(at(e))), [])
})

test('each mixed-record entry carries the 1-based number of a line holding its key, in file order', () => {
  const bare = (l) => l.replace(/^-\s+/, '').toLowerCase()
  const keyOf = (kind) => (kind === 'state' ? 'state:' : kind.replace(/-(raised|cleared|opened|answered)$/, ''))
  const { entries } = parseRecord(RECORD)
  entries.forEach((e, i) => {
    assert.ok(bare(RECORD_LINES[e.line - 1]).startsWith(keyOf(e.kind)), `${e.kind} at line ${e.line}`)
    if (i) assert.ok(entries[i - 1].line < e.line, `line ${e.line} after ${entries[i - 1].line}`)
  })
})

test('every entry of the mixed record, whole, equals the hand-written table for its line', () => {
  assert.deepEqual(fields(RECORD), EXPECTED)
})

test('in the mixed record every timed entry carries the fixture time, both rounds their own numbers, each wave its own via, and the auto-cycle subs come in file order', () => {
  const { entries } = parseRecord(RECORD)
  const by = (kind) => entries.filter((e) => e.kind === kind)
  const timed = entries.filter((e) => 'time' in e)
  assert.equal(timed.length, 17)
  assert.ok(timed.every((e) => e.time === T))
  assert.deepEqual(by('round').map((e) => [e.n, e.revision]), [[3, '1fee265'], [4, '4b241fd']])
  assert.deepEqual(by('wave').map((e) => e.via), [null, 'doctrine-handoff', 'doctrine-backup'])
  assert.deepEqual(by('finding-raised').map((e) => e.time), [T, T])
  assert.ok(by('question-opened').every((e) => e.time === T))
  assert.deepEqual(by('auto-cycle').map((e) => e.sub), ['on', 'off', 'warned', 'cycle', 'ready', 'paused', 'paused', 'on', 'warned', 'cycle', 'ready', 'off'])
})

test("the mixed record's state is its last state line and its wrapper the last wrapper line", () => {
  const r = parseRecord(RECORD)
  assert.deepEqual(r.state, { kind: 'state', line: RECORD_LINES.length, raw: '- State: Blocked. Q1 open', value: 'Blocked. Q1 open' })
  assert.equal(r.wrapper, 'doctrine-code')
})

test('the E7 kit record reads its bold state line and its wrapper token with the prefix and period stripped', () => {
  const r = parseRecord(KIT)
  assert.deepEqual(r.state, { kind: 'state', line: 4, raw: '- **State: Open.** limiter phase.', value: 'Open. limiter phase.' })
  assert.equal(r.wrapper, 'doctrine-code')
})

test('every form with each trail appended parses with its fixed fields, the trail only in the field that runs to the line end', () => {
  for (const l of FORMS) {
    for (const t of TRAILS) {
      const [want] = fields(l).map((e) => withTail(e, t))
      assert.deepEqual(fields(l + t), [want])
    }
  }
})

test('the deadline table parsed as one record reads every row whole, the deadline beside the handle, before or after via or in the prose after it', () => {
  assert.deepEqual(parseRecord(DEADLINES.map(([l]) => l).join('\n')).entries, waveRows(DEADLINES))
})

test('the deadline prose table parsed as one record reads every row whole with no deadline', () => {
  assert.deepEqual(parseRecord(DEADLINE_PROSE.map(([l]) => l).join('\n')).entries, waveRows(DEADLINE_PROSE))
})

test("every raw paused line of up to four pieces reads as c2ab490's paused form did, apart from a writer tag it ends with", () => {
  // c2ab490's paused form, verbatim: a line it did not read is no entry, one it read is one entry with its reason, and a
  // tagged one has that reason minus the spaces or tabs and the one tag it ends with.
  const OLD = /^(?:-\s+)?auto-cycle paused:\s+(\S.*)(?:[.,;:]?(?:\s.*)?)$/i
  const all = [[]]
  for (let n = 1; n <= 4; n++) { const next = []; for (const q of all.filter((x) => x.length === n - 1)) for (const p of PIECES) next.push(q.concat(p)); all.push(...next) }
  const lines = all.filter((q) => q.length).map((q) => '- auto-cycle paused: ' + q.join(''))
  assert.ok(lines.length > 10000)
  const bad = []
  for (const L of lines) {
    const m = OLD.exec(L.trim()), o = m ? m[1].trim() : null
    const n = parseRecord(L + '\n').entries.filter((e) => e.sub === 'paused')
    const ok = o === null ? n.length === 0
      : n.length === 1 && (n[0].session === null ? n[0].reason === o
        : o.startsWith(n[0].reason) && new RegExp(`^[ \\t]+\\[session[ \\t]+${n[0].session.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]$`).test(o.slice(n[0].reason.length)))
    if (!ok) bad.push({ L, o, n: n.map((e) => [e.reason, e.session]) })
  }
  // The first five only, so a failure prints readably.
  assert.deepEqual(bad.slice(0, 5), [])
})

test('a record of prose and near misses only yields no entry and no state', () => {
  const g = parseRecord(GOOD)
  assert.deepEqual(g.entries, [])
  assert.equal(g.state, null)
})

// The fixture checks below read the tables as text and never call the parser, so a parser returning nothing cannot pass
// the tests above by a table being empty or lacking what they rest on.

test('fixture: the mixed record holds every key as a list item and bare, the near misses start with form keys, and the good record is the prose then every near miss and holds no form line', () => {
  const KEYS = ['wave:', 'round:', 'finding:', 'ruling:', 'alarm:', 'question:', 'auto-cycle:', 'auto-cycle paused:', 'state:']
  const bare = (l) => l.replace(/^-\s+/, '').toLowerCase()
  for (const k of KEYS) {
    assert.ok(FORMS.some((l) => l.startsWith('- ') && bare(l).startsWith(k)), `${k} as a list item`)
    assert.ok(FORMS.some((l) => !l.startsWith('- ') && bare(l).startsWith(k)), `${k} bare`)
  }
  for (const s of ['on', 'off', 'warned', 'cycle', 'ready']) {
    assert.ok(FORMS.some((l) => l.startsWith(`- auto-cycle: ${s}`)) && FORMS.some((l) => l.startsWith(`auto-cycle: ${s}`)), s)
  }
  assert.ok(NEAR.filter((l) => KEYS.some((k) => bare(l).startsWith(k))).length >= 9)
  assert.ok(FORMS.every((l) => RECORD_LINES.includes(l)))
  assert.ok(!FORMS.some((l) => GOOD.split('\n').includes(l)))
  assert.equal(GOOD, [...PROSE, ...NEAR].join('\n'))
  assert.ok(GOOD.split('\n').length >= 18 && NEAR.every((l) => GOOD.split('\n').includes(l)))
})

test('fixture: the mixed record holds four state lines and its last is not the plain Open one', () => {
  assert.equal(RECORD_LINES.filter((l) => /^(?:-\s+)?(?:\*\*)?state:/i.test(l.trim())).length, 4)
  assert.notEqual(RECORD_LINES.at(-1), '- State: Open')
})

test('fixture: the kit wrapper line has a prefix, a period and text after its value', () => {
  assert.match(KIT.split('\n')[1], /^Wrapper: doctrine:doctrine-code\. \S/)
})

test('fixture: the mixed record holds two wrapper lines, doctrine-draft first and doctrine-code last', () => {
  assert.deepEqual(RECORD_LINES.filter((l) => /^wrapper:/i.test(l)), ['wrapper: doctrine-draft', 'wrapper: doctrine-code'])
})

test('fixture: each wrapped line carries a wrapper character beside its form, each refused one a form key, and each quoted one opens and closes on one delimiter held at least four times', () => {
  for (const l of WRAPPED) assert.ok(/[`*]/.test(l) && /auto-cycle/.test(l), l)
  for (const l of WRAPPED_NOT) assert.ok(/auto-cycle/.test(l) && /[`*]/.test(l), l)
  for (const l of QUOTED) {
    const t = l.replace(/^- /, ''), d = t.startsWith('**') ? '**' : t[0]
    assert.ok(t.endsWith(d) && t.split(d).length - 1 >= 4 && /auto-cycle: (on|off|ready)|auto-cycle paused:/.test(t), l)
  }
})

test('fixture: each drive wave handle holds a space, one drive line is indented, two carry a via, and each has its wanted entry', () => {
  for (const l of DRIVE) assert.match(l.slice(l.indexOf(' handle ') + 8).replace(/\s+via\s+doctrine-(handoff|backup)$/, ''), /\S\s+\S/)
  assert.ok(DRIVE.some((l) => /^\s+- wave:/.test(l)))
  assert.equal(DRIVE.filter((l) => / via doctrine-(handoff|backup)$/.test(l)).length, 2)
  assert.equal(DRIVE.length, DRIVE_WANT.length)
})

test('fixture: each trail opens with a space or punctuation and holds a word, the live wave has prose after its via, and each tail near miss runs a fixed part into a word character', () => {
  for (const t of TRAILS) assert.ok(/^[\s.,;:(]/.test(t) && /\w/.test(t), t)
  assert.match(LIVE_WAVE, /via doctrine-backup; \S/)
  assert.match(VIA_MID[1], / via doctrine-handoff, \S/)
  for (const l of TAIL_NEAR) assert.match(l, /(\d x|1x|4\.5|offline|readying|abz)$/)
})

test("fixture: the first time clause past each deadline row's first handle word is its wanted deadline, each prose row carries none, and no table repeats a seat", () => {
  // Written out here rather than taken from D, so a row whose constant stopped being a time is caught.
  const CLAUSE = /\sdeadline\s+(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)[.,;:]?(?:\s|$)/i
  const pastHandleWord = (l) => l.replace(/ handle \S+/, '')
  for (const [l, , , d] of DEADLINES) assert.equal(CLAUSE.exec(pastHandleWord(l))?.[1], d, l)
  assert.ok(DEADLINES.some(([l]) => /via doctrine-\w+ deadline/.test(l)))
  assert.ok(DEADLINES.some(([l]) => /deadline \S+ via/.test(l)))
  assert.equal(new Set(DEADLINES.map(([, , , d]) => d)).size, 2)
  for (const [l, , , d] of DEADLINE_PROSE) assert.ok(!CLAUSE.test(pastHandleWord(l)) && d === null, l)
  for (const t of [DEADLINES, DEADLINE_PROSE]) assert.equal(new Set(t.map((r) => r[1])).size, t.length)
})

test('fixture: each relay row holds its key, time, sender to receiver and ref, and each relay near miss lacks one of them', () => {
  for (const [l, time, from, to, ref] of RELAYS) assert.ok(/relay:/i.test(l) && l.includes(`${time} ${from} to ${to} ${ref}`), l)
  for (const l of RELAY_NEAR) assert.ok(/^- relay: /.test(l) && !/^- relay: \d{4}-\d{2}-\d{2}T\S+Z \S+ to \S+ \S+$/.test(l), l)
})

test('fixture: each trail table, near-miss table and refused-wrapper table holds every case its test rests on', () => {
  assert.deepEqual([...new Set(TRAILS.map((t) => t[0]))].sort(), [' ', ',', '.', ';'])
  for (const re of [/^- `auto-cycle: warned .*`$/, /^`auto-cycle: cycle .*`$/, /^\w+: `auto-cycle: ready`$/, /` then more$/, /^- `auto-cycle: ready\*$/]) assert.ok(WRAPPED_NOT.some((l) => re.test(l)), String(re))
  assert.deepEqual([...new Set(QUOTED.map((l) => { const t = l.replace(/^- /, ''); return t.startsWith('**') ? '**' : t[0] }))].sort(), ['*', '**', '`'])
  for (const end of ['1x', '4.5', 'offline', 'readying', 'abz']) assert.ok(TAIL_NEAR.some((l) => l.endsWith(end)), end)
  for (const re of [/ to owner$/, /^- relay: \S+ lane-b owner /, /^- relay: yesterday /, /^- relay: \d{4}-\d{2}-\d{2} /]) assert.ok(RELAY_NEAR.some((l) => re.test(l)), String(re))
  assert.ok(DEADLINE_PROSE.some(([l]) => l === LIVE_WAVE))
  for (const re of [/ deadline 5 minutes$/, / deadline \d{4}-\d{2}-\d{2}$/, /Zx$/, /-deadline /, / handle deadline \S+$/]) assert.ok(DEADLINE_PROSE.some(([l]) => re.test(l)), String(re))
})

test('fixture: the separators are a carriage return, U+2028 and U+2029, and the oracle pieces hold them, spaces, tabs, punctuation, a writer tag, a spaced tag and a broken one', () => {
  assert.deepEqual(SEPS.map((c) => c.codePointAt(0)), [0x0d, 0x2028, 0x2029])
  for (const p of [...SEPS, 'a', 'b c', ' ', '\t', '.', ':', '[session s1]', ' [session s2]', '[session', 'x]', 'question: Q1 ']) assert.ok(PIECES.includes(p), JSON.stringify(p))
})
