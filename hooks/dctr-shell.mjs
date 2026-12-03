// The round guard's decision, the shell lexer it reads commands with, and the symlink walk.
// Moved out of dctr-lib.mjs, which re-exports what it exported (e20-split).
import os from 'node:os'
import path from 'node:path'
import { parseRecord } from './dctr-record.mjs'

/** Whether a filesystem error means only that the path is not there yet: ENOENT, or ENOTDIR where a parent is a file. */
export const notThere = (e) => e?.code === 'ENOENT' || e?.code === 'ENOTDIR'

// The round guard (issue #62, phase visibility-62, R1 and R7-R9): a PreToolUse decision over one tool call that may
// write a round line into a run record. Pure; dctr-roundguard.mjs reads the record and holds the latch.

const ISO_PLACEHOLDER = '2000-01-01T00:00:00Z'

/** What a text reads as once the shell has expanded it: every `$(...)` replaced innermost first until none is
 *  left (so a quoted date format inside one, or `$(basename "$(pwd)")`, goes whole), then every backtick, `${...}`,
 *  `$VAR` and printf `%s`, each by an ISO time, which reads as a round line's time and as its revision: the hub tells
 *  an orchestrator to read the time from the host clock as it writes, so `$(date -u ...)` is the usual shape, and a
 *  seat has written `printf -- '- round: 1 closed %s at <sha> ...' "$T"`. */
