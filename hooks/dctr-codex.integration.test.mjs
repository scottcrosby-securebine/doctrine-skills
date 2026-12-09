// node:test suite for the Codex install (E10-D1 to E10-D6), porting dctr-codex.selftest.mjs clause by clause in its
// order: its clause 2 (known-good inputs), then clause 1 (what must trip), then clause 3 (fixtures checked without the
// install), then tests the old file did not have, whose titles carry no clause id: extra and non-directory arguments,
// an unreadable hooks.json, a new config.toml's mode, a re-run's hooks.json inode, the paths in the messages, and a
// write failing part way. It tests codexInstallPlan, trustedHash only in 1b (that its hash changes with the matcher,
// the timeout or the command), both from dctr-codexinstall.mjs, and the `dctr-codex.mjs install` command, spawned,
// against fixture Codex homes. Clause 3's 3a and 3b check, with the Python port, the hashes Codex wrote in F1 to F3,
// copies of the tables hooks/dctr-codexinstall.test.mjs pins trustedHash to. Other tests read F2 and F3 but not F1:
// F2's group text (HERDR_GROUP_TEXT) is read by the Scott-shaped hooks.json (F4), by 2f and by the compact and mixed
// layouts 1h and 3g read, and F2's hash by F4's config.toml; F3's group is read by 1b. The old clauses 2a, 2b and 2c,
// trustedHash against the hashes Codex 0.156.1 wrote, are carried whole by hooks/dctr-codexinstall.test.mjs: 2a by "trustedHash of the probe group under each of the 12 events in CODEX_WROTE
// gives the hash Codex wrote, SessionEnd and Interrupt (timeout 10, clamped to 3) among them", 2b by "trustedHash of
// herdr's SessionStart group gives the hash Codex wrote for it", and 2c by "trustedHash of the live SessionStart group
// with matcher startup gives the hash Codex accepted; the same group without its matcher gives the reference hash of
// that command at timeout 10 with no matcher, not the accepted hash". A clause is carried by a landed test only where
// that test asserts every conjunct on an input that differs in nothing any conjunct reads, comparing as strictly
// (JSON.stringify byte order is stricter than deepEqual). Two more old clauses are carried whole by that file so, and
// are not ported: 1d by "codexInstallPlan refuses hooks.json text "{ nope" as not JSON, [], null and "x" as not a JSON
// object, {"hooks": []} as hooks not an object, and {"hooks":{"Stop":{}}} as hooks.Stop not an array"; and 3m3 by
// "codexInstallPlan on an inline agents table holding the limit's key in a nested table and in a string, and an inline
// sandbox_workspace_write holding network_access in a nested table and in a string: each gives config.toml as the
// line, the ten trust tables and the other setting's table, and the inline-table message saying to add the setting
// inside its braces". 2m2, 2m3, 2n, 2p and 2y2 are ported here, since no landed test carries them whole: 2n's command
// conjunct reads the install's hook dir, 2p compares JSON.stringify bytes, and 2m2, 2m3 and 2y2 count lines or
// messages whose text includes the home path. Trust lines and TOML are checked by an
// independent instrument: the probe's Python port of Codex's hash and Python's tomllib, so this file needs python3 3.11
// or later on PATH, and node.
//
// Tests run in file order and share state: the Scott-shaped home is installed into by the 2d test and read by the
// tests after it, the 2n test makes the stale plan the 2o test reads, and the 1i test records the umask probe and the
// symlink fixture the 3g test reads. Every child this file spawns runs under a timeout that kills it with SIGKILL. A child that times out or fails to spawn throws its
// error rather than failing an assertion, except the hook scripts the 2d test starts from the copy, which, as in the
// old clause, run under a 10 s bound and count a timeout or a failed spawn as not started. Files go under a temp
// directory this file makes and removes. Of the caller's environment a child gets only PATH, HOME, USER, LOGNAME, SHELL,
// LANG, LC_* and TZ, so no DCTR_*, HERDR_*, CLAUDE_*, CODEX_* or GIT_* variable of the caller reaches it; each install runs
// with HOME set to a scratch directory, so the real ~/.codex is never the home, and CODEX_HOME only where a test sets
// it, and the hook scripts 2d starts get HOME, CODEX_HOME and TMPDIR alone, as in the old clause. The tree is made under the temp directory's real path, and every
// path a check counts lies in that tree; a real path holding network_access or max_concurrent_threads_per_session is
// refused before anything is made, since the checks that count lines or messages naming a setting would also count
// the trust keys and messages that name a path under it. A temp directory reached through a link so named, whose real
// path holds neither, runs. A real path holding a newline is refused before anything is made too, since output is split
// into lines that the checks match whole. A message the install prints is matched as a whole line, after its `<home>/config.toml: `
// prefix is checked and cut, with every path under the temp tree cut out, by a phrase naming one of those two
// settings, or in a refusal that names no path, so a temp path holding the phrase never passes for the message;
// the two exceptions are 2j, which, as the old clause did, finds sandbox_workspace_write.network_access = true anywhere
// in the install's output, and the part-way failure test, which matches its stderr by the line-start prefix
// `dctr-codex install failed part way: ` and not the path after it. Commands are expected in the installer's single-quoted form, and a path written into a TOML key is
// escaped as the installer escapes it, so a temp directory holding ' or " passes (one holding \ fails 2d and 2k5:
// started from the copy there, the hooks and bin/dctr exit 1 with ERR_INVALID_MODULE_SPECIFIER). Titles name the cases each test
// runs and the outcome it asserts.

// A herdr-core terminal running the suite would hand every child its HC_TERMINAL_ID, and termHost would read herdr-core where a test means a herdr TUI pane or no host.
delete process.env.HC_TERMINAL_ID
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { trustedHash, codexInstallPlan, CODEX_HOOKS } from './dctr-codexinstall.mjs'

const cli = path.join(import.meta.dirname, 'dctr-codex.mjs')
const realTmp = fs.realpathSync(os.tmpdir())
for (const w of ['network_access', 'max_concurrent_threads_per_session'])
  if (realTmp.includes(w)) throw new Error(`the temp directory's real path ${JSON.stringify(realTmp)} holds ${w}, which the checks counting lines that name that setting would also count`)
if (realTmp.includes('\n')) throw new Error(`the temp directory's real path ${JSON.stringify(realTmp)} holds a newline, which would split the output lines the checks match whole`)
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(realTmp, 'dctr-codex-int-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const LIMIT = { timeout: 60000, killSignal: 'SIGKILL' }
// Of the caller's environment a child gets only these variables, so no DCTR_*, HERDR_*, CLAUDE_*, CODEX_* or GIT_*
// variable of a live session reaches it. TZ is kept so a child reads local time as the suite does.
const callerEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TZ)$/.test(k)))
// spawnSync under LIMIT, in callerEnv unless opts names an env; a timeout or a failed spawn throws, so it is never read as an assertion's failure.
const sp = (cmd, args, opts = {}) => { const r = spawnSync(cmd, args, { encoding: 'utf8', env: callerEnv, ...opts, ...LIMIT }); if (r.error) throw r.error; return r }

