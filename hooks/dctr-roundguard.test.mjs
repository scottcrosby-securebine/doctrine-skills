// node:test suite over the round guard's decisions, in process (issue #62, visibility-62 seams S1 and S2): the clauses
// of hooks/dctr-roundguard.selftest.mjs, the selftest this pair replaces, that spawn nothing. hooks/dctr-roundguard.mjs
// exports nothing, so this file tests what it imports and calls, from the module that owns each: roundGuardDecision,
// roundGuardReason and followLinks in dctr-shell.mjs, refusals beside the allowed twins the old selftest had, each decision compared
// whole; then proves the fixtures of hooks/dctr-roundguard.fixtures.mjs without the decision, the resolver or the
// hook. No process is spawned, no file is read or written and herdr is never called: followLinks walks fake
// filesystems.
// hooks/dctr-roundguard.integration.test.mjs drives the hook itself and runs the BASH fixtures under real bash.
// Each title starts with the old selftest's clause id and names the fixtures its test runs (the case each belongs to)
// and the answer it asserts for them, nothing beyond those inputs. Every module-scope table, emptied, trips a test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { roundGuardDecision, roundGuardReason, followLinks } from './dctr-shell.mjs'
import { LINE, ENV, REC, RT, bash, F, R, LK, viaLink, G, GR, FS, H, longRoot, isRound, unproved, BASH } from './dctr-roundguard.fixtures.mjs'

// A table's rows, failing when the table is emptied.
const list = (t) => { assert.ok(t.length > 0, 'the fixture table is empty'); return t }
const rows = (t) => list(Object.entries(t))

const decide = ([tool, input], recordText = null, env = ENV) => roundGuardDecision(tool, input, recordText, env)
// Environment overrides below (a cwd of /tmp/w, a home of /tmp/h) are where a fixture is judged, not fixtures.

// The old selftest's two checks, each conjunct its own assert: a refusal holding each phrase in some reason, and an
// allow with no reason.
const refuses = (d, ...has) => {
  assert.equal(d.refuse, true, JSON.stringify(d))
  for (const h of has) assert.ok(d.reasons.some((r) => r.includes(h)), `no reason holds ${JSON.stringify(h)}: ${JSON.stringify(d)}`)
}
const allows = (d) => { assert.equal(d.refuse, false, JSON.stringify(d)); assert.equal(d.reasons.length, 0, JSON.stringify(d)) }

// The whole decisions, written out: an allow, a refusal, and the two kinds of reason (the missing publish, and a gate
// path under a tmp dir, named for the record or for the incoming text).
const NONE = { refuse: false, reasons: [], round: null, target: null }
const ok = (round, target) => ({ refuse: false, reasons: [], round, target })
const no = (round, target, ...reasons) => ({ refuse: true, reasons, round, target })
const PUBLISH = 'write the round line and run `dctr token <round> <exit-count> <valve>` (the runtime\'s `node /p/hooks/dctr-token.mjs`) in ONE Bash call (doctrine step 5)'
const pub = (n, tool = 'Bash') => tool === 'Bash'
  ? `round ${n}'s line is written in a call that does not run dctr-token.mjs, so the counters are never published: ${PUBLISH}`
  : `round ${n}'s line is written with the ${tool} tool, which cannot run dctr-token.mjs, so the counters are never published: ${PUBLISH}`
const gate = (written, dir, inText, real = written) => `${written}${real === written ? '' : ` (resolves to ${real})`} lies under ${dir}, which dies with the session; ` +
  (inText ? 'record the gate transcript at a durable path (doctrine step 3)'
    : 'append a correction line to the record naming a durable path for that gate transcript, and never edit the earlier line (the record is append-only, doctrine step 5)')

// ---------------------------------------------------------------- clause 1: the pure decision

test('1a: F.bashNoToken (echo of round 3 into the record, no publish) is refused naming the missing dctr-token.mjs run, ONE Bash call and /p/hooks/dctr-token.mjs, round 3 at the record; F.bashToken (the same ending && node dctr-token.mjs) is allowed, round 3', () => {
  const d = decide(F.bashNoToken), t = decide(F.bashToken)
  refuses(d, 'does not run dctr-token.mjs', 'ONE Bash call', '/p/hooks/dctr-token.mjs')
  assert.equal(d.round, 3)
  assert.equal(d.target, REC)
  allows(t)
  assert.equal(t.round, 3)
  assert.deepStrictEqual(d, no(3, REC, pub(3)))
  assert.deepStrictEqual(t, ok(3, REC))
})

test('1b: F.bashDateNoToken (a round 3 line whose time and revision are $(...) expansions) is refused for the missing publish; F.bashDateToken (the same with the quoted ${CLAUDE_PLUGIN_ROOT} token call) is allowed, round 3', () => {
  const d = decide(F.bashDateNoToken), t = decide(F.bashDateToken)
  refuses(d, 'does not run dctr-token.mjs')
  assert.equal(d.round, 3)
  allows(t)
  assert.equal(t.round, 3)
  assert.deepStrictEqual(d, no(3, REC, pub(3)))
  assert.deepStrictEqual(t, ok(3, REC))
})

test('1c: F.heredocNoToken (a heredoc append of round 4) is refused at the record and F.heredocToken (the publish after EOF) allowed; F.teeNoToken (tee -a ~/r/rec.md) is refused as round 5 at /home/u/r/rec.md', () => {
  const d = decide(F.heredocNoToken), t = decide(F.heredocToken), tee = decide(F.teeNoToken)
  refuses(d)
  assert.equal(d.round, 4)
  assert.equal(d.target, REC)
  allows(t)
  refuses(tee)
  assert.equal(tee.round, 5)
  assert.equal(tee.target, '/home/u/r/rec.md')
  assert.deepStrictEqual(d, no(4, REC, pub(4)))
  assert.deepStrictEqual(t, ok(4, REC))
  assert.deepStrictEqual(tee, no(5, '/home/u/r/rec.md', pub(5)))
})

