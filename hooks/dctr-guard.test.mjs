// node:test suite over the pure half of the orchestrator's write guard (E15 e15-guard): guardAllowed and guardReal in
// dctr-writeguard.mjs, each allowed path beside a refused twin, and the reader this file defines over hooks/hooks.json,
// on planted copies and on the real file, with the proofs that those inputs carry their cases read without the code
// they feed. No process is spawned and no temp dir is made: guardReal reads an injected filesystem, apart from one row
// that hands the real one a path holding a NUL byte. hooks/dctr-guard.integration.test.mjs drives the hook itself.
// Every module-scope table, emptied, trips a test. Each title names the inputs its test runs and the outcome it
// asserts for them, nothing beyond those inputs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { guardAllowed, guardReal } from './dctr-writeguard.mjs'

// A table's rows, failing when the table is emptied.
const list = (t) => { assert.ok(t.length > 0, 'the fixture table is empty'); return t }
const rows = (t) => list(Object.entries(t))

// ---------------------------------------------------------------- guardAllowed

const C = { run: '/w/o/.doctrine/records/orchestrate', records: '/w/o/.doctrine/records', checkout: '/w/o', record: '/w/p/docs/epics/E1.md' }
const IN = [C.record, '/w/o/.doctrine/records/x.md', `${C.run}/inbox/m.md`, `${C.run}/held/lane-a/m.md`, `${C.run}/model/lane-a`,
  `${C.run}/waiting-questions.md`, `${C.run}/limits.log`, `${C.run}/events.log`, `${C.run}/guard.log`, '/w/o/docs/PROJECT.md',
  '/w/o/docs/epics/E2.md', '/w/o/docs/epics/sub/x.md', '/w/o/SESSION_MEMORY.md', '/w/o/docs/handoffs/h.md',
  '/w/o/.doctrine/auto-cycle.stop', '/w/o/.doctrine/auto-cycle-state.json']
const OUT = ['/w/o/src/a.txt', '/w/o/docs/PROJECT.md.bak', '/w/o/docs/epicsX/a.md', '/w/o/docs/epics', '/w/o/docs/handoffs',
  '/w/o/sub/SESSION_MEMORY.md', '/w/o/sub/docs/handoffs/h.md', '/w/o/.doctrine/records2/x.md', '/w/o/.doctrine/records',
  '/w/o/.doctrine/auto-cycle/x', '/w/o/.doctrine/x/auto-cycle.stop', '/w/o/.doctrine/autocycle.stop', '/w/p/docs/epics/E2.md',
  '/w/p/docs/epics/E1.md.bak', '/w/o2/docs/handoffs/h.md', '/w/o/docs/PROJECT.md/x']

test('1a: guardAllowed returns true for each IN path: the record, files under the Records path (the run\'s inbox, held and model folders, waiting-questions, limits, events and guard logs), docs/PROJECT.md, files under docs/epics/, SESSION_MEMORY.md, a file under docs/handoffs/ and two .doctrine/auto-cycle files (E15-D22)', () => {
  for (const p of list(IN)) assert.equal(guardAllowed(p, C), true, p)
})

test('1b: guardAllowed returns false for each OUT path: a neighbouring name, the folder itself, the same name one level down, a sibling repo, a file inside a folder named like an auto-cycle file', () => {
  for (const p of list(OUT)) assert.equal(guardAllowed(p, C), false, p)
})

test('1c: with record null, guardAllowed returns false for the record\'s path and true for /w/o/docs/handoffs/h.md', () => {
  assert.equal(guardAllowed(C.record, { ...C, record: null }), false)
  assert.equal(guardAllowed('/w/o/docs/handoffs/h.md', { ...C, record: null }), true)
})

// ---------------------------------------------------------------- guardReal on an injected filesystem

