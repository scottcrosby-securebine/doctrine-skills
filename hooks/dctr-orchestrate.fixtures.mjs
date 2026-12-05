// The capacity command's fixtures, shared by hooks/dctr-orchestrate.test.mjs, which proves them without the command,
// and hooks/dctr-orchestrate.integration.test.mjs, which runs the command on them. capacityFixtures(tmp) writes every
// file under tmp and returns their paths. Claude Code transcripts are in the probed shape; the Codex rollouts derive
// from the real captures in dctr-codex.fixtures.mjs.
import fs from 'node:fs'
import path from 'node:path'
import * as F from './dctr-codex.fixtures.mjs'

/** The session id the E15-D256 transcript is named for, and the one that ran a model no list names. */
export const S = 'orch-session'
export const R = 'ran-session'
/** The session a bridge file at S's path names in the other-session fixture. */
export const OTHER = 'someone-else'
/** The lane watcher's bridge expiry, written as a literal so the proofs use neither the bridge reader nor the command. */
export const EXPIRY_MS = 300000

export function capacityFixtures(tmp) {
  let seq = 0
  const assistant = (used, extra = {}) => JSON.stringify({ type: 'assistant', uuid: `u${++seq}`, isSidechain: false,
    timestamp: '2026-11-08T10:00:00.000Z', message: { role: 'assistant', usage: { input_tokens: 4, cache_creation_input_tokens: used - 4, cache_read_input_tokens: 0, output_tokens: 10 } }, ...extra })
  const user = JSON.stringify({ type: 'user', uuid: 'u0', message: { role: 'user', content: 'resume' } })
  const transcript = (name, lines) => { const f = path.join(tmp, name); fs.writeFileSync(f, lines.join('\n') + '\n'); return f }
  // Ahead of each first reading: a seat's entry and a zero-usage entry, which neither counts, and a truncated line.
  const lead = [user, assistant(30000, { isSidechain: true }), JSON.stringify({ type: 'assistant', uuid: 'z', message: { usage: { input_tokens: 0 } } }), '{"type":"assis']
  const orch = transcript('orch.jsonl', [...lead, assistant(47600), assistant(300000)])
  const lowFirst = transcript('low-first.jsonl', [...lead, assistant(94999), assistant(100000)])
  const highFirst = transcript('high-first.jsonl', [...lead, assistant(100000), assistant(94999)])
  const noUsage = transcript('no-usage.jsonl', [user])
  // E15-D256: an orchestrator transcript named for its session, opening at this host's normal 101,825, and one TMPDIR
  // per bridge state for that session: a fresh 1,000,000 reading, one older than the watcher's expiry, one that does
  // not parse, one whose window is not a number, and one naming another session.
  const hostStart = transcript(`${S}.jsonl`, [user, assistant(101825)])
  const bridgeTmp = (name, body, ageMs = 0) => {
    const dir = path.join(tmp, name), f = path.join(dir, `dctr-${S}`, 'bridge.json')
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body)
    if (ageMs) { const t = new Date(Date.now() - ageMs); fs.utimesSync(f, t, t) }
    return { dir, f }
  }
  const reading = (window) => JSON.stringify({ session_id: S, window, used: 101825, pct: 10, t: new Date().toISOString() })
  const fresh = bridgeTmp('tmpdir-fresh', reading(1000000))
  const stale = bridgeTmp('tmpdir-stale', reading(1000000), 2 * EXPIRY_MS)
  const garbled = bridgeTmp('tmpdir-garbled', '{"session_id":"orch-sess')
  const textWindow = bridgeTmp('tmpdir-text-window', reading('1000000'))
  // A fresh numeric reading at S's path that names another session.
  const otherSession = bridgeTmp('tmpdir-other-session', JSON.stringify({ session_id: OTHER, window: 1000000, used: 101825, pct: 10, t: new Date().toISOString() }))
  // A session that ran a model no list could name, its last main-thread entry naming it, with a fresh 1,000,000 bridge
  // reading in the fresh TMPDIR.
  const ranAny = transcript(`${R}.jsonl`, [user, assistant(101825, { message: { role: 'assistant', model: 'some-future-model-9', usage: { input_tokens: 4, cache_creation_input_tokens: 101821, cache_read_input_tokens: 0, output_tokens: 10 } } })])
  const ranBridge = path.join(fresh.dir, `dctr-${R}`, 'bridge.json')
  fs.mkdirSync(path.dirname(ranBridge), { recursive: true })
  fs.writeFileSync(ranBridge, JSON.stringify({ session_id: R, window: 1000000, used: 101825, pct: 10, t: new Date().toISOString() }))
  // The arithmetic fixtures' bridge readings, one TMPDIR holding a fresh file per session: 1,000,000 for orch, 200,000
  // for the others, and one for a transcript that does not exist.
  const arith = path.join(tmp, 'tmpdir-arith')
  const arithBridge = (s, window) => { const f = path.join(arith, `dctr-${s}`, 'bridge.json'); fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, JSON.stringify({ session_id: s, window, used: 1, pct: 0, t: new Date().toISOString() })); return f }
  const arithFiles = { orch: arithBridge('orch', 1000000), 'low-first': arithBridge('low-first', 200000), 'high-first': arithBridge('high-first', 200000),
    'no-usage': arithBridge('no-usage', 200000), absent: arithBridge('absent', 200000) }
  const absent = path.join(tmp, 'absent.jsonl')
  // Derived from TUI_TURN, a real Codex rollout: its model_context_window 258,400 made 1,000,000; the same with the
  // window removed; and RUN3 up to its first PostToolUse marker, a rollout before any token_count.
  const rollout = (id, lines) => transcript(`rollout-2026-09-28T18-52-46-${id}.jsonl`, lines)
  const codexMillion = rollout('million', F.TUI_TURN.map((l) => l.replaceAll('"model_context_window":258400', '"model_context_window":1000000')))
  const codexNoWindow = rollout('nowindow', F.TUI_TURN.map((l) => l.replaceAll(/,"model_context_window":258400/g, '')))
  const codexNoCount = rollout('nocount', F.RUN3.slice(0, F.RUN3.findIndex((l) => l.includes('POST-MARKER'))))
  // TUI_TURN with its first token_count's window left at 258,400 and its last one made 1,000,000: the window changes between readings.
  const codexGrown = rollout('grown', (() => { const ls = [...F.TUI_TURN], i = ls.findLastIndex((l) => l.includes('"model_context_window":258400'))
    ls[i] = ls[i].replace('"model_context_window":258400', '"model_context_window":1000000'); return ls })())
  const codexGone = path.join(tmp, 'rollout-2026-09-28T18-52-46-gone.jsonl')
  const emptyTmp = path.join(tmp, 'tmpdir-none'); fs.mkdirSync(emptyTmp)
  return { orch, lowFirst, highFirst, noUsage, absent, hostStart, fresh, stale, garbled, textWindow, otherSession, ranAny, ranBridge, arith, arithFiles,
    codexMillion, codexNoWindow, codexNoCount, codexGrown, codexGone, emptyTmp }
}
