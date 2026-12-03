// doctrine — the parser for a phase record's event lines (E8-D24).
//
// Pure: a string in, a value out. No filesystem, no clock, no herdr. The line forms are the ones hub step 5
// (plugins/doctrine/skills/doctrine/SKILL.md) defines, each read with prose allowed after its fixed part (TAIL), and the selftest's fixture
// record holds every key and every auto-cycle sub-form as a list item and bare, and every parsed entry is compared whole
// against a hand-written table (the relay form in a table of its own), so a form or field this file loses is a selftest failure and never a silent miss. The selftest never reads the hub: a hub change to the forms is caught by review, not here.
//
// Every form may be a list item (`- `) or bare, its key in any case. The forms the agent writes (auto-cycle on, off,
// ready and paused) are also read with one inline code, bold or italic span wrapping the whole line (unwrapLine); a
// line with two spans, or words outside the span, is prose. A
// line that starts like a form but does not parse is not an entry, and neither is prose: a hook acts only on a line it
// can read whole.

/** A state line starts with `state:` after an optional `- ` and an optional `**`, the two forms run records
 *  use. */
export const STATE_LINE = /^(?:-\s+)?(?:\*\*)?state:\s*/i

/** A line as an agent may write it, with its list marker and the inline code, bold or italic markers that wrap all
 *  the rest removed, and nothing else: `` - `auto-cycle: ready` ``, `**auto-cycle: off**` and `*auto-cycle: ready*`
 *  read as their text (K4-RL). A wrapper counts only when it is one span over the whole rest of the line, its text
 *  holding no instance of its own delimiter, so a line with words beside the span, or two spans (`` `a` then `b` ``),
 *  is left as it was and parses as prose (DSP7-B1). */
