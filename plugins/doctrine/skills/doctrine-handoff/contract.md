# Contract: doctrine-handoff

## Given

- The handoff request: from the user, asking to carry this session's detail to the next cleared session. Without one, the description does not fire and the skill does not run.
- The plan: the doctrine project file, epic, Done means items and phase where one tracks the repo, else the repo's GitHub issues and the task at hand.
- The current handoff: as `doctrine-backup` step 3 defines it, named in the `supersedes:` line. Where none exists the line reads `none`.
- The phase record: named by the phase header lines. Where it is not on this host, the quoted state line is copied from the previous handoff and marked as copied with the record not found.
- The handoff content rules: from `handoff/SKILL.md` in the host's user skill directory, then the project's. Where neither exists the skill says so once and continues.
- The orchestrator run directory, when `DCTR_ROLE` is `orchestrator`: named by `DCTR_RUN`, holding `events.log` and `waiting-questions.md`. Outside an orchestrated run the orchestrator profile does not apply.

## Produces

- The handoff file: a new file at `docs/handoffs/<YYYY-MM-DD>-<slug>.md`, never overwriting, with `supersedes:`, the phase header lines and the seven sections in order. The next session reads it from the memory file's kickoff.
- A `wrapper:` line appended to the record: only when the record is on this host and has none. The next session and the record's readers find the wrapper from it, and the report says it was appended.
- The backup: `doctrine-backup` run from its step 1, unless this handoff was written from inside a backup, which then continues on its own. Its kickoff names the handoff, its red team checks both files, and both are committed or reported local and ignored. The handoff is not done until it is.

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine-backup` | Step 0 conforms the predecessor to its standard path before writing. Step 3 defines the current handoff for `supersedes:`. Run from step 1, it returns a memory file whose kickoff names this handoff, a red-team pass over both files, and both committed or reported local and ignored. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `handoff` | Its content rules: reference specs, plans, issues and commits by path or number, and name the skills the next session should invoke. Its storage instruction is not used. | This skill's own rule: say once "No `handoff` skill installed; writing the handoff without it." with its source, `mattpocock/skills` at `skills/productivity/handoff/SKILL.md`, and continue. |

## Cases

- `evals/fires-on-request/`: a request for a backup and a handoff before clearing the session loads this skill and it writes a new file under `docs/handoffs/` and then runs the backup.
