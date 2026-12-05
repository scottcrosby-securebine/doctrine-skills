// node:test suite over hooks/dctr-shell.mjs: each export tested at its own seam, each refusal or positive case beside
// its known-good twin. Pure: no tmp dir, no process, no herdr; followLinks walks a fake filesystem and gatePaths and
// roundGuardDecision are handed their tmp dirs. Every module-scope table, emptied, trips a test. Titles say what lexShell
// reads, words, quotes and heredoc bodies as it splits them; that differs from bash on forms no test here pins (a
// non-breaking space, case...esac inside "$(...)", printf '\\n', <<"END\$", a newline inside a quoted assignment).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  notThere, lexShell, roundGuardTarget, followLinks, gatePaths, runsToken, roundGuardDecision, roundGuardReason,
} from './dctr-shell.mjs'

const LINE = (n) => `- round: ${n} closed 2026-10-14T10:00:00Z at abc1234 blockers 0 alarm 0`
const TOKEN = (n) => `node /p/hooks/dctr-token.mjs ${n} 0 0`
const ENV = { tmpDirs: ['/tmp', '/var/tmpx'], home: '/home/u', cwd: '/home/u/r', pluginRoot: '/p' }
const REC = '/home/u/r/.doctrine/records/r.md'
const bash = (command) => ['Bash', { command }]
const decide = ([tool, input], recordText = null, env = ENV) => roundGuardDecision(tool, input, recordText, env)
// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
const refuses = (d, ...has) => {
  assert.equal(d.refuse, true, JSON.stringify(d))
  for (const h of has) assert.ok(d.reasons.some((r) => r.includes(h)), `no reason holds "${h}": ${JSON.stringify(d.reasons)}`)
}
const allows = (d) => { assert.equal(d.refuse, false, JSON.stringify(d)); assert.deepEqual(d.reasons, []) }
const errno = (code) => Object.assign(new Error(code), { code })