function expandShell(t) {
  for (let prev; prev !== t;) { prev = t; t = t.replace(/\$\([^()]*\)/g, ISO_PLACEHOLDER) }
  return t.replace(/`[^`]*`|\$\{[^}]*\}|\$[A-Za-z_]\w*|%s/g, ISO_PLACEHOLDER)
}

/** `\n` and `\t` as printf and echo -e write them. */
const decodeEscapes = (t) => t.replace(/\\n/g, '\n').replace(/\\t/g, '\t')

/**
 * The one pass that reads a Bash command's shell syntax for the round guard. It returns
 *   segments   the shell code split on ; & | newlines and subshell parens, each an array of words with quotes and
 *              backslashes removed and `#` comments dropped; a `$(...)` or backtick run stays whole inside its word,
 *   payloads   every heredoc body (`<<WORD`, `<<'WORD'`, `<<"WORD"`, `<<-WORD`, WORD any run such as END-RECORD) and
 *              every quoted string's text, with `\n` and `\t` decoded as printf and echo -e write them, and in a heredoc
 *              body `\\`, `\$` and `` \` `` unescaped first, as the shell does where the delimiter is unquoted (a quoted
 *              one writes the backslash, and the path beside it is read all the same),
 *   redirects  `{ path, seg }`, `seg` the index of the segment it sits in: each `>`, `>>` or `>|` target with no fd
 *              number (so not `1>>` or `&>>`), pushed as it is read, then, when a segment whose command is `tee`
 *              ends, every later word of it not starting with `-`, which takes in a redirect operator and its target
 *              too. So a `>` target comes before the tee arguments of its own segment.
 * A here-string (`<<<`) opens no heredoc, and neither does a `<<` inside an arithmetic `(( ))`.
 * ponytail: a heredoc or a quoted string inside `$(...)` or backticks is not read (the run is copied whole into its
 * word), a here-document's body after `\` line continuations is read as written, and `tee a.md > b.md` names b.md as
 * the record, since its `>` target is pushed first (no capture writes that form).
 */
export function lexShell(command) {
  const s = String(command ?? ''), segments = [], payloads = [], redirects = []
  let words = [], word = null, pending = [], redirectNext = false, i = 0
  const add = (t) => { word = (word ?? '') + t }
  const end = () => {
    if (word === null) return
    if (redirectNext) redirects.push({ path: word, seg: segments.length })
    words.push(word); word = null; redirectNext = false
  }
  const cut = () => {
    end()
    const a = commandWords(words)
    if (a[0] === 'tee') redirects.push(...a.slice(1).filter((w) => !w.startsWith('-')).map((w) => ({ path: w, seg: segments.length })))
    if (words.length) segments.push(words)
    words = []; redirectNext = false
  }
  // The end of a `$(...)` or backtick run starting at j, its quotes and parens its own.
  const sub = (j) => {
    if (s[j] === '`') { const k = s.indexOf('`', j + 1); return k < 0 ? s.length : k + 1 }
    let k = j + 2
    for (let depth = 1; k < s.length && depth; k++) {
      const c = s[k]
      if (c === '\\') k++
      else if (c === "'") { const e = s.indexOf("'", k + 1); k = e < 0 ? s.length : e }
      else if (c === '"') { for (k++; k < s.length && s[k] !== '"'; k++) if (s[k] === '\\') k++ }
      else if (c === '(') depth++
      else if (c === ')') depth--
    }
    return k
  }
  while (i < s.length) {
    const c = s[i]
    if (c === '\\') { if (s[i + 1] !== '\n') add(s[i + 1] ?? ''); i += 2; continue }
    if (c === "'" || (c === '$' && s[i + 1] === "'")) {
      let j = i + (c === '$' ? 2 : 1), text = ''
      for (; j < s.length && s[j] !== "'"; j++) { if (c === '$' && s[j] === '\\') text += s[j++]; text += s[j] ?? '' }
      add(text); payloads.push(decodeEscapes(text)); i = j + 1; continue
    }
    if (c === '"') {
      let j = i + 1, text = ''
      while (j < s.length && s[j] !== '"') {
        if (s[j] === '\\') { if (!'"\\$`\n'.includes(s[j + 1])) text += '\\'; if (s[j + 1] !== '\n') text += s[j + 1] ?? ''; j += 2 }
        else if (s[j] === '`' || (s[j] === '$' && s[j + 1] === '(')) { const k = sub(j); text += s.slice(j, k); j = k }
        else text += s[j++]
      }
      add(text); payloads.push(decodeEscapes(text)); i = j + 1; continue
    }
    if (c === '`' || (c === '$' && s[i + 1] === '(')) { const k = sub(i); add(s.slice(i, k)); i = k; continue }
    if (c === '#' && word === null) { while (i < s.length && s[i] !== '\n') i++; continue }
    if (c === '\n') {
      cut(); i++
      for (const h of pending) {
        const body = []
        while (i < s.length) {
          const nl = s.indexOf('\n', i), line = s.slice(i, nl < 0 ? s.length : nl)
          i = nl < 0 ? s.length : nl + 1
          if ((h.dash ? line.replace(/^\t+/, '') : line) === h.delim) break
          body.push(line)
        }
        payloads.push(decodeEscapes(body.join('\n').replace(/\\([\\$`])/g, '$1')))
      }
      pending = []
      continue
    }
    if (c === '>' || (c === '&' && s[i + 1] === '>')) {
      const fd = /^\d+$/.test(word ?? '') ? word : ''
      if (fd) word = null
      end()
      const op = /^&?>>?[&|]?/.exec(s.slice(i))[0]
      words.push(fd + op); i += op.length
      redirectNext = !fd && /^>>?\|?$/.test(op)
      continue
    }
    if (s.startsWith('<<<', i)) { end(); words.push('<<<'); i += 3; continue }
    if (c === '(' && s[i + 1] === '(' && word === null) { cut(); const k = sub(i); words.push(s.slice(i, k)); i = k; continue }
    if (c === '<' && s[i + 1] === '<') {
      end(); i += 2
      const dash = s[i] === '-'
      if (dash) i++
      while (s[i] === ' ' || s[i] === '\t') i++
      let delim = '', q = null
      for (; i < s.length; i++) {
        const d = s[i]
        if (!q && (/\s/.test(d) || ';&|()<>'.includes(d))) break
        if (q ? d === q : d === "'" || d === '"') { q = q ? null : d; continue }
        if (d === '\\' && !q) { delim += s[++i] ?? ''; continue }
        delim += d
      }
      words.push(dash ? '<<-' : '<<', delim)
      pending.push({ delim, dash })
      continue
    }
    if (';&|()'.includes(c)) { cut(); i++; continue }
    if (/\s/.test(c)) { end(); i++; continue }
    add(c); i++
  }
  cut()
  return { segments, payloads, redirects }
}

/** A segment's words from its command's own name on, past the assignments and keywords before it. */
const commandWords = (w) => w.slice(w.findIndex((x) => !/^(?:[A-Za-z_]\w*=.*|then|do|else|elif|if|while|until|!|\{|time)$/.test(x)) >>> 0)

/** The candidate round lines in some texts: from each `round:` to the end of its line, with trailing quote, paren and
 *  backslash characters stripped, and the same cut at the first quote after it, so `Path("r.md").write_text("round:
 *  ...\n")` yields the line. The parser in dctr-record.mjs judges each one. */
function roundCandidates(texts) {
  const out = []
  for (const t of texts.map((x) => String(x ?? ''))) for (const m of t.matchAll(/round:/gi)) {
    const line = t.slice(m.index).split('\n')[0]
    for (const c of [line, line.split(/["']/)[0]]) out.push(c.replace(/["'()\\\s]+$/, ''))
  }
  return out
}

/** The texts a Bash command writes or runs, as lexShell reads it: every payload, then each code segment's words
 *  joined by a space. */
const bashTexts = (lex) => [...lex.payloads, ...lex.segments.map((w) => w.join(' '))]

/** Where a lexed Bash command writes its record and what its relative paths resolve against: `record`, the first
 *  `>>`, `>` or `tee` target ending `.md` with no `$` or backtick in it, and `cwd`, the call's cwd moved by the one
 *  literal `cd <dir>` (absolute, or relative to the call's cwd) in a segment before that target, or anywhere in the
 *  command when it names none. `cwd` is null when the base cannot be known: a cd there whose argument holds `$` or a
 *  backtick, `cd -`, `cd ~...`, a bare `cd`, a cd with an option, or more than one cd. */
function bashWrite(lex, cwd) {
  const r = lex.redirects.find((x) => x.path.endsWith('.md') && !/[$`]/.test(x.path))
  const cds = lex.segments.slice(0, r ? r.seg : lex.segments.length).map(commandWords).filter((a) => a[0] === 'cd')
  const known = cds.length === 0 || (cds.length === 1 && cds[0].length === 2 && !/^[-~]|[$`]/.test(cds[0][1]))
  return { record: r?.path ?? null, cwd: !known ? null : cds.length ? path.resolve(cwd, cds[0][1]) : cwd }
}

/** The record a tool call writes into: Write and Edit name it; a Bash command names it as bashWrite reads it, `~/`
 *  expanded and a relative one resolved against the command's own base. Null when the command names none it can
 *  read (a target built from a shell expansion included) or its base cannot be known. */
export function roundGuardTarget(tool, input, { cwd = '/', home = '/' } = {}, lex) {
  if (tool === 'Write' || tool === 'Edit') return typeof input?.file_path === 'string' ? input.file_path : null
  if (tool !== 'Bash') return null
  const w = bashWrite(lex, cwd), p = w.record
  if (!p || w.cwd === null) return null
  return path.resolve(w.cwd, p.startsWith('~/') ? path.join(home, p.slice(2)) : p)
}

/** The real path of an absolute path, every symlink followed component by component the way the kernel walks it:
 *  the prefix walked so far is always real, `.` is skipped, `..` drops the real prefix's last component, a link's
 *  target is put back on the front of the queue (an absolute target restarts at `/`), and a component that does not
 *  exist is kept as written and the walk goes on, so a link whose target is gone (a wiped scratchpad) is still
 *  followed. `lstat(p)` returns a stat with isSymbolicLink() or throws, `readlink(p)` returns the target; after `max`
 *  links (40 by default) a link is kept as written, so a cycle ends. With `strict`, an error that is not notThere throws
 *  instead of reading as a missing component. */
export function followLinks(p, { lstat, readlink, strict = false, max = 40 }) {
  const queue = String(p).split('/')
  let real = '/'
  for (let hops = 0; queue.length;) {
    const c = queue.shift()
    if (c === '' || c === '.') continue
    if (c === '..') { real = path.dirname(real); continue }
    const next = path.join(real, c)
    let target = null
    try { if (hops < max && lstat(next).isSymbolicLink()) target = readlink(next) } catch (e) { if (strict && !notThere(e)) throw e /* else missing: kept as written */ }
    if (target === null) { real = next; continue }
    hops++
    if (target.startsWith('/')) real = '/'
    queue.unshift(...target.split('/'))
  }
  return real
}

/** The gate-shaped paths in a text (R8, rulings V3BMECH and PATHEXT): every path-like token ending `.out`, `.output`
 *  or `.result` (the gate transcript and its result file), and for one ending `.result` the stem it belongs to too, so
 *  `gate.log.result` also names `gate.log`. `~/` is expanded to `home`, a leading `$TMPDIR` or `${TMPDIR}` to
 *  `tmpdir`, and a relative one resolved against `cwd`; a token still holding a `$` after that is dropped. Each is
 *  `{ written, abs }`.
 *  ponytail: a transcript named only without one of those suffixes (a launch command's `gate.log` with no `.result`
 *  beside it) is not seen, and neither is one behind any other expansion (`$HOME/r/g.out`, `${RUN}/g2.out`). */
export function gatePaths(text, { home = '/', cwd = '/', tmpdir = os.tmpdir() } = {}) {
  const out = []
  for (const m of String(text ?? '').matchAll(/[^\s'"`<>()|;,*[\]=]+/g)) {
    const written = m[0].replace(/[.:]+$/, '')
    if (!/\.(?:out|output|result)$/.test(written) || written.includes('://')) continue
    for (const w of written.endsWith('.result') ? [written, written.slice(0, -'.result'.length)] : [written]) {
      const p = w.startsWith('~/') ? path.join(home, w.slice(2)) : w.replace(/^\$(?:TMPDIR|\{TMPDIR\})(?=\/)/, tmpdir)
      if (p.includes('$')) continue
      out.push({ written: w, abs: path.resolve(cwd, p) })
    }
  }
  return out
}

/** Whether a lexed Bash command runs dctr-token.mjs: a code segment whose command word (past assignments and
 *  keywords) is `node` and a later word ends `dctr-token.mjs`, or whose command word is `dctr` (bare or a path ending
 *  /dctr) and whose next word is `token`, the runtime command the skills name. A comment, a heredoc body or a quoted argument to
 *  another command is not code, so naming the script there is not a publish. */
export function runsToken(lex) {
  return lex.segments.some((w) => {
    const a = commandWords(w)
    return (/(?:^|\/)node$/.test(a[0] ?? '') && a.slice(1).some((x) => x.endsWith('dctr-token.mjs'))) || (/(?:^|\/)dctr$/.test(a[0] ?? '') && a[1] === 'token')
  })
}

/**
 * The round guard's decision for one PreToolUse call. `recordText` is the target record as it stands on disk, or null
 * when it is missing or unreadable (judged on the incoming text alone). `env` carries what a pure function cannot
 * read: `tmpDirs` (the directories that die with the session: `/tmp` and `os.tmpdir()`), `tmpdir` (what `$TMPDIR`
 * expands to), `home`, `cwd`, `pluginRoot`, and `resolve`, applied to each gate path's absolute form before it is judged
 * (default path.resolve; the hook passes followLinks over the filesystem, so a link into /tmp is seen). A Bash
 * command's relative paths, its record's and every gate path's in it and in the record, resolve against the base
 * bashWrite reads (the cwd moved by one literal `cd`); where that base cannot be known the record is not named and
 * the incoming text's paths resolve against `cwd`.
 *
 * A call writes a round line when it is Bash, or Write or Edit on a path ending `.md`, and a line it writes parses as a
 * round line (dctr-record.mjs; a Bash command is read through lexShell, every payload and code segment once the
 * shell's expansions are replaced) that the record on disk does not already carry: a Write that rewrites the whole
 * record, or an Edit whose new_string repeats its context, re-writes old rounds and is not a new round. That filter
 * reads payloads (heredoc bodies, quoted strings); a round line echoed into the record also reaches the code-segment
 * reading with its redirect attached, so re-echoing a round the record already carries counts as a new one (refused
 * once; no capture writes that form). Where it writes
 * one it is refused when the call does not run dctr-token.mjs (a Write or Edit never can), and for each gate-shaped
 * path (gatePaths) in the record or the incoming text that resolves under a tmp dir: one in the incoming text is told
 * to use a durable path, one only in the record to append a correction, never an edit. `round` is the highest new
 * round's n.
 * ponytail: what the shell decides at run time is not read. A round line the shell assembles from pieces (`printf '%s
 * closed %s' round: ...`; a `%s` standing for its time or revision is read), an expansion inside the round, blockers or
 * alarm number, and a write inside `$(...)` or
 * `bash -c '...'` are not seen as a round write; `false && node .../dctr-token.mjs`, `node --version
 * .../dctr-token.mjs` and a quoted checkout path holding whitespace count as a publish, and one inside `$(...)` does
 * not. A `..` in a gate path as written is collapsed before its links are followed (path.resolve); a cd inside a
 * subshell is read as moving the base, and a `pushd` as not moving it.
 */
export function roundGuardDecision(tool, input, recordText, env = {}) {
  const none = { refuse: false, reasons: [], round: null, target: null }
  if (!input || !['Bash', 'Write', 'Edit'].includes(tool)) return none
  const lex = tool === 'Bash' ? lexShell(input.command) : null
  const target = roundGuardTarget(tool, input, env, lex)
  if (tool !== 'Bash' && !String(target ?? '').endsWith('.md')) return none
  const texts = lex ? bashTexts(lex) : [tool === 'Write' ? input.content : input.new_string]
  const known = new Set(roundCandidates([recordText]))
  const rounds = roundCandidates(lex ? texts.map(expandShell) : texts).filter((l) => !known.has(l))
    .flatMap((l) => parseRecord(l).entries).filter((e) => e.kind === 'round')
  if (!rounds.length) return none
  const round = Math.max(...rounds.map((e) => e.n))
  const reasons = []
  const publish = `write the round line and run \`dctr token <round> <exit-count> <valve>\` (the runtime's \`node ${env.pluginRoot || '<plugin-root>'}/hooks/dctr-token.mjs\`) in ONE Bash call (doctrine step 5)`
  if (tool !== 'Bash') reasons.push(`round ${round}'s line is written with the ${tool} tool, which cannot run dctr-token.mjs, so the counters are never published: ${publish}`)
  else if (!runsToken(lex)) reasons.push(`round ${round}'s line is written in a call that does not run dctr-token.mjs, so the counters are never published: ${publish}`)
  const dirs = [...new Set((env.tmpDirs || ['/tmp']).map((d) => path.resolve(d)))]
  const resolve = env.resolve || path.resolve
  const cwd = (lex && bashWrite(lex, env.cwd || '/').cwd) ?? (env.cwd || '/')
  const opts = { home: env.home || '/', cwd, tmpdir: env.tmpdir || dirs[dirs.length - 1] }
  const incoming = gatePaths(texts.join('\n'), opts), inText = new Set(incoming.map((g) => g.abs)), seen = new Set()
  for (const g of [...incoming, ...gatePaths(recordText, opts)]) {
    if (seen.has(g.abs)) continue
    seen.add(g.abs)
    const real = resolve(g.abs)
    const dir = dirs.find((d) => real === d || real.startsWith(d.endsWith('/') ? d : `${d}/`))
    if (!dir) continue
    const where = `${g.written}${real === g.written ? '' : ` (resolves to ${real})`} lies under ${dir}, which dies with the session; `
    reasons.push(where + (inText.has(g.abs)
      ? 'record the gate transcript at a durable path (doctrine step 3)'
      : 'append a correction line to the record naming a durable path for that gate transcript, and never edit the earlier line (the record is append-only, doctrine step 5)'))
  }
  return { refuse: reasons.length > 0, reasons, round, target }
}

/** The deny reason the hook prints for a refusing decision. */
export const roundGuardReason = (d) =>
  `doctrine round guard: ${d.reasons.join('; ')}. Fix it and repeat the write; this guard refuses round ${d.round} once.`
