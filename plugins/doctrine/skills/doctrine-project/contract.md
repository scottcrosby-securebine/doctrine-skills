# Contract: doctrine-project

## Given

- The mode: start, adopt, or the lifecycle procedure, from the request and the repo's state (SKILL.md "Modes", "Lifecycle procedure").
- The repo's existing project file and run records; found: the restart and collision rule applies (SKILL.md line 34).
- The owner's interview questions and answers: written into the run record verbatim (SKILL.md line 12).
- The owner's rulings: entries in `docs/PROJECT.md` or the epic's own record, by kind (formats.md "Entries"; SKILL.md "States and who moves them"); missing: the state does not move.
- The repo's instructions and tracker reads; unreadable tracker: the no-tracker branch (SKILL.md line 36).
- Each item's Check and Control runs: the item's admission evidence, kept under `Records:` (SKILL.md line 81).
- The exit seat's return: per-item results with evidence (SKILL.md "Exit passes" steps 3 and 4).
- `formats.md`: the file formats and when a return counts, beside this file (SKILL.md line 17).

## Produces

- `docs/PROJECT.md`: the tracked project file; read next by: `dctr project check`, `dctr project status` and later phases (SKILL.md lines 15-17, "The format check").
- `docs/epics/<ID>.md`: the tracked epic records; read next by: the exit seat, with returns and regressions removed (SKILL.md "Exit passes" step 2).
- The run record: under `Records:` or `.doctrine/records/`; read next by: a resuming session (SKILL.md lines 15, 34).
- The cutover diff: in adopt, the routing lines the owner ruled (SKILL.md "Modes", adopt steps 5 and 6).
- Sidebar tokens: the phase's counters in herdr (SKILL.md "The sidebar").
- A lifecycle request: in an orchestrated run, a lane's `request` report; read next by: the orchestrator (SKILL.md line 42).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture this wrapper supplies to (SKILL.md line 10). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `superpowers:brainstorming` | The owner's interview, its questions and answers for the run record (SKILL.md line 12). | Interview the user before designing (hub Fallbacks: superpowers). |
| `dctr project check` | Exit 0, 1 with findings, or 2 (SKILL.md "The format check"). | Skip it and name it in the turn and record (hub references/claude-code.md:25). |
| `dctr project status` | A read-only progress view (SKILL.md line 48). | Skip it and name it in the turn and record (hub references/claude-code.md:25). |
| `dctr send report` | The `request` report delivered, the answer later in the held folder (SKILL.md line 42). | Skip it and name it in the turn and record (hub references/claude-code.md:25). |
| `dctr token` | The counters published as herdr tokens (SKILL.md "The sidebar"). | Skip it and name it in the turn and record (hub references/claude-code.md:25). |
| `git rev-parse` | The path of the exclude file, from `--git-path info/exclude` (SKILL.md line 15). | SKILL.md states none: without git there is no repo to exclude from. Stop and report it. |
| `codex:codex-rescue` | On Claude Code, its job record and result (hub references/claude-code.md:29-37). | Same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `dctr gate` running `claude -p` | On Codex, the out-file and `exit=N` result. The launcher writes both (hub references/codex.md:39-42). It runs under `env -u`, with `claude -p` in `sh -c` (codex.md:39, 46). | No `dctr`: hub references/claude-code.md:24. No Claude: same-model red team (hub Fallbacks: red-team seat from the other model family). |

## Cases

- `evals/fires-on-request/`: a request to start tracking a project, or to adopt a repo into project and epic tracking, loads this skill.