// A lower-cased tree whose realpath spells every existing path in lower case, as a case-insensitive volume does, and an
// error injected per operation. `exact` makes it a case-sensitive volume instead, finding each path only as stored,
// /c/DOCS a folder beside /c/docs. lstat gives each file its own ino, and every path at or under `fault.mount` a device
// of its own.
const err = (code) => Object.assign(new Error(code), { code })
const FAKE = ['/', '/c', '/c/docs', '/c/docs/project.md', '/c/l', '/c/DOCS']
const fakeIo = (fault = {}, exact = false) => {
  const stored = (p) => list(FAKE).includes(exact ? p : p.toLowerCase()) ? (exact ? p : p.toLowerCase()) : null
  return {
    lstat: (p) => { if (fault.lstat && p.endsWith(fault.lstat[0])) throw err(fault.lstat[1]); const s = stored(p); if (s === null) throw err('ENOENT'); return { dev: fault.mount && (s + '/').startsWith(fault.mount + '/') ? 2 : 1, ino: FAKE.indexOf(s), isSymbolicLink: () => s === '/c/l' } },
    readlink: (p) => { if (fault.readlink) throw err(fault.readlink); return '/gone/t.md' },
    realpath: (p) => { if (fault.realpath && p.toLowerCase() === fault.realpath[0]) throw err(fault.realpath[1]); const s = stored(p); if (s === null) throw err('ENOENT'); return s },
  }
}
const gr = (p, io) => { try { return guardReal(p, '/c', io) } catch (e) { return `throws ${e.code}` } }
// Each row: [name, path, io, expected]. An io of undefined is guardReal's default, the real filesystem.
const GR = [
  ['a case alias of an existing file', '/C/DOCS/PROJECT.md', fakeIo(), '/c/docs/project.md'],
  ['a missing name under a case alias, in lower case as the case-insensitive volume reads it', 'Docs/New.md', fakeIo(), '/c/docs/new.md'],
  ['on a case-sensitive volume a missing name, kept as written', 'docs/New.md', fakeIo({}, true), '/c/docs/New.md'],
  ['on a case-sensitive volume a case alias, another name kept as written', 'Docs/project.md', fakeIo({}, true), '/c/Docs/project.md'],
  ['on a case-sensitive volume holding docs and DOCS, a missing name under docs kept as written', '/c/docs/Old.md', fakeIo({}, true), '/c/docs/Old.md'],
  ['a volume mounted at /c/docs, with no cased name below its root, read as case-sensitive', '/c/docs/New.md', fakeIo({ mount: '/c/docs' }), '/c/docs/New.md'],
  ['EIO on the lstat that reads whether the volume ignores case', '/c/docs/new.md', fakeIo({ lstat: ['/DOCS', 'EIO'] }), 'throws EIO'],
  ['a missing component (ENOENT) kept as written', '/c/x/y.md', fakeIo(), '/c/x/y.md'],
  ['a parent that is a file (ENOTDIR) kept as written', '/c/docs/project.md/x', fakeIo({ lstat: ['/x', 'ENOTDIR'] }), '/c/docs/project.md/x'],
  ['a dangling link followed', '/c/l', fakeIo(), '/gone/t.md'],
  ['EIO on lstat', '/c/docs/project.md', fakeIo({ lstat: ['/docs', 'EIO'] }), 'throws EIO'],
  ['EACCES on lstat', '/c/docs/project.md', fakeIo({ lstat: ['/docs', 'EACCES'] }), 'throws EACCES'],
  ['EIO on readlink', '/c/l', fakeIo({ readlink: 'EIO' }), 'throws EIO'],
  ['EIO on the realpath of the existing prefix', '/c/docs/new.md', fakeIo({ realpath: ['/c/docs', 'EIO'] }), 'throws EIO'],
  ['a NUL byte, on the real filesystem', '/c/a\u0000b.md', undefined, 'throws ERR_INVALID_ARG_VALUE'],
]

test('1g: guardReal from /c returns each GR row\'s path or throws its code: a case alias, a missing name under one in lower case, on a case-sensitive volume a missing name, a case alias and a name under docs beside DOCS kept as written, a volume mounted at /c/docs read as case-sensitive, EIO on the case read throws, ENOENT and ENOTDIR kept as written, a dangling link followed, EIO and EACCES on lstat, EIO on readlink and on realpath, and a NUL byte, throw (E15-D183, G1)', () => {
  for (const [name, p, io, want] of list(GR)) assert.equal(gr(p, io), want, name)
})

test('3h: without guardReal: fakeIo spells /C/DOCS/PROJECT.md as /c/docs/project.md and has no /c/docs/new.md, its link names /gone/t.md which FAKE lacks, its case-sensitive twin gives /c/DOCS another ino than /c/docs, the case-insensitive one the same, its mount puts /c/docs on a device apart from /c, and its readlink fault throws EIO', () => {
  const fio = fakeIo()
  assert.equal(fio.realpath('/C/DOCS/PROJECT.md'), '/c/docs/project.md')
  assert.throws(() => fio.realpath('/c/docs/new.md'), (e) => e.code === 'ENOENT')
  assert.equal(fio.readlink('/c/l'), '/gone/t.md')
  assert.ok(!list(FAKE).includes('/gone'))
  assert.notEqual(fakeIo({}, true).lstat('/c/DOCS').ino, fakeIo({}, true).lstat('/c/docs').ino)
  assert.equal(fio.lstat('/C/DOCS').ino, fio.lstat('/c/docs').ino)
  assert.notEqual(fakeIo({ mount: '/c/docs' }).lstat('/c/docs').dev, fakeIo({ mount: '/c/docs' }).lstat('/c').dev)
  assert.throws(() => fakeIo({ readlink: 'EIO' }).readlink('/c/l'), (e) => e.code === 'EIO')
})

// ---------------------------------------------------------------- the hooks.json reader