test('1a2: a round 3 append with && dctr token 3 0 0, or ; "/c/doctrine/bin/dctr" token 3 0 0, is allowed; with ; echo dctr token 3 0 0, or && dctr gate token out.txt -- true, it is refused naming the missing dctr-token.mjs run and `dctr token <round> <exit-count> <valve>`', () => {
  // E19: the skills publish with `dctr token`, the runtime's command, on PATH or by its path.
  const bare = decide(bash(`echo '${LINE(3)}' >> ${REC} && dctr token 3 0 0`))
  const byPath = decide(bash(`echo '${LINE(3)}' >> ${REC}; "/c/doctrine/bin/dctr" token 3 0 0`))
  const echoed = decide(bash(`echo '${LINE(3)}' >> ${REC}; echo dctr token 3 0 0`))
  const other = decide(bash(`echo '${LINE(3)}' >> ${REC} && dctr gate token out.txt -- true`))
  allows(bare)
  assert.equal(bare.round, 3)
  allows(byPath)
  refuses(echoed, 'does not run dctr-token.mjs')
  refuses(other, 'dctr token <round> <exit-count> <valve>')
  assert.deepStrictEqual(bare, ok(3, REC))
  assert.deepStrictEqual(byPath, ok(3, REC))
  assert.deepStrictEqual(echoed, no(3, REC, pub(3)))
  assert.deepStrictEqual(other, no(3, REC, pub(3)))
})

test('1d: F.mentionToken (dctr-token.mjs named in the round 3 line\'s text, never run by node) is refused for the missing publish', () => {
  const d = decide(F.mentionToken)
  refuses(d, 'does not run dctr-token.mjs')
  assert.deepStrictEqual(d, no(3, REC, pub(3)))
})

test('1e: F.writeMd and F.editMd (round 2 written by Write or Edit to the record .md) are refused naming their tool, round 2; F.writeMjs (Write to x.mjs) and F.editTs (Edit to x.ts) are allowed with no round', () => {
  const w = decide(F.writeMd), wj = decide(F.writeMjs), e = decide(F.editMd), et = decide(F.editTs)
  refuses(w, 'Write tool, which cannot run dctr-token.mjs', 'ONE Bash call')
  assert.equal(w.round, 2)
  refuses(e, 'Edit tool')
  assert.equal(e.round, 2)
  allows(wj)
  assert.equal(wj.round, null)
  allows(et)
  assert.equal(et.round, null)
  assert.deepStrictEqual(w, no(2, REC, pub(2, 'Write')))
  assert.deepStrictEqual(e, no(2, REC, pub(2, 'Edit')))
  assert.deepStrictEqual(wj, NONE)
  assert.deepStrictEqual(et, NONE)
})

test('1f: F.template (round: <n> closed <time> ... ) is allowed with no round; F.rewrite (rounds 1 and 2) over R.old12 (both on disk) is allowed with no round, and over R.fresh is refused as round 2', () => {
  const d = decide(F.template), rw = decide(F.rewrite, R.old12), rwFresh = decide(F.rewrite, R.fresh)
  allows(d)
  assert.equal(d.round, null)
  allows(rw)
  assert.equal(rw.round, null)
  refuses(rwFresh)
  assert.equal(rwFresh.round, 2)
  assert.deepStrictEqual(d, NONE)
  assert.deepStrictEqual(rw, NONE)
  assert.deepStrictEqual(rwFresh, no(2, REC, pub(2, 'Write')))
})

test('1h: F.bashToken over R.tmpOut (/tmp/x/gate.out) is refused with one reason naming the path under /tmp and telling the orchestrator to append a correction and never edit (doctrine step 5); over R.homeOut (/home/u/r/gate.out) or R.tmpJsonl (/tmp/agent.jsonl) it is allowed', () => {
  const d = decide(F.bashToken, R.tmpOut), t = decide(F.bashToken, R.homeOut), j = decide(F.bashToken, R.tmpJsonl)
  refuses(d, '/tmp/x/gate.out lies under /tmp, which dies with the session', 'append a correction line', 'never edit the earlier line', 'doctrine step 5')
  assert.equal(d.reasons.length, 1)
  allows(t)
  allows(j)
  assert.deepStrictEqual(d, no(3, REC, gate('/tmp/x/gate.out', '/tmp', false)))
  assert.deepStrictEqual(t, ok(3, REC))
  assert.deepStrictEqual(j, ok(3, REC))
})

test('1i: F.bashToken over R.tmpResult (a .out.result under /tmp, and its stem) and R.tmpOutput (/var/tmpx/m.output, under the second tmp dir) is refused; over R.homeResult (the same names under /home/u/r) it is allowed', () => {
  const r = decide(F.bashToken, R.tmpResult), o = decide(F.bashToken, R.tmpOutput), h = decide(F.bashToken, R.homeResult)
  refuses(r, 'gate.out.result lies under /tmp')
  refuses(o, '/var/tmpx/m.output lies under /var/tmpx')
  allows(h)
  assert.deepStrictEqual(r, no(3, REC, gate('/tmp/claude-1000/s/scratchpad/gate.out.result', '/tmp', false), gate('/tmp/claude-1000/s/scratchpad/gate.out', '/tmp', false)))
  assert.deepStrictEqual(o, no(3, REC, gate('/var/tmpx/m.output', '/var/tmpx', false)))
  assert.deepStrictEqual(h, ok(3, REC))
})