export function unwrapLine(l) {
  let t = String(l ?? '').trim().replace(/^(?:[-*+]|\d+\.)\s+/, '')
  for (let m; (m = /^(`+|\*\*|\*|__|_)(\S(?:.*\S)?)\1$/.exec(t)) && !m[2].includes(m[1]); ) t = m[2].trim()
  return t
}

const TIME = '(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?Z)'
/** What may follow a form's fixed part: nothing, or one optional `.`, `,`, `;` or `:` and then whitespace and
 *  prose, or an opening parenthesis after whitespace. A model appends a clause to a line it writes, and a hook that
 *  stopped reading the line would act as if it were missing. A fixed part run straight into more word characters
 *  (`alarm 1x`, `count 4.5`, `offline`) is a near miss, not a tail. */
const TAIL = '(?:[.,;:]?(?:\\s.*)?)'
const form = (body, tail = TAIL) => new RegExp(`^(?:-\\s+)?${body}${tail}$`, 'i')
const num = Number

/** Marks a form the agent writes (the on, off, ready and paused lines, hub step 5), which is also read through
 *  unwrapLine; the hook-written forms (warned, cycle) and the rest are read only as written. */
const AGENT = true

/** A wave line's deadline clause, after the handle's first word: either side of the via token or in the prose after
 *  it. Not written as a form time (`deadline 5 minutes`), it is prose. */
const DEADLINE = new RegExp(`\\s+deadline\\s+${TIME}[.,;:]?(?=\\s|$)`, 'i')

/** Each form: its regex and how its captures become fields. The tier is kept as written, since judging a
 *  malformed tier is the gauge's job (E8-D11) and a parser that dropped the line would hide it. */
const FORMS = [
  // The handle is the rest of the line, trimmed, up to the first via token, which may carry prose after it (E8-D24):
  // drives write `handle agent:<id> (worktree <path>, branch <name>)`, `handle worktree <path> branch <name>`
  // and `handle <path> via doctrine-backup; <what the seat does>`. With no via the handle runs to the line end. A deadline clause (DEADLINE) comes out of the handle into its own field.
  [form(`wave:\\s+${TIME}\\s+seat\\s+(\\S+)\\s+handle\\s+(\\S.*?)(?:\\s+via\\s+(doctrine-handoff|doctrine-backup)(${TAIL})|\\s*)`, ''),
    (m) => ({ kind: 'wave', time: m[1], seat: m[2], handle: m[3].replace(DEADLINE, ''), deadline: (DEADLINE.exec(m[3]) ?? DEADLINE.exec(m[5] ?? ''))?.[1] ?? null, via: m[4] ? m[4].toLowerCase() : null })],
  [form(`round:\\s+(\\d+)\\s+closed\\s+${TIME}\\s+at\\s+(\\S+)\\s+blockers\\s+(\\d+)\\s+alarm\\s+(\\d+)`),
    (m) => ({ kind: 'round', n: num(m[1]), time: m[2], revision: m[3], blockers: num(m[4]), alarm: num(m[5]) })],
  [form(`finding:\\s+(\\S+)\\s+raised\\s+${TIME}\\s+(blocking|non-blocking)\\s+(\\S.*)`),
    (m) => ({ kind: 'finding-raised', id: m[1], time: m[2], blocking: m[3].toLowerCase() === 'blocking', text: m[4].trim() })],
  [form(`finding:\\s+(\\S+)\\s+cleared\\s+${TIME}\\s+(\\S.*)`),
    (m) => ({ kind: 'finding-cleared', id: m[1], time: m[2], evidence: m[3].trim() })],
  [form(`ruling:\\s+(\\S+)\\s+${TIME}\\s+(\\S.*)`),
    (m) => ({ kind: 'ruling', id: m[1], time: m[2], text: m[3].trim() })],
  [form(`alarm:\\s+(round|time)\\s+fired\\s+${TIME}\\s+count\\s+(\\d+)`),
    (m) => ({ kind: 'alarm', which: m[1].toLowerCase(), time: m[2], count: num(m[3]) })],
  [form(`question:\\s+(\\S+)\\s+(opened|answered)\\s+${TIME}\\s+(\\S.*)`),
    (m) => ({ kind: `question-${m[2].toLowerCase()}`, id: m[1], time: m[3], text: m[4].trim() })],
  // E15-D1: a relay between an orchestrator's lanes and its owner, the ref one token (an inbox file).
  [form(`relay:\\s+${TIME}\\s+(\\S+)\\s+to\\s+(\\S+)\\s+(\\S+?)`),
    (m) => ({ kind: 'relay', time: m[1], from: m[2], to: m[3], ref: m[4] })],
  [form('auto-cycle:\\s+on\\s+cap\\s+(\\d+)\\s+tier\\s+(\\S+?)'), (m) => ({ kind: 'auto-cycle', sub: 'on', cap: num(m[1]), tier: m[2] }), AGENT],
  [form('auto-cycle:\\s+off'), () => ({ kind: 'auto-cycle', sub: 'off' }), AGENT],
  [form('auto-cycle:\\s+warned\\s+(\\S+)\\s+(\\S+?)'), (m) => ({ kind: 'auto-cycle', sub: 'warned', session: m[1], tier: m[2] })],
  [form('auto-cycle:\\s+cycle\\s+(\\d+)\\s+tree\\s+([0-9a-f]+)'), (m) => ({ kind: 'auto-cycle', sub: 'cycle', n: num(m[1]), hash: m[2] })],
  [form('auto-cycle:\\s+ready'), () => ({ kind: 'auto-cycle', sub: 'ready' }), AGENT],
  // A hook's R7, R8 or R9 line ends with ` [session <id>]` (pausedLine, appendPaused); every other line carries none.
  // A carriage return or a Unicode line or paragraph separator ends the reason, and the text after it runs only to the
  // next one, as TAIL read a line before the tag; the tag is only spaces or tabs from the reason, so a tag after or
  // across a break is not read as one. An old record or an agent's line can hold one; pausedLine never writes one.
  [form('auto-cycle paused:\\s+(\\S.*?)(?:[ \\t]+\\[session[ \\t]+([^\\s\\]]+)\\])?[ \\t]*(?:[\\r\\u2028\\u2029].*)?', ''), (m) => ({ kind: 'auto-cycle', sub: 'paused', reason: m[1].trim(), session: m[2] ?? null }), AGENT],
]

/** `wrapper: <name>`, key in any case, as a list item or bare, optionally bold. The value is the first
 *  whitespace-delimited token after the key with backticks, `**`, a `doctrine:` prefix and a trailing period, comma
 *  or semicolon stripped: the E7 drive kit's line `Wrapper: doctrine:doctrine-code. Opened 2026-09-20T09:00:00Z.` reads
 *  `doctrine-code`. */
const WRAPPER_LINE = /^(?:-\s+)?(?:\*\*)?wrapper:\s*(?:\*\*)?\s*(\S+)/i
export const wrapperValue = (tok) => tok.replace(/[`*]/g, '').replace(/^doctrine:/i, '').replace(/[.,;]+$/, '') || null

/**
 * `{ entries, state, wrapper }`. `entries` is every line that parses as a form, in file order, each
 * `{ kind, line, ...fields }` with `line` 1-based. A state entry carries `raw`, the line as written, and `value`,
 * what follows the key with every `**` removed, so `- **State: Open.** limiter phase.` and `**State:** Open` both
 * read `Open`. `state` is the last state entry or null: where a record
 * carries more than one state line the last is current (hub step 5). `wrapper` is the last wrapper line's
 * value or null, the last for the same reason: a record is corrected by appending.
 */
export function parseRecord(text) {
  const entries = []
  let state = null, wrapper = null
  String(text ?? '').split('\n').forEach((raw, i) => {
    const l = raw.trim()
    const line = i + 1
    if (STATE_LINE.test(l)) {
      state = { kind: 'state', line, raw: l, value: l.replace(STATE_LINE, '').replace(/\*\*/g, '').trim() }
      entries.push(state)
      return
    }
    const w = WRAPPER_LINE.exec(l)
    if (w) { wrapper = wrapperValue(w[1]); return }
    for (const [re, fields, agent] of FORMS) {
      const m = re.exec(l) || (agent ? re.exec(unwrapLine(l)) : null)
      if (m) { entries.push({ ...fields(m), line }); return }
    }
  })
  return { entries, state, wrapper }
}

// The kickoff chain's readers (doctrine-backup's kickoff line, a handoff's header lines, the state a live phase
// reads), here rather than in dctr-kickoff.mjs so the band, a hooks module that cannot import node:*, reads with them too.

/** The `handoff:` path from the first line of `## Next Session Kickoff` that has the machine shape
 *  `handoff: <path> | state: <word>` (doctrine-backup), backticks stripped, or null for `none`, for no
 *  kickoff section, and for a kickoff with no such line: a `handoff:` line without its `| state:` half is not
 *  the machine line and selects nothing. */
export function kickoffHandoff(memoryText) {
  const lines = String(memoryText ?? '').split('\n')
  const at = lines.findIndex((l) => /^##\s+Next Session Kickoff\s*$/i.test(l.trim()))
  if (at < 0) return null
  for (const l of lines.slice(at + 1)) {
    if (/^##\s/.test(l)) return null
    const m = /^handoff:\s*`?([^`|\s]+)`?\s*\|\s*state:/i.exec(l.trim())
    if (m) return m[1].toLowerCase() === 'none' ? null : m[1]
  }
  return null
}

/** The header lines of a handoff, above its first `##` section (doctrine step 5, doctrine-handoff step 3),
 *  whether they sit above or below the file's `#` title. Each value is the first word after the key, as the hub
 *  states the forms: backticks, quotes, `*` and a trailing comma, semicolon or period stripped; for `record:` a
 *  trailing `:<line>` cut off too; `wrapper:` read as a record's wrapper line is. The first line for each key wins.
 *  A key may be bold or a list item. Each null when absent. */
export function handoffHeader(text) {
  const out = { phase: null, record: null, wrapper: null }
  for (const raw of String(text ?? '').split('\n')) {
    if (/^##\s/.test(raw.trim())) break
    const m = /^(?:-\s+)?(?:\*\*)?(phase|record|wrapper)(?:\*\*)?:(?:\*\*)?\s*(.*)$/i.exec(raw.trim())
    if (!m) continue
    const key = m[1].toLowerCase(), v = m[2].trim()
    if (out[key] !== null) continue
    const tok = v.split(/\s+/)[0].replace(/[`'"*]/g, '').replace(/[.,;]+$/, '')
    if (key === 'phase') {
      out.phase = tok || null
    } else if (key === 'record') {
      out.record = tok.replace(/:\d+$/, '') || null
    } else {
      out.wrapper = wrapperValue(tok)
    }
  }
  return out
}

/** The state the restore hook acts on: `Open` or `Blocked` as the first word of a state entry's value, else
 *  null (scope choice SC1: any other state injects nothing). */
export const restoreState = (value) => /^(Open|Blocked)\b/i.exec(value || '')?.[1] || null

/** A `## ` section heading, the line that ends a project or epic file's header (plugins/doctrine/skills/doctrine-project/formats.md). */
export const SECTION_LINE = /^## (.+)$/

/** The header of a project or epic file: its `# ` title and the `<Key>: <value>` lines above the first `## ` section,
 *  each with its 1-based line, a repeated key keeping its last. The one reader of those lines, used by
 *  dctr-project.mjs's parseDoc and dctr-run.mjs's runRoot, so the two never name different Records. */
export function docHeader(text) {
  const head = { title: null, headers: Object.create(null) }
  const lines = String(text).split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = i + 1, t = lines[i].trimEnd()
    if (SECTION_LINE.test(t)) break
    if (!head.title && /^# /.test(t)) { head.title = { text: t.slice(2).trim(), line }; continue }
    const h = /^([A-Za-z][A-Za-z ]*):\s?(.*)$/.exec(t)
    if (h) head.headers[h[1]] = { value: h[2].trim(), line }
  }
  return head
}