// The tool calls the decision is handed, each defective one beside its twin.
const kitCmd = (dir) => bash(`cd ${dir}\nT=$(date -u +%Y-%m-%dT%H:%M:%SZ)\ncat >> .doctrine/records/truncate.md <<EOF\n- gate .doctrine/records/gate-r1.out.result\n- round: 1 closed $T at abc1234 blockers 0 alarm 0\nEOF\n${TOKEN(1)}`)
const F = {
  bashNoToken: bash(`echo '${LINE(3)}' >> ${REC}`),
  bashToken: bash(`echo '${LINE(3)}' >> ${REC} && ${TOKEN(3)}`),
  writeMd: ['Write', { file_path: REC, content: `# r\n${LINE(2)}\n` }],
  writeMjs: ['Write', { file_path: '/home/u/r/x.mjs', content: `${LINE(2)}\n` }],
  writeMdMjs: ['Write', { file_path: '/home/u/r/doc.md.mjs', content: `${LINE(2)}\n` }],
  editMd: ['Edit', { file_path: REC, old_string: LINE(1), new_string: `${LINE(1)}\n${LINE(2)}` }],
  editTs: ['Edit', { file_path: '/home/u/r/x.ts', old_string: 'a', new_string: LINE(2) }],
  rewrite: ['Write', { file_path: REC, content: `# r\n${LINE(1)}\n${LINE(2)}\nmore prose\n` }],
  dateQuoted: bash(`echo "- round: 3 closed $(date -u +"%Y-%m-%dT%H:%M:%SZ") at abc1234 blockers 0 alarm 0" >> ${REC}`),
  dateQuotedToken: bash(`echo "- round: 3 closed $(date -u +"%Y-%m-%dT%H:%M:%SZ") at abc1234 blockers 0 alarm 0" >> ${REC} && ${TOKEN(3)}`),
  nested: bash(`echo "- round: 3 closed $(date -u +%FT%TZ) at $(basename "$(pwd)") blockers 0 alarm 0" >> ${REC}`),
  nestedToken: bash(`echo "- round: 3 closed $(date -u +%FT%TZ) at $(basename "$(pwd)") blockers 0 alarm 0" >> ${REC} && ${TOKEN(3)}`),
  printfFmtNoToken: bash(`T=$(date -u +%Y-%m-%dT%H:%M:%SZ) && printf -- '- Publish failed: denied.\\n- round: 1 closed %s at abc1234 blockers 0 alarm 0\\n' "$T" >> ${REC}`),
  printfFmtToken: bash(`T=$(date -u +%Y-%m-%dT%H:%M:%SZ) && printf -- '- round: 1 closed %s at abc1234 blockers 0 alarm 0\\n' "$T" >> ${REC} && ${TOKEN(1)}`),
  printfFmtRev: bash(`REV=abc1234 && printf -- '- round: 1 closed %s at %s blockers 0 alarm 0\\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$REV" >> ${REC}`),
  printfFmtRevToken: bash(`REV=abc1234 && printf -- '- round: 1 closed %s at %s blockers 0 alarm 0\\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$REV" >> ${REC} && ${TOKEN(1)}`),
  inTextGate: bash(`echo '${LINE(3)} gate /tmp/g.output' >> ${REC} && ${TOKEN(3)}`),
  inTextHome: bash(`echo '${LINE(3)} gate /home/u/r/g.output' >> ${REC} && ${TOKEN(3)}`),
  inTextVar: bash(`echo '${LINE(3)} gate /var/tmpx/g.out' >> ${REC} && ${TOKEN(3)}`),
  inTextTmpOther: bash(`echo '${LINE(3)} gate /tmp-other/g.out' >> ${REC} && ${TOKEN(3)}`),
  inTextLink: bash(`echo '${LINE(3)} gate /home/u/r/link.out' >> ${REC} && ${TOKEN(3)}`),
  kitTmp: kitCmd('/tmp/k'),
  kitDurable: kitCmd('/home/u/fixture'),
  teeNoToken: bash(`printf '%s\\n' '${LINE(5)}' | tee -a ~/r/rec.md`),
}
// The record on disk the decision is handed.
const R = {
  tmpOut: '# r\n- gate: /tmp/x/gate.out exit=0\n',
  homeOut: '# r\n- gate: /home/u/r/gate.out exit=0\n',
  tmpJsonl: '# r\n- seat transcript /tmp/agent.jsonl\n',
  old12: `# r\n${LINE(1)}\n${LINE(2)}\n`,
  fresh: '# r\n',
}
// Every cd the reader does not take as one literal directory, each before an append to a relative record.
const UNKNOWN_CDS = ['cd "$D"', 'cd -', 'cd ~/proj', 'cd', 'cd /home/u/a && cd /home/u/b', 'cd -P /home/u/proj', 'cd /home/u/a /home/u/b', 'cd `pwd`']
// Each heredoc delimiter form, its body ending where the shell ends it.
const HEREDOCS = {
  quotedDash: { cmd: "cat <<'END-RECORD'\nbody\nEND-RECORD\nnext", segments: [['cat', '<<', 'END-RECORD'], ['next']], payloads: ['body'] },
  unquotedDash: { cmd: 'cat <<END-RECORD\nbody\nEND-RECORD\nnext', segments: [['cat', '<<', 'END-RECORD'], ['next']], payloads: ['body'] },
  backslashed: { cmd: 'cat <<E\\OF\nbody\nEOF\nnext', segments: [['cat', '<<', 'EOF'], ['next']], payloads: ['body'] },
  doubleQuoted: { cmd: 'cat <<"EOF"\nbody\nEOF\nnext', segments: [['cat', '<<', 'EOF'], ['next']], payloads: ['body'] },
  prefixLine: { cmd: 'cat <<EOF\nEOF.extra\nEOF\nnext', segments: [['cat', '<<', 'EOF'], ['next']], payloads: ['EOF.extra'] },
  twoLines: { cmd: 'cat <<EOF\na\nb\nEOF\nnext', segments: [['cat', '<<', 'EOF'], ['next']], payloads: ['a\nb'] },
  tabbed: { cmd: 'cat <<-EOF\n\tbody\n\tEOF\nnext', segments: [['cat', '<<-', 'EOF'], ['next']], payloads: ['\tbody'] },
}
// Forms holding << that open no heredoc, so the next line stays code.
const NO_HEREDOC = {
  hereString: { cmd: 'cat >> r.md <<< "x"\nnext', segments: [['cat', '>>', 'r.md', '<<<', 'x'], ['next']], payloads: ['x'] },
  arithmetic: { cmd: '(( x = 1<<2 ))\nnext', segments: [['(( x = 1<<2 )'], ['next']], payloads: [] },
}
// Commands that run dctr-token.mjs, and commands that only name it, run another dctr subcommand, or run node on another script.
const RUNS = [TOKEN(3), `X=1 ${TOKEN(3)}`, `if true; then node "/p/hooks/dctr-token.mjs" 3 0 0; fi`, 'dctr token 3 0 0', '"/c/doctrine/bin/dctr" token 3 0 0', '/usr/bin/node /p/hooks/dctr-token.mjs 3 0 0']
const NOT_RUNS = [
  `echo x # ${TOKEN(3)}`, `echo x # publish later; ${TOKEN(3)}`, `printf '${TOKEN(3)}'`, `printf '%s\\n' 'then && ${TOKEN(3)}'`,
  `echo "publish next; ${TOKEN(3)}"`, `cat <<'EOF'\n${TOKEN(3)}\nEOF`, `echo '${LINE(3)} via dctr-token.mjs'`, 'echo dctr token 3 0 0', 'dctr gate token out.txt -- true', 'node /p/hooks/other.mjs 3 0 0',
]
// Fake filesystems: `start` the path walked, `links` each link and its target as readlink returns it, `exists` the
// paths that exist (and so their parents); anything else is missing.
const FS = {
  up: { start: '/durable/gates/r1.out', links: { '/durable/gates/r1.out': 'hop/../r1.out', '/durable/gates/hop': '/tmp/s/nest' }, exists: ['/tmp/s/nest', '/tmp/s/r1.out'], real: '/tmp/s/r1.out' },
  back: { start: '/tmp/s/r1.out', links: { '/tmp/s/r1.out': '/tmp/s/hop/../r1.out', '/tmp/s/hop': '/durable/d/x' }, exists: ['/durable/d/x', '/durable/d/r1.out'], real: '/durable/d/r1.out' },
  chain: { start: '/a/x', links: { '/a/x': 'y', '/a/y': '/b/z' }, exists: ['/b/z'], real: '/b/z' },
  gone: { start: '/d/g.out', links: { '/d/g.out': 'h.out', '/d/h.out': '/tmp/gone/r1.out' }, exists: ['/d'], real: '/tmp/gone/r1.out' },
  plain: { start: '/e/./f/../g.out', links: {}, exists: ['/e/g.out'], real: '/e/g.out' },
}
const CYCLE = { start: '/c/p/f.out', links: { '/c/p': 'q', '/c/q': 'p' } }
const fakeFs = ({ links, exists = [] }) => ({
  lstat: (p) => {
    if (p in links) return { isSymbolicLink: () => true }
    if (exists.some((e) => e === p || e.startsWith(p + '/'))) return { isSymbolicLink: () => false }
    throw errno('ENOENT')
  },
  readlink: (p) => links[p],
})

