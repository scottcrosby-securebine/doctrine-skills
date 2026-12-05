// node:test suite over hooks/dctr-writeguard.mjs, the orchestrator's write guard, each export at its own seam:
// GUARD_TOOLS and GUARD_NAMES compared whole, guardAllowed on absolute paths, guardReal and guardRun on an injected
// volume (vol below: a map of stored names, case-insensitive or exact, with mounts and one error per operation and
// path), and guardRun and guardContext on a fixture tree under one temp directory this file makes under os.tmpdir() and
// removes, since they read the real filesystem for everything but lstat, readlink and realpath, which some tests hand
// them from a case-insensitive or an exact volume emulated over that tree (FOLD and EXACT below). No process is spawned. Each title names the inputs its test hands the export and the outcome it asserts for them, and
// nothing beyond those inputs. Every module-scope table, emptied, trips a test. The 3x tests prove the injected volume
// and the fixture tree carry what the other tests need, without the unit.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { GUARD_TOOLS, GUARD_NAMES, guardAllowed, guardReal, guardRun, guardContext } from './dctr-writeguard.mjs'

// A table's rows, failing when the table is emptied.
const list = (t) => { assert.ok(t.length > 0, 'the fixture table is empty'); return t }
const err = (code) => Object.assign(new Error(code), { code })
// A call's value, or `throws <code>` (the message where the error has no code).
const out = (f) => { try { return f() } catch (e) { return `throws ${e.code ?? e.message}` } }

// ---------------------------------------------------------------- the two tables

