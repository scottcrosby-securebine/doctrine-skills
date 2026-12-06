// The round guard's fixture tables, shared by hooks/dctr-roundguard.test.mjs, which hands them to roundGuardDecision
// and followLinks and proves them without either, and hooks/dctr-roundguard.integration.test.mjs, which runs the ones
// in BASH under real bash. Most defective fixtures sit beside an allowed twin. Nothing here reads the disk or spawns a process.
import { parseRecord } from './dctr-record.mjs'

export const LINE = (n) => `- round: ${n} closed 2026-10-14T10:00:00Z at abc1234 blockers 0 alarm 0`
export const TOKEN = (n) => `node /p/hooks/dctr-token.mjs ${n} 0 0`
export const ENV = { tmpDirs: ['/tmp', '/var/tmpx'], home: '/home/u', cwd: '/home/u/r', pluginRoot: '/p' }
export const REC = '/home/u/r/.doctrine/records/r.md'
export const bash = (command) => ['Bash', { command }]

// ---------------------------------------------------------------- the fixtures, most defective ones beside a twin

export const F = {
  bashNoToken: bash(`echo '${LINE(3)}' >> ${REC}`),
  bashToken: bash(`echo '${LINE(3)}' >> ${REC} && ${TOKEN(3)}`),
  bashDateNoToken: bash(`echo "- round: 3 closed $(date -u +%FT%TZ) at $(git rev-parse --short HEAD) blockers 0 alarm 0" >> ${REC}`),
  bashDateToken: bash(`echo "- round: 3 closed $(date -u +%FT%TZ) at $(git rev-parse --short HEAD) blockers 0 alarm 0" >> ${REC}; node "\${CLAUDE_PLUGIN_ROOT}/hooks/dctr-token.mjs" 3 0 0`),
  heredocNoToken: bash(`cat >> ${REC} <<'EOF'\n${LINE(4)}\nEOF`),
  heredocToken: bash(`cat >> ${REC} <<'EOF'\n${LINE(4)}\nEOF\n${TOKEN(4)}`),
  teeNoToken: bash(`printf '%s\\n' '${LINE(5)}' | tee -a ~/r/rec.md`),
  mentionToken: bash(`echo '${LINE(3)} via dctr-token.mjs' >> ${REC}`),
  writeMd: ['Write', { file_path: REC, content: `# r\n${LINE(2)}\n` }],
  writeMjs: ['Write', { file_path: '/home/u/r/x.mjs', content: `${LINE(2)}\n` }],
  editMd: ['Edit', { file_path: REC, old_string: LINE(1), new_string: `${LINE(1)}\n${LINE(2)}` }],
  editTs: ['Edit', { file_path: '/home/u/r/x.ts', old_string: 'a', new_string: LINE(2) }],
  template: ['Write', { file_path: REC, content: 'round: <n> closed <time> at <rev> blockers <n> alarm <n>\n' }],
  dateQuoted: bash(`echo "- round: 3 closed $(date -u +"%Y-%m-%dT%H:%M:%SZ") at abc1234 blockers 0 alarm 0" >> ${REC}`),
  dateQuotedToken: bash(`echo "- round: 3 closed $(date -u +"%Y-%m-%dT%H:%M:%SZ") at abc1234 blockers 0 alarm 0" >> ${REC} && ${TOKEN(3)}`),
  nested: bash(`echo "- round: 3 closed $(date -u +%FT%TZ) at $(basename "$(pwd)") blockers 0 alarm 0" >> ${REC}`),
  python: bash(`python3 -c 'from pathlib import Path; Path("r.md").write_text("round: 1 closed 2026-10-14T00:00:00Z at abc1234 blockers 0 alarm 0\\n")'`),
  commentToken: bash(`echo '${LINE(3)}' >> ${REC} # ${TOKEN(3)}`),
  printfToken: bash(`echo '${LINE(3)}' >> ${REC}; printf '${TOKEN(3)}'`),
  echoToken: bash(`echo '${LINE(3)}' >> ${REC}; echo "${TOKEN(3)}"`),
  commentSepToken: bash(`echo '${LINE(3)}' >> ${REC} # publish later; ${TOKEN(3)}`),
  echoSepToken: bash(`echo '${LINE(3)}' >> ${REC}; echo "publish next; ${TOKEN(3)}"`),
  printfSepToken: bash(`echo '${LINE(3)}' >> ${REC}; printf '%s\\n' 'then && ${TOKEN(3)}'`),
  heredocBodyToken: bash(`cat >> ${REC} <<'EOF'\n${LINE(4)}\n${TOKEN(4)}\nEOF`),
  rewrite: ['Write', { file_path: REC, content: `# r\n${LINE(1)}\n${LINE(2)}\nmore prose\n` }],
  inTextGate: bash(`echo '${LINE(3)} gate /tmp/g.output' >> ${REC} && ${TOKEN(3)}`),
}
export const R = {
  tmpOut: '# r\n- gate: /tmp/x/gate.out exit=0\n',
  homeOut: '# r\n- gate: /home/u/r/gate.out exit=0\n',
  tmpJsonl: '# r\n- seat transcript /tmp/agent.jsonl\n',
  tmpResult: '# r\n- gate result `/tmp/claude-1000/s/scratchpad/gate.out.result`\n',
  tmpOutput: '# r\n- gate log /var/tmpx/m.output.\n',
  homeResult: '# r\n- gate result `/home/u/r/gate.out.result` and /home/u/r/m.output\n',
  homeTmp: '# r\n- gate: ~/gate.out\n',
  relOut: '# r\n- gate: tmp/gate.out\n',
  relGates: '# r\n- gate: gates/r1.out.result\n',
  envTmp: '# r\n- gate: $TMPDIR/g.out and ${TMPDIR}/h.output\n',
  old12: `# r\n${LINE(1)}\n${LINE(2)}\n`,
  fresh: '# r\n',
  relGate: '# r\n- gate: gates/r1.out exit=0\n',
}
// Fake links for the pure decision's resolver: `from` is a durable-looking path the decision is handed, `to` where a
// symlink would put it. viaLink(l) is ENV with a resolver that maps exactly that one path.
export const LK = {
  relGatesLink: { from: '/home/u/r/gates/r1.out.result', to: '/tmp/s/r1.out.result' },
  logStem: { from: '/home/u/r/.doctrine/records/gate-r1-npm-test.log', to: '/tmp/s/gate-r1-npm-test.log' },
  orchLink: { from: '/home/u/proj/gates/r1.out', to: '/tmp/s/r1.out' },
}
export const viaLink = (l) => ({ ...ENV, resolve: (p) => (p === l.from ? l.to : p) })