test('notThere is true for ENOENT and ENOTDIR, and false for EIO, EACCES, ENOSPC, an Error with no code, null and undefined', () => {
  assert.equal(notThere(errno('ENOENT')), true)
  assert.equal(notThere(errno('ENOTDIR')), true)
  for (const e of [errno('EIO'), errno('EACCES'), errno('ENOSPC'), new Error('x'), null, undefined]) assert.equal(notThere(e), false)
})

test('lexShell drops the comment in echo a # b; c up to its newline, the ; in it included, and keeps the # in echo a#b', () => {
  assert.deepEqual(lexShell('echo a # b; c\nd'), { segments: [['echo', 'a'], ['d']], payloads: [], redirects: [] })
  assert.deepEqual(lexShell('echo a#b').segments, [['echo', 'a#b']])
})

test("lexShell reads 'a; b'x and pre'fix' as one word each and '' as an empty word, each quoted text a payload, and splits an unquoted echo a; b at the ;", () => {
  assert.deepEqual(lexShell("echo 'a; b'x | c"), { segments: [['echo', 'a; bx'], ['c']], payloads: ['a; b'], redirects: [] })
  assert.deepEqual(lexShell('echo a; b').segments, [['echo', 'a'], ['b']])
  assert.deepEqual(lexShell("echo pre'fix' '' tail"), { segments: [['echo', 'prefix', '', 'tail']], payloads: ['fix', ''], redirects: [] })
})

test('lexShell reads "a; b $(c "d")" as one word with its $(...) whole and "" as an empty word, each text a payload, and r.md as the >> target', () => {
  assert.deepEqual(lexShell('echo "a; b $(c "d")" >> r.md'),
    { segments: [['echo', 'a; b $(c "d")', '>>', 'r.md']], payloads: ['a; b $(c "d")'], redirects: [{ path: 'r.md', seg: 0 }] })
  assert.deepEqual(lexShell('echo "" x'), { segments: [['echo', '', 'x']], payloads: [''], redirects: [] })
})

test('lexShell decodes \\n and \\t in a single-quoted printf payload and a double-quoted echo -e payload, and leaves each word as written', () => {
  assert.deepEqual(lexShell("printf 'a\\nb\\tc'"), { segments: [['printf', 'a\\nb\\tc']], payloads: ['a\nb\tc'], redirects: [] })
  assert.deepEqual(lexShell('echo -e "d\\ne\\tf"'), { segments: [['echo', '-e', 'd\\ne\\tf']], payloads: ['d\ne\tf'], redirects: [] })
})

