// Tests for tools/shape-report.mjs. Each fixture tree is written whole under the OS temp dir from the literals in its
// test, so the files, imports and transcript lines a test plants are those literals and nothing else. Before it reads
// the report, a test proves without the report what a literal does not show at a glance: line counts, gate spans,
// which files exist, and the line that plants or quotes each import a fan-in line counts or leaves out. The CLI tests
// spawn the script; the last reads this repo itself.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { shapeReport } from './shape-report.mjs'

const SCRIPT = fileURLToPath(new URL('./shape-report.mjs', import.meta.url))
const lines = (n, last = '\n') => Array.from({ length: n }, (_, i) => `// ${i}`).join('\n') + last

const roots = []
after(() => { for (const r of roots) fs.rmSync(r, { recursive: true, force: true }) })
function tree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shape-report-'))
  roots.push(root)
  for (const [p, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true })
    fs.writeFileSync(path.join(root, p), body)
  }
  return root
}
const line = (out, label) => new RegExp(`^${label}: (.*)$`, 'm').exec(out)?.[1]
const wc = (root, p) => { const t = fs.readFileSync(path.join(root, p), 'utf8'); return t.split('\n').length - (t.endsWith('\n') ? 1 : 0) }

/** A gate out-file as dctr gate leaves it: transcript, .cmd written at launch, .result at completion. */
function gate(root, name, transcript, seconds) {
  const out = path.join(root, name)
  fs.writeFileSync(out, transcript)
  fs.writeFileSync(`${out}.cmd`, '["sh","remote-gate.sh","x"]\n')
  fs.writeFileSync(`${out}.result`, 'exit=0\n')
  const t0 = new Date('2026-12-10T00:00:00Z')
  fs.utimesSync(`${out}.cmd`, t0, t0)
  fs.utimesSync(`${out}.result`, t0, new Date(t0.getTime() + seconds * 1000))
  return out
}

test('size names a unit over 1000 lines in a subfolder, and no test, band file, mutation table or 1000-line unit', () => {
  const root = tree({
    'hooks/sub/big.mjs': lines(1000, '\n// last'), // 1001 lines, no final newline
    'hooks/edge.mjs': lines(1000),
    'hooks/edge.test.mjs': lines(2000),
    'hooks/edge.fixtures.mjs': lines(2000),
    'hooks/band/band.mjs': lines(2000),
    'hooks/dctr-mutations.mjs': lines(2000),
  })
  assert.equal(wc(root, 'hooks/sub/big.mjs'), 1001)
  assert.equal(wc(root, 'hooks/edge.mjs'), 1000)
  for (const p of ['hooks/edge.test.mjs', 'hooks/edge.fixtures.mjs', 'hooks/band/band.mjs', 'hooks/dctr-mutations.mjs']) assert.equal(wc(root, p), 2000)
  assert.equal(line(shapeReport(root, []), 'size'), 'hooks/sub/big.mjs (1001)')
})

test('size is exactly none when no unit is over 1000 lines', () => {
  const root = tree({ 'hooks/a.mjs': lines(1000), 'hooks/a.test.mjs': lines(5000) })
  assert.equal(wc(root, 'hooks/a.mjs'), 1000)
  assert.equal(line(shapeReport(root, []), 'size'), 'none')
})

