# Running a round as a workflow

`harness/round.workflow.mjs` runs one fused-gate round of the gauntlet through the
Workflow tool: the builder/critic pairs, the floor and every documented gate, the blind
comparison, the integrated critic, the red team, and the counters, in that order. It is
optional, and it runs fused mode only; pure gauntlet runs in prose. On Codex, which has no Workflow
tool, `harness/round.codex.mjs` runs the same script unchanged (On Codex, below). Where the host has
neither, or the round needs a judgment call the script does not model, the prose flow in `SKILL.md` is
the round, unchanged. Its red team is answered by the other model family's seat, which decides which of
the two a round runs through on Claude Code (The red-team call, below).

## What the script does and does not hold

The script holds **structure and arithmetic only**: which prompt goes to which agent, in
what order, which run in parallel, what the roll calls must contain, and how the
counters move. It holds **no brief text**. It cannot: a workflow script has no
filesystem, so it cannot read `SKILL.md`, and a copy of the critic brief inside it would
be a fork the restatement law forbids. You assemble every prompt exactly as the briefs
require — the critic brief's eight items and the not-gradeable table's lines, the red
team brief's six, the builder's `## The brief`, the ledger pasted in, the settled list —
and pass them in `args`; the rule in `SKILL.md`'s workflow paragraph about what you leave
out applies to the script exactly as to you. How your host then
dispatches those agents and waits on them is in the hub's host reference. The only prose the script adds is handover
glue — a line saying what it attached and which lines to answer, and the retry framing the
deviation paragraph below discloses — never a brief item.

## Invocation

```
Workflow({ scriptPath: '<plugin>/skills/doctrine-gauntlet/harness/round.workflow.mjs', args })
```

The tool returns a **run id** with the round's result. Keep it in the ledger's run-state block
beside the counters: it is the whole of what crash-resumability costs you, and a run id that
lived only in the context a crash took is a journal you cannot reach. Resuming is the same
call with that id added, and the same `args` — every agent whose prompt is unchanged replays
from the journal instead of running again:

```
Workflow({ scriptPath: '<plugin>/skills/doctrine-gauntlet/harness/round.workflow.mjs', resumeFromRunId: '<run id>', args })
```

The agents replay as just described, but the body they replay into is the **current** one, not the
body the run was journaled under, so the round's arithmetic re-runs and the verdict can differ from
the one the journal carries. That is observed
behaviour of the host rather than something it documents, so re-check it if a resume ever returns
the journalled verdict unchanged. What it means here: a run journaled with no `sections` key resumes
into that key's block, so re-run it, or resume it with `sections: []` supplied, which is what it meant.

## The red-team call

The red team is the one call in the round that no seat of your own model family answers: hub step 4
gives it to the red-team seat from the other model family that your host reference names. The script
marks it with `label: 'red-team'`, and that label is the routing signal. The Workflow tool dispatches
every call itself and does not route on a label, so a red team run inside it is a seat of your own
family: run a round through the Workflow tool only where the other-family seat is absent, and record
its red team as the same-model one the hub's Fallbacks row makes it. Everywhere else, on Claude Code as
on Codex, run the round through `round.codex.mjs` (On Codex, below, with the Agent tool in place of
`spawn_agent` on Claude Code), which hands you every call and keeps the label in each pending key. The
pending call whose key starts `red-team#` goes to the other-family seat as your host reference gives
it, dispatched read-only in the dispatch's own words with the message file's content verbatim as its
brief, and its reply goes verbatim into the answer file like any other. Never answer it from a
`spawn_agent` seat, which cannot change provider, or from any other seat of your own family.

## On Codex

`harness/round.codex.mjs` runs `round.workflow.mjs` unchanged and hands every agent call to you,
since only you can dispatch a seat. How your host dispatches and waits on these seats is in
the hub's host reference, the `red-team#` seat excepted, as step 3 below says. The `args` are the table below, assembled exactly as for the
Workflow tool.

1. Write `args` to a JSON file, and pick a journal directory that outlives the session (never the
   scratchpad). Both paths go in the ledger's run-state block, where the run id would go.
2. Run `node <plugin-root>/skills/doctrine-gauntlet/harness/round.codex.mjs <args.json> <journal-dir>`,
   `<plugin-root>` being the plugin directory that holds `skills/`.