test('lexShell reads node x; y in a quoted-delimiter heredoc body as a payload and no segment, with r.md as the >> target and next as the following segment', () => {
  assert.deepEqual(lexShell("cat >> r.md <<'EOF'\nnode x; y\nEOF\nnext"),
    { segments: [['cat', '>>', 'r.md', '<<', 'EOF'], ['next']], payloads: ['node x; y'], redirects: [{ path: 'r.md', seg: 0 }] })
})

test('lexShell unescapes \\\\, \\$ and \\` in an unquoted heredoc body', () => {
  assert.deepEqual(lexShell('cat <<EOF\nGate: \\`/tmp/x/r3.out\\` \\$HOME \\\\\nEOF').payloads, ['Gate: `/tmp/x/r3.out` $HOME \\'])
})

test('lexShell ends a heredoc body at its delimiter for each row of HEREDOCS: END-RECORD quoted and unquoted, "EOF", E\\OF, a two-line body, <<- with a tab-indented terminator, and not at the line EOF.extra', () => {
  for (const [name, h] of rows(HEREDOCS)) {
    const l = lexShell(h.cmd)
    assert.deepEqual({ segments: l.segments, payloads: l.payloads }, { segments: h.segments, payloads: h.payloads }, name)
  }
})

test('lexShell opens no heredoc for each row of NO_HEREDOC, the here-string <<< "x" and 1<<2 inside (( )), so next stays a segment', () => {
  for (const [name, h] of rows(NO_HEREDOC)) {
    const l = lexShell(h.cmd)
    assert.deepEqual({ segments: l.segments, payloads: l.payloads }, { segments: h.segments, payloads: h.payloads }, name)
  }
})

test('lexShell lists the redirect targets of these cases as it reads them: > x.md, >| z.md, >> w.md and a spaced 2 > r.md kept; 2> e.log, 1>> n.md, &>> v.md and a quoted 2 glued to > dropped; x2> kept; a tee\'s non-option words after its segment\'s > target', () => {
  assert.deepEqual(lexShell('echo a > x.md 2> e.log; echo b >| z.md; printf c | tee -a ~/r/rec.md y.md').redirects,
    [{ path: 'x.md', seg: 0 }, { path: 'z.md', seg: 1 }, { path: '~/r/rec.md', seg: 3 }, { path: 'y.md', seg: 3 }])
  assert.deepEqual(lexShell('echo d >> w.md 1>> n.md &>> v.md').redirects, [{ path: 'w.md', seg: 0 }])
  // A quoted digit before > is read as an fd number, as the lexer reads it (bash reads '2'>r.md as a stdout redirect).
  assert.deepEqual(lexShell("printf %s '2'>r.md").redirects, [])
  assert.deepEqual(lexShell('echo a x2>r.md').redirects, [{ path: 'r.md', seg: 0 }])
  assert.deepEqual(lexShell('echo 2 > r.md').redirects, [{ path: 'r.md', seg: 0 }])
  assert.deepEqual(lexShell('echo ok > log.txt >> rec.md').redirects, [{ path: 'log.txt', seg: 0 }, { path: 'rec.md', seg: 0 }])
  // The tee arguments take in the redirect operator and its target too.
  assert.deepEqual(lexShell('printf e | tee t.md > o.md').redirects,
    [{ path: 'o.md', seg: 1 }, { path: 't.md', seg: 1 }, { path: '>', seg: 1 }, { path: 'o.md', seg: 1 }])
})

test('runsToken is true for each RUNS row: node with the token script, after X=1, inside if/then, dctr token, a quoted dctr path, /usr/bin/node', () => {
  for (const c of rows(RUNS).map(([, c]) => c)) assert.equal(runsToken(lexShell(c)), true, c)
})

test('runsToken is false for each NOT_RUNS row: the token command after a # with or without a ; before it, inside a quoted printf or echo argument, in a heredoc body, echo dctr token, dctr gate token, and node on other.mjs', () => {
  for (const c of rows(NOT_RUNS).map(([, c]) => c)) assert.equal(runsToken(lexShell(c)), false, c)
})

test('roundGuardTarget returns file_path as given for Write, absolute or the relative r.md, and for Edit, and null for a Write with no file_path and for Read', () => {
  assert.equal(roundGuardTarget('Write', { file_path: REC }), REC)
  assert.equal(roundGuardTarget('Edit', { file_path: '/x/y.ts' }), '/x/y.ts')
  assert.equal(roundGuardTarget('Write', { file_path: 'r.md' }, ENV), 'r.md')
  assert.equal(roundGuardTarget('Write', {}), null)
  assert.equal(roundGuardTarget('Read', { file_path: REC }), null)
})

