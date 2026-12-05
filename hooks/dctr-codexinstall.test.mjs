// node:test suite over hooks/dctr-codexinstall.mjs: each export tested at its own seam. Pure: text in, text out, no tmp
// dir, no process, no herdr, no python, no file read. Each title names the inputs its test hands the export it tests,
// or for the one reference-hash proof the inputs it hands this file's ref, and the answer it asserts, and nothing else.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { CODEX_HOOKS, hookEventLabel, trustedHash, tomlLines, codexInstallPlan } from './dctr-codexinstall.mjs'

// A table's rows, failing when the table is emptied.
const rows = (t) => { const r = Array.isArray(t) ? t : Object.entries(t); assert.ok(r.length > 0, 'the fixture table is empty'); return r }
// A call that throws fails its test on an assertion, never on the thrown error.
const ok = (f) => { try { return f() } catch (e) { assert.fail(`threw: ${e?.message ?? String(e)}`) } }

// The reference hash: sha256 over an identity written out by hand with its keys in sorted order, independent of the
// unit's serializer. Proved against Codex's own hashes in the first trustedHash test.
const sha = (s) => 'sha256:' + crypto.createHash('sha256').update(s).digest('hex')
const ref = (label, command, timeout, { matcher, async = false, statusMessage, limit } = {}) => sha(
  `{"event_name":"${label}","hooks":[{${limit === undefined ? '' : `"additionalContextLimit":${limit},`}"async":${async},` +
  `"command":${JSON.stringify(command)},${statusMessage === undefined ? '' : `"statusMessage":${JSON.stringify(statusMessage)},`}` +
  `"timeout":${timeout},"type":"command"}]${matcher === undefined ? '' : `,"matcher":${JSON.stringify(matcher)}`}}`)

// ---------------------------------------------------------------- facts Codex 0.156.1 produced
// Source of the three fixtures below: doctrine-skills-project .doctrine/records/e10-hookport/probes/A-hook-runtime.md (A5).

// The trusted_hash values Codex wrote for probe A's hooks.json, one group per event, timeout 10 on each handler.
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

// herdr's own Codex SessionStart group, as herdr lays it out, and the hash Codex wrote for it.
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

// A matcher-bearing group whose trust line Codex accepted in a live `codex exec` run.
const MATCHER_LIVE = { event: 'SessionStart', hash: 'sha256:f9f7a7320c7166878ea388be7646ea444b161ef73011ff8f8d900d23cb5cee27',
  group: { matcher: 'startup', hooks: [{ type: 'command', timeout: 10,
    command: 'echo startup >> /tmp/claude-1000/-home-radadmin-claude-projects-doctrine-skills/63c58dae-27b1-41c6-8951-11e87f30cc74/scratchpad/seatI/m-live-good/fired.log' }] } }

// ---------------------------------------------------------------- CODEX_HOOKS and hookEventLabel

const WANT_CODEX_HOOKS = [
  ['SessionStart', 'dctr-restore.mjs', 5, 'clear'],
  ['SessionStart', 'dctr-seat.mjs', 10, 'clear'],
  ['SubagentStart', 'dctr-seat.mjs', 10],
  ['SubagentStop', 'dctr-seat.mjs', 10],
  ['SessionEnd', 'dctr-seat.mjs', 3],
  ['PostToolUse', 'dctr-gauge.mjs', 5],
  ['Stop', 'dctr-cycle.mjs', 60],
  ['UserPromptSubmit', 'dctr-cycle.mjs', 5],
  ['UserPromptSubmit', 'dctr-promptgate.mjs', 30],
  ['PermissionRequest', 'dctr-cycle.mjs', 30],
]

test('CODEX_HOOKS is these ten rows in order: SessionStart restore 5 clear, SessionStart seat 10 clear, SubagentStart seat 10, SubagentStop seat 10, SessionEnd seat 3, PostToolUse gauge 5, Stop cycle 60, UserPromptSubmit cycle 5, UserPromptSubmit promptgate 30, PermissionRequest cycle 30; no row is Interrupt', () => {
  assert.equal(WANT_CODEX_HOOKS.length, 10)
  assert.deepEqual(CODEX_HOOKS, WANT_CODEX_HOOKS)
  assert.ok(!CODEX_HOOKS.some(([ev]) => ev === 'Interrupt'))
})