test('1j: F.bashToken over R.homeTmp (~/gate.out) with home /tmp/h is refused, ~/gate.out resolving to /tmp/h/gate.out under /tmp; over R.relOut (tmp/gate.out, relative) under cwd /home/u/r it is allowed', () => {
  const tilde = decide(F.bashToken, R.homeTmp, { ...ENV, home: '/tmp/h' }), rel = decide(F.bashToken, R.relOut)
  refuses(tilde, '~/gate.out (resolves to /tmp/h/gate.out) lies under /tmp')
  allows(rel)
  assert.deepStrictEqual(tilde, no(3, REC, gate('~/gate.out', '/tmp', false, '/tmp/h/gate.out')))
  assert.deepStrictEqual(rel, ok(3, REC))
})

test('1l: F.bashToken over R.relGates (gates/r1.out.result) is refused under cwd /tmp/w and allowed under /home/u/r; over R.envTmp ($TMPDIR/g.out and ${TMPDIR}/h.output) refused with two reasons under /var/tmpx; over R.relGates with LK.relGatesLink resolving it into /tmp/s refused', () => {
  const tmpCwd = decide(F.bashToken, R.relGates, { ...ENV, cwd: '/tmp/w' }), homeCwd = decide(F.bashToken, R.relGates)
  const env = decide(F.bashToken, R.envTmp)
  const linked = decide(F.bashToken, R.relGates, viaLink(LK.relGatesLink))
  refuses(tmpCwd, 'gates/r1.out.result', 'lies under /tmp')
  allows(homeCwd)
  refuses(env, '/var/tmpx/g.out', '/var/tmpx/h.output')
  assert.equal(env.reasons.length, 2)
  refuses(linked, '/tmp/s/r1.out.result', 'lies under /tmp')
  assert.deepStrictEqual(tmpCwd, no(3, REC, gate('gates/r1.out.result', '/tmp', false, '/tmp/w/gates/r1.out.result'), gate('gates/r1.out', '/tmp', false, '/tmp/w/gates/r1.out')))
  assert.deepStrictEqual(homeCwd, ok(3, REC))
  assert.deepStrictEqual(env, no(3, REC, gate('$TMPDIR/g.out', '/var/tmpx', false, '/var/tmpx/g.out'), gate('${TMPDIR}/h.output', '/var/tmpx', false, '/var/tmpx/h.output')))
  assert.deepStrictEqual(linked, no(3, REC, gate('gates/r1.out.result', '/tmp', false, '/tmp/s/r1.out.result')))
})

test('1m: F.dateQuoted (a quoted date format inside $(...)), F.nested ($(basename "$(pwd)")) and F.python (python3 -c write_text with a literal \\n) are refused for the missing publish, rounds 3, 3 and 1; F.dateQuotedToken is allowed, round 3', () => {
  const q = decide(F.dateQuoted), qt = decide(F.dateQuotedToken), n = decide(F.nested), py = decide(F.python)
  refuses(q, 'does not run dctr-token.mjs')
  assert.equal(q.round, 3)
  allows(qt)
  assert.equal(qt.round, 3)
  refuses(n)
  assert.equal(n.round, 3)
  refuses(py)
  assert.equal(py.round, 1)
  assert.deepStrictEqual(q, no(3, REC, pub(3)))
  assert.deepStrictEqual(qt, ok(3, REC))
  assert.deepStrictEqual(n, no(3, REC, pub(3)))
  assert.deepStrictEqual(py, no(1, null, pub(1)))
})

test('1n: F.commentToken, F.commentSepToken, F.printfToken, F.printfSepToken, F.echoToken, F.echoSepToken and F.heredocBodyToken (dctr-token.mjs in a # comment, a quoted printf or echo argument or a heredoc body, some after a ; or &&) are each refused for the missing publish', () => {
  const fs7 = list([F.commentToken, F.commentSepToken, F.printfToken, F.printfSepToken, F.echoToken, F.echoSepToken, F.heredocBodyToken])
  for (const f of fs7) refuses(decide(f), 'does not run dctr-token.mjs')
  assert.deepStrictEqual(fs7.map((f) => decide(f)), [3, 3, 3, 3, 3, 3, 4].map((n) => no(n, REC, pub(n))))
})

test('1k: F.bashNoToken over R.tmpOut is refused with two reasons, the missing publish and /tmp/x/gate.out; F.inTextGate (the publish run, /tmp/g.output in the incoming line) is refused naming /tmp/g.output and doctrine step 3, never a correction', () => {
  const both = decide(F.bashNoToken, R.tmpOut), inText = decide(F.inTextGate)
  refuses(both, 'does not run dctr-token.mjs', '/tmp/x/gate.out')
  assert.equal(both.reasons.length, 2)
  refuses(inText, '/tmp/g.output', 'record the gate transcript at a durable path (doctrine step 3)')
  assert.ok(!inText.reasons.some((r) => r.includes('correction')), JSON.stringify(inText))
  assert.deepStrictEqual(both, no(3, REC, pub(3), gate('/tmp/x/gate.out', '/tmp', false)))
  assert.deepStrictEqual(inText, no(3, REC, gate('/tmp/g.output', '/tmp', true)))
})

test('1o: G.printfTmpGate and G.echoTabTmpGate (/tmp/x/r2.out glued to a printf \\n or an echo -e \\t) are each refused with one reason naming /tmp/x/r2.out under /tmp, round 2; G.printfHomeGate (/home/u/r/r2.out) is allowed, round 2', () => {
  const ds = list([G.printfTmpGate, G.echoTabTmpGate]).map((f) => decide(f)), home = decide(G.printfHomeGate)
  for (const d of ds) {
    refuses(d, '/tmp/x/r2.out lies under /tmp', 'record the gate transcript at a durable path')
    assert.equal(d.round, 2)
    assert.equal(d.reasons.length, 1)
  }
  allows(home)
  assert.equal(home.round, 2)
  for (const d of ds) assert.deepStrictEqual(d, no(2, '/home/u/r/rec.md', gate('/tmp/x/r2.out', '/tmp', true)))
  assert.deepStrictEqual(home, ok(2, '/home/u/r/rec.md'))
})