test('roundGuardTarget expands the tee target ~/r/rec.md, resolves >> rel.md against the cwd, and is null for >> "$R/r.md", >> `pwd`/r.md and >> r.txt', () => {
  const target = (c) => roundGuardTarget('Bash', { command: c }, ENV, lexShell(c))
  assert.equal(target(F.teeNoToken[1].command), '/home/u/r/rec.md')
  assert.equal(target('echo x >> rel.md'), '/home/u/r/rel.md')
  assert.equal(target('echo x >> "$R/r.md"'), null)
  assert.equal(target('echo x >> `pwd`/r.md'), null)
  assert.equal(target('echo x >> r.txt'), null)
})

test('roundGuardTarget resolves a Bash record against cd /home/u/proj and against the relative cd sub before it, and ignores cd /elsewhere after it', () => {
  const target = (c) => roundGuardTarget('Bash', { command: c }, ENV, lexShell(c))
  assert.equal(target(`cd /home/u/proj && cat >> .doctrine/records/e1.md <<EOF\n${LINE(3)}\nEOF`), '/home/u/proj/.doctrine/records/e1.md')
  assert.equal(target('cd sub && echo x >> a.md'), '/home/u/r/sub/a.md')
  assert.equal(target('echo x >> a.md; cd /elsewhere'), '/home/u/r/a.md')
})

test('roundGuardTarget is null, without throwing, for each UNKNOWN_CDS row before >> rec.md: cd "$D", cd -, cd ~/proj, a bare cd, two cds, cd -P, cd with two arguments, and cd `pwd`', () => {
  for (const cd of rows(UNKNOWN_CDS).map(([, c]) => c)) {
    const c = `${cd} && echo x >> rec.md`
    let t
    try { t = roundGuardTarget('Bash', { command: c }, ENV, lexShell(c)) } catch (e) { t = `threw ${e}` }
    assert.equal(t, null, cd)
  }
})

test("followLinks returns the real path for each FS row: a target's .. taken after the link before it, into /tmp and out of it, a relative then absolute chain, a link whose target is gone, and a path with . and .. and no links", () => {
  for (const [name, f] of rows(FS)) assert.equal(followLinks(f.start, fakeFs(f)), f.real, name)
})

test('followLinks on a two-link cycle reads 0 links with max 0, 3 with max 3 and 40 by default, then keeps the next link as written, ending on /c/q/f.out and /c/p/f.out', () => {
  // Past 200 lstat calls the fake answers missing, which ends any walk, so a walk with no cap stops and shows its count.
  const walk = (opts) => {
    let reads = 0, lstats = 0
    const f = fakeFs(CYCLE)
    const real = followLinks(CYCLE.start, { ...opts, lstat: (p) => { if (++lstats > 200) throw errno('ENOENT'); return f.lstat(p) }, readlink: (p) => { reads++; return f.readlink(p) } })
    return { reads, real }
  }
  const def = walk({}), three = walk({ max: 3 })
  assert.equal(walk({ max: 0 }).reads, 0)
  assert.equal(def.reads, 40)
  assert.equal(three.reads, 3)
  // Past the cap the next link is read as a plain component: 40 hops end back on p, 3 end on q.
  assert.equal(def.real, '/c/p/f.out')
  assert.equal(three.real, '/c/q/f.out')
})

test('followLinks in strict mode throws EIO and EACCES from lstat and EIO from readlink, keeps the path for those EIO cases outside strict mode, and keeps it for ENOENT and ENOTDIR in strict mode', () => {
  const failing = (code) => ({ lstat: () => { throw errno(code) }, readlink: () => null })
  assert.throws(() => followLinks('/a/b', { ...failing('EIO'), strict: true }), { code: 'EIO' })
  assert.equal(followLinks('/a/b', failing('EIO')), '/a/b')
  assert.equal(followLinks('/a/b', { ...failing('ENOENT'), strict: true }), '/a/b')
  assert.equal(followLinks('/a/b', { ...failing('ENOTDIR'), strict: true }), '/a/b')
  assert.throws(() => followLinks('/a/b', { ...failing('EACCES'), strict: true }), { code: 'EACCES' })
  // The error comes from readlink, past a link lstat reports.
  const badLink = { lstat: () => ({ isSymbolicLink: () => true }), readlink: () => { throw errno('EIO') } }
  assert.throws(() => followLinks('/a/b', { ...badLink, strict: true }), { code: 'EIO' })
  assert.equal(followLinks('/a/b', badLink), '/a/b')
})