const LABELS = [
  ['SessionStart', 'session_start'], ['PreToolUse', 'pre_tool_use'], ['UserPromptSubmit', 'user_prompt_submit'],
  ['Stop', 'stop'], ['PermissionRequest', 'permission_request'],
]

test('hookEventLabel gives session_start for SessionStart, pre_tool_use for PreToolUse, user_prompt_submit for UserPromptSubmit, stop for Stop and permission_request for PermissionRequest', () => {
  assert.equal(rows(LABELS).length, 5)
  for (const [ev, label] of LABELS) assert.equal(hookEventLabel(ev), label, ev)
})

// ---------------------------------------------------------------- trustedHash

test('the reference hash of this file gives the hash Codex wrote for the probe Stop group and for herdr\'s SessionStart group (a proof of the reference, not of the unit)', () => {
  assert.equal(ref('stop', `${W}/hook.sh Stop`, 10), CODEX_WROTE.Stop)
  assert.equal(ref('session_start', "bash '/home/radadmin/.codex/herdr-agent-state.sh' session", 10), HERDR_HASH)
})

test('trustedHash of the probe group under each of the 12 events in CODEX_WROTE gives the hash Codex wrote, SessionEnd and Interrupt (timeout 10, clamped to 3) among them', () => {
  assert.equal(Object.keys(CODEX_WROTE).length, 12)
  for (const [ev, want] of rows(CODEX_WROTE)) assert.equal(trustedHash(ev, probeGroup(ev)), want, ev)
})

test("trustedHash of herdr's SessionStart group gives the hash Codex wrote for it", () => {
  assert.equal(trustedHash('SessionStart', JSON.parse(HERDR_GROUP_TEXT)), HERDR_HASH)
})

test('trustedHash of the live SessionStart group with matcher startup gives the hash Codex accepted; the same group without its matcher gives the reference hash of that command at timeout 10 with no matcher, not the accepted hash', () => {
  assert.equal(ok(() => trustedHash(MATCHER_LIVE.event, MATCHER_LIVE.group)), MATCHER_LIVE.hash)
  const bare = ok(() => trustedHash(MATCHER_LIVE.event, { hooks: MATCHER_LIVE.group.hooks }))
  assert.equal(bare, ref('session_start', MATCHER_LIVE.group.hooks[0].command, 10))
  assert.notEqual(bare, MATCHER_LIVE.hash)
})

test('trustedHash of a Stop handler echo x, timeout 7, statusMessage hi is the reference hash with statusMessage hi; without statusMessage it is the reference hash without one', () => {
  const h = { type: 'command', command: 'echo x', timeout: 7 }
  assert.equal(trustedHash('Stop', { hooks: [{ ...h, statusMessage: 'hi' }] }), ref('stop', 'echo x', 7, { statusMessage: 'hi' }))
  assert.equal(trustedHash('Stop', { hooks: [h] }), ref('stop', 'echo x', 7))
})

test('trustedHash puts additionalContextLimit 3000 in the identity on PostToolUse, and leaves it out for 2500 on PostToolUse and for 3000 on Stop', () => {
  const h = { type: 'command', command: 'echo x', timeout: 7 }
  assert.equal(trustedHash('PostToolUse', { hooks: [{ ...h, additionalContextLimit: 3000 }] }), ref('post_tool_use', 'echo x', 7, { limit: 3000 }))
  assert.equal(trustedHash('PostToolUse', { hooks: [{ ...h, additionalContextLimit: 2500 }] }), ref('post_tool_use', 'echo x', 7))
  assert.equal(trustedHash('Stop', { hooks: [{ ...h, additionalContextLimit: 3000 }] }), ref('stop', 'echo x', 7))
})

test('trustedHash timeouts: Stop with none hashes as 600 and with 0 as 1; SessionEnd with none hashes as 1, with 0 as 1 and with 10 as 3', () => {
  const g = (timeout) => ({ hooks: [{ type: 'command', command: 'echo x', ...(timeout === undefined ? {} : { timeout }) }] })
  assert.equal(trustedHash('Stop', g()), ref('stop', 'echo x', 600))
  assert.equal(trustedHash('Stop', g(0)), ref('stop', 'echo x', 1))
  assert.equal(trustedHash('SessionEnd', g()), ref('session_end', 'echo x', 1))
  assert.equal(trustedHash('SessionEnd', g(0)), ref('session_end', 'echo x', 1))
  assert.equal(trustedHash('SessionEnd', g(10)), ref('session_end', 'echo x', 3))
})