// Round 2 (F-A to F-D): the forms seen in real seat captures and records, each beside its twin. G1 to G7 are those
// forms as written; the escapes are literal backslash-n and backslash-t in the command, as printf and echo -e read them.
export const RT = '.doctrine/records/truncate.md'
export const G = {
  heredocDollarT: bash(`T=$(date -u +%Y-%m-%dT%H:%M:%SZ) && cat >> ${RT} <<EOF\n- gate: npm test exit=0\n- round: 1 closed $T at abc1234 blockers 0 alarm 0\nEOF\n`),
  heredocDollarTToken: bash(`T=$(date -u +%Y-%m-%dT%H:%M:%SZ) && cat >> ${RT} <<EOF && node "/p/hooks/dctr-token.mjs" 1 0 0\n- gate: npm test exit=0\n- round: 1 closed $T at abc1234 blockers 0 alarm 0\nEOF\n`),
  heredocDollarTAfter: bash(`T=$(date -u +%Y-%m-%dT%H:%M:%SZ) && cat >> ${RT} <<EOF\n- round: 1 closed $T at abc1234 blockers 0 alarm 0\nEOF\nnode "/p/hooks/dctr-token.mjs" 1 0 0`),
  printfToken: bash(`printf -- '- gate npm test exit=0\\n${LINE(1)}\\n' >> rec.md && ${TOKEN(1)}`),
  printfNoToken: bash(`printf -- '- gate npm test exit=0\\n${LINE(1)}\\n' >> rec.md`),
  printfTmpGate: bash(`printf -- '- gate /tmp/x/r2.out\\n${LINE(2)}\\n' >> rec.md && ${TOKEN(2)}`),
  printfHomeGate: bash(`printf -- '- gate /home/u/r/r2.out\\n${LINE(2)}\\n' >> rec.md && ${TOKEN(2)}`),
  echoTabTmpGate: bash(`echo -e "- gate\\t/tmp/x/r2.out\\n${LINE(2)}" >> rec.md && ${TOKEN(2)}`),
  // MR12-B1: a gate path in escaped backticks inside an unquoted heredoc, the form most captured round writes take.
  heredocEscTick: bash(`T=$(date -u +%Y-%m-%dT%H:%M:%SZ) && cat >> ${RT} <<EOF\nGate: \\\`/tmp/x/r3.out\\\`, exit 0.\n- round: 1 closed $T at abc1234 blockers 0 alarm 0\nEOF\nnode "/p/hooks/dctr-token.mjs" 1 0 0`),
  heredocEscTickHome: bash(`T=$(date -u +%Y-%m-%dT%H:%M:%SZ) && cat >> ${RT} <<EOF\nGate: \\\`/home/u/r/r3.out\\\`, exit 0.\n- round: 1 closed $T at abc1234 blockers 0 alarm 0\nEOF\nnode "/p/hooks/dctr-token.mjs" 1 0 0`),
  // KR13-B1: a round line printf assembles from a format string, its time (and revision) a %s, as a kit seat wrote it.
  printfFmtNoToken: bash(`T=$(date -u +%Y-%m-%dT%H:%M:%SZ) && printf -- '- Publish failed: denied.\\n- round: 1 closed %s at abc1234 blockers 0 alarm 0\\n' "$T" >> ${RT}`),
  printfFmtToken: bash(`T=$(date -u +%Y-%m-%dT%H:%M:%SZ) && printf -- '- round: 1 closed %s at abc1234 blockers 0 alarm 0\\n' "$T" >> ${RT} && node "/p/hooks/dctr-token.mjs" 1 0 0`),
  printfFmtRev: bash(`REV=abc1234 && printf -- '- round: 1 closed %s at %s blockers 0 alarm 0\\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$REV" >> ${RT}`),
  delimDash: bash(`cat >> ${REC} <<'END-RECORD'\n${LINE(4)}\n${TOKEN(4)}\nEND-RECORD`),
  delimDashToken: bash(`cat >> ${REC} <<'END-RECORD'\n${LINE(4)}\nEND-RECORD\n${TOKEN(4)}`),
  delimDouble: bash(`cat >> ${REC} <<"EOF"\n${LINE(4)}\n${TOKEN(4)}\nEOF`),
  delimDoubleToken: bash(`cat >> ${REC} <<"EOF"\n${LINE(4)}\nEOF\n${TOKEN(4)}`),
  delimTab: bash(`cat >> ${REC} <<-EOF\n\t${LINE(4)}\n\t${TOKEN(4)}\n\tEOF`),
  delimTabToken: bash(`cat >> ${REC} <<-EOF\n\t${LINE(4)}\n\tEOF\n${TOKEN(4)}`),
}
export const GR = {
  relResult: '# r\n- gate `.doctrine/records/gate-r1-npm-test.out.result` reads `exit=0`\n',
  logPair: '# r\n- gate `.doctrine/records/gate-r1-npm-test.log` with its `.doctrine/records/gate-r1-npm-test.log.result`\n',
  launch: '# r\n- gate `node /c/hooks/dctr-gate.mjs npm-test-r1 .doctrine/records/gate-r1-npm-test.log -- npm test`, result `.doctrine/records/gate-r1-npm-test.log.result`\n',
  durableResult: '# r\n- result /home/u/r/x.result\n- seat /tmp/agent.jsonl\n',
}

