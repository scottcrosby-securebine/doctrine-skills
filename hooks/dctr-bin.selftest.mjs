// Behavioral tamper test for bin/dctr, the runtime's one entry command (E19, W11), per CLAUDE.md's three clauses.
//
//   node hooks/dctr-bin.selftest.mjs      exit 0 all clauses passed, 1 otherwise
//
// Clause 1 trips: an unknown subcommand and an unknown second word exit 2, `--help` runs no script, and a skill
// text naming a subcommand the command lacks is caught. Clause 2 stays quiet on the real thing: `--version` is the
// runtime manifest's version, every subcommand and second word answers `--help`, a run passes its argv and exit
// code through, and every `dctr` use the skills name answers `--help`. Clause 3 proves the fixtures carry what
// they are built to carry without running the command.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

let bad = 0
let lastClause = null
process.on('uncaughtException', (e) => {
  console.log(`FAIL  the suite threw after ${lastClause ?? 'its first line'}: ${String(e?.message || e).split('\n')[0]}`)
  process.exit(1)
})
const clause = (n, ok, detail) => { lastClause = n.split(' — ')[0]; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`); if (!ok) { bad++; console.log('        ' + detail) } }

const ROOT = path.join(import.meta.dirname, '..')
const DCTR = path.join(ROOT, 'bin', 'dctr')
const SKILLS = path.join(ROOT, 'plugins', 'doctrine', 'skills')
const run = (file, args, opts = {}) => {
  const r = spawnSync(process.execPath, [file, ...args], { encoding: 'utf8', ...opts })
  return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), stdout: r.stdout || '' }
}
const version = (f) => JSON.parse(fs.readFileSync(f, 'utf8')).version

// A copy of bin/dctr beside a fake hooks/ whose every script records its argv and exits 7.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-bin-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
fs.mkdirSync(path.join(tmp, 'bin')); fs.mkdirSync(path.join(tmp, 'hooks'))
const FAKE = path.join(tmp, 'bin', 'dctr')
if (fs.existsSync(DCTR)) fs.copyFileSync(DCTR, FAKE)
const trip = path.join(tmp, 'ran.log')
for (const f of fs.readdirSync(path.join(ROOT, 'hooks')).filter((f) => /^dctr-[a-z-]+\.mjs$/.test(f) && !f.includes('selftest'))) {
  fs.writeFileSync(path.join(tmp, 'hooks', f), `import fs from 'node:fs'\nfs.appendFileSync(${JSON.stringify(trip)}, JSON.stringify([${JSON.stringify(f)}, ...process.argv.slice(2)]) + '\\n')\nprocess.exit(7)\n`)
}
const ran = () => (fs.existsSync(trip) ? fs.readFileSync(trip, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])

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

// ---- clause 1: it trips
const unk = run(FAKE, ['frobnicate', '--help'])
clause('1a an unknown subcommand exits 2 naming it', unk.code === 2 && /frobnicate/.test(unk.out), JSON.stringify(unk))
const unk2 = run(FAKE, ['project', 'chek', '--help'])
clause('1b an unknown second word of a subcommand with listed words exits 2 naming it', unk2.code === 2 && /chek/.test(unk2.out), JSON.stringify(unk2))
const before = ran().length
const helps = [['gate', '--help'], ['gate', 'lbl', '--help'], ['project', 'check', '--help'], ['send', 'report', '--help'], ['codex', 'install', '--help'], ['doctor', '--help']].map((a) => run(FAKE, a))
clause('1c --help runs no script, and each help exits 0 printing usage', fs.existsSync(FAKE) && helps.every((h) => h.code === 0 && /^dctr /m.test(h.stdout)) && ran().length === before, JSON.stringify({ helps, ran: ran() }))
fs.rmSync(trip, { force: true })
const typed = run(FAKE, ['pane', 'type', '/t', '--help'])
const said = run(FAKE, ['send', 'report', 'report', '--help'])
clause('1e a --help that is an argument past the subcommand and its word is passed through, not answered', typed.code === 7 && said.code === 7 && JSON.stringify(ran()) === JSON.stringify([['dctr-pane.mjs', 'type', '/t', '--help'], ['dctr-send.mjs', 'report', 'report', '--help']]), JSON.stringify({ typed, said, ran: ran() }))
const doc = run(FAKE, ['doctor', 'typo', '--help'])
clause('1f a subcommand that takes no second word refuses one', doc.code === 2 && /typo/.test(doc.out), JSON.stringify(doc))
clause('1d a skill text naming a subcommand the command lacks is caught', fs.existsSync(DCTR) && !answers(DCTR, 'project chek') && !answers(DCTR, 'frobnicate'), 'answers() accepted a use the command lacks')

// ---- clause 2: quiet on the real thing
const runtimeV = version(path.join(ROOT, '.claude-plugin', 'plugin.json'))
const v = run(DCTR, ['--version'])
clause('2a --version prints the runtime manifest version', v.code === 0 && v.stdout.trim() === runtimeV, JSON.stringify(v) + ' want ' + runtimeV)
const vs = [path.join(ROOT, 'plugin.json'), path.join(ROOT, 'plugins', 'doctrine', '.claude-plugin', 'plugin.json'), path.join(ROOT, 'plugins', 'doctrine', 'plugin.json')].map(version)
const direct = spawnSync(DCTR, ['--version'], { encoding: 'utf8' })
clause('2a2 bin/dctr is executable and runs by its own name', (fs.statSync(DCTR).mode & 0o111) !== 0 && direct.status === 0 && direct.stdout.trim() === runtimeV, JSON.stringify({ status: direct.status, out: direct.stdout, err: String(direct.error || '') }))
fs.rmSync(trip, { force: true })
const gateRun = run(FAKE, ['gate', 'l', 'o', '--', 'npm', 'test', '--help'])
clause('2a3 a --help inside the command after -- is passed through, not answered', gateRun.code === 7 && JSON.stringify(ran()) === JSON.stringify([['dctr-gate.mjs', 'l', 'o', '--', 'npm', 'test', '--help']]), JSON.stringify({ gateRun, ran: ran() }))
clause('2b every manifest carries the runtime version (one release)', vs.every((x) => x === runtimeV), JSON.stringify(vs))
const help = run(DCTR, ['--help'])
const subs = [...help.stdout.matchAll(/^\s*dctr ([a-z][a-z-]*)(?: ([a-z][a-z-]*|<[^>]+>))?/gm)].map((m) => [m[1], m[2]])
const fails = subs.filter(([a, b]) => run(DCTR, b && !b.startsWith('<') ? [a, b, '--help'] : [a, '--help']).code !== 0)
const WANT = ['codex', 'doctor', 'gate', 'lane', 'lanewatch', 'notify', 'orchestrate', 'pane', 'project', 'send', 'token']
const listed = [...new Set(subs.map(([a]) => a))].sort()
const gone = missingWords(DCTR)
clause('2c2 every second word a runtime script\'s own header lists answers --help in the launcher', HEADER_WORDS.length >= 20 && !gone.length, JSON.stringify({ n: HEADER_WORDS.length, gone }))
clause('2c the usage lists exactly the eleven subcommands, and each with its second words answers --help', help.code === 0 && JSON.stringify(listed) === JSON.stringify(WANT) && !fails.length, JSON.stringify({ code: help.code, listed, fails }))
fs.rmSync(trip, { force: true })
const pass = run(FAKE, ['project', 'check', '/a b', '--x'])
clause('2d a run passes argv and exit code through', pass.code === 7 && JSON.stringify(ran()) === JSON.stringify([['dctr-project.mjs', 'check', '/a b', '--x']]), JSON.stringify({ pass, ran: ran() }))
const SUBNAMES = ['codex', 'doctor', 'gate', 'lane', 'lanewatch', 'notify', 'orchestrate', 'pane', 'project', 'send', 'token']
const wordOf = Object.fromEntries(HEADER_WORDS.map(([s, w]) => [s, w]))
const routed = SUBNAMES.map((s) => { fs.rmSync(trip, { force: true }); const r = run(FAKE, wordOf[s] ? [s, wordOf[s]] : [s]); return [s, r.code, ran()[0]?.[0]] }).filter(([s, code, script]) => code !== 7 || script !== `dctr-${s}.mjs`)
clause('2d2 every subcommand runs its own script', !routed.length, JSON.stringify(routed))
const plain = spawnSync(process.execPath, ['--no-experimental-detect-module', DCTR, '--version'], { encoding: 'utf8' })
clause('2d3 bin/dctr runs on a Node that does not detect ES modules (it is CommonJS)', plain.status === 0 && plain.stdout.trim() === runtimeV, JSON.stringify({ status: plain.status, err: (plain.stderr || '').slice(0, 200) }))
{
  // A stub that announces itself, records a SIGTERM it receives, and waits: the doctor's shape.
  const ready = path.join(tmp, 'ready'), got = path.join(tmp, 'got')
  fs.writeFileSync(path.join(tmp, 'hooks', 'dctr-doctor.mjs'), `import fs from 'node:fs'\nprocess.on('SIGTERM', () => { fs.writeFileSync(${JSON.stringify(got)}, 'TERM'); process.exit(0) })\nfs.writeFileSync(${JSON.stringify(ready)}, 'up')\nsetInterval(() => {}, 1000)\n`)
  const { spawn } = await import('node:child_process')
  const child = spawn(process.execPath, [FAKE, 'doctor'], { stdio: 'ignore' })
  const until = async (f, ms) => { for (let i = 0; i < ms / 50 && !fs.existsSync(f); i++) await new Promise((r) => setTimeout(r, 50)); return fs.existsSync(f) }
  const up = await until(ready, 5000)
  child.kill('SIGTERM')
  const forwarded = await until(got, 5000)
  await new Promise((r) => (child.exitCode !== null || child.signalCode !== null ? r() : child.on('exit', r)))
  clause('2d4 a SIGTERM to dctr reaches the script it runs', up && forwarded, JSON.stringify({ up, forwarded }))
  fs.writeFileSync(path.join(tmp, 'hooks', 'dctr-doctor.mjs'), `import fs from 'node:fs'\nfs.appendFileSync(${JSON.stringify(trip)}, JSON.stringify(['dctr-doctor.mjs', ...process.argv.slice(2)]) + '\\n')\nprocess.exit(7)\n`)
}
const uses = new Map()
for (const f of walk(SKILLS)) for (const u of named(fs.readFileSync(f, 'utf8'))) if (!uses.has(u)) uses.set(u, path.relative(ROOT, f))
const dead = [...uses].filter(([u]) => !answers(DCTR, u))
clause('2e every dctr use the skills name answers --help', uses.size > 0 && !dead.length, JSON.stringify({ n: uses.size, dead }))
const paths = walk(SKILLS).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l]).filter(([, , l]) => HOOKPATH.test(l)).map(([f, i]) => `${path.relative(ROOT, f)}:${i}`))
clause('2f no skill line names a path into hooks/', !paths.length, paths.join(', '))
const calls = walk(SKILLS).flatMap((f) => runsScript(fs.readFileSync(f, 'utf8')).map((c) => `${path.relative(ROOT, f)}: ${c}`))
clause('2g no skill code span runs a runtime script by its file name (`dctr-send.mjs wake ...`) in place of its dctr subcommand', !calls.length, calls.join(', '))
const wakeHelp = run(DCTR, ['send', 'wake', '--help'])
clause('2h a second word\'s --help prints that word\'s usage alone, not a longer word it prefixes', wakeHelp.code === 0 && wakeHelp.stdout.trim().split('\n').length === 1 && !wakeHelp.stdout.includes('wake-all'), JSON.stringify(wakeHelp))

// ---- clause 3: the fixtures carry their defects, proved without the command
const SCRIPTS = fs.readdirSync(path.join(ROOT, 'hooks')).filter((f) => /^dctr-[a-z-]+\.mjs$/.test(f) && !f.includes('selftest')).sort()
const fakes = fs.readdirSync(path.join(tmp, 'hooks')).sort()
clause('3a0 the fake hooks folder holds exactly one stub per runtime script, each a tripwire and none the real one', JSON.stringify(fakes) === JSON.stringify(SCRIPTS) && fakes.every((f) => /process\.exit\(7\)/.test(fs.readFileSync(path.join(tmp, 'hooks', f), 'utf8')) && fs.readFileSync(path.join(tmp, 'hooks', f), 'utf8') !== fs.readFileSync(path.join(ROOT, 'hooks', f), 'utf8')), JSON.stringify({ fakes: fakes.length, scripts: SCRIPTS.length }))
clause('3a the fake hooks folder holds a script per runtime script and no real one', fs.readdirSync(path.join(tmp, 'hooks')).some((f) => f === 'dctr-project.mjs') && !fs.readFileSync(path.join(tmp, 'hooks', 'dctr-project.mjs'), 'utf8').includes('PROJECT.md'), 'the fake is not a tripwire')
clause('3b the typo fixture names a word no runtime script header lists', !fs.readFileSync(path.join(ROOT, 'hooks', 'dctr-project.mjs'), 'utf8').includes('dctr-project.mjs chek') && named('run `dctr project chek`').includes('project chek'), 'the reader or the fixture is wrong')
clause('3c the reader finds a fenced use and an inline one', JSON.stringify(named('a `dctr gate x y -- t` b\n```\ndctr send report r t\n```')) === JSON.stringify(['gate x', 'send report']), JSON.stringify(named('a `dctr gate x y -- t` b\n```\ndctr send report r t\n```')))
clause('3e the script-call reader finds a call by file name however it is spelled, and not a file named alone',
  runsScript('run `dctr-send.mjs wake <role>`').length === 1 && runsScript('run `node dctr-send.mjs wake lane`').length === 1 && runsScript('`node "dctr-send.mjs" wake lane`').length === 1 && runsScript('`node dctr-doctor.mjs`').length === 1 && !runsScript('`ls dctr-send.mjs dctr-lane.mjs`').length && runsScript('```\nnode x/hooks/dctr-lane.mjs reset a b\n```').length === 1 &&
    !runsScript('in the runtime\'s `dctr-lib.mjs`').length && !runsScript('`dctr send wake <role>`').length, 'reader')
const dropped = path.join(tmp, 'bin', 'dctr-dropped')
fs.writeFileSync(dropped, fs.readFileSync(DCTR, 'utf8').replace(/,\s*'own'\s*\]/, ']'))
clause('3f a launcher copy with pane own dropped from its words is caught by the header-word check', fs.readFileSync(dropped, 'utf8') !== fs.readFileSync(DCTR, 'utf8') && missingWords(dropped).includes('pane own'), JSON.stringify(missingWords(dropped)))
const noLine = path.join(tmp, 'bin', 'dctr-noline')
fs.writeFileSync(noLine, fs.readFileSync(DCTR, 'utf8').replace(/,\s*'dctr pane own <tee-file> agent\|user'/, ''))
clause('3g a launcher copy with the pane own usage line deleted is caught by the header-word check', fs.readFileSync(noLine, 'utf8') !== fs.readFileSync(DCTR, 'utf8') && missingWords(noLine).includes('pane own'), JSON.stringify(missingWords(noLine)))
clause('3h the dctr reader finds a dctr reached by a quoted path', JSON.stringify(named('`node "${CODEX_HOME:-$HOME/.codex}/plugins/x/bin/dctr" codex install`')) === JSON.stringify(['codex install']), JSON.stringify(named('`node "${CODEX_HOME:-$HOME/.codex}/plugins/x/bin/dctr" codex install`')))
clause('3d the hooks-path pattern matches the forms it is for', ['`node <plugin-root>/hooks/dctr-gate.mjs`', 'node hooks/dctr-send.mjs', '${CLAUDE_PLUGIN_ROOT}/hooks/x'].every((l) => HOOKPATH.test(l)) && !HOOKPATH.test('`dctr gate`'), 'pattern')

if (bad) { console.log(`${bad} clause(s) failed`); process.exit(1) }
console.log('all clauses passed')
