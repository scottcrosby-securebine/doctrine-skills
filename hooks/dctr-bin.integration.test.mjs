// node:test integration suite over bin/dctr, the runtime's one entry command (E19, W11). It replaces
// hooks/dctr-bin.selftest.mjs clause for clause, each test titled with its old clause id; it spawns node, so it is an
// integration file. bin/dctr is no unit, so it has no fast file.
//
// 1x tests trip: an unknown subcommand and an unknown second word exit 2, `--help` runs no script, and a skill text
// naming a subcommand the command lacks is caught. 2x tests stay quiet on the real thing: `--version` is the runtime
// manifest's version, every subcommand and second word answers `--help`, a run passes its argv and exit code through,
// and every `dctr` use the skills name answers `--help`. 3x tests prove the fixtures carry what they are built to
// carry: 3f and 3g by running an edited copy of bin/dctr, the others without running any launcher.
//
// Which launcher each test runs. 1a, 1b, 1c, 1e, 1f, 2a3, 2d and 2d2 run a copy of bin/dctr beside a fake hooks/ whose
// every script records its argv to a log and exits 7, so no real script runs; each of them that reads that log clears
// it first. 2d4 runs a copy of its own beside one stub doctor script. 1d, 2a, 2a2, 2c, 2c2, 2d3, 2e and 2h run the
// real bin/dctr and read only its usage, version or exit code. 2b, 2f and 2g read files and run no launcher.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'

const ROOT = path.join(import.meta.dirname, '..')
const DCTR = path.join(ROOT, 'bin', 'dctr')
const SKILLS = path.join(ROOT, 'plugins', 'doctrine', 'skills')
const run = (file, args, opts = {}) => {
  const r = spawnSync(process.execPath, [file, ...args], { encoding: 'utf8', ...opts })
  return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), stdout: r.stdout || '' }
}
const version = (f) => JSON.parse(fs.readFileSync(f, 'utf8')).version
const runtimeV = version(path.join(ROOT, '.claude-plugin', 'plugin.json'))

// The runtime scripts bin/dctr may run: every hooks/dctr-<name>.mjs, test files (which carry a dot) left out.
const SCRIPTS = fs.readdirSync(path.join(ROOT, 'hooks')).filter((f) => /^dctr-[a-z-]+\.mjs$/.test(f)).sort()