test('trustedHash of a handler with async true hashes async true, and with hi 1 hashes the group\'s second handler', () => {
  assert.equal(trustedHash('Stop', { hooks: [{ type: 'command', command: 'echo x', timeout: 7, async: true }] }), ref('stop', 'echo x', 7, { async: true }))
  const two = { hooks: [{ type: 'command', command: 'echo a', timeout: 1 }, { type: 'command', command: 'echo b', timeout: 2 }] }
  assert.equal(trustedHash('Stop', two, 1), ref('stop', 'echo b', 2))
})

// ---------------------------------------------------------------- tomlLines

// A multi-line string and a nested array whose lines open with "[", and a [sandbox_workspace_write] table holding
// network_access = false with a comment and another key.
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

test('tomlLines on a comment, a key with a comment, a header, an array header and a quoted dotted key under it tags them other, key, header, array-header and key, with each path, table, = position and comment position', () => {
  const r = ok(() => tomlLines('# c\na = 1 # x\n[t]\n[[arr]]\n"q.r".s = \'v\''))
  assert.deepEqual(r, [
    { text: '# c', kind: 'other', commentAt: 0 },
    { text: 'a = 1 # x', kind: 'key', table: [], path: ['a'], eq: 2, commentAt: 6 },
    { text: '[t]', kind: 'header', path: ['t'] },
    { text: '[[arr]]', kind: 'array-header', path: ['arr'] },
    { text: '"q.r".s = \'v\'', kind: 'key', table: ['\0array', 'arr'], path: ['\0array', 'arr', 'q.r', 's'], eq: 8 },
  ])
})

test("tomlLines reads the key \"a\\tb\" as a, tab, b; \"\\u0041\" as A; and 'c.d' as one segment c.d", () => {
  const r = ok(() => tomlLines('"a\\tb" = 1\n"\\u0041" = 2\n\'c.d\' = 3'))
  assert.deepEqual(r.map((x) => x.path), [['a\tb'], ['A'], ['c.d']])
})

test('tomlLines on TRICKY tags the three lines inside its multi-line string and the three inside its nested array cont, and reads [sandbox_workspace_write] and [profiles.x] as headers with the path of network_access under the first', () => {
  // The fixture: lines inside the string and the array open with "[".
  assert.ok(TRICKY.includes('\n[hooks.state."fake"]\n') && TRICKY.includes('\n  ["a", "b"],\n'))
  const r = ok(() => tomlLines(TRICKY))
  assert.deepEqual(r.map((x) => x.kind), ['key', 'cont', 'cont', 'cont', 'key', 'cont', 'cont', 'cont', 'header', 'key', 'key', 'header', 'key', 'other'])
  assert.deepEqual(r[8].path, ['sandbox_workspace_write'])
  assert.deepEqual(r[11].path, ['profiles', 'x'])
  assert.deepEqual(r[10].path, ['sandbox_workspace_write', 'network_access'])
})

test('tomlLines sets commentAt at the # after a multi-line string closed by four quotes, and sets none for a # inside a basic string', () => {
  const [a, b] = ok(() => tomlLines('s = """a"""" # c\nt = "x # y"'))
  assert.equal(a.commentAt, 13)
  assert.equal(b.commentAt, undefined)
})

test('tomlLines throws "unreadable table header" for [a and [a b], and "unreadable line" for foo and = 1', () => {
  assert.throws(() => tomlLines('[a'), /config\.toml: unreadable table header "\[a"/)
  assert.throws(() => tomlLines('[a b]'), /unreadable table header/)
  assert.throws(() => tomlLines('foo'), /config\.toml: unreadable line "foo"/)
  assert.throws(() => tomlLines('= 1'), /unreadable line/)
})

// ---------------------------------------------------------------- codexInstallPlan

