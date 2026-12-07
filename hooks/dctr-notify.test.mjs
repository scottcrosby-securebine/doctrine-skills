// node:test suite for the decision hooks/dctr-notify.mjs imports, no process: skipReason from dctr-naming.mjs, called
// on the environments hooks/dctr-notify.integration.test.mjs spawns the unit under that reach its skipReason call
// (every one with DCTR_VIEW_REQUEST_DIR unset, since the unit stands down on that variable first). The unit exports
// nothing, and its own checks (containment before skipReason, the pane id after it) run only in that integration file.
// Each title names the environment and skipReason's whole return for it, nothing beyond that input.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skipReason } from './dctr-naming.mjs'

const IN_PANE = { HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'wFX', HERDR_PANE_ID: 'wFX:p3' }
const without = (k) => Object.fromEntries(Object.entries(IN_PANE).filter(([key]) => key !== k))
const CORE = 'running in herdr-core (HC_TERMINAL_ID set, and not a herdr TUI pane: TERM_PROGRAM=herdr with HERDR_ENV=1), where any HERDR_* variables came from the herdr pane that started its core'

test('skipReason is null for a herdr pane (HERDR_ENV=1, workspace and pane ids)', () => {
  assert.equal(skipReason(IN_PANE), null)
})

test('skipReason is null for a herdr pane\'s variables with no HERDR_PANE_ID', () => {
  assert.equal(skipReason(without('HERDR_PANE_ID')), null)
})

test('skipReason names HERDR_ENV for a herdr pane\'s variables with no HERDR_ENV', () => {
  assert.equal(skipReason(without('HERDR_ENV')), 'not running inside a herdr pane (HERDR_ENV is not 1)')
})

test('skipReason names the workspace id for a herdr pane\'s variables with no HERDR_WORKSPACE_ID', () => {
  assert.equal(skipReason(without('HERDR_WORKSPACE_ID')), 'no HERDR_WORKSPACE_ID in the environment')
})

test('skipReason names herdr-core for a herdr pane\'s variables beside HC_TERMINAL_ID with no TERM_PROGRAM', () => {
  assert.equal(skipReason({ ...IN_PANE, HC_TERMINAL_ID: 't1' }), CORE)
})