test('gatePaths keeps /d/a.out, /d/b.output, /d/x.result with its stem /d/x and /d/c.log.result with /d/c.log, and drops .jsonl, .log, .out.bak, checkout and an http:// URL', () => {
  assert.deepEqual(gatePaths('see /d/a.out, /d/b.output. /d/c.log.result /d/x.result /d/y.jsonl /d/z.log /d/w.out.bak /d/checkout http://h/w.out', { tmpdir: '/t' }), [
    { written: '/d/a.out', abs: '/d/a.out' }, { written: '/d/b.output', abs: '/d/b.output' },
    { written: '/d/c.log.result', abs: '/d/c.log.result' }, { written: '/d/c.log', abs: '/d/c.log' },
    { written: '/d/x.result', abs: '/d/x.result' }, { written: '/d/x', abs: '/d/x' },
  ])
})

test('gatePaths resolves g/r.out against cwd, expands ~/ to home and a leading $TMPDIR/ or ${TMPDIR}/ to tmpdir, and drops $HOME/v.out, dir/$RUN/g.out, prefix/$TMPDIR/r.out and ${TMPDIR}.out', () => {
  assert.deepEqual(gatePaths('g/r.out ~/h.out $TMPDIR/t.out ${TMPDIR}/u.output $HOME/v.out dir/$RUN/g.out prefix/$TMPDIR/r.out ${TMPDIR}.out', { home: '/home/u', cwd: '/home/u/r', tmpdir: '/var/tmpx' }), [
    { written: 'g/r.out', abs: '/home/u/r/g/r.out' }, { written: '~/h.out', abs: '/home/u/h.out' },
    { written: '$TMPDIR/t.out', abs: '/var/tmpx/t.out' }, { written: '${TMPDIR}/u.output', abs: '/var/tmpx/u.output' },
  ])
})

test('an echo of round 3 into the record is refused naming the publish and the token script when the call does not run dctr-token.mjs, and allowed when it ends && node dctr-token.mjs', () => {
  const d = decide(F.bashNoToken), t = decide(F.bashToken)
  refuses(d, 'does not run dctr-token.mjs', 'ONE Bash call', '/p/hooks/dctr-token.mjs')
  assert.equal(d.round, 3)
  assert.equal(d.target, REC)
  allows(t)
  assert.equal(t.round, 3)
})

test('a round line written by Write or Edit to the record .md is refused naming its tool, and by Write to x.mjs or doc.md.mjs or Edit to x.ts is allowed with no round', () => {
  const w = decide(F.writeMd), e = decide(F.editMd)
  refuses(w, 'Write tool, which cannot run dctr-token.mjs', 'ONE Bash call')
  refuses(e, 'Edit tool, which cannot run dctr-token.mjs')
  assert.equal(w.round, 2)
  assert.equal(e.round, 2)
  for (const f of [F.writeMjs, F.editTs, F.writeMdMjs]) { const d = decide(f); allows(d); assert.equal(d.round, null) }
})

test('a Write of rounds 1 and 2 over a record holding both is allowed with no round, and over a record with no rounds is refused as round 2', () => {
  const same = decide(F.rewrite, R.old12), fresh = decide(F.rewrite, R.fresh)
  allows(same)
  assert.equal(same.round, null)
  refuses(fresh)
  assert.equal(fresh.round, 2)
})

test('a round 3 line whose time is $(date -u +"...") is read as round 3, refused without dctr-token.mjs and allowed with it', () => {
  const d = decide(F.dateQuoted), t = decide(F.dateQuotedToken)
  refuses(d, 'does not run dctr-token.mjs')
  assert.equal(d.round, 3)
  allows(t)
  assert.equal(t.round, 3)
})

test('a round 3 line whose revision is $(basename "$(pwd)") is read as round 3, refused without dctr-token.mjs and allowed with it', () => {
  const d = decide(F.nested), t = decide(F.nestedToken)
  refuses(d, 'does not run dctr-token.mjs')
  assert.equal(d.round, 3)
  allows(t)
  assert.equal(t.round, 3)
})

test('a round 1 line printf assembles with %s for its time, or for its time and revision, is refused without dctr-token.mjs and allowed with it', () => {
  const d = decide(F.printfFmtNoToken), t = decide(F.printfFmtToken), r = decide(F.printfFmtRev)
  refuses(d, 'does not run dctr-token.mjs')
  assert.equal(d.round, 1)
  allows(t)
  assert.equal(t.round, 1)
  refuses(r, 'does not run dctr-token.mjs')
  assert.equal(r.round, 1)
  const rt = decide(F.printfFmtRevToken)
  allows(rt)
  assert.equal(rt.round, 1)
})