3. Exit 3: each `pending ...` line names a message file and the answer file it needs. Dispatch one blind
   `spawn_agent` seat per message file, except the `red-team#` one, which goes to the other model
   family's seat (The red-team call, above), as many at once as your session runs and the rest as seats
   finish, with the file's content verbatim as its message, and wait on them. Read each message file
   whole, in chunks where your host cuts a long read (the hub's host reference, Reading). Write each seat's final reply, verbatim, to its answer file, and `null` for a seat
   that died or returned nothing. Then run step 2 again.
4. Exit 2 names what it refused. A reply its schema does not allow: re-ask that seat once with the
   same message, still in `pending/`, and write its new reply, answering `null` only if that is
   refused too. A journal begun for other args, or an answer
   given to another prompt, or a pending call whose prompt changed: the journal no longer matches the
   round, so start a new journal directory. Any other exit 2 is a miscall (two sections of one name,
   say) or a journal the runner
   cannot use, named on stderr, and exit 1 is the script throwing.
5. Exit 0: `<journal-dir>/result.json` is the round's return, the same one the Workflow tool gives.

Answered calls replay on every run, which is the resume: after a crash, run step 2 again with the same
files. A journal belongs to one `args` file, so a run with changed `args`, a ruling or a counter among
them, is refused. Start a new journal directory for each round.

`args`:

| key | what it is |
|---|---|
| `sections` | `[{ name, builderPrompt, criticPrompt, priorNotes? }]` — **required**, and `[]` is the gate-only round: no builder/critic pairs run and the clean-pass reset does not fire. Omitting the key is a miscall, not a way to ask for that round, and it blocks. One per section; each critic prompt carries the section-review row's Present line, since it is a step-6 section review. `priorNotes` (an array of earlier rounds' rejection-note lists, oldest first) is how a resumed section's critics keep seeing what was already rejected: `sectionRejections` carries the count across rounds, this carries the content |
| `floorPrompt` | a prompt carrying the floor invocation itself — the command line, the flags this run's shape needs (theme, fragment, crop), and the exit-code meanings, read out of `floor.md` by you — plus every documented gate, returning `{ exitCode, report, unmeasured[], failedGates[] }`. The filename alone hands over nothing: no path beside this skill resolves from inside a seat, and an agent told to "run the floor (`floor.md`)" holds neither the command nor what its exit codes mean; `''` is not a skip — the round blocks on a floor nobody ran unless `waived` or `inherited` names `floor`; the prompt also says that each `unmeasured` entry is the item's own text and that a nonzero `exitCode` names its cause in `failedGates` or `unmeasured`, since an empty `unmeasured` entry, and a nonzero exit with no failed gate and no unmeasured item named, are malformed returns that block |
| `blindPrompt` | the blind comparison pass per The comparison, returning `{ winner: 'A'|'B'|'tie', why }`; `''` declares a no-reference run and is recorded, not checked — on a run that has a reference, an empty `blindPrompt` is exactly the omission step 7 warns about, and only you can see it |
| `candidateIs` | `'A'` or `'B'` — which neutral filename is the build; you randomized the pair, so only you know |
| `inherited` | names of failures the run names inherited (SKILL.md, the Inherited failure row); a failed gate, unmeasured item, critic axis or red team item matching one is recorded, not blocking. The critic's and red team's prompts name them `inherited 1`, `inherited 2` and on, in this list's order, and a recorded finding's `cause` is that number |
| `stale` | names of clauses the run's staleness marker ruled stale (the not-gradeable table's Stale clause row); the critic's and red team's prompts name them `stale 1`, `stale 2` and on, in this list's order, and a recorded finding whose `cause` is that number is a stale-clause record, not blocking — the escalation is the orchestrator's, already filed at binding |
| `waived` | names the user has waived — `floor`, an `[UNMEASURED]` item's text, a critic axis, `blind pass`, `red team item 3` — recorded, not blocking; the user rules, the script only remembers. A name matches by containment, so an item's text covers both its `[UNMEASURED]` line and the critic axis made from it — and a short name can cover more than you meant, so a ruling that excused several distinct reasons comes back flagged in `recorded`, as does one that matched nothing; neither flag is itself a failure. A ruling given for an abstention also covers a fresh finding on the same axis in a later round — the flags and the `recorded` lines are where that surfaces, so re-check any recorded line you did not expect. On the same name `inherited` wins over `waived`. Step 7's unrun consumer items are an environment gap, recorded and never blocking — keep them out of the return's `unmeasured`, have the floor agent name them in `report` as prose without the `[UNMEASURED]` tag (a tagged line there re-enters the cross-check), and record them yourself per step 7 |
| `criticPrompt` | the integrated critic, assembled from the critic brief; its return carries a `recorded` list for the failures the run named inherited and the marked-stale clause violations item 8 routes there, attributed per finding by its `cause` against `inherited` and `stale` exactly as the red team's. The script also reads item 8's vocabulary off the roll call the way item 5's is read off the red team's: a `CLEAR` with a blocking or recorded finding under the same axis, a `BLOCKING` with no finding under it anywhere, a `CANNOT JUDGE` with a finding under it, and a recorded finding naming an axis the dispatcher never named, each block. See **Two kinds of block** below for why none of them can be waived |
| `criticAxes` | item 3's named axes and item 2's six, plus `inherited 1`, `inherited 2` and on, one per entry of `inherited` in that list's order, which is the order the critic's prompt names them in, since `SKILL.md`'s item 8 makes each named failure an axis of its own under that label and never under the failure's own words, which a ruling would match; the script adds every `[JUDGE]` and `[UNMEASURED]` line of the floor report it just ran, hands the critic that report under item 1, and blocks on any axis missing from the return — and on a line for an axis nobody named, or named twice, which is the script's own rule: a line it cannot count is a line it will not guess about; an empty `criticAxes` blocks too, since a roll call against no axes counts nothing |
| `redTeamPrompt` | the red team, assembled from the red team brief |
| `redTeamItems` | the brief's four attack items, `[1, 2, 3, 4]` by default; the script appends this round's floor report and the critic's whole returned report, roll call included, to the red team's prompt (item 1 attacks what the critic passed) — everything else the red team brief's assembly list names, renders, diff and ledger among it, you put in `redTeamPrompt` yourself; an empty `redTeamItems` blocks, for the same reason an empty `criticAxes` does |
| `roundAlarm` | the round alarm's N, the user's figure in the anchor (doctrine step 5), default `4`; a value that is not a positive integer is a miscall, recorded as blocking, and `4` is used |
| `tieIsPass` | `true` only where fidelity is the run's bar (The brief); a named-material grant keeps it `false` |
| `counters` | `{ cleanPasses, unresolvedRounds, sectionRejections, sectionResets }` from the ledger's run-state block; the script returns them updated. `sectionResets` is yours to write: when the user rules on a deadlocked section and you clear its rejections, add one there, and a second deadlock on the same section returns marked terminal |

