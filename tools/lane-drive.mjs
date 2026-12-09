// The lane drive (E20-D9, spec S5): one orchestrated lane end to end, run by hand from the orchestrator's terminal.
//
//   node tools/lane-drive.mjs <run> <role> <nonce> --repo <repo> --base <base> --handoff <handoff> [--timeout <ms>]
//
// Run it where an orchestrator runs (DCTR_ROLE=orchestrator; in herdr-core a Herdr.app terminal, HC_TERMINAL_ID set).
// Through `dctr` (the one on PATH, else this repo's bin/dctr), with DCTR_RUN=<run> in each child's environment, it runs in
// order: `dctr lanewatch start`, `dctr lane create merge <repo> <base> <handoff>`, `dctr lane create <role> <repo> <base>
// <handoff>`, and `dctr send send <role> <text>`, the text asking the lane to run `dctr send report report '<nonce>'`.
// Then it waits, polling every 2 s for at most --timeout ms (default 900000, 15 minutes), for a file in <run>/inbox/ whose
// name ends `-<role>-report.md` and whose text holds the nonce. It prints each step and that step's exit code on stdout,
// the children's own output passing through, and writes nothing under <run> itself: the commands it runs write lane.log,
// inbox/ and events.log.
//
// Exit codes: 0 the report arrived; 1 a step exited non-zero, and no later step ran; 2 a usage error, with nothing run;
// 3 the wait ended with no report holding the nonce.

import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const USAGE = 'usage: node tools/lane-drive.mjs <run> <role> <nonce> --repo <repo> --base <base> --handoff <handoff> [--timeout <ms>]'
const POLL_MS = 2000
const say = (s) => process.stdout.write(`lane-drive: ${s}\n`)
const usage = (why) => { process.stderr.write(`lane-drive: ${why}\n${USAGE}\n`); process.exit(2) }

const pos = [], opt = {}
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (!a.startsWith('--')) { pos.push(a); continue }
  const name = a.slice(2)
  if (!['repo', 'base', 'handoff', 'timeout'].includes(name)) usage(`unknown option ${a}`)
  if (i + 1 >= argv.length) usage(`${a} takes a value`)
  opt[name] = argv[++i]
}
if (pos.length !== 3) usage(`three arguments, <run> <role> <nonce>, and ${pos.length} were given`)
const [run, role, nonce] = pos
for (const k of ['repo', 'base', 'handoff']) if (!opt[k]) usage(`--${k} is required`)
if (!/^[a-z][a-z0-9_-]{0,31}$/.test(role) || role === 'merge') usage(`the role ${JSON.stringify(role)} is not a lane name (lower case, at most 32 characters, not merge)`)
// The nonce is typed into a session inside single quotes, so it carries no character a shell would read.
if (!/^[A-Za-z0-9._-]{1,64}$/.test(nonce)) usage(`the nonce ${JSON.stringify(nonce)} may hold only letters, digits, . _ and -, at most 64`)
const timeout = opt.timeout === undefined ? 900000 : Number(opt.timeout)
if (!Number.isInteger(timeout) || timeout < 0) usage(`--timeout ${opt.timeout} is not a whole number of milliseconds`)

/** `dctr` on PATH, else this repo's bin/dctr. */
const onPath = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, 'dctr'))
  .find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile() } catch { return false } })
const dctr = onPath ?? path.join(import.meta.dirname, '..', 'bin', 'dctr')
say(`dctr is ${dctr}`)

const env = { ...process.env, DCTR_RUN: run }
const text = `Run this one command and nothing else: dctr send report report '${nonce}'`
const steps = [
  ['lanewatch', 'start'],
  ['lane', 'create', 'merge', opt.repo, opt.base, opt.handoff],
  ['lane', 'create', role, opt.repo, opt.base, opt.handoff],
  ['send', 'send', role, text],
]
for (const [i, args] of steps.entries()) {
  say(`step ${i + 1}: dctr ${args.map((a) => JSON.stringify(a)).join(' ')}`)
  const r = spawnSync(dctr, args, { env, stdio: 'inherit' })
  const code = r.error ? `error ${r.error.code ?? r.error.message}` : r.status ?? `signal ${r.signal}`
  say(`step ${i + 1}: exit ${code}`)
  if (code !== 0) { say('a step failed: nothing more is run'); process.exit(1) }
}

const inbox = path.join(run, 'inbox')
/** The inbox file the lane's report landed in, or null. */
const found = () => {
  let names = []
  try { names = fs.readdirSync(inbox) } catch { return null }
  return names.filter((n) => n.endsWith(`-${role}-report.md`)).sort()
    .find((n) => { try { return fs.readFileSync(path.join(inbox, n), 'utf8').includes(nonce) } catch { return false } }) ?? null
}
say(`waiting up to ${timeout} ms for a ${role} report holding ${nonce} in ${inbox}`)
const until = Date.now() + timeout
for (;;) {
  const f = found()
  if (f) { say(`report: ${path.join(inbox, f)}`); process.exit(0) }
  if (Date.now() >= until) { say(`no ${role} report holding ${nonce} within ${timeout} ms`); process.exit(3) }
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(POLL_MS, Math.max(1, until - Date.now())))
}