test('1a: GUARD_TOOLS is exactly Write, Edit and MultiEdit reading file_path and NotebookEdit reading notebook_path', () => {
  assert.deepEqual(GUARD_TOOLS, { Write: 'file_path', Edit: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' })
})

test('1b: GUARD_NAMES is exactly docs/PROJECT.md, SESSION_MEMORY.md, docs/epics, docs/handoffs and .doctrine, in that order', () => {
  assert.deepEqual(GUARD_NAMES, ['docs/PROJECT.md', 'SESSION_MEMORY.md', 'docs/epics', 'docs/handoffs', '.doctrine'])
})

// ---------------------------------------------------------------- guardAllowed

const C = { records: '/w/o/.doctrine/records', checkout: '/w/o', record: '/w/p/docs/epics/E1.md' }
const IN = [C.record, '/w/o/.doctrine/records/x.md', '/w/o/.doctrine/records/orchestrate/inbox/m.md', '/w/o/docs/PROJECT.md',
  '/w/o/docs/epics/E2.md', '/w/o/docs/epics/sub/x.md', '/w/o/SESSION_MEMORY.md', '/w/o/docs/handoffs/h.md',
  '/w/o/.doctrine/auto-cycle.stop', '/w/o/.doctrine/auto-cycle-state.json']
const OUT = ['/w/o/src/a.txt', '/w/o/docs/PROJECT.md.bak', '/w/o/docs/epicsX/a.md', '/w/o/docs/epics', '/w/o/docs/handoffs',
  '/w/o/docs/handoffsX/h.md', '/w/o/sub/SESSION_MEMORY.md', '/w/o/.doctrine/records2/x.md', '/w/o/.doctrine/records',
  '/w/o/.doctrine/auto-cycle/x', '/w/o/.doctrine/x/auto-cycle.stop', '/w/o/.doctrine/autocycle.stop', '/w/p/docs/epics/E2.md',
  '/w/p/docs/epics/E1.md.bak', '/w/o/SESSION_MEMORY.md.bak']

test('1c: guardAllowed with no names returns true for each IN path: the record, two files under Records, docs/PROJECT.md, two files under docs/epics, SESSION_MEMORY.md, a file under docs/handoffs and two .doctrine/auto-cycle files', () => {
  for (const p of list(IN)) assert.equal(guardAllowed(p, C), true, p)
})

test('1d: guardAllowed with no names returns false for each OUT path: src/a.txt, a neighbouring name of each allowed name (the record, Records, docs/PROJECT.md, docs/epics, SESSION_MEMORY.md, docs/handoffs and the auto-cycle files), docs/epics, docs/handoffs and Records themselves, a memory file one level down, a file inside .doctrine/auto-cycle and .doctrine/x, and a sibling of the record', () => {
  for (const p of list(OUT)) assert.equal(guardAllowed(p, C), false, p)
})

test('1e: guardAllowed with record null returns false for the record\'s path and true for docs/handoffs/h.md', () => {
  assert.equal(guardAllowed(C.record, { ...C, record: null }), false)
  assert.equal(guardAllowed('/w/o/docs/handoffs/h.md', { ...C, record: null }), true)
})

// Names as guardContext gives them on a case-insensitive volume whose checkout stores each name in lower case.
const NAMES = { 'docs/PROJECT.md': '/w/o/docs/project.md', 'SESSION_MEMORY.md': '/w/o/session_memory.md', 'docs/epics': '/w/o/docs/epics',
  'docs/handoffs': '/w/o/docs/handoffs', '.doctrine': '/w/o/.doctrine' }
const BY_NAME = [['/w/o/docs/project.md', true], ['/w/o/session_memory.md', true], ['/w/o/docs/PROJECT.md', false], ['/w/o/SESSION_MEMORY.md', false]]

test('1f: guardAllowed with NAMES returns true for docs/project.md and session_memory.md, and false for docs/PROJECT.md and SESSION_MEMORY.md as joined', () => {
  for (const [p, want] of list(BY_NAME)) assert.equal(guardAllowed(p, { ...C, names: NAMES }), want, p)
})

// ---------------------------------------------------------------- the injected volume

// vol({ tree, ci, mounts, fault }): `tree` maps each stored absolute path to 'dir', 'file' or '->target' (a link); '/'
// is always a folder. With `ci` a name is found in any case and realpath spells it as stored; without, only as stored.
// lstat gives each stored path its own ino, and a device of 2 at or under any path in `mounts`, 1 elsewhere. `fault`
// maps an operation to { path: code }, thrown for that exact path as asked.
function vol({ tree, ci = false, mounts = [], fault = {} }) {
  const key = (p) => ci ? p.toLowerCase() : p
  const stored = new Map(Object.entries({ '/': 'dir', ...tree }).map(([p, v]) => [key(p), { p, v }]))
  const find = (p) => stored.get(key(p))
  const hit = (op, p) => { const c = fault[op]?.[p]; if (c) throw err(c) }
  const ino = (p) => [...stored.keys()].indexOf(key(p))
  const dev = (s) => mounts.some((m) => s === m || s.startsWith(m + '/')) ? 2 : 1
  return {
    lstat: (p) => { hit('lstat', p); const e = find(p); if (!e) throw err('ENOENT'); return { dev: dev(e.p), ino: ino(p), isSymbolicLink: () => e.v.startsWith('->') } },
    readlink: (p) => { hit('readlink', p); const e = find(p); if (!e) throw err('ENOENT'); if (!e.v.startsWith('->')) throw err('EINVAL'); return e.v.slice(2) },
    realpath: (p) => {
      hit('realpath', p)
      let real = '/', hops = 0
      const q = p.split('/')
      while (q.length) {
        const c = q.shift()
        if (!c || c === '.') continue
        if (c === '..') { real = path.dirname(real); continue }
        const e = find(path.join(real, c))
        if (!e) throw err('ENOENT')
        if (!e.v.startsWith('->')) { real = e.p; continue }
        if (++hops > 40) throw err('ELOOP')
        const t = e.v.slice(2)
        if (t.startsWith('/')) real = '/'
        q.unshift(...t.split('/'))
      }
      return real
    },
  }
}

// A case-insensitive volume storing /c/Docs/Project.md, a folder link /c/ln to /x/y, a dangling link /c/dang, a folder /U
// named in upper case and a folder /c/123 whose name holds no cased letter.
const CI = { '/c': 'dir', '/c/Docs': 'dir', '/c/Docs/Project.md': 'file', '/c/ln': '->/x/y', '/x': 'dir', '/x/y': 'dir', '/c/dang': '->/gone/t.md',
  '/U': 'dir', '/c/123': 'dir' }
// An exact volume holding /c/docs and /c/DOCS, two folders.
const CS = { '/c': 'dir', '/c/docs': 'dir', '/c/DOCS': 'dir' }

// Each row: [name, path, volume, expected], guardReal called from /c.
const GR = [
  ['an existing path asked in upper case, spelled as stored with each name below /c in lower case', '/C/DOCS/PROJECT.MD', vol({ tree: CI, ci: true }), '/c/docs/project.md'],
  ['an existing path asked as stored, each name below /c in lower case', '/c/Docs/Project.md', vol({ tree: CI, ci: true }), '/c/docs/project.md'],
  ['a relative path, resolved against /c', 'Docs/Project.md', vol({ tree: CI, ci: true }), '/c/docs/project.md'],
  ['a missing name under an existing folder, in lower case', '/c/docs/NEW.md', vol({ tree: CI, ci: true }), '/c/docs/new.md'],
  ['a missing name under /U, named in upper case, in lower case', '/U/New.md', vol({ tree: CI, ci: true }), '/U/new.md'],
  ['a missing name under /c/123, whose name holds no cased letter, in lower case', '/c/123/New.md', vol({ tree: CI, ci: true }), '/c/123/new.md'],
  ['.. after the link /c/ln, removed as text before the link is followed', '/c/ln/../Docs/Project.md', vol({ tree: CI, ci: true }), '/c/docs/project.md'],
  ['a path under the link /c/ln, read in its target', '/c/ln/z', vol({ tree: CI, ci: true }), '/x/y/z'],
  ['the dangling link /c/dang, read as its target', '/c/dang', vol({ tree: CI, ci: true }), '/gone/t.md'],
  ['on the exact volume, a missing name under docs beside DOCS, kept as written', '/c/docs/New.md', vol({ tree: CS }), '/c/docs/New.md'],
  ['on the exact volume, a missing name asked in another case, kept as written', '/c/Docs/x', vol({ tree: CS }), '/c/Docs/x'],
  ['on a volume mounted at /c/Docs, a missing name kept as written', '/c/Docs/New.md', vol({ tree: CI, ci: true, mounts: ['/c/Docs'] }), '/c/docs/New.md'],
  ['EIO on the lstat of /C, asked to read whether /c ignores case', '/c/Docs/Project.md', vol({ tree: CI, ci: true, fault: { lstat: { '/C': 'EIO' } } }), 'throws EIO'],
  ['EIO on the readlink of /c/ln', '/c/ln/z', vol({ tree: CI, ci: true, fault: { readlink: { '/c/ln': 'EIO' } } }), 'throws EIO'],
  ['EACCES on the lstat of /c/Docs', '/c/Docs/Project.md', vol({ tree: CI, ci: true, fault: { lstat: { '/c/Docs': 'EACCES' } } }), 'throws EACCES'],
  ['EIO on the realpath of the whole path', '/c/Docs/Project.md', vol({ tree: CI, ci: true, fault: { realpath: { '/c/Docs/Project.md': 'EIO' } } }), 'throws EIO'],
]

test('1g: guardReal from /c returns each GR row\'s path or throws its code: a case alias, a stored path and a relative one in lower case below /c, a missing name in lower case under docs, under /U and under /c/123, .. after a link removed as text, a path under a link and a dangling link read in the target, on the exact volume and under a mount missing names kept as written, and EIO or EACCES on lstat, readlink and realpath thrown', () => {
  for (const [name, p, io, want] of list(GR)) assert.equal(out(() => guardReal(p, '/c', io)), want, name)
})

test('1h: guardReal on the real filesystem throws for a path holding a NUL byte', () => {
  assert.match(out(() => guardReal('/a\0b', '/')), /^throws /)
})

// ---------------------------------------------------------------- guardRun on the injected volume

// The fixture tree's root, a temp directory this file makes and removes; GRUN's missing run lies under it.
const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dctr-writeguard-')))
after(() => fs.rmSync(TMP, { recursive: true, force: true }))
const GONE = path.join(TMP, 'gone/orchestrate')
const RUN = { '/r': 'dir', '/r/orchestrate': 'dir', '/r/misnamed': 'dir', '/v': 'dir', '/v/orchestrate': 'dir' }
const runAt = (named, io) => out(() => guardRun({ DCTR_RUN: named }, '/', io))
// Each row: [name, DCTR_RUN, volume, expected run], guardRun called from /. The missing path is held neither by its
// volume nor by the real filesystem, so a real stat of it, which guardRun does not make, would throw.
const GRUN = [
  ['a folder named orchestrate', '/r/orchestrate', vol({ tree: RUN }), '/r/orchestrate'],
  ['a folder named misnamed', '/r/misnamed', vol({ tree: RUN }), null],
  ['a missing folder named orchestrate', GONE, vol({ tree: RUN }), GONE],
  ['a folder named orchestrate, EIO on its lstat', '/r/orchestrate', vol({ tree: RUN, fault: { lstat: { '/r/orchestrate': 'EIO' } } }), '/r/orchestrate'],
  ['a folder named orchestrate, EIO on its realpath', '/r/orchestrate', vol({ tree: RUN, fault: { realpath: { '/r/orchestrate': 'EIO' } } }), '/r/orchestrate'],
  ['a link named orchestrate to misnamed', '/r/orchestrate', vol({ tree: { ...RUN, '/r/orchestrate': '->/r/misnamed' } }), null],
  ['a link named orchestrate to misnamed, EIO on its lstat', '/r/orchestrate', vol({ tree: { ...RUN, '/r/orchestrate': '->/r/misnamed' }, fault: { lstat: { '/r/orchestrate': 'EIO' } } }), null],
  ['a link named orchestrate to /v/orchestrate, EIO on its realpath', '/r/orchestrate', vol({ tree: { ...RUN, '/r/orchestrate': '->/v/orchestrate' }, fault: { realpath: { '/r/orchestrate': 'EIO' } } }), '/r/orchestrate'],
  ['on the exact volume, a folder stored as Orchestrate', '/r/Orchestrate', vol({ tree: { '/r': 'dir', '/r/Orchestrate': 'dir' } }), null],
  ['on the case-insensitive volume, a folder stored as Orchestrate', '/r/Orchestrate', vol({ tree: { '/r': 'dir', '/r/Orchestrate': 'dir' }, ci: true }), '/r/Orchestrate'],
  ['on the case-insensitive volume, a folder stored as Orchestrate, EIO on the lstat of /r', '/r/Orchestrate', vol({ tree: { '/r': 'dir', '/r/Orchestrate': 'dir' }, ci: true, fault: { lstat: { '/r': 'EIO' } } }), '/r/Orchestrate'],
]

test('2a: guardRun with DCTR_RUN set returns { named: DCTR_RUN, run } for each GRUN row, run the path or null: a folder named orchestrate (also missing, or with EIO on its lstat or its realpath) the path, misnamed null, a link to misnamed null (also with EIO on its lstat), a link to another orchestrate with EIO on its realpath the path, Orchestrate null on the exact volume and the path on the case-insensitive one (also with EIO on the lstat of its parent)', () => {
  for (const [name, named, io, run] of list(GRUN)) assert.deepEqual(runAt(named, io), { named, run }, name)
})

test('2b: guardRun with no DCTR_RUN and no DCTR_ROLE throws naming that there is no run', () => {
  assert.equal(out(() => guardRun({}, '/', vol({ tree: RUN }))), 'throws no run: DCTR_RUN is unset and the session\'s repo names no Records path')
})

// ---------------------------------------------------------------- guardRun and guardContext on a fixture tree

const put = (rel, text) => { const f = path.join(TMP, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f }
const dir = (rel) => { const d = path.join(TMP, rel); fs.mkdirSync(d, { recursive: true }); return d }
const loop = (rel) => { const f = path.join(TMP, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.symlinkSync(path.basename(f), f); return f }

// A checkout at `name` with a .git folder, docs/PROJECT.md naming Records, a run folder and docs/handoffs/h.md naming the
// record `rec` (relative to the checkout); with `memory`, the default, a SESSION_MEMORY.md whose kickoff names that
// handoff; and for the default `rec`, rec.md reading - State: Open. Any other `rec` is left for the caller to make.
function checkout(name, { rec = 'rec.md', memory = true } = {}) {
  dir(`${name}/.git`)
  put(`${name}/docs/PROJECT.md`, '# P\n\nRecords: .doctrine/records\n')
  dir(`${name}/.doctrine/records/orchestrate`)
  if (memory) put(`${name}/SESSION_MEMORY.md`, '# S\n\n## Next Session Kickoff\nhandoff: docs/handoffs/h.md | state: open\n')
  put(`${name}/docs/handoffs/h.md`, `supersedes: none\nphase: p Open\nrecord: ${rec} line 3 "- State: Open"\n\n# h\n`)
  if (rec === 'rec.md') put(`${name}/rec.md`, '# r\n\n- State: Open\n')
  return path.join(TMP, name)
}
const ORCH = checkout('Orch')
const SEAT = dir('Seat'); dir('Seat/.git')
const INNER = dir('Orch/inner'); loop('Orch/inner/.git')
const NOMEM = checkout('NoMem', { memory: false })
const MEMDIR = checkout('MemDir', { memory: false }); dir('MemDir/SESSION_MEMORY.md')
const RECLOOP = checkout('RecLoop', { rec: 'rec-loop.md' }); loop('RecLoop/rec-loop.md')
const GITLOOP = checkout('GitLoop'); loop('GitLoop/.doctrine/records/.git')
const UPPER = checkout('Upper'); fs.renameSync(path.join(UPPER, '.doctrine/records/orchestrate'), path.join(UPPER, '.doctrine/records/Orchestrate'))
// Two volumes emulated over the fixture tree on any host, for lstat, readlink and realpath: at and below TMP, asked in
// any case, FOLD finds each name in either case, EXACT only as stored, and each spells what it finds as stored; every
// path outside TMP is the host's own. TMP's own name is matched against its basename and its parent is never listed,
// so only TMP and the folders under it are.
const PARENT = path.dirname(TMP), NAME = path.basename(TMP)
const emulated = (fold) => {
  const same = (a, b) => fold ? a.toLowerCase() === b.toLowerCase() : a === b
  const find = (d, c) => { const hit = d === PARENT ? [NAME].find((n) => same(n, c)) : fs.readdirSync(d).find((n) => same(n, c)); if (hit === undefined) throw err('ENOENT'); return path.join(d, hit) }
  const ours = (p) => p.slice(0, TMP.length).toLowerCase() === TMP.toLowerCase() && (p.length === TMP.length || p[TMP.length] === '/')
  const realpath = (p) => ours(p) ? p.slice(PARENT.length).split('/').filter(Boolean).reduce((d, c) => fs.realpathSync.native(find(d, c)), PARENT) : fs.realpathSync.native(p)
  const entry = (p) => ours(p) ? find(p.length === TMP.length ? PARENT : realpath(path.dirname(p)), path.basename(p)) : p
  return { realpath, lstat: (p) => fs.lstatSync(entry(p)), readlink: (p) => fs.readlinkSync(entry(p)) }
}
const FOLD = emulated(true), EXACT = emulated(false)
dir('Orch/.doctrine/records/misnamed')
put('Orch/.doctrine/file/orchestrate', 'x')
const run = (co) => path.join(co, '.doctrine/records/orchestrate')
const gr = (p, io) => guardReal(p, '/', io)
// guardContext's whole return for checkout `co` on volume `io`: run as asked, every other path as guardReal gives it.
const ctxOf = (co, record, io) => ({ run: run(co), records: gr(path.join(co, '.doctrine/records'), io), checkout: gr(co, io),
  names: Object.fromEntries(GUARD_NAMES.map((n) => [n, gr(path.join(co, n), io)])), record: record && gr(record, io) })
// A guardContext call's return, or { threw, run } for a throw: its code, else its message, and the run it carries.
const ctx = (env, cwd, io) => { try { return guardContext(env, cwd, io) } catch (e) { return { threw: e.code ?? e.message, run: e.run } } }
// The three volumes 2d reads: the real filesystem (guardContext's default), FOLD and EXACT.
const VOLUMES = { real: undefined, FOLD, EXACT }

test('2c: guardRun with DCTR_ROLE orchestrator and no DCTR_RUN, from Orch, returns Orch\'s run named from its Records header; from Orch/inner, whose .git is a link to itself, it throws naming no run', () => {
  assert.deepEqual(guardRun({ DCTR_ROLE: 'orchestrator' }, ORCH), { named: run(ORCH), run: run(ORCH) })
  assert.equal(out(() => guardRun({ DCTR_ROLE: 'orchestrator' }, INNER)), 'throws no run: DCTR_RUN is unset and the session\'s repo names no Records path')
})

test('2d: guardContext with DCTR_RUN Orch\'s run, from Orch and from Seat (a repo of its own), on the real filesystem, FOLD and EXACT, returns the whole context: run as asked, and Records, the checkout Orch, the five names and Orch/rec.md each as guardReal gives it on that volume', () => {
  for (const [name, io] of list(Object.entries(VOLUMES))) {
    const want = ctxOf(ORCH, path.join(ORCH, 'rec.md'), io)
    for (const cwd of [ORCH, SEAT]) assert.deepEqual(guardContext({ DCTR_RUN: run(ORCH) }, cwd, io), want, `${name} from ${cwd}`)
  }
})

test('2e: guardContext with DCTR_RUN NoMem\'s run, whose checkout has no SESSION_MEMORY.md, returns the whole context with record null', () => {
  assert.deepEqual(guardContext({ DCTR_RUN: run(NOMEM) }, NOMEM), ctxOf(NOMEM, null, undefined))
})

// Each row: [name, DCTR_RUN, expected { threw, run }].
const THROWS = [
  ['a folder named misnamed', path.join(ORCH, '.doctrine/records/misnamed'), { threw: `the run ${path.join(ORCH, '.doctrine/records/misnamed')} is not a folder named orchestrate`, run: null }],
  ['a missing folder named orchestrate', path.join(ORCH, '.doctrine/gone/orchestrate'), { threw: 'ENOENT', run: path.join(ORCH, '.doctrine/gone/orchestrate') }],
  ['a file named orchestrate', path.join(ORCH, '.doctrine/file/orchestrate'), { threw: `the run ${path.join(ORCH, '.doctrine/file/orchestrate')} is not a folder`, run: path.join(ORCH, '.doctrine/file/orchestrate') }],
  ['MemDir\'s run, its SESSION_MEMORY.md a folder', run(MEMDIR), { threw: 'EISDIR', run: run(MEMDIR) }],
  ['RecLoop\'s run, the record its handoff names a link to itself', run(RECLOOP), { threw: 'ELOOP', run: run(RECLOOP) }],
  ['GitLoop\'s run, its Records folder holding a .git link to itself', run(GITLOOP), { threw: 'ELOOP', run: run(GITLOOP) }],
]

test('2f: guardContext throws for each THROWS row carrying the run guardRun decides: misnamed (run null), a missing orchestrate (ENOENT), a file named orchestrate, a memory file that is a folder (EISDIR), a record that is a link loop (ELOOP) and a .git link loop in Records (ELOOP)', () => {
  for (const [name, named, want] of list(THROWS)) assert.deepEqual(ctx({ DCTR_RUN: named }, ORCH), want, name)
})

test('2g: guardContext with DCTR_RUN Upper\'s run stored as Orchestrate returns on FOLD the whole context with run as asked, and on EXACT throws naming it not a folder named orchestrate with run null', () => {
  const asked = path.join(UPPER, '.doctrine/records/Orchestrate')
  assert.deepEqual(ctx({ DCTR_RUN: asked }, UPPER, FOLD), { ...ctxOf(UPPER, path.join(UPPER, 'rec.md'), FOLD), run: asked })
  assert.deepEqual(ctx({ DCTR_RUN: asked }, UPPER, EXACT), { threw: `the run ${asked} is not a folder named orchestrate`, run: null })
})

// ---------------------------------------------------------------- the fixtures, without the unit

test('3d: without the unit: FOLD realpaths ORCH asked in upper case to ORCH and finds Upper\'s run asked as orchestrate as the stored Orchestrate, its lstat the same file; EXACT finds neither and realpaths ORCH as stored', () => {
  const upper = path.join(path.dirname(ORCH), path.basename(ORCH).toUpperCase()), lc = path.join(UPPER, '.doctrine/records/orchestrate')
  assert.equal(FOLD.realpath(upper), ORCH)
  assert.equal(FOLD.realpath(lc), path.join(UPPER, '.doctrine/records/Orchestrate'))
  assert.equal(FOLD.lstat(lc).ino, fs.lstatSync(path.join(UPPER, '.doctrine/records/Orchestrate')).ino)
  assert.deepEqual([out(() => EXACT.realpath(upper)), out(() => EXACT.lstat(lc)), EXACT.realpath(ORCH)], ['throws ENOENT', 'throws ENOENT', ORCH])
})

test('3a: without the unit: vol finds /C/DOCS/PROJECT.MD on CI and realpaths it to /c/Docs/Project.md, finds no /C on CS, realpaths /c/ln/z\'s parent to /x/y and /c/dang to ENOENT, gives /c/docs and /c/DOCS on CS two inos, /c/Docs device 2 under its mount, and throws each fault for its exact path alone, the unfaulted lstat of /c, readlink of /c/dang and realpath of /c/docs/project.md answering', () => {
  const ci = vol({ tree: CI, ci: true }), cs = vol({ tree: CS })
  assert.equal(ci.realpath('/C/DOCS/PROJECT.MD'), '/c/Docs/Project.md')
  assert.equal(out(() => cs.lstat('/C')), 'throws ENOENT')
  assert.equal(ci.realpath('/c/ln'), '/x/y')
  assert.equal(out(() => ci.realpath('/c/dang')), 'throws ENOENT')
  assert.equal(ci.readlink('/c/dang'), '/gone/t.md')
  assert.notEqual(cs.lstat('/c/docs').ino, cs.lstat('/c/DOCS').ino)
  assert.equal(ci.lstat('/c/docs').ino, ci.lstat('/C/DOCS').ino)
  assert.deepEqual([vol({ tree: CI, ci: true, mounts: ['/c/Docs'] }).lstat('/c/docs').dev, ci.lstat('/c').dev], [2, 1])
  const f = vol({ tree: CI, ci: true, fault: { lstat: { '/C': 'EIO' }, readlink: { '/c/ln': 'EIO' }, realpath: { '/c/Docs/Project.md': 'EIO' } } })
  assert.deepEqual([out(() => f.lstat('/C')), out(() => f.lstat('/c').dev), out(() => f.readlink('/c/ln')), out(() => f.readlink('/c/dang')), out(() => f.realpath('/c/Docs/Project.md')), f.realpath('/c/docs/project.md')],
    ['throws EIO', 1, 'throws EIO', '/gone/t.md', 'throws EIO', '/c/Docs/Project.md'])
})

test('3b: without the unit: RUN stores /r/orchestrate and /v/orchestrate as folders, which lstat as no links, its link variants realpath to /r/misnamed and /v/orchestrate, no real TMP/gone exists, and Orchestrate on the case-insensitive volume shares an ino with orchestrate while the exact one has no orchestrate', () => {
  const v = vol({ tree: RUN })
  assert.deepEqual([RUN['/r/orchestrate'], RUN['/v/orchestrate']], ['dir', 'dir'])
  assert.deepEqual([v.lstat('/r/orchestrate').isSymbolicLink(), v.lstat('/v/orchestrate').isSymbolicLink()], [false, false])
  assert.equal(vol({ tree: { ...RUN, '/r/orchestrate': '->/r/misnamed' } }).realpath('/r/orchestrate'), '/r/misnamed')
  assert.equal(vol({ tree: { ...RUN, '/r/orchestrate': '->/v/orchestrate' } }).realpath('/r/orchestrate'), '/v/orchestrate')
  assert.equal(fs.existsSync(path.dirname(GONE)), false)
  const ci = vol({ tree: { '/r': 'dir', '/r/Orchestrate': 'dir' }, ci: true }), cs = vol({ tree: { '/r': 'dir', '/r/Orchestrate': 'dir' } })
  assert.equal(ci.lstat('/r/orchestrate').ino, ci.lstat('/r/Orchestrate').ino)
  assert.equal(out(() => cs.lstat('/r/orchestrate')), 'throws ENOENT')
})

test('3c: without the unit: Orch and Seat each hold a .git folder, Seat lies outside Orch, Orch/inner/.git and the loops in RecLoop and GitLoop stat as ELOOP, MemDir\'s memory file is a folder, NoMem has none, Orch\'s handoff names rec.md and rec.md reads - State: Open, .doctrine/file/orchestrate is a file, and Upper\'s Records holds only Orchestrate', () => {
  for (const co of [ORCH, SEAT]) assert.ok(fs.statSync(path.join(co, '.git')).isDirectory(), co)
  assert.ok(!SEAT.startsWith(ORCH + path.sep))
  for (const f of [path.join(INNER, '.git'), path.join(RECLOOP, 'rec-loop.md'), path.join(GITLOOP, '.doctrine/records/.git')]) assert.equal(out(() => fs.statSync(f)), 'throws ELOOP', f)
  assert.ok(fs.statSync(path.join(MEMDIR, 'SESSION_MEMORY.md')).isDirectory())
  assert.equal(fs.existsSync(path.join(NOMEM, 'SESSION_MEMORY.md')), false)
  assert.match(fs.readFileSync(path.join(ORCH, 'docs/handoffs/h.md'), 'utf8'), /^record: rec\.md /m)
  assert.match(fs.readFileSync(path.join(ORCH, 'rec.md'), 'utf8'), /^- State: Open$/m)
  assert.match(fs.readFileSync(path.join(ORCH, 'docs/PROJECT.md'), 'utf8'), /^Records: \.doctrine\/records$/m)
  assert.ok(fs.statSync(path.join(ORCH, '.doctrine/file/orchestrate')).isFile())
  assert.deepEqual(fs.readdirSync(path.join(UPPER, '.doctrine/records')), ['Orchestrate'])
})