Every argument above that takes a list is a list or is absent, as is `priorNotes` on each entry of
`sections`. A truthy non-array files a blocking finding and the round runs on the default instead, so
it returns its findings rather than throwing them away. A falsy value is treated as absent, which is
what it always was. `sections` is the exception in the other direction: it is required, so a falsy or
absent `sections` files a blocking finding, though the round still runs on an empty list.

## What each agent must return

The script enforces a JSON schema on every agent it dispatches **except the section builder**,
whose return is free text and is interpolated straight into its critic's prompt. For the other
five, a prompt that does not ask for the shape gets a retry loop instead of a return. How your
host dispatches each agent and receives its return is in the hub's host reference. Ask for
exactly these.

| agent | shape | notes |
|---|---|---|
| section critic | `{ accept: bool, notes: string[], rollCall: [{axis, word, line?}], blocking: [{axis, finding}], recorded: [{axis, finding, cause}] }` | the roll call is the integrated critic's, field for field: one line per axis that critic was dispatched on, in item 8's vocabulary, since `SKILL.md`'s item 8 asks it of every briefed critic and a section critic is one; `blocking` and `recorded` are the integrated critic's lists. An accepting verdict may still carry notes; they go to the docket. A rejecting verdict's reasons are its notes, each blocking finding under its axis and each `CANNOT JUDGE` roll-call line with its text, never a finding in `recorded` or a `BLOCKING` roll-call line: the script hands them to the next builder and the retry critic and carries them into a deadlock entry |
| floor | as the `floorPrompt` row above gives it | `report` is the instrument's own words and the script reads its `[JUDGE]`/`[UNMEASURED]` lines |
| blind pass | as the `blindPrompt` row above gives it | |
| integrated critic | `{ rollCall: [{axis, word, line?}], blocking: [{axis, finding}], polish: string[], recorded: [{axis, finding, cause}] }` | |
| red team | `{ rollCall: [{item, word, line}], blocking: [{item, finding}], polish: [{item, finding}], recorded: [{item, finding, cause}], attackList: string[] }` | |

