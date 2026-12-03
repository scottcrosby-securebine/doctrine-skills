// The restore hook's kickoff chain and context, with the record readers it re-exports.
// Moved out of dctr-lib.mjs, which re-exports what it exported (e20-split).
import path from 'node:path'
import { parseRecord, kickoffHandoff, handoffHeader, restoreState } from './dctr-record.mjs'

export { kickoffHandoff, handoffHeader, restoreState }

// ---------------------------------------------------------------- session restore (E8-D1, E8-D1b)

/** Why the restore hook stands down, or null when it acts: only on SessionStart after /clear, in the main
 *  session. A subagent's event carries `agent_id`, whatever its value; every other source (startup, resume, compact) is left
 *  alone (E8-D1b). */
export function restoreSkip(p) {
  if (!p || p.hook_event_name !== 'SessionStart') return `not a SessionStart event (${p?.hook_event_name || 'none'})`
  if (p.source !== 'clear') return `source is ${p.source || 'missing'}, not clear`
  if ('agent_id' in p) return 'a subagent event'
  if (!p.session_id) return 'no session_id in the payload'
  return null
}

/** The record a handoff names, resolved in this order, the first that exists (scope choice SC2): absolute
 *  as written; relative to the project dir; relative to its parent, the sibling-repo form a handoff uses
 *  for a companion tracking repo. `exists` is injected so this stays pure. Null when none exists. */
export function resolveRecordPath(ref, projectDir, exists) {
  if (!ref) return null
  const tries = path.isAbsolute(ref) ? [ref] : [path.resolve(projectDir, ref), path.resolve(projectDir, '..', ref)]
  return tries.find((p) => exists(p)) || null
}

/**
 * The kickoff chain the restore hook and the gauge both follow (Q1): SESSION_MEMORY.md in the project dir, its
 * kickoff `handoff:` line, that handoff's `record:` header line, the record, and the record's last state line,
 * which must read Open or Blocked. `read(file)` returns a file's text or throws, `exists(file)` says whether a path
 * exists; both are injected so this stays pure. Returns `{ handoffPath, header, recordPath, record, state }`, or
 * `{ why }` naming where the chain stopped, which the caller reports as its stand-down reason; a chain that stops only
 * at the state line also carries `recordPath`, the record the handoff names whatever its state.
 */
export function followKickoff({ projectDir, read, exists }) {
  const load = (file, what) => {
    try { return { text: read(file) } } catch (e) { return { why: `could not read the ${what} ${file} (${e.code || e.message})` } }
  }
  const memory = load(path.join(projectDir, 'SESSION_MEMORY.md'), 'memory file')
  if (memory.why) return memory
  const handoffRef = kickoffHandoff(memory.text)
  if (!handoffRef) return { why: 'the kickoff names no handoff' }
  const handoffPath = path.resolve(projectDir, handoffRef)
  const handoff = load(handoffPath, 'handoff')
  if (handoff.why) return handoff
  const header = handoffHeader(handoff.text)
  if (!header.record) return { why: `the handoff ${handoffPath} names no record` }
  const recordPath = resolveRecordPath(header.record, projectDir, exists)
  if (!recordPath) return { why: `the record ${header.record} named by ${handoffPath} was not found` }
  const loaded = load(recordPath, 'record')
  if (loaded.why) return loaded
  const record = parseRecord(loaded.text)
  const state = restoreState(record.state?.value)
  if (!state) return { why: `the record ${recordPath} last state line reads ${record.state ? `"${record.state.value}"` : 'nothing'}, not Open or Blocked`, recordPath }
  return { handoffPath, header, recordPath, record, state }
}

/** The restore hook's text is under this many characters, far inside the harness's 10,000 cap. */
export const RESTORE_MAX = 2000

/** The facts a cleared session is handed (E8-D1): the phase, the record's path, its last state line quoted,
 *  the wrapper, and the handoff. Facts only, never orders: imperative text is shown to the user instead of
 *  used. Over RESTORE_MAX the quoted state line is cut first, then the whole. */
export function restoreContext({ phase, state, stateLine, recordPath, wrapper, handoffPath }) {
  const build = (q) => [
    `doctrine restore: this session was cleared while doctrine phase ${phase || '(unnamed in the handoff)'} was ${state}.`,
    `The phase record is ${recordPath}; its last state line reads: "${q}".`,
    wrapper && wrapper.toLowerCase() === 'none' ? 'The phase runs under no wrapper (wrapper: none).'
      : `The phase runs under wrapper ${wrapper ? `doctrine:${wrapper}` : '(none named in the record or the handoff)'}.`,
    `The current handoff is ${handoffPath}.`,
    'The record is the authority for phase state; doctrine-resume reads it and routes on it.',
  ].join(' ')
  const full = build(stateLine)
  if (full.length < RESTORE_MAX) return full
  const room = Math.max(0, stateLine.length - (full.length - RESTORE_MAX) - 2)
  const cut = build(`${stateLine.slice(0, room)}…`)
  return cut.length < RESTORE_MAX ? cut : cut.slice(0, RESTORE_MAX - 1)
}