test('a record naming /tmp/x/gate.out is refused with one reason, telling the orchestrator to append a correction, and one naming /home/u/r/gate.out or /tmp/agent.jsonl is allowed', () => {
  const d = decide(F.bashToken, R.tmpOut)
  refuses(d, '/tmp/x/gate.out lies under /tmp, which dies with the session', 'append a correction line', 'never edit the earlier line', 'doctrine step 5')
  assert.equal(d.reasons.length, 1)
  allows(decide(F.bashToken, R.homeOut))
  allows(decide(F.bashToken, R.tmpJsonl))
})

test('a gate path /tmp/g.output in the incoming text is refused, telling the call to record it at a durable path, with no correction instruction, and /home/u/r/g.output is allowed', () => {
  const d = decide(F.inTextGate)
  refuses(d, '/tmp/g.output lies under /tmp', 'record the gate transcript at a durable path (doctrine step 3)')
  assert.ok(!d.reasons.some((r) => r.includes('correction')), JSON.stringify(d.reasons))
  allows(decide(F.inTextHome))
})

test("the round guard judges the kit command's relative gate path under its cd base: refused under cd /tmp/k, allowed under cd /home/u/fixture with the call's cwd /tmp/w", () => {
  const tmp = decide(F.kitTmp), durable = decide(F.kitDurable, null, { ...ENV, cwd: '/tmp/w' })
  assert.equal(tmp.target, '/tmp/k/.doctrine/records/truncate.md')
  refuses(tmp, '.doctrine/records/gate-r1.out.result (resolves to /tmp/k/', 'record the gate transcript at a durable path')
  assert.equal(durable.target, '/home/u/fixture/.doctrine/records/truncate.md')
  allows(durable)
  assert.equal(durable.round, 1)
})

test('the round guard refuses /home/u/r/link.out when env.resolve maps it to /tmp/real/link.out, and allows it with no env.resolve', () => {
  const resolve = (p) => (p === '/home/u/r/link.out' ? '/tmp/real/link.out' : p)
  refuses(decide(F.inTextLink, null, { ...ENV, resolve }), '/home/u/r/link.out (resolves to /tmp/real/link.out) lies under /tmp')
  allows(decide(F.inTextLink))
})

test('the round guard refuses /var/tmpx/g.out under env.tmpDirs, allows /tmp-other/g.out, and allows /tmp/g.output when env.tmpDirs holds only /var/tmpx', () => {
  refuses(decide(F.inTextVar), '/var/tmpx/g.out lies under /var/tmpx')
  allows(decide(F.inTextTmpOther))
  allows(decide(F.inTextGate, null, { ...ENV, tmpDirs: ['/var/tmpx'] }))
})

test('roundGuardDecision returns the no-op decision for Read, for a Bash call with null input, and for echo hi into the record with no round line', () => {
  const none = { refuse: false, reasons: [], round: null, target: null }
  assert.deepEqual(roundGuardDecision('Read', { file_path: REC }, null, ENV), none)
  assert.deepEqual(roundGuardDecision('Bash', null, null, ENV), none)
  assert.deepEqual(decide(bash(`echo hi >> ${REC}`)), none)
})

test('roundGuardReason joins 1, 2, 3 or 4 reasons with ; and names the round it refuses once', () => {
  assert.equal(roundGuardReason({ reasons: ['a', 'b', 'c'], round: 7 }),
    'doctrine round guard: a; b; c. Fix it and repeat the write; this guard refuses round 7 once.')
  assert.equal(roundGuardReason({ reasons: ['w', 'x', 'y', 'z'], round: 12 }),
    'doctrine round guard: w; x; y; z. Fix it and repeat the write; this guard refuses round 12 once.')
  assert.equal(roundGuardReason({ reasons: ['p', 'q'], round: 1 }),
    'doctrine round guard: p; q. Fix it and repeat the write; this guard refuses round 1 once.')
  assert.equal(roundGuardReason({ reasons: ['only'], round: 1 }),
    'doctrine round guard: only. Fix it and repeat the write; this guard refuses round 1 once.')
})

