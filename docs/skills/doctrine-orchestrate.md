# doctrine-orchestrate

Use it to run several doctrine phases of one epic at once and land them one at a time. One session, the orchestrator, writes no code. It starts one lane session per phase, each in its own worktree and herdr pane, relays every message between them and you, and has a merge session land each lane behind a gate on the merged revision.

![The doctrine-orchestrate shape: four refusal checks, then run start in order, then the orchestrator relaying through the sender to the lane sessions, each lane in its own worktree and phase, landed one at a time by the merge session behind a gate on the merged revision, with wake-all after an account-wide usage limit.](doctrine-orchestrate.png)

The figure shows the shape this page walks through: the checks that refuse a run, the order a run starts in, the sessions and scripts that carry it, and the gate each lane lands behind.

Commands on this page that start `dctr` are the `doctrine-runtime` plugin's `dctr` command, which the run's sessions invoke. The section "The dctr command" in the host reference beside the `doctrine` skill, `references/claude-code.md`, says how a host finds it. Beyond restarting by hand a pane with no agent, which the skill leaves to you, you run only one shell command yourself: `wake-all` under Usage limits.

## When to use it, and when not

The trigger is a request to run several doctrine phases at once as an orchestrated run. Use it when an epic has phases that can run at the same time in files the others do not touch, and you want them built in parallel and merged behind a gate, with your own part limited to starting the orchestrator, answering its questions, fixing any ignore rule it names, approving any permission prompt a session raises, and the few steps under Usage limits.

Before anything else the skill runs four checks, in this order, and stops at the first that fails, saying which:

1. **Claude Code only.** On Codex it refuses: Codex is not supported for an orchestrated run yet.
2. **herdr.** Outside a herdr TUI pane, a Herdr.app (herdr-core) terminal included even when it carries `HERDR_*` variables, or in a contained session (`DCTR_VIEW_REQUEST_DIR` set), it refuses, since every session, the sender and the watcher need herdr panes.
3. **A project file.** It refuses in a repo with no `docs/PROJECT.md`, judged by the file itself. Start tracking first with [doctrine-project](doctrine-project.md), since a run's lanes are the epic's member phases.
4. **The orchestrator role.** In a session whose `DCTR_ROLE` is set and is not `orchestrator` it refuses. In a session with no `DCTR_ROLE` it takes no step of the run itself: it writes your request to a new file and runs `dctr orchestrate start '<model id>' '<that file>'`, which opens the orchestrator's own herdr tab and types its launch line there. That launch line sets the role, the run directory, your config dir, PATH and TMPDIR, starts `claude --model` on the model id the current session runs on, with `--permission-mode bypassPermissions` when that is the mode last recorded for the pane `start` ran in, and hands the new session your request as its first prompt. On `dctr-orchestrate: started the orchestrator in <pane>` you are told which pane holds the orchestrator. Any other output is put to you as it stands: a `start refused` line made no tab and no file, and a `start failed` line names what it left in place.

For one phase, use that phase's own wrapper, such as [doctrine-code](doctrine-code.md).

## What it asks you first

One question, in one message: the full model id, the tier and the cycle cap for each role (the orchestrator, the merge session and every lane), and the orchestrator's own time budget, which goes into its anchor.

- **The model id** is a full API id such as `claude-opus-5-5`, with `[1m]` appended for the one-million-token context window. The capacity check below never reads it.
- **The tier** is the context use at which the session is warned and hands off to a fresh one: a token count, a percentage such as `60%`, or `default`, which is 60%.
- **The cycle cap** is how many times the session may clear and resume itself before auto-cycle pauses.

After that, questions come to you one at a time. Every question a lane has reaches you through the orchestrator, never from the lane, and waits in the run's `waiting-questions.md` until you answer. At an alarm, the orchestrator's or a lane's, you get the hub's diagnosis with a recommended option, for a one-word answer. The orchestrator never rules on an alarm itself.