Three differences between the two reviewers are deliberate and easy to get wrong.

**`line` is optional on the critic's roll call and required on the red team's — in the schema
only.** The schema lets a critic return a bare word, and item 8 lets it only for a `CLEAR`: a
`CANNOT JUDGE` with no line is malformed and unwaivable, because it has to name what was missing,
and a `BLOCKING` without one is a finding nobody can read. The red team's is required outright,
because item 5's `HELD` has to name the object, the defect and the evidence, and its `NOT RUN` has
to name what was missing. Read the optionality as a schema fact, never as permission.

**`polish` is untagged strings for the critic and item-tagged objects for the red team.** That is
why a `CLEAR` carrying a polish note cannot be checked and is ruled honest, while a red team
`BROKE` *is* discharged by a polish or recorded entry as well as a blocking one — a polish note on
the red team side can be attributed to its item and on the critic side cannot.

**`recorded` is required on both**, even when empty. It carries the failures the run named
inherited — not critic item 7, which is the bar — and violations of clauses the run marked stale.
Each reviewer's own list is defined in its own brief: the critic's in item 8, the red team's in
item 5. Each finding in it carries `cause`, `inherited N` or `stale N`, N its 1-based position in
`inherited` or `stale`; one whose cause is missing, of another form, or names a position the list
does not have, or that names an axis or item nobody dispatched, blocks unwaivably. The schema
declares `cause` without requiring it, so a missing one reaches the script and blocks there rather
than in a retry loop. A cause marks the ruling it names used, so the unused-ruling flag stays
quiet, and never counts toward the broad-ruling flag, which counts only reasons a ruling excused by
containment.

A red team return that is empty in all four lists — no blocking, no polish, no recorded, no
attack list — blocks. An adversary that reports nothing has reported nothing, and the round would
otherwise count clean on the strength of it.

Return: `{ clean, exit, valve, counters, blocking[], recorded[], sections, floor, blind, critic,
redTeam, deadlocked }`. Each section's entry carries `verdict`, its critic's last verdict whole, roll
call included, which is the section roll call to record and read; and `notes`, which for an
accepted section are docket material, not blocking, and for a deadlocked one its last rejection's reasons. `blocking` is every reason the round was not clean, one string
each, readable without interpretation; `recorded` is every reason that would have blocked
and was ruled inherited, stale or waived, plus the script's own informational lines — the
blind-pass skip and the ruling flags, each labelled not a failure — so nothing silent ever
passes. `exit` is the fused gate's two consecutive clean
passes. `valve` is the round alarm's stop, at every multiple of `roundAlarm`: put it to the user as doctrine step 5's diagnosis, never as a bare count. `deadlocked` is a section whose
critic rejected it three times: the round returns before any gate runs, because the
counters never see section loops and the user rules. A dead builder or critic returns the
same way — that section never passed, and the gate begins only after every section does —
and either early return still carries any pre-phase `blocking` lines (an empty axis or
item set) and every section's no-return line: dispatch and agent defects, not results of
the aborted round. A section accept its own roll call refuses returns the same way, and its
`blocking` lines are that critic's return read exactly as the integrated critic's is: a finding
on the work goes into that section's `builderPrompt` on the next dispatch, and into its
`priorNotes`, which reach only the retry critic, or to the user; only a defect in the critic's
report sends the critic back. The Workflow tool cannot keep one
critic alive across retries, so each retry's critic is a fresh agent handed every earlier
rejection of that section — `priorNotes` plus this round's, oldest first — and told it is the same critic — the count still
means something, and the deviation from step 6's persisting critic is this one. The
builder is handed only the latest rejection, which is what it must address. A `HELD` line's adequacy — object, defect, evidence — is your read of
the line under Modes; the script can only see that a line is empty. The red team's own
recorded list (item 5: a `BROKE`, or a partial-evidence `NOT RUN`, on a failure its prompt named inherited or marked stale) is copied into
`recorded` line by line, each attributed by its `cause` exactly as the critic's, since the prompt
numbers its inherited and stale lines from those lists — a finding whose cause names none of them
blocks. The check reads the cause, not the meaning: a finding with a valid cause and a new defect
in its text passes the count, so each recorded line
is yours to read as one inherited failure or stale-clause violation — split anything mixed, re-file the new half as
blocking, and reset the round yourself, exactly as with a HELD's adequacy.