test('the F, R, FS, CYCLE, RUNS, NOT_RUNS, HEREDOCS, NO_HEREDOC and UNKNOWN_CDS fixtures, read as text, hold the round lines, token calls, paths and shell forms this test lists', () => {
  assert.ok(F.bashNoToken[1].command.includes(LINE(3)) && !/dctr[- ]token/.test(F.bashNoToken[1].command))
  assert.ok(F.bashToken[1].command.endsWith(`&& ${TOKEN(3)}`))
  assert.ok(F.nested[1].command.includes('$(basename "$(pwd)")'))
  assert.ok(F.dateQuoted[1].command.includes('$(date -u +"%Y-%m-%dT%H:%M:%SZ")'))
  assert.ok(F.printfFmtNoToken[1].command.includes('round: 1 closed %s at'))
  assert.ok(F.printfFmtRev[1].command.includes('closed %s at %s'))
  assert.ok(F.writeMjs[1].file_path.endsWith('.mjs') && F.editTs[1].file_path.endsWith('.ts'))
  assert.ok(R.tmpOut.includes('/tmp/x/gate.out') && !R.homeOut.includes('/tmp'))
  assert.ok(R.old12.includes(LINE(1)) && R.old12.includes(LINE(2)) && !R.fresh.includes('round:'))
  assert.ok(F.kitTmp[1].command.startsWith('cd /tmp/k\n') && F.kitDurable[1].command.startsWith('cd /home/u/fixture\n'))
  assert.equal(CYCLE.links[`/c/${CYCLE.links['/c/p']}`], 'p')
  for (const c of NOT_RUNS) assert.ok(c.includes('dctr-token.mjs') || c.includes('dctr ') || /^node \S+\.mjs/.test(c), c)
  for (const h of Object.values(HEREDOCS)) assert.ok(h.cmd.includes(`\n${h.payloads[0]}\n`), h.cmd)
  assert.ok(HEREDOCS.prefixLine.cmd.includes('\nEOF.extra\nEOF\n') && HEREDOCS.twoLines.payloads[0].includes('\n'))
  assert.ok(HEREDOCS.backslashed.cmd.startsWith('cat <<E\\OF\n') && HEREDOCS.unquotedDash.cmd.startsWith('cat <<END-RECORD\n'))
  assert.ok(NO_HEREDOC.hereString.cmd.includes('<<<') && /\(\(.*<<.*\)\)/.test(NO_HEREDOC.arithmetic.cmd))
  const tokenLine = (f, n) => f[1].command.includes(LINE(n)) && f[1].command.endsWith(`&& ${TOKEN(n)}`)
  assert.ok(tokenLine(F.inTextHome, 3) && F.inTextHome[1].command.includes(' gate /home/u/r/g.output'))
  assert.ok(tokenLine(F.inTextGate, 3) && F.inTextGate[1].command.includes(' gate /tmp/g.output'))
  assert.ok(tokenLine(F.inTextVar, 3) && F.inTextVar[1].command.includes(' gate /var/tmpx/g.out'))
  assert.ok(tokenLine(F.inTextTmpOther, 3) && F.inTextTmpOther[1].command.includes(' gate /tmp-other/g.out'))
  assert.ok(tokenLine(F.inTextLink, 3) && F.inTextLink[1].command.includes(' gate /home/u/r/link.out'))
  assert.ok(F.printfFmtRevToken[1].command.includes('closed %s at %s') && F.printfFmtRevToken[1].command.endsWith(`&& ${TOKEN(1)}`))
  assert.ok(F.teeNoToken[1].command.includes(`'${LINE(5)}' | tee -a ~/r/rec.md`) && !/dctr[- ]token/.test(F.teeNoToken[1].command))
  assert.ok(F.writeMd[1].file_path === REC && F.writeMd[1].content.includes(LINE(2)))
  assert.ok(F.editMd[1].file_path === REC && F.editMd[1].old_string === LINE(1) && F.editMd[1].new_string.includes(LINE(2)))
  assert.ok(F.writeMjs[1].content.includes(LINE(2)) && F.editTs[1].new_string === LINE(2))
  assert.ok(F.writeMdMjs[1].file_path.includes('.md') && !F.writeMdMjs[1].file_path.endsWith('.md') && F.writeMdMjs[1].content.includes(LINE(2)))
  assert.ok(R.homeOut.includes('/home/u/r/gate.out'))
  assert.ok(!FS.gone.exists.some((e) => e === FS.gone.real || e.startsWith(`${FS.gone.real}/`)))
  assert.ok(FS.up.links[FS.up.start].includes('..') && FS.back.links[FS.back.start].includes('..'))
  assert.ok(!FS.chain.links[FS.chain.start].startsWith('/') && FS.plain.start.includes('/./') && FS.plain.start.includes('/../'))
  for (const re of [/^X=1 node /, /; then node /, /^dctr token /, /^"\/\S+\/dctr" token /, /^\/\S+\/node \S+dctr-token\.mjs/]) assert.ok(RUNS.some((c) => re.test(c)), re)
  for (const re of [/\$/, /^cd -$/, /^cd ~/, /^cd$/, /^cd \S+ && cd /, /^cd -P /, /^cd \/\S+ \/\S+$/, /`/]) assert.ok(UNKNOWN_CDS.some((c) => re.test(c)), re)
})