test('fan-in counts each importing file once, from hooks/, its band and tools/, by static, re-export and dynamic import', () => {
  const root = tree({
    'hooks/a.mjs': 'export const a = 1\n',
    'hooks/b.mjs': "import { a } from './a.mjs'\nimport * as again from './a.mjs'\n",
    'hooks/c.mjs': "export { a } from './a.mjs'\n",
    'hooks/a.test.mjs': "const m = await import('./a.mjs')\n",
    'hooks/band/band.ts': "import { a } from '../a.mjs'\n",
    'tools/t.mjs': "import { a } from '../hooks/a.mjs'\n",
    'hooks/lone.mjs': 'export const z = 0\n',
    'hooks/d.mjs': "import x from './missing.mjs'\n",
  })
  const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
  assert.match(read('hooks/b.mjs'), /^import .* from '\.\/a\.mjs'\nimport .* from '\.\/a\.mjs'\n$/)
  assert.match(read('hooks/c.mjs'), /^export \{ a \} from '\.\/a\.mjs'$/m)
  assert.match(read('hooks/a.test.mjs'), /await import\('\.\/a\.mjs'\)/)
  assert.match(read('hooks/band/band.ts'), /from '\.\.\/a\.mjs'/)
  assert.match(read('tools/t.mjs'), /from '\.\.\/hooks\/a\.mjs'/)
  assert.equal(fs.existsSync(path.join(root, 'hooks/missing.mjs')), false)
  assert.equal(line(shapeReport(root, []), 'fan-in'), 'hooks/a.mjs 5, hooks/b.mjs 0, hooks/c.mjs 0, hooks/d.mjs 0, hooks/lone.mjs 0')
})