const HOME = '/home/u/.codex', HD = `${HOME}/doctrine/hooks`, HJP = `${HOME}/hooks.json`
const plan = (hooksJson, configToml) => ok(() => codexInstallPlan({ hooksJson, configToml, hookDir: HD, hooksJsonPath: HJP }))
const refuse = (hooksJson, configToml, re) => assert.throws(() => codexInstallPlan({ hooksJson, configToml, hookDir: HD, hooksJsonPath: HJP }), re)
const cmd = (script) => `node '${HD}/${script}'`
const trustTable = (key, hash) => `[hooks.state."${HJP}:${key}"]\ntrusted_hash = "${hash}"\n`
const msg = (p, word) => p.messages.filter((l) => l.includes(word))

// herdr's hooks.json as herdr wrote it (no trailing newline), and a config.toml holding herdr's trust line.
const HERDR_HOOKS = `{
  "hooks": {
    "SessionStart": [
      ${HERDR_GROUP_TEXT}
    ]
  }
}`
const HERDR_CONFIG = `model = "m"
[tools]
web_search = true

[hooks.state]

${trustTable('session_start:0:0', HERDR_HASH)}
[features]
hooks = true
`
// The ten doctrine groups the install writes after herdr's, as [event, trust key, label, script, timeout, matcher].
const DOCTRINE = [
  ['SessionStart', 'session_start:1:0', 'session_start', 'dctr-restore.mjs', 5, 'clear'],
  ['SessionStart', 'session_start:2:0', 'session_start', 'dctr-seat.mjs', 10, 'clear'],
  ['SubagentStart', 'subagent_start:0:0', 'subagent_start', 'dctr-seat.mjs', 10],
  ['SubagentStop', 'subagent_stop:0:0', 'subagent_stop', 'dctr-seat.mjs', 10],
  ['SessionEnd', 'session_end:0:0', 'session_end', 'dctr-seat.mjs', 3],
  ['PostToolUse', 'post_tool_use:0:0', 'post_tool_use', 'dctr-gauge.mjs', 5],
  ['Stop', 'stop:0:0', 'stop', 'dctr-cycle.mjs', 60],
  ['UserPromptSubmit', 'user_prompt_submit:0:0', 'user_prompt_submit', 'dctr-cycle.mjs', 5],
  ['UserPromptSubmit', 'user_prompt_submit:1:0', 'user_prompt_submit', 'dctr-promptgate.mjs', 30],
  ['PermissionRequest', 'permission_request:0:0', 'permission_request', 'dctr-cycle.mjs', 30],
]
const SET_NET = 'config.toml: set sandbox_workspace_write.network_access = true, so a command Codex runs in its workspace-write sandbox can reach herdr (and the network)'
const SET_SEATS = 'config.toml: set agents.max_concurrent_threads_per_session = 8, so Codex runs up to 8 seats at once'

test("codexInstallPlan on herdr's hooks.json: herdr's group stays byte-identical and first, the ten DOCTRINE groups are added after it, each event's groups in DOCTRINE's order, and the file keeps JSON.stringify's 2-space layout with no trailing newline", () => {
  assert.equal(rows(DOCTRINE).length, 10)
  const out = plan(HERDR_HOOKS, HERDR_CONFIG).hooksJson
  assert.ok(out.includes(HERDR_GROUP_TEXT))
  const want = { SessionStart: [JSON.parse(HERDR_GROUP_TEXT)] }
  for (const [ev, , , script, timeout, matcher] of DOCTRINE) (want[ev] ||= []).push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: cmd(script), timeout }] })
  assert.deepEqual(JSON.parse(out).hooks, want)
  // herdr's group precedes the first occurrence of each doctrine command in the file's text.
  for (const [, , , script] of DOCTRINE) assert.ok(out.indexOf(cmd(script)) > out.indexOf(HERDR_GROUP_TEXT), script)
  assert.equal(out, JSON.stringify(JSON.parse(out), null, 2))
})

test("codexInstallPlan on herdr's config.toml gives every line it had, herdr's trust line included, with the ten doctrine trust tables after herdr's under [hooks.state], each the reference hash, then [sandbox_workspace_write] network_access = true and [agents] max_concurrent_threads_per_session = 8 at the end", () => {
  const tables = DOCTRINE.map(([, key, label, script, timeout, matcher]) => trustTable(key, ref(label, cmd(script), timeout, { matcher }))).join('\n')
  const want = HERDR_CONFIG.replace(trustTable('session_start:0:0', HERDR_HASH), `${trustTable('session_start:0:0', HERDR_HASH)}\n${tables}`) +
    '\n[sandbox_workspace_write]\nnetwork_access = true\n\n[agents]\nmax_concurrent_threads_per_session = 8\n'
  assert.equal(plan(HERDR_HOOKS, HERDR_CONFIG).configToml, want)
})

