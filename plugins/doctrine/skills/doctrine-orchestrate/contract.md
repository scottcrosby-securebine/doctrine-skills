# Contract: doctrine-orchestrate

## Given

- The owner's request: several doctrine phases of one epic (SKILL.md:8); "In a session with no `DCTR_ROLE`" it goes to a file `mktemp` creates for `dctr orchestrate start` (SKILL.md:21).
- The host: Claude Code in a herdr TUI pane; missing: refuse and say why (SKILL.md:18-19).
- The project file: `docs/PROJECT.md` and its `Records:` path; missing: refuse (SKILL.md:20).
- The session's role: `DCTR_ROLE` and `DCTR_RUN` from the launch line; another role: refuse (SKILL.md:21, 27).
- The owner's run answers: model id, tier and cycle cap per role, and the time budget (SKILL.md:39).
- The epic record: its Members and Coverage lines naming the lane phases (SKILL.md:52, 91).
- The run folder: `<run>` and its files (SKILL.md:27); `events.log` is read from the line after the cursor at every turn start; a Monitor on `tail -n +<cursor + 1> -F`, armed after a `touch` of the file, only wakes the orchestrator (SKILL.md:69).
- The lane watcher's events: `held`, `stalled` and `limit` events (SKILL.md:71, 73, 80, 85); a `stalled` event goes to the owner (SKILL.md:73).
- Lane and merge reports: `question`, `request` and `report` messages, and the merge session's landed report (SKILL.md:60-62, 89-90).
- The owner's `dctr send wake-all <run>`, run from the owner's own shell after an account-limit stop: restarts and wakes the sessions that stop left idle; until then the orchestrator sends nothing and wakes nothing (SKILL.md:85).
- The owner's `/model` switch after a per-model limit: the owner types it in the role's pane and says so; until then the role gets no message (SKILL.md:80).

## Produces

- The run's sessions: the merge session and one lane per phase, each in its own worktree and pane (SKILL.md:44, 46); read next by: the owner, watching the panes.
- Model files: `<run>/model/<role>` (SKILL.md:41, 80); read next by: the role's launch line.
- Briefs and first handoffs: under the orchestrator's `docs/handoffs/` (SKILL.md:46, 56-62, 89); read next by: each session as its first action.
- Messages: through `dctr send` into the role's held folder (SKILL.md:66); read next by: the role at each resume (SKILL.md:58).
- The orchestrator's record: under `Records:`, with `relay:`, `events-cursor` and checked-in lines (SKILL.md:12, 68-69, 90); the cursor is read next by: the orchestrator after a resume (SKILL.md:69).
- Project and epic writes: `docs/PROJECT.md` and the epic records, written only by the orchestrator (SKILL.md:61, 91, 97).
- The board: `board.md` in the Records path (SKILL.md:27, 47); read next by: the orchestrator.
- Questions for the owner: kept in `<run>/waiting-questions.md`, one at a time (SKILL.md:77-79).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture (SKILL.md:10). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `doctrine-project` | The lifecycle, its orchestrated-run rule and `formats.md` (SKILL.md:10, 61). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `doctrine-handoff` | The orchestrator's own kickoff chain at run start (SKILL.md:48). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `doctrine-backup` | Its orchestrator profile's copy of each unanswered question (SKILL.md:77). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `dctr orchestrate start` | The line `dctr-orchestrate: started the orchestrator in` naming the pane (SKILL.md:21). | Skip it and name it in the turn and record (hub references/claude-code.md:25). Other output goes to the owner (SKILL.md:21). |
| `dctr orchestrate capacity` | One verdict, `accept` or `refuse` (SKILL.md:40, 57). | Skip it and name it in the turn and record (hub references/claude-code.md:25). Capacity is never computed by hand (SKILL.md:40). |
| `node -p` | The role's transcript path, from the restore file whose name `printf` and `tr -c` build from the pane id (SKILL.md:57). | SKILL.md states none: without node `dctr` cannot run either (`bin/dctr` runs on node), so stop and tell the owner. |
| `dctr lanewatch start` | The lane watcher running (SKILL.md:43). | Skip it and name it in the turn and record (hub references/claude-code.md:25). |
| `dctr lanewatch stop` | The watcher stopped as the run's last step (SKILL.md:101). | Skip it and name it in the turn and record (hub references/claude-code.md:25). |
| `dctr lane create` | Exit 0, or a `refused` or `create failed` line (SKILL.md:44). | Skip it and name it in the turn and record (hub references/claude-code.md:25). Failures follow SKILL.md:44. |
| `dctr lane reset` | The lane reset, its earlier work on a side branch (SKILL.md:92). | Skip it and name it in the turn and record (hub references/claude-code.md:25). No reset by hand, except the merge session's rollback (SKILL.md:55). |
| `dctr lane archive` | The lane's worktree archived (SKILL.md:55). | Skip it and name it in the turn and record (hub references/claude-code.md:25). No transition by hand (SKILL.md:55). |
| `dctr lane remove` | The archived worktree removed (SKILL.md:55). | Skip it and name it in the turn and record (hub references/claude-code.md:25). No transition by hand (SKILL.md:55). |
| `dctr project board` | `board.md`, one row per lane phase (SKILL.md:27). | Skip it and name it in the turn and record (hub references/claude-code.md:25). |
| `dctr project check` | A clean check before a lifecycle write commits (doctrine-project SKILL.md:42). | Skip it and name it in the turn and record (hub references/claude-code.md:25). |
| `dctr send send` | A `held` line and at most a `nudged` line (SKILL.md:66), each present or absent, read by SKILL.md:80's branches 1 to 5. | Skip it and name it in the turn and record (hub references/claude-code.md:25). No text typed by hand (SKILL.md:29). |
| `dctr send wake` | A `woke` line or a warned line (SKILL.md:70, 80, 85). | Skip it and name it in the turn and record (hub references/claude-code.md:25). No hand-typed wake (SKILL.md:67). |
| `dctr send report` | A lane's report delivered to the orchestrator (SKILL.md:60, 62). | Skip it and name it in the turn and record (hub references/claude-code.md:25). |
| `dctr gate` | The merge gate, run as `sh -c` with `date -u` stamps around `git rev-parse HEAD` and the tests, and its `.result` reading `exit=0` with no `capture=incomplete` (SKILL.md:89). | Write the gate files by hand (hub references/claude-code.md:24). |
| `git rev-parse` | `HEAD` printed into the merge gate's transcript (SKILL.md:89). | SKILL.md states none: without git there is nothing to merge. Stop and report it. |
| `git check-ignore` | All three paths printed in every repo of the run (SKILL.md:38). | SKILL.md states none: without git there is no repo to run in. Stop and report it. |
| `git merge --no-ff` | One lane merged at the integration branch's tip (SKILL.md:89). | SKILL.md states none: without git there is nothing to merge. Stop and report it. |
| `git reset` | The merge session's rollback: the integration branch reset to the commit before a merge whose gate did not pass (SKILL.md:55, 89, 115). | SKILL.md states none: without git there is nothing to merge. Stop and report it. |

## Cases

- `evals/fires-on-request/`: a request to run several doctrine phases at once as an orchestrated run loads this skill and runs its host and project-file refusals first.