## Two kinds of block

Every reason the script files is one of two kinds, and the split decides whether a user ruling
can reach it.

- **A defect in the work**, or evidence that never reached a reviewer: the floor not run, an
  `[UNMEASURED]` item, a failed gate, a critic's `BLOCKING` or `CANNOT JUDGE` on an axis, a red
  team `NOT RUN`, a finding either reviewer files, a lost blind pass. These go through `block()`
  and `inherited`/`waived` excuse them, except a critic's `BLOCKING` whose only findings are
  recorded under an inherited failure or a marked-stale clause, which the script excuses by
  reading those findings' causes, since that ruling names the failure or the clause and never the axis. That is what those lists are for, and each such call
  carries the **name** a ruling must match.
- **A defect in the report**: a roll call missing a line, carrying one twice, naming something
  nobody dispatched, or using a word outside its vocabulary; a reviewer's word contradicting the
  findings filed under it; a finding with no text under a word that carries its finding below; a
  finding filed against no axis or item; a recorded finding whose cause names no inherited failure or marked-stale clause; the
  floor's report contradicting its own return, or exiting non-zero with nothing named; a dispatch
  with no axes or no items; a section deadlock; a dead agent returning nothing. These go through
  `malformed()` and **no ruling reaches them**. The list is the shape of the rule, not a
  register: `malformed()` is one function and every call to it is greppable, which is the point
  of it being a separate name.

**What the split cannot reach.** The checks read *structure* — which word, which list, whether a
text is empty. They do not read the **content** of a free-text line, so a `CLEAR` whose own line
says "I did not run this axis" passes: nothing but a reader can catch a reviewer whose prose
contradicts its own verdict. Do not read the rule above as a promise that every self-contradiction
is caught.

The rule behind the split: **the user rules on the page, never on whether a report is
well-formed.** It is not fastidiousness. Rulings match by *containment against the reason text*,
so a check whose reason quotes a reviewer's own finding is excused by an `inherited` word
appearing inside the very finding it caught — observed, not theorised. And "it already blocks"
is never a reason to skip a shape check, because "already blocks" means "blocks unless somebody
rules on it": a critic that answered `CANNOT JUDGE` on an inherited axis *and* filed a defect on
it came back clean, at `cleanPasses: 2` with `exit: true`, until the shape check existed.

**The red team's `NOT RUN` looks like the identical hole and is not, and the difference is the
one thing to carry away from this section.** Item 5 says that where only part of an item's
evidence arrived the word stays `NOT RUN`, the reviewer runs what it can, and the finding names
the partial evidence it was run against. Item 8 gives the critic no such exception. So the same
shape is a contradiction on one side and prescribed on the other, and a check added to the red
team "for symmetry" rejects honest work — which is what happened, for one round, until a reviewer
read item 5. The abstentions themselves stay waivable on both sides: an artifact that never
arrived is a fact about the run a user may rule on.

## What stays yours between rounds

Write the returned counters and every roll call to the ledger's run-state block, per step
7, and with them each wave this round dispatched — seat, what it was handed, its return or
that it is still out — and the per-finding lines doctrine step 5 requires: the script returns
`blocking[]` but never the artifact a finding landed in, what the class question found, what
cleared it, or whether a check was built for its class, because all four are round history
and the script carries none. Without them the valve stop above has nothing to diagnose from. The hub's host reference says how your host waits on a seat still out. Run the blast-radius check on any shared token or stylesheet the round touched — the
script does not render sibling pages. The script resets `cleanPasses` on a round that was not clean and on a round that
rebuilt any section; reset it yourself for an accepted diff between rounds —
simplification included — and for a broken instrument voiding a round it passed, both of
which the Modes table names and the script cannot see. Decide the next round, or resume this one after a crash with
`resumeFromRunId` — completed agents replay from the journal, which is the point.

Sections run through `pipeline`, so pairs run concurrently up to the tool's cap. Their
builders mutate files in parallel, so doctrine step 2's isolation precondition applies to
them exactly as in the prose flow — the script creates no worktree, directory or port for
anyone, and a section prompt that does not carry its isolation carries none.

## Syntax gate

`node --check` rejects the script: the Workflow tool wraps the body in an async function,
so its top-level `return` is legal there and nowhere else. The gate is the same wrap, run
from `harness/`:

```
node -e 'const s=require("fs").readFileSync("round.workflow.mjs","utf8").replace(/^export const meta/m,"const meta");new Function("args","agent","parallel","pipeline","phase","log","budget","workflow","return (async()=>{"+s+"})()")'
```

## Tamper test

Three clauses, per the repo's law. The fixtures are `harness/round.tamper.json` — one
args set each with the result it must produce, run through the Workflow tool:

1. **Break it**: a critic return omitting one axis of `criticAxes` and a red team return
   omitting item 2 must both appear in `blocking`, and the round must not be clean. Most roll-call shape
   checks have a broken fixture of their own and each must block on its own line — which check a
   fixture is for is in its **key** and its stub prompt, not in a list here. A `_note` says why
   the fixture is built the way it is, and several say nothing about which check they cover.
   `critic-recorded-no-axis` carries a second job: its finding text quotes the dispatch's
   inherited failure, so routing that check back through the ruling machinery makes the
   fixture fail. That is the regression it exists to catch.
2. **Known-good**: a return with every axis `CLEAR`, every item `HELD` with object,
   defect and evidence, and a non-empty attack list must be clean. The `clean` fixture
   rebuilds a section, so its incoming count resets and it ends at `cleanPasses: 1` with no
   exit; `clean-exits` runs no sections from `cleanPasses: 1`, and it must set `exit`.
   The `recorded` fixtures prove the recorded check in three directions — the stale twins prove the widened check's accepting side for each reviewer: `recorded-broken`'s
   red team files a recorded finding naming nothing of `inherited` and carrying no cause, and must block;
   `recorded-clean`'s names the dispatch's one inherited failure as `inherited 1` and must stay clean.
   The known-good fixtures are the ones whose `expect` carries `clean: true`, and they are not
   listed here — `_readme` gives the rule and the file gives the answer. It takes more than one:
   a known-good exercises only the guards its own roll-call word reaches, so a fixture returning
   `BLOCKING` leaves every `CLEAR` and `CANNOT JUDGE` guard unentered, and a guard that never ran
   is silent for the wrong reason. Each shape check needs a known-good whose word actually reaches
   it. **`clean`'s incoming `cleanPasses` is 1, not 0, and that is the point** — at 0 the reset a
   rebuilt section performs is a no-op, and the fixture credited with proving the reset could not
   observe it.

3. **The fixture really carries the defect**: read the stub prompts in the fixture file,
   not the script's output — and read them for **every** broken fixture, not just the first.
   The broken fixtures are the ones whose `expect` does not carry `clean: true`. Read each
   one's stub prompt against its `_note` and confirm the defect is really in the fixture rather
   than only in the script's output. **No list of them lives in this file or in `_readme`**: both
   used to carry one, both went stale as fixtures were added, and the second copy is what falls
   behind first. A `_note` is prose and is never compared, so nothing checks it for you.

### What the suite covers, and what it does not

Beyond the checks named above the fixtures pin the ruling machinery, the round-alarm valve, the
roll-call integrity rules, a floor `[UNMEASURED]` item, the blind pass losing, and the section
deadlock. **No enumeration of them lives here on purpose**: every earlier version of this
paragraph named a subset and went stale as fixtures were added, which reviews filed repeatedly as a defect. Read `_readme` and the `_note` on each fixture.

Three things a green run does not tell you. A `blocking_contains` substring can be satisfied by a
*different* line than the one you meant — `floor-unmeasured-blocks` anchors its substring to
`floor: ` because the critic answers the same report line as an axis, and the unanchored form
passed with the floor's check deleted. **The deadlock threshold is not pinned**: mutate
`rejections >= 3` to any larger number and every fixture still passes, because the section
deadlocks eventually either way and no fixture bounds the loop; pinning it needs a fixture that
rejects until the mutated bound is reached, which would dispatch dozens of agents, and it was
judged not worth that. How a host dispatches agents is in the hub's host reference. **Per-check unwaivability is only partly pinned**: several broken
fixtures name their own axis or item in `waived` so that routing *those* checks back through
`block()` fails their own fixture, but most `malformed()` sites carry no such guard.

On Codex the runner has its own three-clause test, `harness/round.codex.selftest.mjs`, which runs every
fixture here through `round.codex.mjs` with a stand-in seat per call and runs in CI. It checks the runner
and the script's counting, never the Workflow tool.

Rerun all three clauses after any change that makes the script quieter as well as louder. An agent
that dies mid-round returns `null`, and the script counts that as "no return", which
blocks — a dead reviewer never reads as clean.