test("codexInstallPlan on herdr's home says 10 doctrine entries for the eight events run the hooks in the hook dir, 10 trust lines written, network access set and the seat limit set", () => {
  assert.deepEqual(plan(HERDR_HOOKS, HERDR_CONFIG).messages, [
    `hooks.json: 10 doctrine entries (SessionStart, SubagentStart, SubagentStop, SessionEnd, PostToolUse, Stop, UserPromptSubmit, PermissionRequest) run the hooks in ${HD}`,
    'config.toml: 10 doctrine hook trust lines written', SET_NET, SET_SEATS,
  ])
})

test("codexInstallPlan run on its own output for herdr's home returns both files unchanged and says hooks.json no change, trust lines current, network access and the seat limit already set", () => {
  const first = plan(HERDR_HOOKS, HERDR_CONFIG), again = plan(first.hooksJson, first.configToml)
  assert.equal(again.hooksJson, first.hooksJson)
  assert.equal(again.configToml, first.configToml)
  assert.deepEqual(again.messages, [
    'hooks.json: no change, the doctrine entries are current', 'config.toml: the doctrine trust lines are current',
    'config.toml: sandbox_workspace_write.network_access = true was already set', 'config.toml: agents.max_concurrent_threads_per_session = 8 was already set',
  ])
})

test('codexInstallPlan with no hooks.json and no config.toml writes hooks.json holding the ten DOCTRINE groups, each event\'s groups in DOCTRINE\'s order, at a 2-space indent with a trailing newline, and a config.toml opening with the session_start:0:0 trust table on its first line and ending with max_concurrent_threads_per_session = 8', () => {
  const p = plan(null, null), want = {}
  for (const [ev, , , script, timeout, matcher] of rows(DOCTRINE)) (want[ev] ||= []).push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: cmd(script), timeout }] })
  assert.deepEqual(JSON.parse(p.hooksJson), { hooks: want })
  assert.equal(p.hooksJson, JSON.stringify(JSON.parse(p.hooksJson), null, 2) + '\n')
  assert.ok(p.configToml.startsWith(trustTable('session_start:0:0', ref('session_start', cmd('dctr-restore.mjs'), 5, { matcher: 'clear' }))))
  assert.ok(p.configToml.endsWith('max_concurrent_threads_per_session = 8\n'))
})

// An earlier install's Stop group at another timeout, its duplicate, and a user's Stop group after them, each trusted.
const userStop = { hooks: [{ type: 'command', command: 'echo user-stop', timeout: 7 }] }
const staleStop = { hooks: [{ type: 'command', command: cmd('dctr-cycle.mjs'), timeout: 42 }] }
const STALE_HOOKS = JSON.stringify({ hooks: { Stop: [staleStop, staleStop, userStop] } }, null, 2) + '\n'
const STALE_CONFIG = `${trustTable('stop:0:0', ref('stop', cmd('dctr-cycle.mjs'), 42))}\n${trustTable('stop:1:0', ref('stop', cmd('dctr-cycle.mjs'), 42))}\n` +
  trustTable('stop:2:0', ref('stop', 'echo user-stop', 7))

test("codexInstallPlan on an earlier install's Stop group at timeout 42, its duplicate and a user's Stop group: Stop becomes [the doctrine group at 60, the user's group], and config.toml opens with stop:0 at the new hash, one blank line, and stop:1 at the user's hash, and its [hooks.state.\"...\"] headers are exactly stop:0, stop:1 and the nine doctrine keys of the other events", () => {
  const p = plan(STALE_HOOKS, STALE_CONFIG)
  assert.deepEqual(JSON.parse(p.hooksJson).hooks.Stop, [{ hooks: [{ type: 'command', command: cmd('dctr-cycle.mjs'), timeout: 60 }] }, userStop])
  assert.ok(p.configToml.startsWith(`${trustTable('stop:0:0', ref('stop', cmd('dctr-cycle.mjs'), 60))}\n${trustTable('stop:1:0', ref('stop', 'echo user-stop', 7))}`), p.configToml)
  const heads = p.configToml.split('\n').filter((l) => l.trim().startsWith('[hooks.state.')).sort()
  const keys = ['stop:0:0', 'stop:1:0', 'session_start:0:0', 'session_start:1:0', 'subagent_start:0:0', 'subagent_stop:0:0', 'session_end:0:0',
    'post_tool_use:0:0', 'user_prompt_submit:0:0', 'user_prompt_submit:1:0', 'permission_request:0:0']
  assert.deepEqual(heads, keys.map((k) => `[hooks.state."${HJP}:${k}"]`).sort())
})

