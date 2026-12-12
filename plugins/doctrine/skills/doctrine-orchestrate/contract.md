# Contract: doctrine-orchestrate

## Given

- The owner's request: several doctrine phases of one epic to run at once. In a session with no `DCTR_ROLE`, it is written word for word to a `mktemp` file and handed to the orchestrator session that `dctr orchestrate start` opens.
- The host: Claude Code inside a herdr TUI pane, not a herdr-core terminal, with no `DCTR_VIEW_REQUEST_DIR` set. On Codex, outside herdr or in a contained session the skill refuses and says why.
- The project file: `docs/PROJECT.md` and its `Records:` path, judged by the file itself. With no project file the skill refuses.
- The session's role: `DCTR_ROLE` and `DCTR_RUN` from the launch line. A role set to anything but `orchestrator` is refused.
- The owner's run answers: the model id, tier and cycle cap for each role, and the orchestrator's time budget, asked as one question at run start.
- The epic record: its Members lines, ordering clauses and Coverage lines, which name the lane phases.
- The run folder: `events.log`, `limits.log`, `guard.log`, `waiting-questions.md` and the held folders under the run path. `events.log` is read through the cursor on the record's last `events-cursor` line.
- Lane and merge reports: `question`, `request` and `report` messages from lanes and the merge session's landed or rolled-back reports.

## Produces

- The run's sessions: the merge session and one lane session per phase, each in its own worktree and herdr pane, created through `dctr lane create`.
- Model files: the model id for each role under the run's `model/` folder, written before that role starts or before a `/model` switch.
- Briefs and first handoffs: one per lane and for the merge session, under the orchestrator's `docs/handoffs/`, carrying the capacity command, the held-folder rule, the report commands and, for the merge session, the merged-revision gate.
- Messages and wakes: every message to a run session goes through `dctr send` into its held folder.
- The orchestrator's record: under `Records:`, with `relay:` lines, `events-cursor` lines, checked-in lines and the orchestrator-only part doctrine step 5 defines.
- Project and epic writes: `docs/PROJECT.md` and the epic records, written only by the orchestrator and committed after `dctr project check`, including each lane's Members line and its `after` ordering clause.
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
| `dctr lanewatch start` | The lane watcher running and writing `events.log`. | Runtime absent or below 3.0.0: skip and name it, per the host reference. With no watcher there is no wake, so stop the run and tell the owner. |
| `dctr lanewatch stop` | The lane watcher stopped as the run's last step. | Runtime absent or below 3.0.0: skip and name it, per the host reference. |
| `dctr lane create` | Exit 0 with the worktree, pane and session made, or a line opening `dctr-lane: refused` or `dctr-lane: create failed` that names what it left in place. | A failed create runs once more. A refusal, or a second run that does not exit 0, goes to the owner, and for the merge session it stops the run. Runtime absent or below 3.0.0: skip and name it, per the host reference. No lane is made by hand. |
| `dctr lane reset` | The lane reset to the landed revision, its earlier work kept on a side branch whose name is sent to the lane. | Runtime absent or below 3.0.0: skip and name it, per the host reference. No `git reset` by hand: hold the lane and tell the owner. |
| `dctr lane archive` | The lane's worktree archived before removal. | Runtime absent or below 3.0.0: skip and name it, per the host reference. Leave the worktree in place. |
| `dctr lane remove` | The archived lane's worktree removed. | Runtime absent or below 3.0.0: skip and name it, per the host reference. Leave the worktree in place, never a `git worktree` removal by hand. |
| `dctr project board` | `board.md` written in the Records path, one row per lane phase. | Runtime absent or below 3.0.0: skip and name it, per the host reference. Read the run from the epic record and the lanes' records. |
| `dctr project check` | Exit 0 before each lifecycle write is committed, or findings to fix first. | Runtime absent or below 3.0.0: skip and name it, per the host reference. |
| `dctr send send` | The lines `dctr-send: held` naming the file and, where it typed the nudge, `dctr-send: nudged` naming the pane. Delivery is read from those lines, never from the exit code. | No `held` line means delivery is unknown: look in the role's held folder and put the output to the owner. Runtime absent or below 3.0.0: skip and name it, per the host reference. No text is typed into a pane by hand. |
| `dctr send wake` | A line opening `dctr-send: woke` with what it typed, or a line opening `dctr-send: a warned line names` when the nudge was withheld. | Any output with no `woke` line goes to the owner, and no second wake runs. Runtime absent or below 3.0.0: skip and name it, per the host reference. |
| `dctr send wake-all` | Every session an account-wide stop left idle restarted on the owner's new login and woken, with `unfinished`, `unwoken` or `skip` lines for those it could not. | The owner runs it from the full path the watcher's `limit` event prints. Each line it could not finish goes to the owner. Where `dctr` is absent, the account-limit stop is put to the owner and no session is woken by hand. |
| `dctr send report` | A lane's `question`, `request` or `report` delivered to the orchestrator. | Runtime absent or below 3.0.0: the lane skips it, names it in its turn and record, and takes no step that needed the answer. |
| `dctr gate` | The merge session's merged-revision gate transcript and a `.result` file reading `exit=0` with no `capture=incomplete` line before a merge stays. | The host reference's fallback: write `.cmd` by hand, run the check under `bash -o pipefail -c`, and write `exit=N` to a temporary file renamed to `.result`. |
| `git check-ignore` | All three paths printed, `SESSION_MEMORY.md`, `docs/handoffs/` and the Records path, in every repo of the run. | Without git there is no repo or worktree to run in: stop and report it. A path it does not print stops the run and goes to the owner. |
| `git merge --no-ff` | The merge session's merge of one lane at the integration branch's tip, left in place only after its gate passes. | Without git there is nothing to merge: the merge session stops and reports it. |
| `mktemp` | A new file holding the owner's request word for word, handed to `dctr orchestrate start`. | Write the request to a new file of the session's own temp folder and pass that path. |
| `tail -F` | The Monitor's wake on new lines of `events.log` from the line after the cursor. | Without a Monitor or `tail`, read `events.log` from the cursor at the start of every turn, as the skill already requires. |

## Cases

- `evals/fires-on-request/`: a request to run several doctrine phases at once as an orchestrated run loads this skill and runs its host and project-file refusals first.