test('1w: G.heredocEscTick (/tmp/x/r3.out in escaped backticks in an unquoted heredoc) is refused with one reason naming it under /tmp, round 1; G.heredocEscTickHome (/home/u/r/r3.out) is allowed, round 1', () => {
  const d = decide(G.heredocEscTick), home = decide(G.heredocEscTickHome)
  refuses(d, '/tmp/x/r3.out lies under /tmp', 'record the gate transcript at a durable path')
  assert.equal(d.round, 1)
  assert.equal(d.reasons.length, 1)
  allows(home)
  assert.equal(home.round, 1)
  assert.deepStrictEqual(d, no(1, `/home/u/r/${RT}`, gate('/tmp/x/r3.out', '/tmp', true)))
  assert.deepStrictEqual(home, ok(1, `/home/u/r/${RT}`))
})

test('1x: G.printfFmtNoToken (printf with %s for the time) and G.printfFmtRev (%s for time and revision) are refused for the missing publish, round 1 at the truncate record; G.printfFmtToken is allowed, round 1', () => {
  const d = decide(G.printfFmtNoToken), t = decide(G.printfFmtToken), r = decide(G.printfFmtRev)
  refuses(d, 'does not run dctr-token.mjs')
  assert.equal(d.round, 1)
  assert.equal(d.target, `/home/u/r/${RT}`)
  allows(t)
  assert.equal(t.round, 1)
  refuses(r, 'does not run dctr-token.mjs')
  assert.equal(r.round, 1)
  assert.deepStrictEqual(d, no(1, `/home/u/r/${RT}`, pub(1)))
  assert.deepStrictEqual(t, ok(1, `/home/u/r/${RT}`))
  assert.deepStrictEqual(r, no(1, `/home/u/r/${RT}`, pub(1)))
})

test('1p: G.heredocDollarT (T=$(date) && cat >> record <<EOF, $T in the line) and G.printfNoToken (printf -- \'...\\n- round: ...\\n\' >> rec.md) are refused for the missing publish, round 1; G.heredocDollarTToken (publish on the <<EOF line), G.heredocDollarTAfter (after EOF) and G.printfToken are allowed, round 1', () => {
  const d = decide(G.heredocDollarT), t = decide(G.heredocDollarTToken), a = decide(G.heredocDollarTAfter), p = decide(G.printfNoToken), pt = decide(G.printfToken)
  refuses(d, 'does not run dctr-token.mjs')
  assert.equal(d.round, 1)
  assert.equal(d.target, `/home/u/r/${RT}`)
  allows(t)
  assert.equal(t.round, 1)
  allows(a)
  assert.equal(a.round, 1)
  refuses(p, 'does not run dctr-token.mjs')
  assert.equal(p.round, 1)
  assert.equal(p.target, '/home/u/r/rec.md')
  allows(pt)
  assert.equal(pt.round, 1)
  assert.deepStrictEqual(d, no(1, `/home/u/r/${RT}`, pub(1)))
  assert.deepStrictEqual(t, ok(1, `/home/u/r/${RT}`))
  assert.deepStrictEqual(a, ok(1, `/home/u/r/${RT}`))
  assert.deepStrictEqual(p, no(1, '/home/u/r/rec.md', pub(1)))
  assert.deepStrictEqual(pt, ok(1, '/home/u/r/rec.md'))
})

test('1q: G.delimDash, G.delimDouble and G.delimTab (<<\'END-RECORD\', <<"EOF", <<-EOF with a tab-indented terminator, the publish inside the body) are refused for the missing publish, round 4; G.delimDashToken, G.delimDoubleToken and G.delimTabToken (the publish after the terminator) are allowed, round 4', () => {
  const ds = list([G.delimDash, G.delimDouble, G.delimTab]).map((f) => decide(f)), ts = list([G.delimDashToken, G.delimDoubleToken, G.delimTabToken]).map((f) => decide(f))
  for (const d of ds) { refuses(d, 'does not run dctr-token.mjs'); assert.equal(d.round, 4) }
  for (const t of ts) { allows(t); assert.equal(t.round, 4) }
  for (const d of ds) assert.deepStrictEqual(d, no(4, REC, pub(4)))
  for (const t of ts) assert.deepStrictEqual(t, ok(4, REC))
})

test('1r: F.bashToken over GR.relResult (a relative .out.result) under cwd /tmp/w is refused and under /home/u/r allowed; over GR.logPair with LK.logStem resolving the .log into /tmp/s refused with one reason; over GR.launch (a .log.result and its .log stem) under /tmp/w refused and under /home/u/r allowed; over GR.durableResult (/home/u/r/x.result and a /tmp .jsonl) allowed', () => {
  const tmpCwd = { ...ENV, cwd: '/tmp/w' }
  const rel = decide(F.bashToken, GR.relResult, tmpCwd), relHome = decide(F.bashToken, GR.relResult)
  const stem = decide(F.bashToken, GR.logPair, viaLink(LK.logStem))
  const launch = decide(F.bashToken, GR.launch, tmpCwd), launchHome = decide(F.bashToken, GR.launch), dur = decide(F.bashToken, GR.durableResult)
  refuses(rel, '.doctrine/records/gate-r1-npm-test.out.result', 'lies under /tmp')
  allows(relHome)
  refuses(stem, '.doctrine/records/gate-r1-npm-test.log (resolves to /tmp/s/gate-r1-npm-test.log)')
  assert.equal(stem.reasons.length, 1)
  refuses(launch, '.doctrine/records/gate-r1-npm-test.log.result', '.doctrine/records/gate-r1-npm-test.log (resolves to /tmp/w/')
  allows(launchHome)
  allows(dur)
  const w = (p) => gate(p, '/tmp', false, `/tmp/w/${p}`)
  assert.deepStrictEqual(rel, no(3, REC, w('.doctrine/records/gate-r1-npm-test.out.result'), w('.doctrine/records/gate-r1-npm-test.out')))
  assert.deepStrictEqual(relHome, ok(3, REC))
  assert.deepStrictEqual(stem, no(3, REC, gate('.doctrine/records/gate-r1-npm-test.log', '/tmp', false, '/tmp/s/gate-r1-npm-test.log')))
  assert.deepStrictEqual(launch, no(3, REC, w('.doctrine/records/gate-r1-npm-test.log.result'), w('.doctrine/records/gate-r1-npm-test.log')))
  assert.deepStrictEqual(launchHome, ok(3, REC))
  assert.deepStrictEqual(dur, ok(3, REC))
})