test("codexInstallPlan on a Stop group running dctr-cycle.mjs from /opt/elsewhere leaves it first and unchanged, and adds the doctrine Stop group after it", () => {
  const foreign = { hooks: [{ type: 'command', command: "node '/opt/elsewhere/dctr-cycle.mjs'", timeout: 60 }] }
  const p = plan(JSON.stringify({ hooks: { Stop: [foreign] } }, null, 2), '')
  assert.deepEqual(JSON.parse(p.hooksJson).hooks.Stop, [foreign, { hooks: [{ type: 'command', command: cmd('dctr-cycle.mjs'), timeout: 60 }] }])
})

test('codexInstallPlan on a Stop group of two handlers, the first running dctr-cycle.mjs from the hook dir, leaves it first and unchanged, and adds the doctrine Stop group after it', () => {
  const two = { hooks: [{ type: 'command', command: cmd('dctr-cycle.mjs'), timeout: 60 }, { type: 'command', command: 'echo also', timeout: 1 }] }
  const p = plan(JSON.stringify({ hooks: { Stop: [two] } }, null, 2), '')
  assert.deepEqual(JSON.parse(p.hooksJson).hooks.Stop, [two, { hooks: [{ type: 'command', command: cmd('dctr-cycle.mjs'), timeout: 60 }] }])
})

test('codexInstallPlan on TRICKY with no hooks.json keeps every TRICKY line in order at the top, network_access = false # off by default among them, writes one [sandbox_workspace_write], and says network_access = false was left and that herdr cannot be reached', () => {
  const p = plan(null, TRICKY)
  assert.ok(p.configToml.startsWith(TRICKY))
  assert.equal(p.configToml.split('\n').filter((l) => l.trim().startsWith('[sandbox_workspace_write]')).length, 1)
  assert.equal(p.messages.length, 4)
  assert.deepEqual(msg(p, 'network_access'), ['config.toml: sandbox_workspace_write.network_access = false left as it is; the doctrine sets true only where it is absent, and while it is not true a command Codex runs in its workspace-write sandbox cannot reach herdr'])
})

// config.toml shapes holding or lacking the seat limit, each with the one seat-limit message the plan must give and
// the number of limit lines its output holds.
const SEATS = {
  'an [agents] table at 8': ['[agents]\nmax_concurrent_threads_per_session = 8\n', 1, 'config.toml: agents.max_concurrent_threads_per_session = 8 was already set'],
  'an [agents] table at 3 with a comment and max_depth': ['[agents]\nmax_concurrent_threads_per_session = 3 # my own\nmax_depth = 2\n', 1,
    'config.toml: agents.max_concurrent_threads_per_session = 3 left as it is; the doctrine sets 8 only where it is absent'],
  'an inline agents table holding 3': ['agents = { max_concurrent_threads_per_session = 3, max_depth = 2 }\n', 1,
    'config.toml: agents.max_concurrent_threads_per_session = 3 left as it is; the doctrine sets 8 only where it is absent'],
  'an inline agents table without the limit': ['agents = { max_depth = 2 }\n', 0,
    'config.toml: agents is an inline table, so the install left it as it is and did not add agents.max_concurrent_threads_per_session = 8; to let Codex run up to 8 seats at once, add max_concurrent_threads_per_session = 8 inside its braces'],
  'agents as a dotted key': ['agents.max_depth = 2\n', 0,
    'config.toml: did not add agents.max_concurrent_threads_per_session = 8, and left the line as it is: config.toml defines agents with dotted keys; write it as a [agents] table and re-run'],
}

