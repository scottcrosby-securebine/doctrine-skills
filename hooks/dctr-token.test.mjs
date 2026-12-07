// node:test fast suite for hooks/dctr-token.mjs, the sidebar token publisher, run in process with no child process.
// The script exports nothing and runs when loaded (E20-R15), so this file tests the three decisions it imports from
// hooks/dctr-naming.mjs and acts on: metadataTokenArgs (the herdr argv for a pane, three counters and the options it
// parsed), called with numbers and, in one test, with the counter strings the script passes; ID_RE (the pattern every
// --epic and --phase value must match); and skipReason (why it stands down: inside herdr, outside herdr, in herdr with
// no workspace, and in herdr-core with the leaked HERDR_*). It also pins TOKEN_TTL_MS, the ttl metadataTokenArgs writes.
// Clauses 1x, 1bc and 3l were ported from hooks/dctr-seat.selftest.mjs into hooks/dctr-seat.test.mjs and are copied here.
// Every run of the script this file's cases need is in hooks/dctr-token.integration.test.mjs (hooks/dctr-seat.integration.test.mjs
// keeps its own copies of the token runs). Titles name the inputs their test runs and the
// outcome it asserts for them, nothing beyond those inputs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { metadataTokenArgs, ID_RE, skipReason, TOKEN_TTL_MS } from './dctr-naming.mjs'

/** A module-scope list, failing when the list is emptied. */
const list = (a) => { assert.ok(a.length > 0, 'the fixture list is empty'); return a }

const SESSION_PANE = 'w4Z:p1'
const TTL = String(TOKEN_TTL_MS)
const TOKEN_ARGS = metadataTokenArgs(SESSION_PANE, 3, 1, 4)

test('clause 1x: metadataTokenArgs(w4Z:p1, 3, 1, 4) is exactly pane report-metadata w4Z:p1 --source custom:doctrine --token doctrine=r3·e1·v4 --ttl-ms TOKEN_TTL_MS', () => {
  assert.deepStrictEqual(TOKEN_ARGS, ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4', '--ttl-ms', TTL])
})

/** [the options metadataTokenArgs takes, the argv it builds]; the integration file's rows are these with the dctr-token argv that parses to each. */
const TOKEN_OPTION_CASES = [
  [{}, ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4', '--ttl-ms', TTL]],
  [{ epic: 'E7' }, ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4', '--token', 'epic=E7', '--ttl-ms', TTL]],
  [{ phase: 'code-token' }, ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4', '--token', 'phase=code-token', '--ttl-ms', TTL]],
  [{ owed: true }, ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4·owed', '--ttl-ms', TTL]],
  [{ epic: 'Abbbbbbbbbbbbbbbbbbbbbbb', phase: 'code-token', owed: true },
    ['pane', 'report-metadata', SESSION_PANE, '--source', 'custom:doctrine', '--token', 'doctrine=r3·e1·v4·owed',
      '--token', 'epic=Abbbbbbbbbbbbbbbbbbbbbbb', '--token', 'phase=code-token', '--ttl-ms', TTL]],
]

test("clause 1bc: metadataTokenArgs(w4Z:p1, 3, 1, 4, opts) builds the exact argv for no options, epic E7, phase code-token, owed, and owed with phase and a 24-character epic, and with {} builds clause 1x's argv", () => {
  for (const [opts, want] of list(TOKEN_OPTION_CASES)) assert.deepStrictEqual(metadataTokenArgs(SESSION_PANE, 3, 1, 4, opts), want, JSON.stringify(opts))
  assert.deepStrictEqual(metadataTokenArgs(SESSION_PANE, 3, 1, 4, {}), TOKEN_ARGS)
})

test("metadataTokenArgs with the counters as the strings the script passes, w4Z:p1 '3' '1' '4' and epic E7, builds the same argv as with numbers", () => {
  assert.deepStrictEqual(metadataTokenArgs(SESSION_PANE, '3', '1', '4', { epic: 'E7' }), TOKEN_OPTION_CASES[1][1])
})

test('clause 3l: TOKEN_TTL_MS is 3600000', () => {
  assert.equal(TOKEN_TTL_MS, 3600000)
})

const BAD_VALUES = ['bad id', '-E7', 'x'.repeat(25), 'ph.ase', '', 'E7\n']
const GOOD_VALUES = ['E7', 'code-token', 'Abbbbbbbbbbbbbbbbbbbbbbb', 'a_1']

test("ID_RE refuses 'bad id', -E7, 25 x's, ph.ase, the empty string and E7 with a newline, and accepts E7, code-token, a 24-character epic and a_1", () => {
  for (const v of list(BAD_VALUES)) assert.equal(ID_RE.test(v), false, JSON.stringify(v))
  for (const v of list(GOOD_VALUES)) assert.equal(ID_RE.test(v), true, v)
  assert.equal('Abbbbbbbbbbbbbbbbbbbbbbb'.length, 24)
})

// The four environments, with the variables the integration file blanks set empty as it sets them.
const BLANK = { HERDR_ENV: '', HERDR_WORKSPACE_ID: '', HERDR_PANE_ID: '', HC_TERMINAL_ID: '', TERM_PROGRAM: '' }
const LEAKED = { HERDR_ENV: '1', HERDR_PANE_ID: 'w2Z:p1', HERDR_TAB_ID: 'w2Z:t1', HERDR_WORKSPACE_ID: 'w2Z', HERDR_SOCKET_PATH: '/u/.config/herdr/herdr.sock' }
const SKIP_CASES = [
  ['inside herdr (HERDR_ENV 1, workspace w4W, pane w4Z:p1)', { ...BLANK, HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w4W', HERDR_PANE_ID: SESSION_PANE }, null],
  ['outside herdr (every herdr variable empty)', BLANK, 'not running inside a herdr pane (HERDR_ENV is not 1)'],
  ['inside herdr with no workspace', { ...BLANK, HERDR_ENV: '1', HERDR_PANE_ID: SESSION_PANE }, 'no HERDR_WORKSPACE_ID in the environment'],
  ['herdr-core (ghostty, HC_TERMINAL_ID t17) with the leaked HERDR_*', { ...BLANK, TERM_PROGRAM: 'ghostty', HC_TERMINAL_ID: 't17', ...LEAKED },
    'running in herdr-core (HC_TERMINAL_ID set, and not a herdr TUI pane: TERM_PROGRAM=herdr with HERDR_ENV=1), where any HERDR_* variables came from the herdr pane that started its core'],
]

test('skipReason is null inside herdr, names HERDR_ENV outside herdr, names HERDR_WORKSPACE_ID inside herdr with no workspace, and names herdr-core in herdr-core with the leaked HERDR_*', () => {
  for (const [name, env, want] of list(SKIP_CASES)) assert.equal(skipReason(env), want, name)
})
