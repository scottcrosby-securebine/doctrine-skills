# Contract: doctrine-orchestrate

## Given

- The owner's request: several doctrine phases of one epic to run at once. In a session with no `DCTR_ROLE`, it is written word for word to a `mktemp` file and handed to the orchestrator session that `dctr orchestrate start` opens.
- The host: Claude Code inside a herdr TUI pane, not a herdr-core terminal, with no `DCTR_VIEW_REQUEST_DIR` set. On Codex, outside herdr or in a contained session the skill refuses and says why.
- The project file: `docs/PROJECT.md` and its `Records:` path, judged by the file itself. With no project file the skill refuses.
- The session's role: `DCTR_ROLE` and `DCTR_RUN` from the launch line. A role set to anything but `orchestrator` is refused.
- The owner's run answers: the model id, tier and cycle cap for each role, and the orchestrator's time budget, asked as one question at run start. Without them no model file is written, so no role starts.
- The epic record: its Members lines, ordering clauses and Coverage lines, which name the lane phases. Without one there is no lane phase to run.
- The run folder: `events.log`, `limits.log`, `guard.log`, `waiting-questions.md` and the held folders under the run path. `events.log` is read through the cursor on the record's last `events-cursor` line, at every turn start and by a Monitor on `tail -n +N -F` after a `touch` of the file. The Monitor is the only wake. SKILL.md states none for its absence: the run then has no wake, and the orchestrator tells the owner. With no `guard.log` line after the probe, the run stops.
- Lane and merge reports: `question`, `request` and `report` messages from lanes and the merge session's landed or rolled-back reports. A lane silent at the ready line raises a `stalled` event, which goes to the owner.

## Produces

- The run's sessions: the merge session and one lane session per phase, each in its own worktree and herdr pane, created through `dctr lane create`. The owner watches the panes, and each session reads its brief first.
- Model files: the model id for each role under the run's `model/` folder, written before that role starts or before a `/model` switch. The role's launch line reads it, so a restart starts on that model.
- Briefs and first handoffs: one per lane and for the merge session, under the orchestrator's `docs/handoffs/`, carrying the capacity command, the held-folder rule, the report commands and, for the merge session, the merged-revision gate. Each session takes its brief as its first handoff's first action.
- Messages and wakes: every message to a run session goes through `dctr send` into its held folder. The role reads that folder at each resume.
- The orchestrator's record: under `Records:`, with `relay:` lines, `events-cursor` lines, checked-in lines and the orchestrator-only part doctrine step 5 defines. A resumed orchestrator reads its cursor from it, as do `doctrine-handoff` and `doctrine-backup`.
- Project and epic writes: `docs/PROJECT.md` and the epic records, written only by the orchestrator and committed after `dctr project check`, including each lane's Members line and its `after` ordering clause. Lanes read the answer in their held folder, and `dctr project board` reads the records.
- The board: `board.md` in the Records path, one row per lane phase.
- Questions and diagnoses for the owner: one question at a time, kept in `waiting-questions.md`, with each alarm's diagnosis and a recommended option. The owner's `/model` answers are recorded as `note` rulings in the epic record.

## Calls