test('codexInstallPlan on an [agents] table at 8, one at 3 with a comment and max_depth, an inline agents table holding 3, one without the limit, and agents as a dotted key: each file\'s lines stay at the top unchanged, the output holds 1, 1, 1, 0 and 0 limit lines, and the plan gives the one seat-limit message named for each', () => {
  assert.equal(rows(SEATS).length, 5)
  for (const [name, [text, count, want]] of rows(SEATS)) {
    const p = plan(null, text)
    assert.ok(p.configToml.startsWith(text), name)
    assert.equal(p.configToml.split('\n').filter((l) => l.includes('max_concurrent_threads_per_session')).length, count, name)
    assert.equal(p.messages.length, 4, name)
    assert.equal(p.messages[3], want, name)
  }
})

test('codexInstallPlan on an [agents] table holding only max_depth = 2 writes max_concurrent_threads_per_session = 8 on the line under its header, adds no second [agents], and says it set the limit', () => {
  const p = plan(null, '[agents]\nmax_depth = 2\n')
  assert.ok(p.configToml.startsWith('[agents]\nmax_concurrent_threads_per_session = 8\nmax_depth = 2\n'))
  assert.equal(p.configToml.split('\n').filter((l) => l.trim().startsWith('[agents]')).length, 1)
  assert.equal(p.messages.length, 4)
  assert.equal(p.messages[3], SET_SEATS)
})

// config.toml shapes holding or lacking network_access, each with the one network message the plan must give and the
// number of network_access lines its output holds.
const NET = {
  'an inline table with network_access = true': ['sandbox_workspace_write = { network_access = true }\n', 1, 'config.toml: sandbox_workspace_write.network_access = true was already set'],
  'an inline table without it': ['sandbox_workspace_write = { writable_roots = ["/tmp"] }\n', 0,
    'config.toml: sandbox_workspace_write is an inline table, so the install left it as it is and did not set sandbox_workspace_write.network_access = true; add network_access = true inside its braces so a command Codex runs in its workspace-write sandbox can reach herdr'],
  'a dotted network_access = false with a comment': ['sandbox_workspace_write.network_access = false # keep this choice\n', 1,
    'config.toml: sandbox_workspace_write.network_access = false left as it is; the doctrine sets true only where it is absent, and while it is not true a command Codex runs in its workspace-write sandbox cannot reach herdr'],
  'sandbox_workspace_write defined by a dotted key': ['sandbox_workspace_write.writable_roots = ["/tmp"]\n', 0,
    'config.toml: did not set sandbox_workspace_write.network_access = true, and left the line as it is: config.toml defines sandbox_workspace_write with dotted keys; write it as a [sandbox_workspace_write] table and re-run'],
}

test('codexInstallPlan on sandbox_workspace_write as an inline table with network_access = true, as one without it, as a dotted network_access = false with a comment, and defined by a dotted key: each file\'s lines stay at the top unchanged, the output holds 1, 0, 1 and 0 network_access lines, and the plan gives the one network message named for each', () => {
  assert.equal(rows(NET).length, 4)
  for (const [name, [text, count, want]] of rows(NET)) {
    const p = plan(null, text)
    assert.ok(p.configToml.startsWith(text), name)
    assert.equal(p.configToml.split('\n').filter((l) => l.includes('network_access')).length, count, name)
    assert.equal(p.messages.length, 4, name)
    assert.equal(p.messages[2], want, name)
  }
})

// Inline tables holding the setting's key text only inside a nested table or a string, each with the message phrase
// saying how to add the setting.
const NESTED = [
  ['agents = { sub = { max_concurrent_threads_per_session = 3 }, max_depth = 2 }\n', 'agents.max_concurrent_threads_per_session', 'add max_concurrent_threads_per_session = 8 inside its braces'],
  ['agents = { note = "a, max_concurrent_threads_per_session = 2", max_depth = 2 }\n', 'agents.max_concurrent_threads_per_session', 'add max_concurrent_threads_per_session = 8 inside its braces'],
  ['sandbox_workspace_write = { sub = { network_access = true } }\n', 'network_access', 'add network_access = true inside its braces'],
  ["sandbox_workspace_write = { note = 'x,network_access = true' }\n", 'network_access', 'add network_access = true inside its braces'],
]