test('1s: H.orch (cd /home/u/proj && cat >> rel <<EOF) over R.relGate with LK.orchLink is refused with one append-a-correction reason, gates/r1.out resolving to /tmp/s/r1.out, the record under the cd target, and allowed without the link; H.kitDurable (cd-newline form) from cwd /tmp/w is allowed at its cd target; H.kitTmp is refused at /tmp/k for its incoming gate; each H.unknown cd form from cwd /tmp/w is decided without throwing, names no record and is refused once for gates/r.out under /tmp/w', () => {
  const o = decide(H.orch, R.relGate, viaLink(LK.orchLink)), okd = decide(H.orch, R.relGate)
  const k = decide(H.kitDurable, null, { ...ENV, cwd: '/tmp/w' })
  const kt = decide(H.kitTmp)
  // A decision that throws (a guard reverted so a bare cd reaches path.resolve) fails this test: not throwing is part
  // of what it asserts for H.unknown.
  const u = list(H.unknown).map((f) => { let d; assert.doesNotThrow(() => { d = decide(f, null, { ...ENV, cwd: '/tmp/w' }) }, f[1].command); return d })
  const orchRec = '/home/u/proj/.doctrine/records/e1.md'
  assert.equal(o.target, orchRec)
  refuses(o, 'gates/r1.out (resolves to /tmp/s/r1.out) lies under /tmp', 'append a correction line')
  assert.equal(o.reasons.length, 1)
  allows(okd)
  assert.equal(k.target, '/home/u/fixture/.doctrine/records/truncate.md')
  allows(k)
  assert.equal(k.round, 1)
  assert.equal(kt.target, '/tmp/k/.doctrine/records/truncate.md')
  refuses(kt, '.doctrine/records/gate-r1.out.result (resolves to /tmp/k/', 'record the gate transcript at a durable path')
  for (const d of u) {
    assert.equal(d.target, null)
    refuses(d, 'gates/r.out (resolves to /tmp/w/gates/r.out) lies under /tmp')
    assert.equal(d.reasons.length, 1)
  }
  assert.deepStrictEqual(o, no(3, orchRec, gate('gates/r1.out', '/tmp', false, '/tmp/s/r1.out')))
  assert.deepStrictEqual(okd, ok(3, orchRec))
  assert.deepStrictEqual(k, ok(1, '/home/u/fixture/.doctrine/records/truncate.md'))
  const kg = (p) => gate(p, '/tmp', true, `/tmp/k/${p}`)
  assert.deepStrictEqual(kt, no(1, '/tmp/k/.doctrine/records/truncate.md', kg('.doctrine/records/gate-r1.out.result'), kg('.doctrine/records/gate-r1.out')))
  for (const d of u) assert.deepStrictEqual(d, no(3, null, gate('gates/r.out', '/tmp', true, '/tmp/w/gates/r.out')))
})

// A fake filesystem: `links` maps a path to its target, `exists` lists paths that exist (and so their parents),
// anything else is missing. The filesystems themselves are FS in the fixtures.
const fakeFs = (links, exists) => ({
  lstat: (p) => { if (p in links) return { isSymbolicLink: () => true }; if (exists.some((e) => e === p || e.startsWith(p + '/'))) return { isSymbolicLink: () => false }; throw new Error('ENOENT') },
  readlink: (p) => links[p],
})

test('1t: followLinks walks FS.up to /tmp/s/r1.out and FS.back to /durable/d/r1.out (a target\'s .. taken after the link before it), FS.chain to /b/z, and FS.gone (a chain into a wiped dir) to /tmp/gone/r1.out', () => {
  const walk = (f) => followLinks(f.start, fakeFs(f.links, f.exists))
  const up = walk(FS.up), back = walk(FS.back), chain = walk(FS.chain), gone = walk(FS.gone)
  assert.equal(up, '/tmp/s/r1.out')
  assert.equal(back, '/durable/d/r1.out')
  assert.equal(chain, '/b/z')
  assert.equal(gone, '/tmp/gone/r1.out')
})

test('1v: followLinks on FS.cycle (two links pointing at each other) reads 40 links, makes at most 200 lstat calls and returns a string', () => {
  // A cycle, counted: the fake fs reads each link it follows, and past a budget of 200 lstat calls it answers
  // as if the path were missing, which ends any walk, so a walk with no hop cap stops here and shows its count.
  let reads = 0, lstats = 0
  const counted = fakeFs(FS.cycle.links, FS.cycle.exists)
  const bounded = followLinks(FS.cycle.start, {
    lstat: (p) => { if (++lstats > 200) throw new Error('budget'); return counted.lstat(p) },
    readlink: (p) => { reads++; return counted.readlink(p) },
  })
  assert.equal(reads, 40)
  assert.ok(lstats <= 200, String(lstats))
  assert.equal(typeof bounded, 'string')
})