// The probe's port of Codex 0.156.1's hook_hash(), which reproduced all 12 hashes Codex wrote and Scott's herdr
// entry (doctrine-skills-project .doctrine/records/e10-hookport/probes/A-evidence/trusted_hash.py), extended only
// to report as JSON and to read TOML with tomllib. None of the JavaScript under test runs inside it.
const PY = String.raw`
import hashlib, json, re, sys, tomllib
def label(ev): return re.sub(r'(?<!^)([A-Z])', r'_\1', ev).lower()
def norm_timeout(ev, t):
    if ev in ("SessionEnd", "Interrupt"): return min(max(t if t is not None else 1, 1), 3)
    return max(t if t is not None else 600, 1)
def trusted_hash(ev, handler, matcher=None):
    h = {"type": "command", "command": handler["command"], "timeout": norm_timeout(ev, handler.get("timeout")),
         "async": bool(handler.get("async", False))}
    if handler.get("statusMessage") is not None: h["statusMessage"] = handler["statusMessage"]
    lim = handler.get("additionalContextLimit")
    if lim is not None and lim != 2500 and ev in ("PreToolUse","PostToolUse","SessionStart","UserPromptSubmit","SubagentStart"):
        h["additionalContextLimit"] = lim
    ident = {"event_name": label(ev), "hooks": [h]}
    if matcher is not None: ident["matcher"] = matcher
    return "sha256:" + hashlib.sha256(json.dumps(ident, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
mode = sys.argv[1]
if mode == "toml":
    try: print(json.dumps({"ok": True, "doc": tomllib.loads(open(sys.argv[2]).read())}))
    except Exception as e: print(json.dumps({"ok": False, "error": str(e)}))
elif mode == "trust":
    hooks_path, config_path, key_path = sys.argv[2], sys.argv[3], sys.argv[4]
    try:
        cfg = tomllib.load(open(config_path, "rb")).get("hooks", {}).get("state", {})
        hj = json.load(open(hooks_path))["hooks"]
    except Exception as e:
        print(json.dumps([{"key": "unreadable", "stored": None, "computed": str(e), "command": ""}])); sys.exit(0)
    rows = []
    for ev, groups in hj.items():
        for gi, g in enumerate(groups):
            for hi, h in enumerate(g["hooks"]):
                key = f"{key_path}:{label(ev)}:{gi}:{hi}"
                want = cfg.get(key, {}).get("trusted_hash"); got = trusted_hash(ev, h, g.get("matcher"))
                rows.append({"key": key, "stored": want, "computed": got, "command": h["command"]})
    print(json.dumps(rows))
`
const py = (...args) => {
  const r = sp('python3', ['-c', PY, ...args])
  if (r.status !== 0) throw new Error(`python3 failed (tomllib needs Python 3.11+): ${r.stderr}`)
  return JSON.parse(r.stdout)
}
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file }
const scratch = (name, text) => put(path.join(tmp, 'scratch', name), text)
const tomlOk = (text) => py('toml', scratch('t.toml', text))
const trustRows = (hooksText, configText, keyPath) => py('trust', scratch('h.json', hooksText), scratch('c.toml', configText), keyPath)
// An absent file reads as ''; any other read error throws.
const readIf = (file) => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
// Output with every path under the temp tree cut out, so a phrase matched in it comes from the message, never a path.
const outside = (out) => out.replaceAll(tmp, '')
// A config.toml message line of an install into `h` with its `<h>/config.toml: ` prefix checked and cut, so a phrase
// matched in what is left comes from the message, never the path.
const cfgMsg = (h, line) => { const p = `${path.join(h, 'config.toml')}: `; assert.ok(line?.startsWith(p), line); return line.slice(p.length) }
const mismatched = (rows) => rows.filter((r) => r.stored !== r.computed)
const allTrusted = (rows) => rows.length > 0 && rows.every((r) => r.stored === r.computed)
// The old allTrusted conjunction as two asserts: some rows, and every stored hash equal to the computed one.
const assertTrusted = (rows, what) => {
  assert.ok(rows.length > 0, `${what}: no rows`)
  assert.deepStrictEqual(mismatched(rows), [], `${what}: a stored hash differs from the computed one`)
}
// A table's rows, failing when the table is emptied.
const rowsOf = (t) => { assert.ok(t.length > 0, 'the fixture table is empty'); return t }

// ---------------------------------------------------------------- fixtures

// F1: the hooks.json probe A registered for all 12 events and the trusted_hash values Codex 0.156.1's TUI wrote for
// it on "Trust all and continue" (A-evidence/hooks.json and A-evidence/config-after-trust.toml). Timeout 10 on every
// handler, so SessionEnd and Interrupt also pin the 1..3 clamp.
const W = '/tmp/claude-1000/-home-radadmin-claude-projects-doctrine-skills/63c58dae-27b1-41c6-8951-11e87f30cc74/scratchpad/probeA'
const CODEX_WROTE = {
  PreToolUse: 'sha256:8c33ad4b816ed887beb3d8bbf086e91ee7da7893e80b96795454b4ea1ea1aea6',
  PermissionRequest: 'sha256:35682e10776fd38da35cea1a1fbf9c7ad124ee7252982fc4ae12fa4fa224ba45',
  PostToolUse: 'sha256:0667cd63f09e724b2f60399b078a3301c1be4c89bf014419e30c683a36701f9f',
  PreCompact: 'sha256:d45e9ca2e9340e4af5015c1d961145e752738ff659920254f6b0756eba307ce1',
  PostCompact: 'sha256:1bf44a76c33bd5624137d94f25286834ada680c1c331316514c2549a05fa7c1f',
  SessionStart: 'sha256:ea8e848a8b90130a7e789fcd0794558baba2e33aeaf64868098d630e5764153c',
  SessionEnd: 'sha256:c49635731bfefe084a921496c1aa2b66738be488fcc055ed515c779ec1e7d625',
  UserPromptSubmit: 'sha256:c5e06f5ef2eec0c8de0c5e38d9ae560ee2310f53dc8c06e085b1df23ea8a1552',
  SubagentStart: 'sha256:ed4e178ffaf5b83edd8a0e243cd4f403a5fa67632a6f52d3192deb1d5b2c5e66',
  SubagentStop: 'sha256:6984f11a587b9ae1bfd70188387d48ee0bc058f844e7843dfe973a5720077d9a',
  Stop: 'sha256:de3428f5bd65a3cae79c582408fbcaef20e48ba793b971d3477b4dd5fab2263b',
  Interrupt: 'sha256:1324a0923c18d6036787727905540c02d7248deeffa2a70d5c4804f774cd5721',
}
const probeGroup = (ev) => ({ hooks: [{ type: 'command', command: `${W}/hook.sh ${ev}`, timeout: 10 }] })

// F2: herdr's own Codex SessionStart entry and the hash Codex wrote for it in Scott's config.toml (read-only,
// 2026-09-28, ~/.codex/hooks.json and ~/.codex/config.toml [hooks.state."/home/radadmin/.codex/hooks.json:session_start:0:0"]).
const HERDR_GROUP_TEXT = `{
        "hooks": [
          {
            "command": "bash '/home/radadmin/.codex/herdr-agent-state.sh' session",
            "timeout": 10,
            "type": "command"
          }
        ]
      }`
const HERDR_HASH = 'sha256:4f14ef9545eb02020369ecb95e40b1a2c30eb15b21152faea8c52661d1988483'

// F3: a matcher-bearing entry whose trust line Codex 0.156.1 accepted in a live `codex exec` run with no bypass
// flag: the startup-matched hook fired and the clear-matched one did not, and with one hex digit of this hash
// changed nothing fired (doctrine-skills-project .doctrine/records/e10-hookport/build/I-live/matcher-run.txt and
// matcher-run-badhash.txt, 2026-09-28).
const MATCHER_LIVE = { event: 'SessionStart', hash: 'sha256:f9f7a7320c7166878ea388be7646ea444b161ef73011ff8f8d900d23cb5cee27',
  group: { matcher: 'startup', hooks: [{ type: 'command', timeout: 10,
    command: 'echo startup >> /tmp/claude-1000/-home-radadmin-claude-projects-doctrine-skills/63c58dae-27b1-41c6-8951-11e87f30cc74/scratchpad/seatI/m-live-good/fired.log' }] } }

// F4: a home shaped like Scott's (herdr's hooks.json byte for byte, without a trailing newline as herdr wrote it; a
// config.toml with his table layout and herdr's trust line), under a scratch CODEX_HOME.
const scottHooks = (home) => `{
  "hooks": {
    "SessionStart": [
      ${HERDR_GROUP_TEXT}
    ]
  }
}`
const scottConfig = (home) => `model = "gpt-6-astra"
model_reasoning_effort = "medium"
check_for_update_on_startup = false
[tools]
web_search = true

[tui]
status_line = ["project-name", "git-branch", "context-remaining"]
screen_reader_detection_done = true

[projects."/home/example/projects/sbsforge"]
trust_level = "trusted"

[hooks.state]

[hooks.state.${tk(`${home}/hooks.json:session_start:0:0`)}]
trusted_hash = "${HERDR_HASH}"

[features]
hooks = true

[marketplaces.doctrine-skills]
source_type = "git"
source = "https://github.com/scottcrosby-securebine/doctrine-skills.git"

[plugins."doctrine@doctrine-skills"]
enabled = true
`
// F5: TOML a line scanner gets wrong: a multi-line string and a nested array whose lines open with "[", and a
// [sandbox_workspace_write] table holding network_access = false and another key.
const TRICKY = `developer_instructions = """
[hooks.state."fake"]
trusted_hash = "not a table"
"""
matrix = [
  ["a", "b"],
  [1, 2],
]
[sandbox_workspace_write]
writable_roots = ["/tmp/x"]
network_access = false # off by default
[profiles.x]
model = "o"
`
// F6: shapes the line editor must refuse rather than corrupt: hooks.state as an inline table, and
// sandbox_workspace_write as an inline table at the root.
const INLINE_STATE = `[hooks]\nstate = { "x:session_start:0:0" = { trusted_hash = "sha256:00" } }\n`
const INLINE_SANDBOX = `sandbox_workspace_write = { writable_roots = ["/tmp"] }\n`
// F7: an [agents] table already at the doctrine's seat limit, and one holding the user's own limit with a comment and
// another key beside it (E10-R17).
const SEATS_EIGHT = `[agents]\nmax_concurrent_threads_per_session = 8\n`
const SEATS_OTHER = `[agents]\nmax_concurrent_threads_per_session = 3 # my own\nmax_depth = 2\n`
// F8: the optional settings as inline tables, valid TOML the install cannot add a key to without rewriting the line:
// agents with the limit set, agents without it, and sandbox_workspace_write with network access on.
const SEATS_INLINE = `agents = { max_concurrent_threads_per_session = 3, max_depth = 2 }\n`
const SEATS_INLINE_BARE = `agents = { max_depth = 2 }\n`
const SANDBOX_INLINE_ON = `sandbox_workspace_write = { network_access = true }\n`
const SEATS_DOTTED = `agents.max_depth = 2\n`