// A copy of bin/dctr beside a fake hooks/ whose every script records its argv and exits 7.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-bin-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
fs.mkdirSync(path.join(tmp, 'bin')); fs.mkdirSync(path.join(tmp, 'hooks'))
const FAKE = path.join(tmp, 'bin', 'dctr')
if (fs.existsSync(DCTR)) fs.copyFileSync(DCTR, FAKE)
const trip = path.join(tmp, 'ran.log')
const stub = (f) => `import fs from 'node:fs'\nfs.appendFileSync(${JSON.stringify(trip)}, JSON.stringify([${JSON.stringify(f)}, ...process.argv.slice(2)]) + '\\n')\nprocess.exit(7)\n`
for (const f of SCRIPTS) fs.writeFileSync(path.join(tmp, 'hooks', f), stub(f))
const ran = () => (fs.existsSync(trip) ? fs.readFileSync(trip, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
const clearRan = () => fs.rmSync(trip, { force: true })

// Every `dctr <w1> [<w2>]` a text names in a code span or a fenced line: E19-D5's reading, offline.
function named(text) {
  const code = [...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1])
  let fence = false
  for (const l of text.split('\n')) { if (/^\s*```/.test(l)) { fence = !fence; continue } if (fence) code.push(l) }
  const out = new Set()
  for (const c of code) for (const m of c.replace(/\s+/g, ' ').matchAll(/(?:^|[\s;&|(])(?:["'][^"'\s]*\/dctr["']|[^\s"';&|()]*\/dctr|dctr) ([a-z][a-z-]*)(?: ([a-z][a-z-]*))?/g)) out.add(m[2] ? `${m[1]} ${m[2]}` : m[1])
  return [...out]
}
// A named use answers when `dctr w1 w2 --help` exits 0, or `dctr w1 --help` does and its usage takes an argument there.
function answers(file, use) {
  const [w1, w2] = use.split(' ')
  if (w2) {
    if (run(file, [w1, w2, '--help']).code === 0) return true
    const top = run(file, [w1, '--help'])
    return top.code === 0 && new RegExp(`dctr ${w1} <`).test(top.out)
  }
  return run(file, [w1, '--help']).code === 0
}
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
// Every second word a runtime script's own header lists (`//   node hooks/dctr-X.mjs <word> ...`, one space after
// the file name), read from the script and never from the launcher, so a word the launcher drops is still expected.
const HEADER_WORDS = fs.readdirSync(path.join(ROOT, 'hooks')).filter((f) => /^dctr-[a-z]+\.mjs$/.test(f)).flatMap((f) =>
  [...fs.readFileSync(path.join(ROOT, 'hooks', f), 'utf8').split('\n').slice(0, 30).join('\n').matchAll(new RegExp(`^//\\s+node hooks/${f.replace('.', '\\.')} ([a-z][a-z-]*)`, 'gm'))]
    .map((m) => [f.replace(/^dctr-|\.mjs$/g, ''), m[1]]))
const missingWords = (file) => HEADER_WORDS.filter(([s, w]) => { const h = run(file, [s, w, '--help']); return h.code !== 0 || !h.stdout.includes(`dctr ${s} ${w}`) }).map((x) => x.join(' '))
// A code span or fenced line that runs a runtime script by its file name: the name followed by an argument.
const runsScript = (text) => {
  const code = [...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1])
  let fence = false
  for (const l of text.split('\n')) { if (/^\s*```/.test(l)) { fence = !fence; continue } if (fence) code.push(l) }
  return code.filter((c) => /(?:^|[\s;&|(])node\s+(?:-\S+\s+)*["']?[^\s"']*dctr-[a-z]+\.mjs\b/.test(c) || /^\s*["']?[^\s"']*dctr-[a-z]+\.mjs["']?\s+[a-z<'"]/.test(c))
}
const HOOKPATH = /(<plugin-root>|CLAUDE_PLUGIN_ROOT\}?|PLUGIN_ROOT\}?)\/hooks\/|\bhooks\/dctr-/
const SUBNAMES = ['codex', 'doctor', 'gate', 'lane', 'lanewatch', 'notify', 'orchestrate', 'pane', 'project', 'send', 'token']

// ---- 1x: it trips

test('1a: `dctr frobnicate --help`, an unknown subcommand, exits 2 naming it', () => {
  const unk = run(FAKE, ['frobnicate', '--help'])
  assert.ok(unk.code === 2 && /frobnicate/.test(unk.out), JSON.stringify(unk))
})

test('1b: `dctr project chek --help`, an unknown second word of a subcommand with listed words, exits 2 naming it', () => {
  const unk2 = run(FAKE, ['project', 'chek', '--help'])
  assert.ok(unk2.code === 2 && /chek/.test(unk2.out), JSON.stringify(unk2))
})

test('1c: --help after gate, gate lbl, project check, send report, codex install and doctor runs no script, and each exits 0 printing a dctr usage line', () => {
  clearRan()
  const helps = [['gate', '--help'], ['gate', 'lbl', '--help'], ['project', 'check', '--help'], ['send', 'report', '--help'], ['codex', 'install', '--help'], ['doctor', '--help']].map((a) => run(FAKE, a))
  assert.ok(fs.existsSync(FAKE) && helps.every((h) => h.code === 0 && /^dctr /m.test(h.stdout)) && ran().length === 0, JSON.stringify({ helps, ran: ran() }))
})

test('1e: a --help that is an argument past the subcommand and its word (pane type /t --help, send report report --help) is passed through to the script, not answered', () => {
  clearRan()
  const typed = run(FAKE, ['pane', 'type', '/t', '--help'])
  const said = run(FAKE, ['send', 'report', 'report', '--help'])
  assert.ok(typed.code === 7 && said.code === 7 && JSON.stringify(ran()) === JSON.stringify([['dctr-pane.mjs', 'type', '/t', '--help'], ['dctr-send.mjs', 'report', 'report', '--help']]), JSON.stringify({ typed, said, ran: ran() }))
})

test('1f: `dctr doctor typo --help`, a second word to a subcommand that takes none, exits 2 naming it', () => {
  const doc = run(FAKE, ['doctor', 'typo', '--help'])
  assert.ok(doc.code === 2 && /typo/.test(doc.out), JSON.stringify(doc))
})

test('1d: a skill text naming a use the command lacks (project chek, frobnicate) does not answer on the real bin/dctr', () => {
  assert.ok(fs.existsSync(DCTR) && !answers(DCTR, 'project chek') && !answers(DCTR, 'frobnicate'), 'answers() accepted a use the command lacks')
})

// ---- 2x: quiet on the real thing

test('2a: `dctr --version` prints the runtime manifest version', () => {
  const v = run(DCTR, ['--version'])
  assert.ok(v.code === 0 && v.stdout.trim() === runtimeV, JSON.stringify(v) + ' want ' + runtimeV)
})

test('2a2: bin/dctr is executable and `bin/dctr --version` run by its own name prints the runtime version', () => {
  const direct = spawnSync(DCTR, ['--version'], { encoding: 'utf8' })
  assert.ok((fs.statSync(DCTR).mode & 0o111) !== 0 && direct.status === 0 && direct.stdout.trim() === runtimeV, JSON.stringify({ status: direct.status, out: direct.stdout, err: String(direct.error || '') }))
})

test('2a3: `dctr gate l o -- npm test --help`, a --help inside the command after --, is passed through to the gate script, not answered', () => {
  clearRan()
  const gateRun = run(FAKE, ['gate', 'l', 'o', '--', 'npm', 'test', '--help'])
  assert.ok(gateRun.code === 7 && JSON.stringify(ran()) === JSON.stringify([['dctr-gate.mjs', 'l', 'o', '--', 'npm', 'test', '--help']]), JSON.stringify({ gateRun, ran: ran() }))
})

test('2b: the root plugin.json and both doctrine plugin manifests carry the runtime manifest\'s version (one release)', () => {
  const vs = [path.join(ROOT, 'plugin.json'), path.join(ROOT, 'plugins', 'doctrine', '.claude-plugin', 'plugin.json'), path.join(ROOT, 'plugins', 'doctrine', 'plugin.json')].map(version)
  assert.ok(vs.every((x) => x === runtimeV), JSON.stringify(vs))
})

test('2c2: every second word a runtime script\'s own header lists, at least 20 of them, answers --help in the launcher with its own usage', () => {
  const gone = missingWords(DCTR)
  assert.ok(HEADER_WORDS.length >= 20 && !gone.length, JSON.stringify({ n: HEADER_WORDS.length, gone }))
})

test('2c: `dctr --help` lists exactly the eleven subcommands, and each with its second words answers --help', () => {
  const help = run(DCTR, ['--help'])
  const subs = [...help.stdout.matchAll(/^\s*dctr ([a-z][a-z-]*)(?: ([a-z][a-z-]*|<[^>]+>))?/gm)].map((m) => [m[1], m[2]])
  const fails = subs.filter(([a, b]) => run(DCTR, b && !b.startsWith('<') ? [a, b, '--help'] : [a, '--help']).code !== 0)
  const listed = [...new Set(subs.map(([a]) => a))].sort()
  assert.ok(help.code === 0 && JSON.stringify(listed) === JSON.stringify(SUBNAMES) && !fails.length, JSON.stringify({ code: help.code, listed, fails }))
})

test('2d: `dctr project check \'/a b\' --x` passes its argv and the script\'s exit code 7 through', () => {
  clearRan()
  const pass = run(FAKE, ['project', 'check', '/a b', '--x'])
  assert.ok(pass.code === 7 && JSON.stringify(ran()) === JSON.stringify([['dctr-project.mjs', 'check', '/a b', '--x']]), JSON.stringify({ pass, ran: ran() }))
})

test('2d2: every one of the eleven subcommands runs its own hooks/dctr-<subcommand>.mjs', () => {
  const wordOf = Object.fromEntries(HEADER_WORDS.map(([s, w]) => [s, w]))
  const routed = SUBNAMES.map((s) => { clearRan(); const r = run(FAKE, wordOf[s] ? [s, wordOf[s]] : [s]); return [s, r.code, ran()[0]?.[0]] }).filter(([s, code, script]) => code !== 7 || script !== `dctr-${s}.mjs`)
  assert.ok(!routed.length, JSON.stringify(routed))
})

test('2d3: bin/dctr runs on a Node started with --no-experimental-detect-module (it is CommonJS)', () => {
  const plain = spawnSync(process.execPath, ['--no-experimental-detect-module', DCTR, '--version'], { encoding: 'utf8' })
  assert.ok(plain.status === 0 && plain.stdout.trim() === runtimeV, JSON.stringify({ status: plain.status, err: (plain.stderr || '').slice(0, 200) }))
})

test('2d4: a SIGTERM to `dctr doctor` reaches the doctor script it runs', async () => {
  // A copy of the launcher beside one stub that announces itself, records a SIGTERM it receives, and waits: the doctor's shape.
  const dir = fs.mkdtempSync(path.join(tmp, 'term-'))
  fs.mkdirSync(path.join(dir, 'bin')); fs.mkdirSync(path.join(dir, 'hooks'))
  fs.copyFileSync(DCTR, path.join(dir, 'bin', 'dctr'))
  const ready = path.join(dir, 'ready'), got = path.join(dir, 'got')
  fs.writeFileSync(path.join(dir, 'hooks', 'dctr-doctor.mjs'), `import fs from 'node:fs'\nprocess.on('SIGTERM', () => { fs.writeFileSync(${JSON.stringify(got)}, 'TERM'); process.exit(0) })\nfs.writeFileSync(${JSON.stringify(ready)}, 'up')\nsetInterval(() => {}, 1000)\n`)
  const child = spawn(process.execPath, [path.join(dir, 'bin', 'dctr'), 'doctor'], { stdio: 'ignore' })
  const until = async (f, ms) => { for (let i = 0; i < ms / 50 && !fs.existsSync(f); i++) await new Promise((r) => setTimeout(r, 50)); return fs.existsSync(f) }
  const up = await until(ready, 5000)
  child.kill('SIGTERM')
  const forwarded = await until(got, 5000)
  await new Promise((r) => (child.exitCode !== null || child.signalCode !== null ? r() : child.on('exit', r)))
  assert.ok(up && forwarded, JSON.stringify({ up, forwarded }))
})

test('2e: every dctr use the skills name in a code span or fenced line answers --help', () => {
  const uses = new Map()
  for (const f of walk(SKILLS)) for (const u of named(fs.readFileSync(f, 'utf8'))) if (!uses.has(u)) uses.set(u, path.relative(ROOT, f))
  const dead = [...uses].filter(([u]) => !answers(DCTR, u))
  assert.ok(uses.size > 0 && !dead.length, JSON.stringify({ n: uses.size, dead }))
})

test('2f: no skill line names a path into hooks/', () => {
  const paths = walk(SKILLS).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l]).filter(([, , l]) => HOOKPATH.test(l)).map(([f, i]) => `${path.relative(ROOT, f)}:${i}`))
  assert.ok(!paths.length, paths.join(', '))
})

test('2g: no skill code span runs a runtime script by its file name (`dctr-send.mjs wake ...`) in place of its dctr subcommand', () => {
  const calls = walk(SKILLS).flatMap((f) => runsScript(fs.readFileSync(f, 'utf8')).map((c) => `${path.relative(ROOT, f)}: ${c}`))
  assert.ok(!calls.length, calls.join(', '))
})

test('2h: `dctr send wake --help` prints the one usage line of wake, not of wake-all, the longer word it prefixes', () => {
  const wakeHelp = run(DCTR, ['send', 'wake', '--help'])
  assert.ok(wakeHelp.code === 0 && wakeHelp.stdout.trim().split('\n').length === 1 && !wakeHelp.stdout.includes('wake-all'), JSON.stringify(wakeHelp))
})

// ---- 3x: the fixtures carry their defects, proved without the command (3f and 3g on an edited copy of it)

test('3a0: without the command: the fake hooks folder holds exactly one stub per runtime script, each a tripwire and none the real one', () => {
  const fakes = fs.readdirSync(path.join(tmp, 'hooks')).sort()
  assert.ok(JSON.stringify(fakes) === JSON.stringify(SCRIPTS) && fakes.every((f) => /process\.exit\(7\)/.test(fs.readFileSync(path.join(tmp, 'hooks', f), 'utf8')) && fs.readFileSync(path.join(tmp, 'hooks', f), 'utf8') !== fs.readFileSync(path.join(ROOT, 'hooks', f), 'utf8')), JSON.stringify({ fakes: fakes.length, scripts: SCRIPTS.length }))
})

test('3a: without the command: the fake hooks folder holds a dctr-project.mjs that is a tripwire, not the real script', () => {
  assert.ok(fs.readdirSync(path.join(tmp, 'hooks')).some((f) => f === 'dctr-project.mjs') && !fs.readFileSync(path.join(tmp, 'hooks', 'dctr-project.mjs'), 'utf8').includes('PROJECT.md'), 'the fake is not a tripwire')
})

test('3b: without the command: the typo fixture `dctr project chek` names a word the real dctr-project.mjs never lists, and the reader finds it', () => {
  assert.ok(!fs.readFileSync(path.join(ROOT, 'hooks', 'dctr-project.mjs'), 'utf8').includes('dctr-project.mjs chek') && named('run `dctr project chek`').includes('project chek'), 'the reader or the fixture is wrong')
})

test('3c: without the command: the dctr reader finds a fenced use (send report) and an inline one (gate x)', () => {
  const got = named('a `dctr gate x y -- t` b\n```\ndctr send report r t\n```')
  assert.ok(JSON.stringify(got) === JSON.stringify(['gate x', 'send report']), JSON.stringify(got))
})

test('3e: without the command: the script-call reader finds a call by file name however it is spelled, and not a file named alone', () => {
  assert.ok(runsScript('run `dctr-send.mjs wake <role>`').length === 1 && runsScript('run `node dctr-send.mjs wake lane`').length === 1 && runsScript('`node "dctr-send.mjs" wake lane`').length === 1 && runsScript('`node dctr-doctor.mjs`').length === 1 && !runsScript('`ls dctr-send.mjs dctr-lane.mjs`').length && runsScript('```\nnode x/hooks/dctr-lane.mjs reset a b\n```').length === 1 &&
    !runsScript('in the runtime\'s `dctr-lib.mjs`').length && !runsScript('`dctr send wake <role>`').length, 'reader')
})

test('3f: a launcher copy with pane own dropped from its words is caught by the header-word check', () => {
  const dropped = path.join(tmp, 'bin', 'dctr-dropped')
  fs.writeFileSync(dropped, fs.readFileSync(DCTR, 'utf8').replace(/,\s*'own'\s*\]/, ']'))
  assert.ok(fs.readFileSync(dropped, 'utf8') !== fs.readFileSync(DCTR, 'utf8') && missingWords(dropped).includes('pane own'), JSON.stringify(missingWords(dropped)))
})

test('3g: a launcher copy with the pane own usage line deleted is caught by the header-word check', () => {
  const noLine = path.join(tmp, 'bin', 'dctr-noline')
  fs.writeFileSync(noLine, fs.readFileSync(DCTR, 'utf8').replace(/,\s*'dctr pane own <tee-file> agent\|user'/, ''))
  assert.ok(fs.readFileSync(noLine, 'utf8') !== fs.readFileSync(DCTR, 'utf8') && missingWords(noLine).includes('pane own'), JSON.stringify(missingWords(noLine)))
})

test('3h: without the command: the dctr reader finds a dctr reached by a quoted path', () => {
  const got = named('`node "${CODEX_HOME:-$HOME/.codex}/plugins/x/bin/dctr" codex install`')
  assert.ok(JSON.stringify(got) === JSON.stringify(['codex install']), JSON.stringify(got))
})

test('3d: without the command: the hooks-path pattern matches <plugin-root>/hooks/, hooks/dctr- and ${CLAUDE_PLUGIN_ROOT}/hooks/, and not `dctr gate`', () => {
  assert.ok(['`node <plugin-root>/hooks/dctr-gate.mjs`', 'node hooks/dctr-send.mjs', '${CLAUDE_PLUGIN_ROOT}/hooks/x'].every((l) => HOOKPATH.test(l)) && !HOOKPATH.test('`dctr gate`'), 'pattern')
})