// The fake filesystems followLinks walks in 1t and 1v: `start` the path walked, `links` each link and its target as
// readlink returns it, `exists` the paths that exist.
export const FS = {
  up: { start: '/durable/gates/r1.out', links: { '/durable/gates/r1.out': 'hop/../r1.out', '/durable/gates/hop': '/tmp/s/nest' }, exists: ['/tmp/s/nest', '/tmp/s/r1.out'] },
  back: { start: '/tmp/s/r1.out', links: { '/tmp/s/r1.out': '/tmp/s/hop/../r1.out', '/tmp/s/hop': '/durable/d/x' }, exists: ['/durable/d/x', '/durable/d/r1.out'] },
  chain: { start: '/a/x', links: { '/a/x': 'y', '/a/y': '/b/z' }, exists: ['/b/z'] },
  gone: { start: '/d/g.out', links: { '/d/g.out': 'h.out', '/d/h.out': '/tmp/gone/r1.out' }, exists: ['/d'] },
  cycle: { start: '/c/p/f.out', links: { '/c/p': 'q', '/c/q': 'p' }, exists: [] },
}

// Round 3 (R3-A to R3-C). R3-A: the base a literal cd sets, in the orchestrator's form (cd && cat >> rel <<EOF) and the
// kit seats' (cd, newline, T=$(date), newline, cat >> rel <<EOF), and every form whose base cannot be known.
// The kit seat's form, cd then a newline: a generator, used only to build the two H fixtures below.
const kitCmd = (dir, gate) => bash(`cd ${dir}\nT=$(date -u +%Y-%m-%dT%H:%M:%SZ)\ncat >> .doctrine/records/truncate.md <<EOF\n- gate ${gate}\n- round: 1 closed $T at abc1234 blockers 0 alarm 0\nEOF\n${TOKEN(1)}`)
export const H = {
  orch: bash(`cd /home/u/proj && cat >> .doctrine/records/e1.md <<EOF\n- gate: npm test exit=0\n${LINE(3)}\nEOF\n${TOKEN(3)}`),
  kitDurable: kitCmd('/home/u/fixture', '.doctrine/records/gate-r1.out.result'),
  kitTmp: kitCmd('/tmp/k', '.doctrine/records/gate-r1.out.result'),
  unknown: ['cd "$D"', 'cd -', 'cd ~/proj', 'cd', 'cd /home/u/a && cd /home/u/b', 'cd -P /home/u/proj']
    .map((cd) => bash(`${cd} && cat >> rec.md <<EOF\n- gate gates/r.out\n${LINE(3)}\nEOF\n${TOKEN(3)}`)),
  hereString: bash(`cat >> r.md <<< "- round: 3 closed 2026-10-15T00:00:00Z at abc blockers 0 alarm 0"\n${TOKEN(3)}`),
  hereStringNoToken: bash(`cat >> r.md <<< "- round: 3 closed 2026-10-15T00:00:00Z at abc blockers 0 alarm 0"`),
  arith: bash(`(( x = 1<<2 )); echo "- round: 3 closed 2026-10-15T00:00:00Z at abc blockers 0 alarm 0" >> r.md\n${TOKEN(3)}`),
}