const hookDirFor = (home) => path.join(home, 'doctrine', 'hooks')
// A path single-quoted for sh, a quote inside it written '\'' (the installer's form), so a temp dir holding ' still
// spells each command the install writes.
const q = (s) => `'${s.replaceAll("'", "'\\''")}'`
// Whether a command names `dir`, bare or quoted as the installer quotes it (a quote in the dir written '\''), so a
// group naming the dir in either spelling is selected.
const namesDir = (command, dir) => command.includes(dir) || command.includes(q(dir).slice(0, -1))
// A TOML basic-string key, `\` and `"` escaped, as the installer's tomlKey writes one (JSON.stringify).
const tk = (k) => JSON.stringify(k)
const planFor = (home, hooksJson, configToml) => codexInstallPlan({ hooksJson, configToml, hookDir: hookDirFor(home), hooksJsonPath: path.join(home, 'hooks.json') })
/** Removing every line the install added leaves the original text exactly: the original lines are a subsequence
 *  of the output, and each other output line is blank or one the install writes. */
function onlyAdded(before, after, allowed) {
  const a = before.split('\n'), b = after.split('\n')
  let i = 0; const extra = []
  for (const line of b) { if (i < a.length && line === a[i]) i++; else extra.push(line) }
  return { extra, notAllowed: extra.filter((l) => !(l === '' || allowed(l))), consumed: i, of: a.length }
}
const ourLine = (home) => (l) => l.startsWith(`[hooks.state.${tk(`${home}/hooks.json:`).slice(0, -1)}`) || /^trusted_hash = "sha256:[0-9a-f]{64}"$/.test(l) ||
  l === '[sandbox_workspace_write]' || l === 'network_access = true' || l === '[agents]' || l === 'max_concurrent_threads_per_session = 8'

// The Scott-shaped home, installed into by the 2d test and read after it. HOME is a scratch directory on every run, so
// a CODEX_HOME resolved to the default can never be the real ~/.codex, whatever a mutation does to the resolution.
const home = fs.mkdtempSync(path.join(tmp, 'home-'))
const fakeHome = fs.mkdtempSync(path.join(tmp, 'user-'))
const hd = hookDirFor(home)
// CODEX_HOME is set only where a test passes it.
const run = (args, env = {}) => sp(process.execPath, [cli, ...args], { env: { ...callerEnv, HOME: fakeHome, ...env } })
const before = { hooks: scottHooks(home), config: scottConfig(home) }
// 2d loops over these, so it first checks they are the five scripts by name: a script dropped from CODEX_HOOKS fails
// rather than going unstarted.
const hookScripts = [...new Set(CODEX_HOOKS.map(([, script]) => script))]
const hookScriptRows = () => { assert.deepStrictEqual(hookScripts, ['dctr-restore.mjs', 'dctr-seat.mjs', 'dctr-gauge.mjs', 'dctr-cycle.mjs', 'dctr-promptgate.mjs']); return hookScripts }
// Set by the tests that run the install on the Scott-shaped home, read by the tests after them.
let first, second, after1, after2, parsed1, toml1
const binCopy = path.join(home, 'doctrine', 'bin', 'dctr')
const userStop = { hooks: [{ type: 'command', command: 'echo user-stop', timeout: 7 }] }
const staleStop = { hooks: [{ type: 'command', command: `node ${q(`${hd}/dctr-cycle.mjs`)}`, timeout: 42 }] }
const staleHooks = JSON.stringify({ hooks: { Stop: [staleStop, staleStop, userStop] } }, null, 2) + '\n'
const key = (ev, gi) => `${home}/hooks.json:${ev}:${gi}:0`
const staleConfig = `[hooks.state.${tk(key('stop', 0))}]\ntrusted_hash = "${trustedHash('Stop', staleStop)}"\n\n[hooks.state.${tk(key('stop', 1))}]\ntrusted_hash = "${trustedHash('Stop', staleStop)}"\n\n` +
  `[hooks.state.${tk(key('stop', 2))}]\ntrusted_hash = "${trustedHash('Stop', userStop)}"\n`

// ---------------------------------------------------------------- clause 2: known-good inputs

