// The shape report (design B 6.9): files over the size tripwire, each module's fan-in, test lines against code
// lines, the slowest tests, and gate time against the gate's budget. It reports and never fails on a number:
// a number over its tripwire is a finding to grade, so the exit is 0 whatever the lines say.
//
//   node tools/shape-report.mjs [<gate out-file>...]
//
// It reads this repo's JavaScript as text and runs nothing: it never starts a suite and never imports
// hooks/dctr-mutations.mjs. Timings come only from gate out-files it is handed, as `dctr gate` leaves them:
// `<out>.cmd` written at launch and `<out>.result` at completion, so a gate's time is the span between the two
// files' modification times, summed over the gates handed. The slowest tests are the slowest command lines of
// the form remote-gate.sh prints into the transcript, `=== exit=N Ns :: <command>`. With no gate handed, the
// slowest line and the gate time say unknown.
//
// The units are every .mjs under hooks/ (subfolders included, hooks/band/ aside) that is not a test, a test
// helper or the mutation table, counted as E20-D4 counts them. Exit 0 with the report, 2 when a handed gate
// out-file, its .cmd or its .result is not a readable file.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const TRIPWIRE = 1000
const BUDGET = 1800 // seconds, ruled in E18-R24
const SLOWEST = 3
const TEST_RE = /\.(selftest|test|integration\.test|fake|fixtures)\.mjs$/
const SOURCE_RE = /\.(mjs|js|ts|tsx)$/
const isTable = (p) => path.basename(p).startsWith('dctr-mutations')

function walk(dir, skip = () => false) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    if (skip(p, e)) return []
    return e.isDirectory() ? walk(p, skip) : [p]
  })
}
const lineCount = (t) => (t === '' ? 0 : t.split('\n').length - (t.endsWith('\n') ? 1 : 0))
const linesOf = (p) => lineCount(fs.readFileSync(p, 'utf8'))
const sum = (ps) => ps.reduce((n, p) => n + linesOf(p), 0)

// shortcut: imports are matched as text, not parsed. A relative specifier after `from` or `import(` counts unless
// an odd number of quotes of either kind stands before it on its line (an import quoted inside a string), and a
// computed `import(ID)` counts where ID is set to `path.join(import.meta.dirname, '<file>')`. So an import inside a
// template or a comment counts unless an odd quote stands before it on its line, and a relative specifier after an
// odd quote (an apostrophe, an escaped quote) is dropped, though a computed import(ID) is not; parse the files if a
// count is ever disputed.
const SPEC_RE = /\b(?:from|import)\s*\(?\s*(['"])(\.{1,2}\/[^'"]+)\1/g
const JOIN_RE = /\b(\w+)\s*=\s*path\.join\(import\.meta\.dirname,\s*(['"])([^'"]+)\2\)/g
const odd = (t, q) => t.split(q).length % 2 === 0

function specifiers(text) {
  const specs = text.split('\n').flatMap((l) => [...l.matchAll(SPEC_RE)]
    .filter((m) => !odd(l.slice(0, m.index), '"') && !odd(l.slice(0, m.index), "'")).map((m) => m[2]))
  const joined = new Map([...text.matchAll(JOIN_RE)].map((m) => [m[1], m[3]]))
  for (const [, id] of text.matchAll(/\bimport\(\s*(\w+)\s*\)/g)) if (joined.has(id)) specs.push(joined.get(id))
  return specs
}

export function shapeReport(root, outFiles) {
  const hooks = path.join(root, 'hooks')
  const rel = (p) => path.relative(root, p).split(path.sep).join('/')
  const outsideBand = walk(hooks, (p) => p === path.join(hooks, 'band')).filter((p) => p.endsWith('.mjs'))
  const units = outsideBand.filter((p) => !TEST_RE.test(p) && !isTable(p)).sort()
  const tests = outsideBand.filter((p) => TEST_RE.test(p))

  const over = units.map((p) => [p, linesOf(p)]).filter(([, n]) => n > TRIPWIRE)
  const size = over.length ? over.map(([p, n]) => `${rel(p)} (${n})`).join(', ') : 'none'

  const fanIn = new Map(units.map((p) => [p, new Set()]))
  const importers = ['hooks', 'tools', 'plugins'].flatMap((d) => walk(path.join(root, d), (p, e) => e.isDirectory() && e.name === 'node_modules'))
  for (const file of importers.filter((p) => SOURCE_RE.test(p))) {
    for (const spec of specifiers(fs.readFileSync(file, 'utf8'))) {
      const target = path.resolve(path.dirname(file), spec)
      if (target !== file) fanIn.get(target)?.add(file)
    }
  }
  const fan = [...fanIn].map(([p, s]) => [rel(p), s.size]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))

  const code = sum(units), test = sum(tests)
  const ratio = code ? (test / code).toFixed(2) : 'unknown'

  let slowest = 'unknown (no gate out-file handed)', gateTime = 'gate time unknown (no gate out-file handed)'
  if (outFiles.length) {
    const spans = outFiles.map((o) => (fs.statSync(`${o}.result`).mtimeMs - fs.statSync(`${o}.cmd`).mtimeMs) / 1000)
    const total = Math.round(spans.reduce((a, b) => a + b, 0))
    const verdict = total > BUDGET ? `over budget by ${total - BUDGET} s` : 'within budget'
    gateTime = `gate time ${total} s over ${outFiles.length} gate${outFiles.length === 1 ? '' : 's'}, ${verdict}`
    const timed = outFiles.flatMap((o) => [...fs.readFileSync(o, 'utf8').matchAll(/^=== exit=\S+ (\d+)s :: (.*)$/gm)])
      .map((m) => [Number(m[1]), m[2]]).sort((a, b) => b[0] - a[0])
    slowest = timed.length ? timed.slice(0, SLOWEST).map(([s, c]) => `${s}s ${c}`).join('; ') : 'unknown (no "=== exit=N Ns :: command" line in the handed gates)'
  }

  return [
    `size: ${size}`,
    `fan-in: ${fan.map(([p, n]) => `${p} ${n}`).join(', ') || 'none'}`,
    `test-ratio: ${ratio} (${test} test lines / ${code} code lines)`,
    `slowest: ${slowest}`,
    `gate-budget: ${BUDGET} seconds; ${gateTime}`,
  ].join('\n') + '\n'
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const outFiles = process.argv.slice(2)
  for (const o of outFiles) {
    for (const f of [o, `${o}.cmd`, `${o}.result`]) {
      try { fs.accessSync(f, fs.constants.R_OK); if (!fs.statSync(f).isFile()) throw new Error() } catch { console.error(`shape-report: cannot read ${f}`); process.exit(2) }
    }
  }
  process.stdout.write(shapeReport(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), outFiles))
}