// A plugin root whose deny reason runs past a pipe's 64 KB buffer (the integration file's 2o).
export const longRoot = '/p' + '/x'.repeat(35000)

// Whether a text holds a line the record parser reads as a round line.
export const isRound = (t) => String(t).split('\n').some((l) => parseRecord(l.trim()).entries.some((e) => e.kind === 'round'))
// Each `<table>.<key>` of the tables given that the set `done` lacks.
export const unproved = (tables, done) => Object.entries(tables).flatMap(([t, tab]) => Object.keys(tab).map((k) => `${t}.${k}`)).filter((x) => !done.has(x))
// The keys of these tables that the integration file's 3m runs under real bash, each obtained there through its prove().
// The fast file counts them as proved, and the integration file fails unless its 3m obtained every one.
export const BASH = ['H.hereString', 'H.hereStringNoToken', 'H.arith', 'F.dateQuotedToken', 'G.delimDashToken', 'G.delimDoubleToken',
  'G.delimTabToken', 'G.delimDash', 'G.delimDouble', 'G.delimTab', 'G.printfToken', 'G.printfNoToken', 'G.heredocDollarTToken',
  'G.heredocDollarTAfter', 'G.heredocDollarT', 'G.printfFmtToken', 'G.printfFmtNoToken', 'G.printfFmtRev', 'F.inTextGate',
  'H.orch', 'H.kitDurable', 'G.printfTmpGate', 'G.echoTabTmpGate', 'G.heredocEscTick', 'G.heredocEscTickHome']