test('2d: install --codex-home on the Scott-shaped home exits 0, and each script CODEX_HOOKS registers, run from the copy with {} on stdin, exits 0', () => {
  put(path.join(home, 'hooks.json'), scottHooks(home))
  put(path.join(home, 'config.toml'), scottConfig(home))
  first = run(['install', '--codex-home', home])
  // Each script Codex is registered to run, started from the first copy as its handler starts it, before a second
  // install can repair the copy. As in the old clause, a start that fails to spawn or runs past 10 s (r.error) counts
  // as not started, beside one that exits non-zero.
  const starts = hookScriptRows().map((script) => ({ script, ...spawnSync(process.execPath, [path.join(hd, script)],
    { cwd: fakeHome, env: { HOME: fakeHome, CODEX_HOME: home, TMPDIR: tmp }, input: '{}\n', encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL' }) }))
  after1 = { hooks: fs.readFileSync(path.join(home, 'hooks.json'), 'utf8'), config: fs.readFileSync(path.join(home, 'config.toml'), 'utf8') }
  parsed1 = JSON.parse(after1.hooks)
  assert.equal(first.status, 0, first.stderr)
  assert.ok(hookScripts.length > 0, 'CODEX_HOOKS registers no script')
  assert.deepStrictEqual(starts.filter((r) => r.error || r.status !== 0).map((r) => [r.script, r.status, r.signal, String(r.error || ''), (r.stderr || '').slice(0, 200)]), [])
})

test('2e: after the first install hooks.json holds exactly the CODEX_HOOKS entries pointing into the copy, as event|matcher|command|timeout', () => {
  const wantEntries = CODEX_HOOKS.map(([ev, script, timeout, matcher]) => `${ev}|${matcher || ''}|node ${q(`${hd}/${script}`)}|${timeout}`)
  const haveEntries = Object.entries(parsed1.hooks).flatMap(([ev, gs]) => gs.filter((g) => g.hooks.some((h) => namesDir(h.command, hd)))
    .map((g) => `${ev}|${g.matcher || ''}|${g.hooks[0].command}|${g.hooks[0].timeout}`))
  assert.equal(JSON.stringify(haveEntries.sort()), JSON.stringify([...wantEntries].sort()))
})

test("2f: after the first install herdr's SessionStart group text is in hooks.json and its group is SessionStart[0]", () => {
  assert.ok(after1.hooks.includes(HERDR_GROUP_TEXT), after1.hooks)
  assert.equal(JSON.stringify(parsed1.hooks.SessionStart[0]), JSON.stringify(JSON.parse(HERDR_GROUP_TEXT)))
})

test("2g: after the first install every line of the Scott-shaped config.toml is still there in order, and each added line is blank or one the install writes", () => {
  const added = onlyAdded(before.config, after1.config, ourLine(home))
  assert.equal(added.consumed, added.of, `extra ${JSON.stringify(added.extra)}`)
  assert.deepStrictEqual(added.notAllowed, [])
})

test("2h: after the first install each handler in hooks.json, herdr's and the doctrine's, has a trust line equal to the Python port's hash", () => {
  const rows1 = trustRows(after1.hooks, after1.config, path.join(home, 'hooks.json'))
  assertTrusted(rows1, 'rows1')
  assert.equal(rows1.length, CODEX_HOOKS.length + 1)
})

test('2i: after the first install config.toml parses in tomllib with sandbox_workspace_write.network_access = true', () => {
  toml1 = tomlOk(after1.config)
  assert.ok(toml1.ok, JSON.stringify(toml1).slice(0, 300))
  assert.equal(toml1.doc.sandbox_workspace_write?.network_access, true)
})

test('2j: the first install and a re-run on the Scott-shaped home each print sandbox_workspace_write.network_access = true', () => {
  second = run(['install', '--codex-home', home])
  after2 = { hooks: fs.readFileSync(path.join(home, 'hooks.json'), 'utf8'), config: fs.readFileSync(path.join(home, 'config.toml'), 'utf8') }
  assert.ok(first.stdout.includes('sandbox_workspace_write.network_access = true'), first.stdout)
  assert.ok(second.stdout.includes('sandbox_workspace_write.network_access = true'), second.stdout)
})

test('2k: the re-run on the Scott-shaped home exits 0 and leaves hooks.json and config.toml byte-identical', () => {
  assert.equal(second.status, 0, second.stderr)
  assert.equal(after2.hooks, after1.hooks)
  assert.equal(after2.config, after1.config)
})

test('2k2: the re-run prints "<dir> is current" and no copy line; after band/band.ts in the copy is changed, a third run exits 0, prints the copy line, and the copy equals the source', () => {
  const bandCopy = path.join(hd, 'band', 'band.ts')
  fs.appendFileSync(bandCopy, '\n// changed after the copy\n')
  const third = run(['install', '--codex-home', home])
  assert.ok(second.stdout.split('\n').includes(`${hd} is current`), second.stdout)
  // With every temp path cut out, the phrase anywhere in the output is the copy line, wherever a line puts it.
  assert.ok(!outside(second.stdout).includes('copied the doctrine hooks'), second.stdout)
  assert.equal(third.status, 0, third.stderr)
  assert.ok(third.stdout.split('\n').includes(`copied the doctrine hooks to ${hd}`), third.stdout)
  assert.equal(Buffer.compare(fs.readFileSync(bandCopy), fs.readFileSync(path.join(import.meta.dirname, 'band', 'band.ts'))), 0)
})

test('2k3: <home>/doctrine/bin/dctr exists, is executable, equals bin/dctr, and run there prints an x.y.z version and answers project check --help with 0', () => {
  assert.ok(fs.existsSync(binCopy), binCopy)
  assert.notEqual(fs.statSync(binCopy).mode & 0o111, 0)
  assert.equal(Buffer.compare(fs.readFileSync(binCopy), fs.readFileSync(path.join(import.meta.dirname, '..', 'bin', 'dctr'))), 0)
  const binRun = sp(binCopy, ['--version'])
  const binHelp = sp(binCopy, ['project', 'check', '--help'])
  assert.equal(binRun.status, 0, binRun.stderr)
  assert.match(binRun.stdout.trim(), /^\d+\.\d+\.\d+$/)
  assert.equal(binHelp.status, 0, binHelp.stderr)
})

test('2k5: the copied dctr on project check <missing repo> exits 2 naming PROJECT.md; the same file alone in another folder exits non-zero with Cannot find module or ENOENT', () => {
  const reach = sp(binCopy, ['project', 'check', path.join(tmp, 'no-such-repo')])
  const lone = path.join(tmp, 'lone-bin', 'dctr'); fs.mkdirSync(path.dirname(lone), { recursive: true }); fs.copyFileSync(binCopy, lone); fs.chmodSync(lone, 0o755)
  const loneRun = sp(lone, ['project', 'check', path.join(tmp, 'no-such-repo')])
  assert.equal(reach.status, 2, reach.stdout + reach.stderr)
  assert.match(outside(reach.stdout + reach.stderr), /PROJECT\.md/)
  assert.notEqual(loneRun.status, 0)
  assert.match(outside(loneRun.stdout + loneRun.stderr), /Cannot find module|ENOENT/)
})

test('2k4: the copied dctr chmodded to 0644, the next install exits 0 and leaves it executable', () => {
  fs.chmodSync(binCopy, 0o644)
  const rechmod = run(['install', '--codex-home', home])
  assert.equal(rechmod.status, 0, rechmod.stderr)
  assert.notEqual(fs.statSync(binCopy).mode & 0o111, 0, `mode ${(fs.statSync(binCopy).mode & 0o777).toString(8)}`)
})

test('2q: install with no flag and CODEX_HOME a symlink to a real dir exits 0, each trust key names <real dir>/hooks.json, and Stop runs <real dir>/doctrine/hooks/dctr-cycle.mjs', () => {
  const realHome = fs.mkdtempSync(path.join(tmp, 'real-')), link = path.join(tmp, 'link-home')
  fs.symlinkSync(realHome, link)
  const viaEnv = run(['install'], { CODEX_HOME: link })
  const envKeys = Object.keys(tomlOk(readIf(path.join(realHome, 'config.toml'))).doc?.hooks?.state || {})
  assert.equal(viaEnv.status, 0, viaEnv.stderr)
  assert.equal(envKeys.length, CODEX_HOOKS.length, JSON.stringify(envKeys))
  assert.deepStrictEqual(envKeys.filter((k) => !k.startsWith(`${realHome}/hooks.json:`)), [])
  assert.equal(JSON.parse(readIf(path.join(realHome, 'hooks.json')) || '{}').hooks?.Stop?.[0]?.hooks[0].command, `node ${q(`${realHome}/doctrine/hooks/dctr-cycle.mjs`)}`)
})

test('2r: install with neither flag nor CODEX_HOME exits 0 and writes $HOME/.codex/hooks.json and the dctr-seat.mjs copy', () => {
  const viaDefault = run(['install'])
  assert.equal(viaDefault.status, 0, viaDefault.stderr)
  assert.ok(fs.existsSync(path.join(fakeHome, '.codex', 'hooks.json')))
  assert.ok(fs.existsSync(path.join(fakeHome, '.codex', 'doctrine', 'hooks', 'dctr-seat.mjs')))
})

// The tricky TOML, with no hooks.json at all.
let trickyPlan, trickyToml
test('2l: the plan for F5 (multi-line string and nested array) parses, keeps the string unchanged, and trusts every entry', () => {
  trickyPlan = planFor(home, null, TRICKY)
  trickyToml = tomlOk(trickyPlan.configToml)
  const trickyRows = trustRows(trickyPlan.hooksJson, trickyPlan.configToml, path.join(home, 'hooks.json'))
  assert.ok(trickyToml.ok, JSON.stringify(trickyToml).slice(0, 300))
  assert.equal(trickyToml.doc.developer_instructions, '[hooks.state."fake"]\ntrusted_hash = "not a table"\n')
  assertTrusted(trickyRows, 'trickyRows')
})

// R2-B4, the owner's ruling: a value the user set is left untouched, and the install says so in one line.
const netMsgs = (plan) => plan.messages.filter((l) => l.includes('network_access'))
test('2m: the plan for F5 keeps "network_access = false # off by default", writable_roots, one [sandbox_workspace_write] and profiles.x, with one message saying it was left and cannot reach herdr', () => {
  assert.ok(trickyToml.ok)
  assert.equal(trickyToml.doc.sandbox_workspace_write?.network_access, false)
  assert.ok(trickyPlan.configToml.includes('\nnetwork_access = false # off by default\n'), trickyPlan.configToml)
  assert.equal(JSON.stringify(trickyToml.doc.sandbox_workspace_write?.writable_roots), '["/tmp/x"]')
  assert.equal(trickyPlan.configToml.split('\n').filter((l) => l.startsWith('[sandbox_workspace_write]')).length, 1)
  assert.equal(trickyToml.doc.profiles?.x?.model, 'o')
  assert.equal(netMsgs(trickyPlan).length, 1, JSON.stringify(trickyPlan.messages))
  assert.match(netMsgs(trickyPlan)[0], /network_access = false left as it is/)
  assert.match(netMsgs(trickyPlan)[0], /cannot reach herdr/)
})

test('2m2: the plan for a dotted "network_access = false # keep this choice" line keeps it as the only network_access line, with one message saying it was left, and writes trust lines', () => {
  const NET_DOTTED = 'sandbox_workspace_write.network_access = false # keep this choice\n'
  const netDotted = planFor(home, null, NET_DOTTED)
  assert.ok(netDotted.configToml.startsWith(NET_DOTTED), netDotted.configToml)
  assert.equal(netDotted.configToml.split('\n').filter((l) => l.includes('network_access')).length, 1)
  assert.equal(netMsgs(netDotted).length, 1, JSON.stringify(netDotted.messages))
  assert.match(netMsgs(netDotted)[0], /network_access = false left as it is/)
  assert.match(netDotted.messages.filter((m) => m.startsWith('config.toml: ')).join('\n'), /trust lines written/)
})

// optionalValue reads only the inline table's own keys: a key of the same name in a nested table or inside a string is
// not the setting.
const NESTED = [
  ['agents = { sub = { max_concurrent_threads_per_session = 3 }, max_depth = 2 }\n', 'agents.max_concurrent_threads_per_session', /add max_concurrent_threads_per_session = 8 inside its braces/],
  ['agents = { note = "a, max_concurrent_threads_per_session = 2", max_depth = 2 }\n', 'agents.max_concurrent_threads_per_session', /add max_concurrent_threads_per_session = 8 inside its braces/],
  ['sandbox_workspace_write = { sub = { network_access = true } }\n', 'network_access', /add network_access = true inside its braces/],
  ["sandbox_workspace_write = { note = 'x,network_access = true' }\n", 'network_access', /add network_access = true inside its braces/],
]
test('2m3: on each of the 4 NESTED lines (the key in a nested inline table or a string) the plan keeps the line and gives one message saying how to add the setting inside its braces', () => {
  assert.deepStrictEqual(NESTED.map(([text, k, want]) => [text, k, want.source]), [
    ['agents = { sub = { max_concurrent_threads_per_session = 3 }, max_depth = 2 }\n', 'agents.max_concurrent_threads_per_session', 'add max_concurrent_threads_per_session = 8 inside its braces'],
    ['agents = { note = "a, max_concurrent_threads_per_session = 2", max_depth = 2 }\n', 'agents.max_concurrent_threads_per_session', 'add max_concurrent_threads_per_session = 8 inside its braces'],
    ['sandbox_workspace_write = { sub = { network_access = true } }\n', 'network_access', 'add network_access = true inside its braces'],
    ["sandbox_workspace_write = { note = 'x,network_access = true' }\n", 'network_access', 'add network_access = true inside its braces'],
  ])
  for (const [text, k, want] of NESTED) {
    const pl = planFor(home, null, text), m = pl.messages.filter((l) => l.includes(k))
    assert.ok(pl.configToml.startsWith(text), text)
    assert.equal(m.length, 1, `${text} ${JSON.stringify(m)}`)
    assert.match(m[0], want, text)
  }
})

// An earlier install whose Stop entry had another timeout, a second (duplicate) doctrine Stop group, and a user's
// Stop group after them. The stale entry is rewritten in place, the duplicate removed, and the user's group, which
// moves from index 2 to 1, keeps its trust line under its new key.
let stalePlan, staleOut
test("2n: the plan for Stop [stale doctrine (timeout 42), its duplicate, user's] gives 2 Stop groups, [0] the doctrine entry with timeout 60", () => {
  stalePlan = planFor(home, staleHooks, staleConfig)
  staleOut = JSON.parse(stalePlan.hooksJson).hooks.Stop || []
  assert.equal(staleOut.length, 2, JSON.stringify(staleOut))
  assert.equal(staleOut[0].hooks[0].timeout, 60)
  assert.equal(staleOut[0].hooks[0].command, `node ${q(`${hd}/dctr-cycle.mjs`)}`)
})

test("2o: in that plan the user's Stop group is [1], every handler is trusted, and no trust key for stop index 2 is left, bare or quoted", () => {
  const staleRows = trustRows(stalePlan.hooksJson, stalePlan.configToml, path.join(home, 'hooks.json'))
  assert.equal(JSON.stringify(staleOut[1]), JSON.stringify(userStop))
  assertTrusted(staleRows, 'staleRows')
  assert.ok(!stalePlan.configToml.includes(key('stop', 2)), stalePlan.configToml)
  assert.ok(!stalePlan.configToml.includes(tk(key('stop', 2))), stalePlan.configToml)
})

test("2p: the plan for a Stop entry running /opt/elsewhere/dctr-cycle.mjs keeps it as Stop[0] and adds the doctrine entry after it", () => {
  const foreign = { hooks: [{ type: 'command', command: "node '/opt/elsewhere/dctr-cycle.mjs'", timeout: 60 }] }
  const foreignPlan = planFor(home, JSON.stringify({ hooks: { Stop: [foreign] } }, null, 2), '')
  assert.equal(JSON.stringify(JSON.parse(foreignPlan.hooksJson).hooks.Stop?.[0]), JSON.stringify(foreign))
  assert.equal(JSON.parse(foreignPlan.hooksJson).hooks.Stop?.length, 2)
})

// The seat limit (E10-R17): written where absent, a no-op at 8, and a different value left byte-identical, each with
// one line of output naming it.
const seatLines = (out) => out.split('\n').filter((l) => l.includes('agents.max_concurrent_threads_per_session'))
const seatRun = (configText) => {
  const h = fs.mkdtempSync(path.join(tmp, 'seats-'))
  put(path.join(h, 'hooks.json'), scottHooks(h))
  put(path.join(h, 'config.toml'), configText)
  const r = run(['install', '--codex-home', h])
  return { h, r, config: fs.readFileSync(path.join(h, 'config.toml'), 'utf8') }
}
test('2s: on the Scott-shaped home (no [agents]) the first install sets the limit to 8 and prints one "set" line, and the re-run prints one "already set" line', () => {
  const seatsAbsent = [seatLines(first.stdout), seatLines(second.stdout)]
  assert.ok(toml1.ok)
  assert.equal(toml1.doc.agents?.max_concurrent_threads_per_session, 8)
  assert.equal(seatsAbsent[0].length, 1, JSON.stringify(seatsAbsent))
  assert.match(cfgMsg(home, seatsAbsent[0][0]), /set agents\.max_concurrent_threads_per_session = 8/)
  assert.equal(seatsAbsent[1].length, 1, JSON.stringify(seatsAbsent))
  assert.match(cfgMsg(home, seatsAbsent[1][0]), /already set/)
})

test('2t: install on F7 at 8 exits 0, keeps the [agents] table, holds one limit line, and prints one "already set" line', () => {
  const seatsEight = seatRun(SEATS_EIGHT)
  assert.equal(seatsEight.r.status, 0, seatsEight.r.stderr)
  assert.ok(seatsEight.config.startsWith(SEATS_EIGHT), seatsEight.config)
  assert.equal(seatsEight.config.split('\n').filter((l) => l.includes('max_concurrent_threads_per_session')).length, 1)
  assert.equal(seatLines(seatsEight.r.stdout).length, 1, seatsEight.r.stdout)
  assert.match(cfgMsg(seatsEight.h, seatLines(seatsEight.r.stdout)[0]), /already set/)
})

test('2u: install on F7 at 3 exits 0, keeps the table, still reads 3, and prints one "= 3 left as it is" line', () => {
  const seatsOther = seatRun(SEATS_OTHER)
  const seatsOtherToml = tomlOk(seatsOther.config)
  assert.equal(seatsOther.r.status, 0, seatsOther.r.stderr)
  assert.ok(seatsOther.config.startsWith(SEATS_OTHER), seatsOther.config)
  assert.ok(seatsOtherToml.ok)
  assert.equal(seatsOtherToml.doc.agents?.max_concurrent_threads_per_session, 3)
  assert.equal(seatLines(seatsOther.r.stdout).length, 1, seatsOther.r.stdout)
  assert.match(cfgMsg(seatsOther.h, seatLines(seatsOther.r.stdout)[0]), /= 3 left as it is/)
})

// An optional setting in an inline table: the line is left byte-identical, the install says so in one line (and how
// to add a setting it could not), does the rest of its work, exits 0, and a re-run changes nothing (E10-D2, E10-D4).
const netLines = (out) => out.split('\n').filter((l) => l.includes('network_access'))
const inlineCase = (configText) => {
  const h = fs.mkdtempSync(path.join(tmp, 'inline-'))
  put(path.join(h, 'hooks.json'), scottHooks(h))
  put(path.join(h, 'config.toml'), configText)
  const r = run(['install', '--codex-home', h]), config = fs.readFileSync(path.join(h, 'config.toml'), 'utf8'), hooks = fs.readFileSync(path.join(h, 'hooks.json'), 'utf8')
  const r2 = run(['install', '--codex-home', h])
  return { h, r, r2, config, hooks, toml: tomlOk(config), rows: trustRows(hooks, config, path.join(fs.realpathSync(h), 'hooks.json')),
    config2: fs.readFileSync(path.join(h, 'config.toml'), 'utf8'), hooks2: fs.readFileSync(path.join(h, 'hooks.json'), 'utf8'), out: r.stdout }
}
// The old done(): the install exits 0, the config parses, doctrine entries are trusted, the re-run is a no-op, and Stop is in.
const assertDone = (c) => {
  assert.equal(c.r.status, 0, c.r.stderr)
  assert.ok(c.toml.ok, JSON.stringify(c.toml).slice(0, 160))
  assertTrusted(c.rows.filter((r) => r.command.includes('/doctrine/hooks/')), 'doctrine rows')
  assert.equal(c.r2.status, 0, c.r2.stderr)
  assert.equal(c.config2, c.config)
  assert.equal(c.hooks2, c.hooks)
  assert.match(c.hooks, /dctr-cycle\.mjs/)
}
test('2x: install on agents = { limit 3, max_depth 2 } completes and re-runs as a no-op, keeps the line, reads 3, and prints one "= 3 left as it is" line', () => {
  const inSet = inlineCase(SEATS_INLINE)
  assertDone(inSet)
  assert.ok(inSet.config.startsWith(SEATS_INLINE), inSet.config)
  assert.equal(inSet.toml.doc.agents?.max_concurrent_threads_per_session, 3)
  assert.equal(seatLines(inSet.out).length, 1, inSet.out)
  assert.match(cfgMsg(inSet.h, seatLines(inSet.out)[0]), /= 3 left as it is/)
})

test('2y: install on agents = { max_depth 2 } completes and re-runs as a no-op, keeps the line with no limit, and prints one line naming the inline table and how to add the limit', () => {
  const inBare = inlineCase(SEATS_INLINE_BARE)
  assertDone(inBare)
  assert.ok(inBare.config.startsWith(SEATS_INLINE_BARE), inBare.config)
  assert.equal(inBare.toml.doc.agents?.max_concurrent_threads_per_session, undefined)
  assert.equal(seatLines(inBare.out).length, 1, inBare.out)
  assert.match(cfgMsg(inBare.h, seatLines(inBare.out)[0]), /inline table/)
  assert.match(cfgMsg(inBare.h, seatLines(inBare.out)[0]), /add max_concurrent_threads_per_session = 8 inside its braces/)
})

test('2y2: the plan for "agents.max_depth = 2" keeps the line, gives one message saying it did not add the limit because of dotted keys, and writes trust lines', () => {
  const dotted = planFor(home, null, SEATS_DOTTED)
  assert.ok(dotted.configToml.startsWith(SEATS_DOTTED), dotted.configToml)
  assert.equal(seatLines(dotted.messages.join('\n')).length, 1, JSON.stringify(dotted.messages))
  assert.match(seatLines(dotted.messages.join('\n'))[0], /did not add .*dotted keys/)
  assert.match(dotted.messages.filter((m) => m.startsWith('config.toml: ')).join('\n'), /trust lines written/)
})

test('2z: install on sandbox_workspace_write = { writable_roots } completes and re-runs as a no-op, keeps the line with no network_access, and prints one line naming the inline table and how to add it', () => {
  const inNet = inlineCase(INLINE_SANDBOX)
  assertDone(inNet)
  assert.ok(inNet.config.startsWith(INLINE_SANDBOX), inNet.config)
  assert.equal(inNet.toml.doc.sandbox_workspace_write?.network_access, undefined)
  assert.equal(netLines(inNet.out).length, 1, inNet.out)
  assert.match(cfgMsg(inNet.h, netLines(inNet.out)[0]), /inline table/)
  assert.match(cfgMsg(inNet.h, netLines(inNet.out)[0]), /add network_access = true inside its braces/)
})

test('2z2: install on sandbox_workspace_write = { network_access = true } completes and re-runs as a no-op, keeps the line, and prints one "already set" line', () => {
  const inNetOn = inlineCase(SANDBOX_INLINE_ON)
  assertDone(inNetOn)
  assert.ok(inNetOn.config.startsWith(SANDBOX_INLINE_ON), inNetOn.config)
  assert.equal(netLines(inNetOn.out).length, 1, inNetOn.out)
  assert.match(cfgMsg(inNetOn.h, netLines(inNetOn.out)[0]), /already set/)
})

// ---------------------------------------------------------------- clause 1: what must trip

test('1a: the installed hooks.json with its first "timeout": 60 changed to 61 has a handler whose trust line no longer matches', () => {
  const tamperedRows = trustRows(after1.hooks.replace(`"timeout": 60`, `"timeout": 61`), after1.config, path.join(home, 'hooks.json'))
  assert.ok(tamperedRows.some((r) => r.stored !== r.computed), JSON.stringify(tamperedRows))
})

test('1b: trustedHash changes when the matcher is dropped, the timeout changed 7 to 8, or the command changed', () => {
  assert.notEqual(trustedHash('SessionStart', { hooks: MATCHER_LIVE.group.hooks }), trustedHash('SessionStart', MATCHER_LIVE.group))
  assert.notEqual(trustedHash('Stop', { hooks: [{ ...userStop.hooks[0], timeout: 8 }] }), trustedHash('Stop', userStop))
  assert.notEqual(trustedHash('Stop', { hooks: [{ ...userStop.hooks[0], command: 'echo other' }] }), trustedHash('Stop', userStop))
})

test('1c: the plan for hooks.state as an inline table throws a message naming hooks.state', () => {
  assert.throws(() => planFor(home, null, INLINE_STATE), { message: /hooks\.state/ })
})

test('1e: install on a home whose config.toml holds hooks.state inline exits 1, leaves both files byte-identical, and copies no hooks', () => {
  const refusedHome = fs.mkdtempSync(path.join(tmp, 'refused-'))
  put(path.join(refusedHome, 'hooks.json'), scottHooks(refusedHome))
  put(path.join(refusedHome, 'config.toml'), INLINE_STATE)
  const refused = run(['install', '--codex-home', refusedHome])
  assert.equal(refused.status, 1, refused.stderr)
  assert.equal(fs.readFileSync(path.join(refusedHome, 'hooks.json'), 'utf8'), scottHooks(refusedHome))
  assert.equal(fs.readFileSync(path.join(refusedHome, 'config.toml'), 'utf8'), INLINE_STATE)
  assert.ok(!fs.existsSync(hookDirFor(refusedHome)))
})

test('1f: install --codex-home <missing dir> exits 1 and creates nothing there', () => {
  const missing = run(['install', '--codex-home', path.join(tmp, 'no-such-home')])
  assert.equal(missing.status, 1, missing.stderr)
  assert.ok(!fs.existsSync(path.join(tmp, 'no-such-home')))
})

test('1g: "instal" and "install --codex-home" with no value each exit 2', () => {
  assert.equal(run(['instal']).status, 2)
  assert.equal(run(['install', '--codex-home']).status, 2)
})

test('1j: CODEX_HOOKS has no Interrupt row and the first install wrote no Interrupt key', () => {
  assert.ok(!CODEX_HOOKS.some(([ev]) => ev === 'Interrupt'))
  assert.ok(!('Interrupt' in parsed1.hooks), JSON.stringify(Object.keys(parsed1.hooks)))
})

// E10H-B5. Derived from herdr's real group (F2, HERDR_GROUP_TEXT): the same hooks.json laid out on one line, and laid
// out as herdr lays it out but with herdr's group written on one line. Written back whole, either would change that
// group's bytes, so the install refuses before writing either file.
const COMPACT = JSON.stringify({ hooks: { SessionStart: [JSON.parse(HERDR_GROUP_TEXT)] } })
const MIXED = `{\n  "hooks": {\n    "SessionStart": [\n      ${JSON.stringify(JSON.parse(HERDR_GROUP_TEXT))}\n    ]\n  }\n}\n`
test('1h: install on the compact and on the mixed-layout hooks.json each exit 1 naming the layout, leave both files byte-identical, and copy no hooks', () => {
  for (const [name, text] of rowsOf([['compact', COMPACT], ['mixed', MIXED]])) {
    const h = fs.mkdtempSync(path.join(tmp, 'layout-'))
    put(path.join(h, 'hooks.json'), text)
    put(path.join(h, 'config.toml'), scottConfig(h))
    const r = run(['install', '--codex-home', h])
    assert.equal(r.status, 1, `${name} ${r.stderr}`)
    assert.match(r.stderr, /not laid out as JSON\.stringify/, name)
    assert.equal(fs.readFileSync(path.join(h, 'hooks.json'), 'utf8'), text, name)
    assert.equal(fs.readFileSync(path.join(h, 'config.toml'), 'utf8'), scottConfig(h), name)
    assert.ok(!fs.existsSync(hookDirFor(h)), name)
  }
})

// E10H-R2-B3. An earlier install's Interrupt entry (the one N2 dropped), running dctr-cycle.mjs from a hook dir, at
// index 0, a user's Interrupt handler after it at index 1, each trusted, the user's as a dotted key under [hooks.state]
// (valid TOML Codex reads). Removing the doctrine entry moves the user's handler to index 0, and a dotted trust key would
// stay behind at index 1, so the install refuses the file before writing either one. Two fixtures: the doctrine entry
// naming this home's own hook dir, and, as the old clause had it, naming the Scott-shaped home's hook dir (hd), where
// both Interrupt groups are foreign to the home installed into.
const userInterrupt = { hooks: [{ type: 'command', command: 'echo user-interrupt', timeout: 2 }] }
const dotted = (prefix, cycleDir) => {
  const home = fs.mkdtempSync(path.join(tmp, prefix))
  const oldInterrupt = { hooks: [{ type: 'command', command: `node ${q(`${cycleDir(home)}/dctr-cycle.mjs`)}`, timeout: 3 }] }
  const hooks = JSON.stringify({ hooks: { Interrupt: [oldInterrupt, userInterrupt] } }, null, 2) + '\n'
  const config = `[hooks.state.${tk(`${home}/hooks.json:interrupt:0:0`)}]\ntrusted_hash = "${trustedHash('Interrupt', oldInterrupt)}"\n\n` +
    `[hooks.state]\n${tk(`${home}/hooks.json:interrupt:1:0`)}.trusted_hash = "${trustedHash('Interrupt', userInterrupt)}"\n`
  return { home, hooks, config }
}
const DOTTED = { 'its own hook dir': dotted('dotted-', hookDirFor), "the Scott-shaped home's hook dir": dotted('dotted-scott-', () => hd) }
// 1k and 3h each loop over DOTTED, so each first checks it holds both fixtures by name, each naming the hook dir its name
// says in its Interrupt command: emptied, either row dropped, or the two rows' hook dirs swapped, both fail rather than
// pass on other inputs.
const dottedRows = () => {
  assert.deepStrictEqual(Object.keys(DOTTED), ['its own hook dir', "the Scott-shaped home's hook dir"])
  const own = DOTTED['its own hook dir'], scott = DOTTED["the Scott-shaped home's hook dir"]
  assert.equal(JSON.parse(own.hooks).hooks.Interrupt[0].hooks[0].command, `node ${q(`${hookDirFor(own.home)}/dctr-cycle.mjs`)}`)
  assert.equal(JSON.parse(scott.hooks).hooks.Interrupt[0].hooks[0].command, `node ${q(`${hd}/dctr-cycle.mjs`)}`)
  return Object.entries(DOTTED)
}
test('1k: install on a config.toml with a dotted trust key under [hooks.state], the earlier Interrupt entry naming the home\'s own hook dir and, as the old clause had it, the Scott-shaped home\'s: each exits 1 naming line 5, leaves both files byte-identical, copies no hooks; the plan for state."<key>".trusted_hash under [hooks] throws naming a dotted key or an inline table', () => {
  for (const [name, d] of dottedRows()) {
    put(path.join(d.home, 'hooks.json'), d.hooks)
    put(path.join(d.home, 'config.toml'), d.config)
    const dottedRun = run(['install', '--codex-home', d.home])
    assert.equal(dottedRun.status, 1, `${name} ${dottedRun.stderr}`)
    assert.match(dottedRun.stderr, /line 5 writes a hook trust entry as a dotted key/, name)
    assert.equal(fs.readFileSync(path.join(d.home, 'hooks.json'), 'utf8'), d.hooks, name)
    assert.equal(fs.readFileSync(path.join(d.home, 'config.toml'), 'utf8'), d.config, name)
    assert.ok(!fs.existsSync(hookDirFor(d.home)), name)
    assert.throws(() => planFor(d.home, d.hooks, `[hooks]\nstate.${tk(`${d.home}/hooks.json:interrupt:1:0`)}.trusted_hash = "sha256:00"\n`), { message: /dotted key or an inline table/ }, name)
  }
})

// E10H-B6. A 0600 config.toml, installed under umask 0002, and a config.toml that is a symlink into a dotfiles
// directory: the mode stays 0600, the link stays a link, and the file it names gets the install's lines. The umask
// probe and the symlink fixture's state before the install are recorded here for the 3g test.
let freshMode, linkWasLink, linkWasMode
test('1i: under umask 0002, install keeps a 0600 config.toml at 0600 and writes through a symlinked 0600 config.toml to its target, leaving the link and the 0600 mode', () => {
  const oldMask = process.umask(0o002)
  let modeRun, modeAfter, linkRun, linkHome, dots, modeHome
  try {
    modeHome = fs.mkdtempSync(path.join(tmp, 'mode-'))
    put(path.join(modeHome, 'hooks.json'), scottHooks(modeHome))
    put(path.join(modeHome, 'config.toml'), scottConfig(modeHome))
    fs.chmodSync(path.join(modeHome, 'config.toml'), 0o600)
    modeRun = run(['install', '--codex-home', modeHome])
    modeAfter = fs.statSync(path.join(modeHome, 'config.toml')).mode & 0o777
    linkHome = fs.mkdtempSync(path.join(tmp, 'link-')); dots = fs.mkdtempSync(path.join(tmp, 'dotfiles-'))
    put(path.join(linkHome, 'hooks.json'), scottHooks(linkHome))
    put(path.join(dots, 'config.toml'), scottConfig(linkHome))
    fs.chmodSync(path.join(dots, 'config.toml'), 0o600)
    fs.symlinkSync(path.join(dots, 'config.toml'), path.join(linkHome, 'config.toml'))
    linkWasLink = fs.lstatSync(path.join(linkHome, 'config.toml')).isSymbolicLink()
    linkWasMode = fs.statSync(path.join(dots, 'config.toml')).mode & 0o777
    linkRun = run(['install', '--codex-home', linkHome])
    const f = path.join(tmp, 'umask-probe'); fs.writeFileSync(f, ''); freshMode = fs.statSync(f).mode & 0o777
  } finally { process.umask(oldMask) }
  assert.equal(modeRun.status, 0, modeRun.stderr)
  assert.equal(modeAfter, 0o600, `mode ${modeAfter.toString(8)}`)
  assert.ok(fs.readFileSync(path.join(modeHome, 'config.toml'), 'utf8').includes('network_access = true'))
  assert.equal(linkRun.status, 0, linkRun.stderr)
  assert.ok(fs.lstatSync(path.join(linkHome, 'config.toml')).isSymbolicLink(), 'the symlinked config.toml is no longer a link')
  assert.ok(fs.readFileSync(path.join(dots, 'config.toml'), 'utf8').includes('network_access = true'))
  assert.equal(fs.statSync(path.join(dots, 'config.toml')).mode & 0o777, 0o600)
})

// ---------------------------------------------------------------- clause 3: the fixtures carry it, without the install

test("3a: without the install, the Python port matches all 12 F1 hashes on the probe hooks.json and herdr's F2 hash", () => {
  const probeKey = `${W}/home/hooks.json`
  const probeHooks = JSON.stringify({ hooks: Object.fromEntries(Object.keys(CODEX_WROTE).map((ev) => [ev, [probeGroup(ev)]])) })
  const probeConfig = Object.entries(CODEX_WROTE).map(([ev, h]) => `[hooks.state."${probeKey}:${ev.replace(/(?<!^)([A-Z])/g, '_$1').toLowerCase()}:0:0"]\ntrusted_hash = "${h}"\n`).join('\n')
  const probeRows = trustRows(probeHooks, probeConfig, probeKey)
  assertTrusted(probeRows, 'probeRows')
  assert.equal(probeRows.length, 12)
  assertTrusted(trustRows(JSON.stringify({ hooks: { SessionStart: [JSON.parse(HERDR_GROUP_TEXT)] } }), `[hooks.state."/k:session_start:0:0"]\ntrusted_hash = "${HERDR_HASH}"\n`, '/k'), 'herdr rows')
})

test('3b: without the install, the Python port gives the live-accepted F3 hash for the startup-matcher group', () => {
  assertTrusted(trustRows(JSON.stringify({ hooks: { SessionStart: [MATCHER_LIVE.group] } }), `[hooks.state."/k:session_start:0:0"]\ntrusted_hash = "${MATCHER_LIVE.hash}"\n`, '/k'), 'matcherRows')
})

test("3c: without the install, the stale fixture's 3 Stop handlers are trusted, and with the duplicate dropped and keys unmoved they are not all trusted", () => {
  const staleBefore = trustRows(JSON.stringify({ hooks: { Stop: [staleStop, staleStop, userStop] } }), staleConfig, path.join(home, 'hooks.json'))
  const renamedAway = trustRows(JSON.stringify({ hooks: { Stop: [staleStop, userStop] } }), staleConfig, path.join(home, 'hooks.json'))
  assertTrusted(staleBefore, 'staleBefore')
  assert.ok(!allTrusted(renamedAway), JSON.stringify(renamedAway))
})

test('3d: F5 parses with a string opening "[hooks.state.", matrix [["a","b"],[1,2]] and network_access false, and a table header inside its array is a TOML error', () => {
  const trickyParsed = tomlOk(TRICKY)
  const naive = tomlOk(TRICKY.replace('matrix = [\n', `matrix = [\n[hooks.state."k"]\n`))
  assert.ok(trickyParsed.ok, JSON.stringify(trickyParsed).slice(0, 200))
  assert.ok(trickyParsed.doc.developer_instructions.startsWith('[hooks.state.'))
  assert.equal(JSON.stringify(trickyParsed.doc.matrix), '[["a","b"],[1,2]]')
  assert.equal(trickyParsed.doc.sandbox_workspace_write.network_access, false)
  assert.ok(!naive.ok, JSON.stringify(naive))
})

test('3e: both F6 shapes parse, and appending a [hooks.state."k:stop:0:0"] or [sandbox_workspace_write] table to them is a TOML error', () => {
  const inlineAppended = tomlOk(INLINE_STATE + `\n[hooks.state."k:stop:0:0"]\ntrusted_hash = "sha256:00"\n`)
  const sandboxAppended = tomlOk(INLINE_SANDBOX + `\n[sandbox_workspace_write]\nnetwork_access = true\n`)
  assert.ok(tomlOk(INLINE_STATE).ok)
  assert.ok(tomlOk(INLINE_SANDBOX).ok)
  assert.ok(!inlineAppended.ok, JSON.stringify(inlineAppended))
  assert.ok(!sandboxAppended.ok, JSON.stringify(sandboxAppended))
})

test('3e2: F8 reads limit 3, no limit, and network_access true, and appending an [agents] table to the bare one is a TOML error', () => {
  const seatsAppended = tomlOk(SEATS_INLINE_BARE + `\n[agents]\nmax_concurrent_threads_per_session = 8\n`)
  const bare = tomlOk(SEATS_INLINE_BARE)
  assert.equal(tomlOk(SEATS_INLINE).doc?.agents?.max_concurrent_threads_per_session, 3)
  assert.ok(bare.ok)
  assert.equal(bare.doc.agents.max_concurrent_threads_per_session, undefined)
  assert.equal(tomlOk(SANDBOX_INLINE_ON).doc?.sandbox_workspace_write?.network_access, true)
  assert.ok(!seatsAppended.ok, JSON.stringify(seatsAppended))
})

test("3f: F4 parses with no sandbox_workspace_write table, and its one handler, herdr's, is trusted by the Python port", () => {
  const scottParsed = tomlOk(scottConfig(home))
  const scottRows = trustRows(scottHooks(home), scottConfig(home), path.join(home, 'hooks.json'))
  assert.ok(scottParsed.ok)
  assert.equal(scottParsed.doc.sandbox_workspace_write, undefined)
  assertTrusted(scottRows, 'scottRows')
  assert.equal(scottRows.length, 1)
})

test('3g: the compact and mixed hooks.json each equal F4 as values and change under a JSON.stringify(_, null, 2) round trip; the 1i umask probe was 0664; the dotfiles config.toml was a 0600 file behind a symlink', () => {
  for (const t of rowsOf([COMPACT, MIXED])) {
    assert.equal(JSON.stringify(JSON.parse(t)), JSON.stringify(JSON.parse(scottHooks(home))))
    assert.notEqual(JSON.stringify(JSON.parse(t), null, 2) + (t.endsWith('\n') ? '\n' : ''), t)
  }
  assert.equal(freshMode, 0o664, `fresh mode ${freshMode?.toString(8)}`)
  assert.equal(linkWasLink, true)
  assert.equal(linkWasMode, 0o600)
})

test("3i: F4 has no [agents] table, F7 at 8 reads 8, and F7 with the user's limit reads 3 beside max_depth 2", () => {
  const scottParsed = tomlOk(scottConfig(home))
  const eightParsed = tomlOk(SEATS_EIGHT), otherParsed = tomlOk(SEATS_OTHER)
  assert.ok(scottParsed.ok)
  assert.equal(scottParsed.doc.agents, undefined)
  assert.equal(eightParsed.doc?.agents?.max_concurrent_threads_per_session, 8)
  assert.equal(otherParsed.doc?.agents?.max_concurrent_threads_per_session, 3)
  assert.equal(otherParsed.doc?.agents?.max_depth, 2)
})

test("3h: each dotted-key fixture 1k reads, the earlier entry naming the home's own hook dir and the Scott-shaped home's, parses and trusts both Interrupt handlers, and with the doctrine entry dropped and keys unmoved the user's handler is not trusted", () => {
  for (const [name, d] of dottedRows()) {
    const dottedPath = path.join(d.home, 'hooks.json')
    const dottedBefore = trustRows(d.hooks, d.config, dottedPath)
    const dottedMoved = trustRows(JSON.stringify({ hooks: { Interrupt: [userInterrupt] } }), d.config, dottedPath)
    assert.ok(tomlOk(d.config).ok, name)
    assert.equal(dottedBefore.length, 2, name)
    assertTrusted(dottedBefore, `dottedBefore ${name}`)
    assert.ok(!allTrusted(dottedMoved), `${name} ${JSON.stringify(dottedMoved)}`)
  }
})

// ---------------------------------------------------------------- beyond the old selftest

// A fresh home holding the Scott-shaped hooks.json and config.toml.
const scottHome = (prefix) => {
  const h = fs.mkdtempSync(path.join(tmp, prefix))
  put(path.join(h, 'hooks.json'), scottHooks(h))
  put(path.join(h, 'config.toml'), scottConfig(h))
  return h
}

test('install --codex-home <dir> extra: exits 2 printing the usage line, and writes nothing into <dir>', () => {
  const h = scottHome('extra-')
  const r = run(['install', '--codex-home', h, 'extra'])
  assert.equal(r.status, 2, r.stderr)
  assert.equal(r.stderr, 'usage: node dctr-codex.mjs install [--codex-home DIR]\n')
  assert.equal(fs.readFileSync(path.join(h, 'config.toml'), 'utf8'), scottConfig(h))
  assert.ok(!fs.existsSync(hookDirFor(h)))
})

test('install --codex-home <a regular file>: exits 1 saying the CODEX_HOME is not a directory, and the file is unchanged', () => {
  const f = put(path.join(tmp, 'home-is-a-file'), 'plain\n')
  const r = run(['install', '--codex-home', f])
  assert.equal(r.status, 1, r.stderr)
  assert.equal(r.stderr, `dctr-codex install refused: CODEX_HOME ${f} is not a directory\n`)
  assert.equal(fs.readFileSync(f, 'utf8'), 'plain\n')
})

test('install on a home whose hooks.json is mode 000: exits 1 refused naming hooks.json, config.toml byte-identical, no hooks copied', (t) => {
  if (process.getuid?.() === 0) { t.skip('root reads a mode 000 file'); return }
  const h = scottHome('unreadable-')
  fs.chmodSync(path.join(h, 'hooks.json'), 0o000)
  let r
  try { r = run(['install', '--codex-home', h]) } finally { fs.chmodSync(path.join(h, 'hooks.json'), 0o600) }
  assert.equal(r.status, 1, r.stderr)
  assert.ok(r.stderr.startsWith(`dctr-codex install refused: ${path.join(h, 'hooks.json')}: `), r.stderr)
  assert.equal(fs.readFileSync(path.join(h, 'config.toml'), 'utf8'), scottConfig(h))
  assert.ok(!fs.existsSync(hookDirFor(h)))
})

// The umask is set with process.umask in this process, which the spawned install inherits.
test('install on an empty home under umask 022: exits 0 and the new config.toml is mode 0600', () => {
  const h = fs.mkdtempSync(path.join(tmp, 'fresh-'))
  const oldMask = process.umask(0o022)
  let r
  try { r = run(['install', '--codex-home', h]) } finally { process.umask(oldMask) }
  assert.equal(r.status, 0, r.stderr)
  assert.equal((fs.statSync(path.join(h, 'config.toml')).mode & 0o777).toString(8), '600')
})

test('a re-run on a home the install just made current: exits 0 and hooks.json keeps its inode', () => {
  const h = scottHome('inode-')
  const r1 = run(['install', '--codex-home', h])
  const ino = fs.statSync(path.join(h, 'hooks.json')).ino
  const r2 = run(['install', '--codex-home', h])
  assert.equal(r1.status, 0, r1.stderr)
  assert.equal(r2.status, 0, r2.stderr)
  assert.equal(fs.statSync(path.join(h, 'hooks.json')).ino, ino)
})

test('install on the Scott-shaped home: stdout has lines starting <home>/hooks.json: and <home>/config.toml:, and none starting with a bare hooks.json or config.toml', () => {
  const h = scottHome('msgs-')
  const r = run(['install', '--codex-home', h])
  const lines = r.stdout.split('\n')
  assert.equal(r.status, 0, r.stderr)
  assert.ok(lines.some((l) => l.startsWith(`${path.join(h, 'hooks.json')}: `)), r.stdout)
  assert.ok(lines.some((l) => l.startsWith(`${path.join(h, 'config.toml')}: `)), r.stdout)
  assert.deepStrictEqual(lines.filter((l) => /^(hooks\.json|config\.toml)/.test(l)), [])
})

test('install on a home whose doctrine/bin is a regular file: the hooks copy lands, then it exits 1 saying it failed part way', () => {
  const h = scottHome('partway-')
  put(path.join(h, 'doctrine', 'bin'), 'not a directory\n')
  const r = run(['install', '--codex-home', h])
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /^dctr-codex install failed part way: /)
  assert.ok(fs.existsSync(path.join(hookDirFor(h), 'dctr-cycle.mjs')))
})