test('1u: H.hereString (a <<< here-string) and H.arith (a << inside (( ))) open no heredoc, so the publish on the next line counts and each is allowed, round 3; H.hereStringNoToken is refused for the missing publish, round 3', () => {
  const hs = decide(H.hereString), hsNo = decide(H.hereStringNoToken), ar = decide(H.arith)
  allows(hs)
  assert.equal(hs.round, 3)
  allows(ar)
  assert.equal(ar.round, 3)
  refuses(hsNo, 'does not run dctr-token.mjs')
  assert.equal(hsNo.round, 3)
  assert.deepStrictEqual(hs, ok(3, '/home/u/r/r.md'))
  assert.deepStrictEqual(ar, ok(3, '/home/u/r/r.md'))
  assert.deepStrictEqual(hsNo, no(3, '/home/u/r/r.md', pub(3)))
})

test('2a: roundGuardReason on the refusal of F.bashNoToken is the deny reason: its one reason, then "Fix it and repeat the write; this guard refuses round 3 once."', () => {
  assert.equal(roundGuardReason(decide(F.bashNoToken)), `doctrine round guard: ${pub(3)}. Fix it and repeat the write; this guard refuses round 3 once.`)
})

// ---------------------------------------------------------------- clause 3: the fixtures carry their defects