test('codexInstallPlan on an inline agents table holding the limit\'s key in a nested table and in a string, and an inline sandbox_workspace_write holding network_access in a nested table and in a string: each line stays at the top unchanged and one message says to add the setting inside its braces', () => {
  assert.equal(rows(NESTED).length, 4)
  for (const [text, key, phrase] of NESTED) {
    // The fixture: the key text is present, but inside a nested table or a string.
    assert.ok(text.includes(`${key.split('.').at(-1)} = `) && /=\s*\{[^{]*[{"']/.test(text), text)
    const p = plan(null, text), m = msg(p, key)
    assert.ok(p.configToml.startsWith(text), text)
    assert.equal(p.messages.length, 4, text)
    assert.equal(m.length, 1, text)
    assert.equal(p.messages.filter((l) => l.includes(phrase)).length, 1, text)
    assert.ok(m[0].includes(phrase), m[0])
  }
})

test('codexInstallPlan refuses hooks.json text "{ nope" as not JSON, [], null and "x" as not a JSON object, {"hooks": []} as hooks not an object, and {"hooks":{"Stop":{}}} as hooks.Stop not an array', () => {
  refuse('{ nope', '', /^Error: hooks\.json is not JSON: /)
  for (const t of ['[]', 'null', '"x"']) refuse(t, '', /^Error: hooks\.json is not a JSON object$/)
  refuse('{"hooks": []}', '', /^Error: hooks\.json: "hooks" is not an object$/)
  refuse('{"hooks":{"Stop":{}}}', '', /^Error: hooks\.json: hooks\.Stop is not an array$/)
})

// herdr's hooks.json value laid out on one line, and laid out as herdr lays it out with herdr's group on one line.
const COMPACT = JSON.stringify({ hooks: { SessionStart: [JSON.parse(HERDR_GROUP_TEXT)] } })
const MIXED = `{\n  "hooks": {\n    "SessionStart": [\n      ${JSON.stringify(JSON.parse(HERDR_GROUP_TEXT))}\n    ]\n  }\n}\n`

test("codexInstallPlan refuses herdr's hooks.json laid out on one line, and with herdr's group on one line, naming the layout", () => {
  // The fixtures: each holds herdr's value, and neither is what JSON.stringify at that file's indent writes.
  for (const t of [COMPACT, MIXED]) assert.deepEqual(JSON.parse(t), JSON.parse(HERDR_HOOKS))
  assert.ok(!COMPACT.includes('\n') && COMPACT !== JSON.stringify(JSON.parse(COMPACT), null, 2))
  assert.notEqual(MIXED, JSON.stringify(JSON.parse(MIXED), null, 2) + '\n')
  refuse(COMPACT, '', /hooks\.json is not laid out as JSON\.stringify\(value, null, 2\)/)
  refuse(MIXED, '', /hooks\.json is not laid out as JSON\.stringify\(value, null, "  "\)/)
})

test('codexInstallPlan refuses a trust entry written as a dotted key under [hooks.state] naming line 5, one as hooks state."x".trusted_hash naming line 2, and hooks.state as an inline table naming line 2', () => {
  const dotted = `${trustTable('stop:0:0', 'sha256:00')}\n[hooks.state]\n"${HJP}:stop:1:0".trusted_hash = "sha256:01"\n`
  // The fixture: line 5 is the dotted key.
  assert.ok(dotted.split('\n')[4].startsWith('"'))
  refuse(null, dotted, /config\.toml line 5 writes a hook trust entry as a dotted key or an inline table/)
  refuse(null, '[hooks]\nstate."x".trusted_hash = "sha256:00"\n', /config\.toml line 2 writes a hook trust entry/)
  refuse(null, '[hooks]\nstate = { "x" = { trusted_hash = "sha256:00" } }\n', /config\.toml line 2 writes a hook trust entry/)
})

test('codexInstallPlan refuses a Stop trusted_hash written as a multi-line string, saying it spans several lines and naming the hash to set by hand', () => {
  const text = `${trustTable('stop:0:0', '').replace('""', '"""\nsha256:0\n"""')}`
  // The fixture: the value is a multi-line string over three lines.
  assert.equal(text, `[hooks.state."${HJP}:stop:0:0"]\ntrusted_hash = """\nsha256:0\n"""\n`)
  refuse(null, text, new RegExp(`spans several lines; set it to "${ref('stop', cmd('dctr-cycle.mjs'), 60)}" by hand and re-run`))
})