test('fan-in counts the mutation table and a computed path.join import, an import after a closed string, and no import quoted in a string or a path.join only spawned', () => {
  const root = tree({
    'hooks/lib.mjs': 'export const l = 1\n',
    'hooks/st.mjs': 'export const s = 1\n',
    'hooks/wg.mjs': 'export const w = 1\n',
    'hooks/sp.mjs': 'export const p = 1\n',
    'hooks/ev.mjs': 'export const e = 1\n',
    'hooks/dctr-mutations.mjs': "import { l } from './lib.mjs'\nconst T = [{ from: \"(await import('./wg.mjs')).x\" }]\nconst s = \"a\"; await import('./ev.mjs')\n",
    'hooks/x.test.mjs': "const STATE = path.join(import.meta.dirname, 'st.mjs')\nconst { s } = await import(STATE)\nconst HOOK = path.join(import.meta.dirname, 'sp.mjs')\nspawnSync('node', [HOOK])\n",
  })
  assert.match(fs.readFileSync(path.join(root, 'hooks/dctr-mutations.mjs'), 'utf8'), /^import .* from '\.\/lib\.mjs'$/m)
  assert.match(fs.readFileSync(path.join(root, 'hooks/dctr-mutations.mjs'), 'utf8'), /^[^"\n]*"[^"\n]*import\('\.\/wg\.mjs'\)/m)
  assert.match(fs.readFileSync(path.join(root, 'hooks/dctr-mutations.mjs'), 'utf8'), /^[^"\n]*"[^"\n]*"[^"\n]*import\('\.\/ev\.mjs'\)/m)
  const x = fs.readFileSync(path.join(root, 'hooks/x.test.mjs'), 'utf8')
  assert.match(x, /STATE = path\.join\(import\.meta\.dirname, 'st\.mjs'\)\n.*await import\(STATE\)/)
  assert.match(x, /HOOK = path\.join\(import\.meta\.dirname, 'sp\.mjs'\)/)
  assert.doesNotMatch(x, /import\(HOOK\)/)
  assert.equal(line(shapeReport(root, []), 'fan-in'), 'hooks/ev.mjs 1, hooks/lib.mjs 1, hooks/st.mjs 1, hooks/sp.mjs 0, hooks/wg.mjs 0')
})

test('test-ratio is test lines over unit lines, the mutation table and the band left out', () => {
  const root = tree({
    'hooks/a.mjs': lines(100),
    'hooks/a.test.mjs': lines(150),
    'hooks/a.integration.test.mjs': lines(100),
    'hooks/band/band.test.mjs': lines(900),
    'hooks/dctr-mutations.mjs': lines(900),
  })
  assert.deepEqual(['hooks/a.mjs', 'hooks/a.test.mjs', 'hooks/a.integration.test.mjs', 'hooks/band/band.test.mjs', 'hooks/dctr-mutations.mjs'].map((p) => wc(root, p)), [100, 150, 100, 900, 900])
  assert.equal(line(shapeReport(root, []), 'test-ratio'), '2.50 (250 test lines / 100 code lines)')
})

test('with no gate handed, slowest and gate time say unknown and the budget is 1800 seconds', () => {
  const out = shapeReport(tree({ 'hooks/a.mjs': '' }), [])
  assert.equal(line(out, 'slowest'), 'unknown (no gate out-file handed)')
  assert.equal(line(out, 'gate-budget'), '1800 seconds; gate time unknown (no gate out-file handed)')
})

test('a handed gate gives its span from .cmd to .result and its three slowest commands, slowest first', () => {
  const root = tree({ 'hooks/a.mjs': '' })
  const g = gate(root, 'g.out', [
    'revision abc on host',
    '=== exit=0 5s :: node --test hooks/a.test.mjs',
    '=== exit=1 40s :: node --test hooks/b.test.mjs',
    'some failure tail',
    '=== exit=0 12s :: node tools/doc-check.mjs',
    '=== exit=0 30s :: node --test hooks/c.test.mjs',
    'COMMANDS FAILED: 1 of 4',
  ].join('\n') + '\n', 2000)
  assert.equal(fs.statSync(`${g}.result`).mtimeMs - fs.statSync(`${g}.cmd`).mtimeMs, 2000000)
  const out = shapeReport(root, [g])
  assert.equal(line(out, 'slowest'), '40s node --test hooks/b.test.mjs; 30s node --test hooks/c.test.mjs; 12s node tools/doc-check.mjs')
  assert.equal(line(out, 'gate-budget'), '1800 seconds; gate time 2000 s over 1 gate, over budget by 200 s')
})

test('two handed gates sum their spans, and gates with no timing lines leave slowest unknown', () => {
  const root = tree({ 'hooks/a.mjs': '' })
  const gs = [gate(root, 'a.out', 'plain output\n', 300), gate(root, 'b.out', '', 200)]
  assert.deepEqual(gs.map((g) => (fs.statSync(`${g}.result`).mtimeMs - fs.statSync(`${g}.cmd`).mtimeMs) / 1000), [300, 200])
  assert.equal(gs.some((g) => /^=== /m.test(fs.readFileSync(g, 'utf8'))), false)
  const out = shapeReport(root, gs)
  assert.equal(line(out, 'slowest'), 'unknown (no "=== exit=N Ns :: command" line in the handed gates)')
  assert.equal(line(out, 'gate-budget'), '1800 seconds; gate time 500 s over 2 gates, within budget')
})

test('the CLI exits 2 naming a gate out-file that has no .result', () => {
  const root = tree({ 'g.out': '', 'g.out.cmd': '[]\n' })
  assert.deepEqual(['g.out', 'g.out.cmd', 'g.out.result'].map((f) => fs.existsSync(path.join(root, f))), [true, true, false])
  const r = spawnSync(process.execPath, [SCRIPT, path.join(root, 'g.out')], { encoding: 'utf8' })
  assert.equal(r.status, 2)
  assert.match(r.stderr, /g\.out\.result/)
})

test('the CLI exits 2 naming a gate out-file that is a directory', () => {
  const root = tree({ 'g.out/x': '', 'g.out.cmd': '[]\n', 'g.out.result': 'exit=0\n' })
  assert.equal(fs.statSync(path.join(root, 'g.out')).isDirectory(), true)
  const r = spawnSync(process.execPath, [SCRIPT, path.join(root, 'g.out')], { encoding: 'utf8' })
  assert.equal(r.status, 2)
  assert.match(r.stderr, /cannot read .*g\.out$/m)
})

test('the CLI on this repo exits 0 and prints the five labels, each with a value, in order', () => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.stdout.trimEnd().split('\n').map((l) => /^([a-z-]+): \S/.exec(l)?.[1]), ['size', 'fan-in', 'test-ratio', 'slowest', 'gate-budget'])
})