// The registry: each proof obtains its fixture through prove(), which records `<table>.<key>`; 3n enumerates every key
// of every table in TABLES at run time and names each one neither a proof here nor the integration file's 3m (BASH)
// obtained.
const TABLES = { F, R, G, GR, H, LK, FS }
const proved = new Set()
const prove = (table, key) => {
  if (!Object.hasOwn(TABLES[table] ?? {}, key)) throw new Error(`no fixture ${table}.${key}`)
  proved.add(`${table}.${key}`)
  return TABLES[table][key]
}
const unquoted = (cmd) => cmd.replace(/'/g, '').replace(/"/g, '').replace(/\$\(date[^)]*\)/, '2026-10-14T10:00:00Z').replace(/\$\(git[^)]*\)/, 'abc1234')
const lines = (cmd) => unquoted(cmd).split(/\n|\\n/).map((l) => l.replace(/^\s*echo /, '').replace(/\s*(>>|\|).*$/, ''))

test('3r: without the hook: longRoot is over 64 KB', () => {
  assert.ok(Buffer.byteLength(longRoot) > 65536, String(longRoot.length))
})

test('3a: without the guard: F.bashNoToken, F.bashDateNoToken, F.heredocNoToken, F.teeNoToken and F.mentionToken each carry a round line once the shell has run, F.writeMd, F.writeMjs and F.editMd carry one, and F.template carries none', () => {
  for (const k of ['bashNoToken', 'bashDateNoToken', 'heredocNoToken', 'teeNoToken', 'mentionToken']) assert.ok(lines(prove('F', k)[1].command).some(isRound), k)
  assert.ok(isRound(prove('F', 'writeMd')[1].content))
  assert.ok(isRound(prove('F', 'writeMjs')[1].content))
  assert.ok(isRound(prove('F', 'editMd')[1].new_string))
  assert.ok(!isRound(prove('F', 'template')[1].content))
})

test('3b: without the guard: no refused-for-publish Bash fixture (F.bashNoToken, F.bashDateNoToken, F.heredocNoToken, F.teeNoToken, F.mentionToken) runs node on dctr-token.mjs, and each allowed twin (F.bashToken, F.bashDateToken, F.heredocToken) does', () => {
  for (const k of ['bashNoToken', 'bashDateNoToken', 'heredocNoToken', 'teeNoToken', 'mentionToken']) assert.ok(!/node\s+\S*dctr-token/.test(prove('F', k)[1].command), k)
  for (const k of ['bashToken', 'bashDateToken', 'heredocToken']) assert.ok(/node\s+"?\S*dctr-token\.mjs/.test(prove('F', k)[1].command), k)
})

test('3c: without the guard: R.tmpOut, R.tmpResult and R.tmpOutput name a gate-shaped path under a tmp dir, R.homeOut, R.homeResult and R.tmpJsonl name none, R.relOut names no absolute path, R.relGates names gates/r1.out.result and R.envTmp $TMPDIR/g.out', () => {
  const pairs = [['/tmp/x/gate.out', 'tmpOut'], ['/tmp/claude-1000/s/scratchpad/gate.out.result', 'tmpResult'], ['/var/tmpx/m.output', 'tmpOutput']]
  for (const [p, k] of pairs) assert.ok(prove('R', k).includes(p), k)
  for (const k of ['homeOut', 'homeResult', 'tmpJsonl']) assert.ok(!/(\/tmp|\/var\/tmpx)\/\S*\.(out|output)\b/.test(prove('R', k)), k)
  assert.ok(!prove('R', 'relOut').includes(' /'))
  assert.ok(prove('R', 'relGates').includes(' gates/r1.out.result'))
  assert.ok(prove('R', 'envTmp').includes('$TMPDIR/g.out'))
})

test('3d: without the guard: F.dateQuoted, F.nested and F.python, their expansions replaced by hand, each hold a line the parser reads as a round line', () => {
  const T = '2026-10-14T10:00:00Z', body = (n) => `- round: ${n} closed ${T} at abc1234 blockers 0 alarm 0`
  const ran = [
    [prove('F', 'dateQuoted')[1].command.replace('$(date -u +"%Y-%m-%dT%H:%M:%SZ")', T), body(3)],
    [prove('F', 'nested')[1].command.replace('$(date -u +%FT%TZ)', T).replace('$(basename "$(pwd)")', 'abc1234'), body(3)],
    [prove('F', 'python')[1].command, 'round: 1 closed 2026-10-14T00:00:00Z at abc1234 blockers 0 alarm 0'],
  ]
  for (const [c, l] of ran) { assert.ok(c.includes(l), c); assert.ok(isRound(l), l) }
})

test('3e: without the guard: F.commentToken, F.commentSepToken, F.printfToken, F.printfSepToken, F.echoToken, F.echoSepToken and F.heredocBodyToken each hold the literal text node /p/hooks/dctr-token.mjs, and in F.commentSepToken, F.echoSepToken and F.printfSepToken it follows a ; or &&', () => {
  for (const k of ['commentToken', 'commentSepToken', 'printfToken', 'printfSepToken', 'echoToken', 'echoSepToken', 'heredocBodyToken']) assert.ok(/node \/p\/hooks\/dctr-token\.mjs/.test(prove('F', k)[1].command), k)
  for (const k of ['commentSepToken', 'echoSepToken', 'printfSepToken']) assert.ok(/(?:;|&&) node \/p\/hooks\/dctr-token\.mjs/.test(prove('F', k)[1].command), k)
})

test('3f: without the guard: G.printfTmpGate and G.echoTabTmpGate carry /tmp/x/r2.out glued to a literal \\n or \\t, and once those are decoded by hand the path stands alone and the round line parses; G.printfHomeGate names no /tmp/ path', () => {
  const decoded = (f) => f[1].command.replace(/\\n/g, '\n').replace(/\\t/g, '\t')
  for (const k of ['printfTmpGate', 'echoTabTmpGate']) {
    const f = prove('G', k)
    assert.ok(/\\[nt]\/tmp\/x\/r2\.out\\n|\/tmp\/x\/r2\.out\\n/.test(f[1].command), k)
    assert.ok(decoded(f).split(/\s/).includes('/tmp/x/r2.out'), k)
    assert.ok(decoded(f).split('\n').some((l) => isRound(l.replace(/["'].*$/, ''))), k)
  }
  assert.ok(!prove('G', 'printfHomeGate')[1].command.includes('/tmp/'))
})

test('3g: without the guard: G.heredocDollarT, G.heredocDollarTToken and G.heredocDollarTAfter carry a round line once $T is replaced by hand, G.printfNoToken one on its second \\n line, and G.delimDash, G.delimDouble and G.delimTab hold the decoy publish after their opening line and before their terminator', () => {
  const T = '2026-10-14T10:00:00Z'
  for (const k of ['heredocDollarT', 'heredocDollarTToken', 'heredocDollarTAfter']) assert.ok(isRound(prove('G', k)[1].command.replace('$T', T)), k)
  assert.ok(isRound(prove('G', 'printfNoToken')[1].command.split('\\n')[1]))
  for (const [k, end] of [['delimDash', 'END-RECORD'], ['delimDouble', 'EOF'], ['delimTab', '\tEOF']]) {
    const l = prove('G', k)[1].command.split('\n'), at = l.findIndex((x) => x.includes('dctr-token.mjs'))
    assert.ok(l.indexOf(end) > at, k)
    assert.ok(at > 0, k)
  }
})

test('3p: without the guard: LK.relGatesLink, LK.logStem and LK.orchLink each map the absolute path R.relGates, GR.logPair and R.relGate name (against /home/u/r or /home/u/proj) out of no tmp dir into /tmp; R.fresh carries no round line and no gate', () => {
  const tmpish = (p) => p.startsWith('/tmp/') || p.startsWith('/var/tmpx/')
  assert.equal(prove('LK', 'relGatesLink').from, path.resolve('/home/u/r', 'gates/r1.out.result'))
  assert.ok(R.relGates.includes('gates/r1.out.result'))
  assert.equal(prove('LK', 'logStem').from, path.resolve('/home/u/r', '.doctrine/records/gate-r1-npm-test.log'))
  assert.ok(GR.logPair.includes('.doctrine/records/gate-r1-npm-test.log'))
  assert.equal(prove('LK', 'orchLink').from, path.resolve('/home/u/proj', 'gates/r1.out'))
  assert.ok(prove('R', 'relGate').includes('gates/r1.out'))
  for (const [k, l] of rows(LK)) { assert.ok(!tmpish(l.from), k); assert.ok(l.to.startsWith('/tmp/'), k) }
  assert.ok(!isRound(prove('R', 'fresh')))
  assert.ok(!/\.(out|output|result)\b/.test(R.fresh))
})

test('3q: without the guard: FS.up is a relative hop/../ target whose hop links into /tmp/s, FS.back an absolute hop/../ target whose hop links to a durable dir, FS.chain two links ending at an existing /b/z, FS.gone two links ending under a /tmp/gone that does not exist, FS.cycle two links pointing at each other on the start path', () => {
  const fsx = (k) => prove('FS', k)
  const reach = (f, p) => f.exists.some((e) => e === p || e.startsWith(p + '/'))
  assert.equal(fsx('up').links[FS.up.start], 'hop/../r1.out')
  assert.ok(FS.up.links['/durable/gates/hop'].startsWith('/tmp/s/'))
  assert.ok(reach(FS.up, '/tmp/s/r1.out'))
  assert.equal(fsx('back').links[FS.back.start], '/tmp/s/hop/../r1.out')
  assert.ok(FS.back.links['/tmp/s/hop'].startsWith('/durable/'))
  assert.ok(reach(FS.back, '/durable/d/r1.out'))
  assert.equal(fsx('chain').links[FS.chain.start], 'y')
  assert.equal(FS.chain.links['/a/y'], '/b/z')
  assert.ok(reach(FS.chain, '/b/z'))
  assert.equal(fsx('gone').links[FS.gone.start], 'h.out')
  assert.equal(FS.gone.links['/d/h.out'], '/tmp/gone/r1.out')
  assert.ok(!reach(FS.gone, '/tmp/gone'))
  assert.equal(fsx('cycle').links['/c/p'], 'q')
  assert.equal(FS.cycle.links['/c/q'], 'p')
  assert.ok(FS.cycle.start.startsWith('/c/p/'))
})

// Whether a path, resolved against a cwd, lies under one of ENV's tmp dirs.
const under = (p, cwd) => ['/tmp/', '/var/tmpx/'].some((d) => path.resolve(cwd, p).startsWith(d))

test('3j: without the guard: R.homeTmp names ~/gate.out, under /tmp once home is /tmp/h; GR.relResult a relative .out.result under the tmp cwd /tmp/w; GR.logPair and GR.launch a .log.result and its .log stem under /tmp/w; GR.durableResult only /home/u/r/x.result and a .jsonl', () => {
  assert.ok(prove('R', 'homeTmp').includes('~/gate.out'))
  assert.ok(path.join('/tmp/h', 'gate.out').startsWith('/tmp/'))
  assert.ok(prove('GR', 'relResult').includes('`.doctrine/records/gate-r1-npm-test.out.result`'))
  assert.ok(under('.doctrine/records/gate-r1-npm-test.out.result', '/tmp/w'))
  for (const k of ['logPair', 'launch']) {
    const t = prove('GR', k)
    assert.ok(t.includes('.doctrine/records/gate-r1-npm-test.log.result'), k)
    assert.ok(/\.doctrine\/records\/gate-r1-npm-test\.log[\s`]/.test(t), k)
  }
  assert.ok(under('.doctrine/records/gate-r1-npm-test.log', '/tmp/w'))
  assert.ok(prove('GR', 'durableResult').includes('/home/u/r/x.result'))
  assert.ok(!under('/home/u/r/x.result', '/'))
  assert.ok(!/\.(out|output|result)\b/.test(prove('GR', 'durableResult').replace('/home/u/r/x.result', '')))
})

test('3k: without the guard: F.editTs carries a round line and a .ts path; F.rewrite carries rounds 1 and 2, every one already in R.old12, and # r\\n holds no round', () => {
  assert.ok(isRound(prove('F', 'editTs')[1].new_string))
  assert.ok(prove('F', 'editTs')[1].file_path.endsWith('.ts'))
  assert.ok(isRound(prove('F', 'rewrite')[1].content))
  assert.ok(prove('F', 'rewrite')[1].content.split('\n').filter(isRound).every((l) => prove('R', 'old12').split('\n').includes(l)))
  assert.ok(!isRound('# r\n'))
})

test('3l: without the guard: the six H.unknown fixtures open with cd "$D", cd -, cd ~/proj, a bare cd, two cds and cd -P, each carrying a round line and gates/r.out, under /tmp/w; H.orch opens cd /home/u/proj && cat >> .doctrine/records/e1.md <<EOF with a round line; H.kitDurable and H.kitTmp open cd /home/u/fixture and cd /tmp/k with a newline, carrying a .out.result gate and a round line, under /tmp only for /tmp/k; F.inTextGate quotes a round line naming /tmp/g.output', () => {
  const unknownCd = /^(?:cd "\$D"|cd -|cd ~\/proj|cd|cd \/home\/u\/a && cd \/home\/u\/b|cd -P \/home\/u\/proj) && cat >> rec\.md <<EOF\n/
  assert.equal(prove('H', 'unknown').length, 6)
  for (const [, i] of prove('H', 'unknown')) {
    assert.ok(unknownCd.test(i.command), i.command)
    assert.ok(isRound(i.command.split('\n')[2]), i.command)
    assert.ok(i.command.includes('- gate gates/r.out'), i.command)
  }
  assert.ok(under('gates/r.out', '/tmp/w'))
  assert.ok(isRound(prove('H', 'orch')[1].command.split('\n')[2]))
  assert.ok(prove('H', 'orch')[1].command.startsWith('cd /home/u/proj && cat >> .doctrine/records/e1.md <<EOF\n'))
  for (const [k, dir] of [['kitDurable', '/home/u/fixture'], ['kitTmp', '/tmp/k']]) {
    const c = prove('H', k)[1].command
    assert.ok(c.startsWith(`cd ${dir}\n`), k)
    assert.ok(c.includes('- gate .doctrine/records/gate-r1.out.result'), k)
    assert.ok(isRound(c.split('\n')[4].replace('$T', '2026-10-14T10:00:00Z')), k)
  }
  assert.ok(path.resolve('/tmp/k', '.doctrine/records/gate-r1.out.result').startsWith('/tmp/'))
  assert.ok(!path.resolve('/home/u/fixture', '.doctrine/records/gate-r1.out.result').startsWith('/tmp/'))
  assert.ok(isRound(prove('F', 'inTextGate')[1].command.split("'")[1]))
  assert.ok(F.inTextGate[1].command.split("'")[1].split(' ').includes('/tmp/g.output'))
})

test('3n: every key of F, R, G, GR, H, LK and FS was obtained by a proof above through prove() or is in BASH, and every BASH entry names a key of those tables', () => {
  // The names first, so an emptied table still leaves every unproved key named; the emptiness and BASH checks after.
  // Over the registry and the imported tables both, so a key added to either, or an emptied TABLES, is still named.
  const done = new Set([...proved, ...BASH])
  assert.deepStrictEqual([...new Set([...unproved(TABLES, done), ...unproved({ F, R, G, GR, H, LK, FS }, done)])], [])
  for (const k of list(BASH)) { const [t, key] = k.split('.'); assert.ok(Object.hasOwn(TABLES[t] ?? {}, key), k) }
  for (const [t, tab] of rows(TABLES)) list(Object.keys(tab), t)
})

test('3o: unproved over a synthetic table S whose key tmpOut2 no proof obtained names S.tmpOut2 and only that; S really holds tmpOut2 unrecorded and seen recorded', () => {
  const S = { seen: 1, tmpOut2: 2 }, done = new Set(['S.seen'])
  assert.deepStrictEqual(unproved({ S }, done), ['S.tmpOut2'])
  assert.ok(Object.hasOwn(S, 'tmpOut2'))
  assert.ok(!done.has('S.tmpOut2'))
  assert.ok(done.has('S.seen'))
})