// The guard's own PreToolUse group is the one whose command runs dctr-guard.mjs, never the first group, and its matcher
// is read as Claude Code compares it, against the whole tool name.
const whole = (m, name) => { try { return new RegExp(`^(?:${m})$`).test(name) } catch { return false } }
const GUARDED = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit']
// MCP tool names are built at run time: the doctor's scan flags a connector tool name written in any file under hooks/.
const MCP = `mcp${'__'}`, MCP_WRITE = `${MCP}MCP_DOCKER__write_file`, MCP_READ = `${MCP}x__read_thing`
const UNGUARDED = ['Bash', MCP_WRITE, MCP_READ, 'Read']
function readGuard(hj) {
  const groups = (hj?.hooks?.PreToolUse || []).filter((g) => (g.hooks || []).some((h) => /dctr-guard\.mjs/.test(h.command || '')))
  if (groups.length !== 1) return `${groups.length} PreToolUse groups run dctr-guard.mjs`
  const g = groups[0]
  if (!g.hooks.every((h) => h.type === 'command' && /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/dctr-guard\.mjs"$/.test(h.command))) return 'the guard\'s group runs another command too'
  const miss = list(GUARDED).filter((t) => !whole(g.matcher, t)), hit = list(UNGUARDED).filter((t) => whole(g.matcher, t))
  if (miss.length || hit.length) return `matcher ${JSON.stringify(g.matcher)} misses ${JSON.stringify(miss)} and matches ${JSON.stringify(hit)}`
  return 'ok'
}
const hj = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'hooks.json'), 'utf8'))
const plant = (fn) => { const c = structuredClone(hj); fn(c.hooks.PreToolUse); return c }
const guardIdx = (pre) => pre.findIndex((g) => (g.hooks || []).some((h) => /dctr-guard\.mjs/.test(h.command || '')))
const PLANTED = {
  removed: plant((pre) => { const i = guardIdx(pre); if (i >= 0) pre.splice(i, 1) }),
  writeEdit: plant((pre) => { const i = guardIdx(pre); if (i >= 0) pre[i].matcher = 'Write|Edit' }),
  noMulti: plant((pre) => { const i = guardIdx(pre); if (i >= 0) pre[i].matcher = 'Write|Edit|NotebookEdit' }),
  writeBash: plant((pre) => { const i = guardIdx(pre); if (i >= 0) pre[i].matcher = 'Write|Bash' }),
  bashWriteEdit: plant((pre) => { const i = guardIdx(pre); if (i >= 0) pre[i].matcher = 'Bash|Write|Edit' }),
  broad: plant((pre) => { const i = guardIdx(pre); if (i >= 0) pre[i].matcher = `Bash|Write|Edit|MultiEdit|NotebookEdit|${MCP}.*` }),
  merged: plant((pre) => { const i = guardIdx(pre); if (i >= 0) { const [g] = pre.splice(i, 1); pre[0].hooks.push(...g.hooks) } }),
}

test('1d: readGuard reads no PLANTED copy as ok: the guard entry removed, a matcher of Write|Edit, Write|Edit|NotebookEdit, Write|Bash, Bash|Write|Edit or Bash|Write|Edit|MultiEdit|NotebookEdit and every MCP tool, and the guard merged into the round guard\'s group (E15-D19, D20, D21, D118, D223 controls)', () => {
  for (const [k, c] of rows(PLANTED)) assert.notEqual(readGuard(c), 'ok', k)
})

test('1e: readGuard reads hooks.json as ok: one PreToolUse group of its own running dctr-guard.mjs, its matcher matching Write, Edit, MultiEdit and NotebookEdit as whole names and none of Bash, the MCP tools MCP_DOCKER write_file and x read_thing, and Read (E15-D19, D20, D21, D118, D223)', () => {
  assert.equal(readGuard(hj), 'ok')
})

test('1f: the hooks.json description names dctr-guard.mjs and the matcher Write|Edit|MultiEdit|NotebookEdit', () => {
  assert.match(hj.description, /dctr-guard\.mjs/)
  assert.ok(hj.description.includes('Write|Edit|MultiEdit|NotebookEdit'), hj.description.slice(-600))
})

test('3e: without the reader: the removed copy names no dctr-guard.mjs, Write|Edit lacks NotebookEdit, Write|Edit|NotebookEdit has Edit and lacks MultiEdit, Write|Bash and Bash|Write|Edit name Bash, the broad one names an MCP pattern, and the merged copy\'s first group runs two commands, one of them dctr-guard.mjs', () => {
  assert.ok(!JSON.stringify(PLANTED.removed.hooks.PreToolUse).includes('dctr-guard.mjs'))
  const ms = (k) => PLANTED[k].hooks.PreToolUse[guardIdx(PLANTED[k].hooks.PreToolUse)]?.matcher.split('|')
  assert.ok(!ms('writeEdit')?.includes('NotebookEdit'), 'writeEdit')
  assert.ok(!ms('noMulti')?.includes('MultiEdit'), 'noMulti lacks MultiEdit')
  assert.ok(ms('noMulti')?.includes('Edit'), 'noMulti has Edit')
  assert.ok(ms('writeBash')?.includes('Bash'), 'writeBash')
  assert.ok(ms('bashWriteEdit')?.includes('Bash'), 'bashWriteEdit')
  assert.ok(ms('broad')?.some((x) => x.startsWith(MCP)), 'broad')
  assert.equal(PLANTED.merged.hooks.PreToolUse[0].hooks.length, 2)
  assert.ok(JSON.stringify(PLANTED.merged.hooks.PreToolUse[0]).includes('dctr-guard.mjs'))
})