Where a `dctr` row says to skip and name it, the host reference's "The dctr command" section means: do not run the subcommand, and say in the turn and in the record that the runtime is absent or older than the skill needs and which subcommand was skipped.

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture: phases, seats, the record, the gate, alarms and their diagnosis, auto-cycle and the fallbacks. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `doctrine-project` | The lifecycle procedure, its orchestrated-run rule that only the orchestrator writes the project file and epic records, and its `formats.md` for the Members line, ordering clause and ruling Kinds. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `doctrine-handoff` | The orchestrator's own kickoff chain written at run start under its orchestrator profile, so its auto-cycle hooks do not stand down. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `doctrine-backup` | The orchestrator profile's copy of every unanswered question at each context warning. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `dctr orchestrate start` | The orchestrator's herdr tab opened with the request as its first prompt, and the line `dctr-orchestrate: started the orchestrator in` naming its pane. | Any other output goes to the owner. Where `dctr` is absent or older than 3.0.0, the host reference's "The dctr command" says skip it and name the runtime and the subcommand in the turn: no run starts. |
| `dctr orchestrate capacity` | One verdict, `accept` or `refuse`, for the tier on the transcript given. | Runtime absent or below 3.0.0: skip and name it, per the host reference. Capacity is never computed by hand, so the run does not go past this step. |
| `dctr lanewatch start` | The lane watcher running and writing `events.log`. | Runtime absent or below 3.0.0: skip and name it, per the host reference. SKILL.md states none: with no watcher there is no wake, so stop the run and tell the owner. |
| `dctr lanewatch stop` | The lane watcher stopped as the run's last step. | Runtime absent or below 3.0.0: skip and name it, per the host reference. |
| `dctr lane create` | Exit 0 with the worktree, pane and session made, or a line opening `dctr-lane: refused` or `dctr-lane: create failed` that names what it left in place. | A failed create runs once more. A refusal, or a second run that does not exit 0, goes to the owner, and for the merge session it stops the run. Runtime absent or below 3.0.0: skip and name it, per the host reference. No lane is made by hand. |
| `dctr lane reset` | The lane reset to the landed revision, its earlier work kept on a side branch whose name is sent to the lane. | Runtime absent or below 3.0.0: skip and name it, per the host reference. No `git reset` of a lane by hand: hold the lane and tell the owner. The merge session's rollback of the integration branch is not a lane reset. |
| `dctr lane archive` | The lane's worktree archived before removal. | Runtime absent or below 3.0.0: skip and name it, per the host reference. SKILL.md states none: leave the worktree in place. |
| `dctr lane remove` | The archived lane's worktree removed. | Runtime absent or below 3.0.0: skip and name it, per the host reference. SKILL.md states none: leave the worktree in place, never a `git worktree` removal by hand. |
| `dctr project board` | `board.md` written in the Records path, one row per lane phase. | Runtime absent or below 3.0.0: skip and name it, per the host reference. SKILL.md states none: read the run from the epic record and the lanes' records. |
| `dctr project check` | Exit 0 before each lifecycle write is committed, or findings to fix first. | Runtime absent or below 3.0.0: skip and name it, per the host reference. The lifecycle write is not committed until the check has run. |
| `dctr send send` | The lines `dctr-send: held` naming the file and, where it typed the nudge, `dctr-send: nudged` naming the pane. Delivery is read from those lines, never from the exit code. | No `held` line means delivery is unknown, so never resend: look in the role's held folder. Where the message is there, go on as for `held`, the `nudged` line deciding the wake. Where it is not, run no wake and put the output to the owner. Runtime absent or below 3.0.0: skip and name it, per the host reference. No text is typed into a pane by hand. |
| `dctr send wake` | A line opening `dctr-send: woke` with what it typed, or a line opening `dctr-send: a warned line names` when the nudge was withheld. | A warned line never gets a resend or a second wake. On a `held` event it means do nothing more. After a `/model` switch or an R8 pause, output with no `woke` line goes to the owner once. Runtime absent or below 3.0.0: skip and name it, per the host reference. |
| `dctr send wake-all` | Every session an account-wide stop left idle restarted on the owner's new login and woken, with `unfinished`, `unwoken` or `skip` lines for those it could not. | The owner runs it from the full path the watcher's `limit` event prints. Each line it could not finish goes to the owner. SKILL.md states none for an absent runtime: put the stop to the owner and wake no session by hand. |
| `dctr send report` | A lane's `question`, `request` or `report` delivered to the orchestrator. | Runtime absent or below 3.0.0: the lane skips it, names it in its turn and record, and takes no step that needed the answer. |
| `dctr gate` | The merge session's merged-revision gate transcript and a `.result` file reading `exit=0` with no `capture=incomplete` line before a merge stays. | The host reference's hand-run gate, as the hub's `dctr gate` row gives it. It starts by removing any old `.result`, so a stale `exit=0` never releases a merge. |
| `git check-ignore` | All three paths printed, `SESSION_MEMORY.md`, `docs/handoffs/` and the Records path, in every repo of the run. | SKILL.md states none: without git there is no repo or worktree to run in, so stop and report it. A path it does not print stops the run and goes to the owner. |
| `git merge --no-ff` | The merge session's merge of one lane at the integration branch's tip, left in place only after its gate passes. Otherwise the merge session resets the integration branch, in the merge worktree, to the commit before the merge and reports it. | SKILL.md states none: without git there is nothing to merge: the merge session stops and reports it. |

## Cases

- `evals/fires-on-request/`: a request to run several doctrine phases at once as an orchestrated run loads this skill and runs its host and project-file refusals first.