## How the work runs

### The sessions and the run directory

A run has three kinds of session, each a Claude Code session in its own herdr pane:

- **The orchestrator**, in your checkout, on a branch of its own and never the integration branch.
- **One lane per phase.** Each lane is its own doctrine phase under its own wrapper, with its own `- phase` line under the epic's `## Members`, its own Coverage line, record, worktree, review and red team. A lane is not a seat, the hub's word for an agent the orchestrator dispatches and waits on, so the orchestrator never waits on one.
- **The merge session**, in its own worktree, which merges one lane at a time.

Each session reads its role and its run from the environment its launch line set, so a `/clear` or a restart keeps them. A session with no `DCTR_ROLE`, such as one you open by hand in the same checkout, is not in the run.

The run directory is the absolute path of `orchestrate/` under the project file's `Records:` path, written `<run>` below. It holds the inbox, a held and a pending folder per role, each role's launch script and model file, `waiting-questions.md`, and the logs `limits.log`, `events.log`, `guard.log` and `lane.log`.

The orchestrator runs `dctr project board`, which writes `board.md` into the Records path, one row per `- phase` member of the current epic, the lanes among them. Read that file to see the run at a glance.

### Run start

The orchestrator does these, in this order. You run none of them:

1. Check the orchestrator's branch is its own.
2. In every repo of the run, run `git check-ignore SESSION_MEMORY.md docs/handoffs/ '<Records>/'`. The orchestrator never edits `.gitignore`, so where a path is not ignored it stops and tells you which path in which repo to add.
3. Ask you its one question.
4. Check its own capacity, and no other role's, with `dctr orchestrate capacity <tier> '<transcript path>'`, at its own tier and on its own transcript. The command prints `accept` or `refuse` with its reasons. It takes no model id: the context window is the one the statusline recorded for that session, and with no fresh reading it refuses, says the window is unknown and names the fix. On `refuse` the line comes to you as the orchestrator's next question, and the run takes no further step until the command prints `accept` on its transcript. Every other role runs the command on its own transcript in its first turn, as its brief says below. The orchestrator works out no window, load or margin itself.
5. Write each role's model id to its model file, which its launch line reads.
6. Write each lane's and the merge session's tier and cycle cap into that session's first handoff. Each session writes its own `auto-cycle: on` line from it.
7. Start the lane watcher: `dctr lanewatch start`.
8. Create the merge session before any lane: `dctr lane create merge '<repo>' <integration branch> '<handoff>'`. If that refuses, the run stops and no lane is created. A `create` that refuses, printing `dctr-lane: refused`, made nothing. One that fails, printing `dctr-lane: create failed`, before it types the resume line undoes what it made (the tab, the worktree, a lane's branch and the launch file) and names what it undid and anything it could not undo, so with everything undone the same `create` can run again. One that fails at or after that point leaves what it made, since the session may already be working, and names it. The orchestrator runs a failed `create` once more and no further. Where that second run does not succeed, or where a first run refuses or exits non-zero printing neither line, it creates nothing more for that role and puts the lines to you, and where the role is the merge session the run stops.
9. Prove the write guard is on: one Write outside the allowed paths, to `guard-probe.txt` in the checkout, must add its line to `guard.log`. An error from the Write alone does not count, since a broken guard can return an error without refusing anything, and then logs no line. The allowed paths are listed under The orchestrator's boundary.
10. Create each lane with `dctr lane create <role> '<repo>' <base> '<handoff>'`. That makes a worktree at `<repo>/.claude/worktrees/<role>` on a branch of the same name, copies the first handoff and writes the record there, opens the role's own herdr tab, and types its launch line, `/clear` and the resume line. A lane's `create` that fails is run once more, as for the merge session.
11. Run `board`.
12. Run [doctrine-handoff](../../plugins/doctrine/skills/doctrine-handoff/SKILL.md) for its own phase, so its own auto-cycle has a kickoff chain from the start.

### What a lane and the merge session are told

Each lane's first handoff, and the merge session's, opens with a brief that tells the session to:

- Run the capacity command on its own transcript in its first turn, at the tier the handoff gives it, once its resume has made its own reads and before any other work. On `accept` it goes on with its brief. On any other output it sends that output to the orchestrator as a `question` report and does nothing else until a held message tells it what to do.
- Read its held folder at each resume, before each commit and after each report it sends, and act on what is there.
- Keep its phase Open until a held message says the run has ended, then write the state its exit gives.
- Send every question for the owner to the orchestrator as a `question` report, never to the owner directly.
- Ask the orchestrator for each write to the project file or an epic record as a `request` report, and take no step that needs it until the answer arrives.
- Send other reports as `report` reports, and make no worktree transition.

### Messages, the watcher and the wake

The sender, `dctr send`, is the only way a message reaches a session of the run:

- `send <role> '<text>'` writes the message to the role's held folder and types at most the nudge.
- `report <kind> '<text>'` is how a lane or the merge session writes to the run's inbox, the kind being `report`, `question` or `request`.
- `wake <role>` clears and resumes a session that handed off, and otherwise nudges it. A paused lane is woken only by this or by `wake-all`.
- `wake-all <run>` restarts every session an account-wide usage limit stopped, with `--resume` on the same session so the new process holds the login you rolled to, and then wakes it.

No session or script of the run types anything into a run session's pane except six fixed lines: `/clear`, the resume line `/doctrine:doctrine-resume` with its marker, the nudge "Read your brief and your held folder, then act on them.", the role's launch line, and the two lines of `wake-all`'s restart, `/exit` and the launch line followed by `--resume <session>`. The sender writes a `relay:` line for each send and wake, and the orchestrator writes one for each report it passes to you. Where the sender prints `dctr-send: no relay line written`, only the relay line is missing. That warning says nothing about delivery, which the sender's other lines report and the orchestrator reads as usual. It writes the missing line in its own record, or puts it to you where it cannot, and never resends or wakes because of the warning.

You talk to the run in the orchestrator's pane, where you answer its questions. In a lane's or the merge session's pane you do three things only: approve or deny a permission prompt that session raises, which nothing else can answer; type `/model`, under Usage limits; and restart by hand a pane the orchestrator reports has no agent.

The lane watcher, `dctr lanewatch`, reads each pane and writes one line per new fact to `<run>/events.log`, and types nothing. The orchestrator waits on that file through Claude Code's Monitor tool and reads it from a cursor it keeps in its record, so a restart misses no event and acts on none twice. When the watcher reports a held message whose nudge was never typed, the orchestrator nudges that role with `wake <role>`. A wake that prints a line opening `dctr-send: a warned line names <session>:` withheld its nudge because a context warning names that session: it typed nothing where the session had not handed off, or typed `/clear` and the resume line and withheld only the nudge where the resumed session was warned. The message stays held for the role's next resume, so the orchestrator neither sends it again nor wakes the role again. When the watcher reports a `stalled` session, one that wrote its ready line with no context warning naming it, which auto-cycle never clears, the orchestrator puts that event to you as a question and sends that session nothing. A session that stops idle is not put to you: the orchestrator wakes it once if it stopped after a context warning, and otherwise notes the pause. Only a wake of such a session that prints no `woke` line comes to you, the warned line among them, while the warned line after a held message's wake does not. Any other pause the watcher reports, such as a session that reached its cycle cap or made no progress, comes to you as a question.

The watcher's own pane shows the run as it goes: a first line naming the run and the poll interval, an `up <role> <pane>` line for each session as its `create` is read, each `events.log` line as it is written, and a `>>> WAITING ON YOU:` line after each event that needs you, which is a pause other than an idle stop, an account-wide limit, a session's ready line that no context warning names (a `stalled` event), or a `wake-all` that could not wake the orchestrator. One status row, `last poll <time> · <n> roles`, is rewritten in place after each poll, so a quiet poll adds no line. A restarted watcher prints its first line and the `up` lines again, and no event line it printed before.

### Usage limits

On every stop caused by an API error, the cycle hook writes a line to `limits.log` naming its kind, `account`, `model` or `other`, and the watcher raises an event for it. No session waits on a reset time.

- **A per-model limit.** You get one question naming the role and the model id the orchestrator recommends. It recommends with no capacity verdict, since the role checks its own capacity once it runs that model. Your answer is recorded in the epic record in your words. The orchestrator writes the new model file at once. You type `/model` in that role's pane yourself without waiting for any report, then tell the orchestrator you have. Only then does it send the role a message, and it wakes the role if the send held its nudge. Where the send prints no `dctr-send: held` line, delivery is unknown and the message is never sent again: the orchestrator looks for it in the role's held folder, goes on as for a held message where it is there, and otherwise runs no wake and puts the sender's output to you as its next question. A wake that prints no `woke` line also comes to you as a question, naming the role and carrying the wake's output, since the wake is then unconfirmed and the role may have no turn on the new model. The message tells the role to run the capacity command as the first step of that turn, at its current tier. Where the role reports a `refuse`, that comes to you as a question with a tier or another model recommended. If you answer with a tier, the role is told to write that tier in its own `auto-cycle: on` line and then run the command at it. If you answer with another model, the switch starts again in the same order. On a wake with no `woke` line, and on the relay warning under Messages, this page follows the sender's code, `hooks/dctr-send.mjs`, which is weaker than the SKILL.md's per-model usage limit paragraph: there the code governs, not the closing line below.
- **An account-wide limit.** No model switches and the orchestrator sends and wakes nothing. Once you are past the limit, which the skill calls rolling past it without saying how, run `wake-all` once from any shell: the command the lane watcher's `limit <role> account` line in `events.log` gives, with both paths filled in, or `~/.claude/plugins/cache/doctrine-skills/doctrine-runtime/<version>/bin/dctr send wake-all <run>`. The lane watcher shows you a notification when the limit stops the run, since the orchestrator is stopped too. `wake-all` restarts every session that stop left idle, the orchestrator among them, so each holds the login you rolled to, and then wakes it. Any session it could not wake comes to you as a question, and a pane with no agent is reported for you to restart by hand, never relaunched.

### The orchestrator's boundary

The orchestrator and its seats change no tracked file outside these paths: its record, every file under the Records path, `docs/PROJECT.md`, `docs/epics/`, its memory file, `docs/handoffs/` and the `.doctrine/auto-cycle` files. `hooks/dctr-guard.mjs` refuses its Write, Edit, MultiEdit and NotebookEdit calls anywhere else and logs each to `guard.log`. The guard does not see Bash or MCP writes, so for those the boundary holds only as a rule the orchestrator follows. Only the orchestrator writes the project file and the epic records.

Every worktree is made, reset, archived and removed by `dctr lane` and nothing else. A lane is archived before it is removed, and never removed while its session runs.

## What the gate is for this shape

Each lane passes its own phase gate under its own wrapper. This shape adds the merged-revision gate. When the orchestrator asks through the sender, the merge session merges one lane with `git merge --no-ff` at the integration branch's tip and runs the tests through the gate launcher, `hooks/dctr-gate.mjs`, with the time and `git rev-parse HEAD` printed before them and the time after. Until the gate's result is written it starts no merge and changes nothing. It keeps the merge only when the result reads `exit=0` with no `capture=incomplete` line, and otherwise resets the integration branch to the commit before the merge. Either way it reports. Only after a landed report does the orchestrator write the lane's checked-in line and ask for the next merge. A lane repaired after its merge merges again, and the checked-in line names its last merge.

Ordering is a clause on a lane's Members line, `after <lane> merged`, one per line, which the orchestrator alone writes. That lane starts only from its predecessor's checked-in revision. While the predecessor's gate has not passed, or when the predecessor's phase ends Stopped, Shipped at an escalation or reopens, the later lane is held and you are told.

When a running lane is declared to follow another, it commits its work, reports its HEAD and waits. Once its predecessor lands, `dctr lane reset` moves the lane to the landed revision and keeps its earlier work on a side branch, and the lane re-applies its commits from there.

## How it ends

Where the project file lives in the code repo, the merge session merges the orchestrator's branch after the last lane. The orchestrator sends each lane, before archiving it, and the merge session, after its last landed report, a message saying the run has ended, and waits each time until that session's last state line is no longer Open. After the last lane has landed and the epic's state is written, it runs `dctr lanewatch stop` as the run's last step. The epic exits as [doctrine-project](doctrine-project.md) gives it.

## A worked example

This example is illustrative: it shows the shape of a run, not a recorded one.

You ask for an epic's three phases to run at once: two independent hook changes, `hooks-a` and `hooks-b`, and a skill change, `skill-a`, that names what `hooks-a` adds. The orchestrator checks the ignore rules, asks its one question, and you give a model id, tier and cap for each role and a four-hour budget. It runs the capacity check on its own session, starts the lane watcher, creates the merge session, proves the guard with its probe write, and creates the two hook lanes. The merge session and each lane run the capacity check on themselves in their first turn. The skill lane's Members line carries `after hooks-a merged`. A lane asks a question mid-phase, and it reaches you from the orchestrator. One lane hits a per-model usage limit: you get one question recommending a model, type `/model` in that lane's pane yourself, and tell the orchestrator you have. When `hooks-a`'s merged-revision gate passes, `skill-a` starts from the landed revision. After the last merge passes its gate, each session is told the run has ended and the watcher stops.

## How to invoke it

In a Claude Code session running in a herdr pane, in a repo that carries `docs/PROJECT.md`, ask for the run. The session starts the orchestrator in a new herdr tab with your request as its first prompt and tells you which pane holds it. You carry on in that pane:

```text
use doctrine-orchestrate to run epic E15's open phases at once
```

## Requirements

Claude Code, a repo carrying `docs/PROJECT.md`, and [herdr](https://herdr.dev) with herdr's Claude integration installed, so herdr reports which session each pane runs. Set up auto-cycle too, since each session of the run cycles on its own. In every repo of the run, `SESSION_MEMORY.md`, `docs/handoffs/` and the Records path must already be ignored by git. [docs/requirements.md](../requirements.md) has the install commands.

## Red flags

Each of these means the run has left the skill's shape:

- A refusal skipped because the run "obviously" has herdr, or a project file judged present because a run directory was found rather than by reading for `docs/PROJECT.md`.
- A lane created before the merge session, or after `create merge` refused or its second run did not succeed, a failed `create` run a third time, or a launch line printed for you to run in place of `dctr orchestrate start`.
- A message sent again, or a second wake run, after a wake printed `dctr-send: a warned line names <session>:`.
- A role that starts work before its capacity line or carries on after a `refuse`, a capacity command run for a role other than the one running it, or a capacity verdict worked out in prose.
- The guard probe judged by the Write's error with no `guard.log` line.
- Text typed into a run session's pane by a session or script other than the six fixed lines, or `/model` typed by anyone but you.
- A session woken by hand after an account-wide stop instead of by `wake-all`, or a model switched for one.
- A worktree reset by hand, other than the merge session's rollback after a failed gate.
- A lane counted as landed before its merged-revision gate read `exit=0` with no `capture=incomplete` line.
- An alarm ruled by the orchestrator instead of put to you.
- A file outside the orchestrator's allowed paths changed by it or its seats through Bash.

The specification is [`plugins/doctrine/skills/doctrine-orchestrate/SKILL.md`](../../plugins/doctrine/skills/doctrine-orchestrate/SKILL.md). Trust it over this page wherever the two disagree.
