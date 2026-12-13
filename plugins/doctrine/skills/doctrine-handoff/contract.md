# Contract: doctrine-handoff

## Given

- The request: a user's handoff request (SKILL.md description), or another skill running this one (doctrine-backup SKILL.md:69, doctrine-orchestrate SKILL.md:48, doctrine SKILL.md:88).
- The plan: the doctrine project file and its epic, Done means items and phase, else the repo's GitHub issues and the task at hand (SKILL.md lines 10-11).
- The current handoff: as `doctrine-backup` step 3 defines it; missing: `supersedes: none` (SKILL.md step 3, header lines).
- The phase record: named by the phase header lines; missing on this host: the copied-line rule applies (SKILL.md step 3, header lines).
- The handoff content rules: `handoff/SKILL.md` in the host's user or project skill directory; missing: say so once and continue (SKILL.md step 2).
- The role and run: `DCTR_ROLE`, and when it is `orchestrator` the run directory `DCTR_RUN` names; another role: no orchestrator profile (SKILL.md lines 88-89).

## Produces

- The handoff file: a new file at `docs/handoffs/<YYYY-MM-DD>-<slug>.md`; read next by: the next session, from the memory file's kickoff (SKILL.md step 3, "Done when").
- A `wrapper:` line appended to the record, when the record is on this host and has none; read next by: the next session and the record's readers (SKILL.md step 3, header lines).
- The backup: a memory file whose kickoff names the handoff, red-teamed, both files committed or reported local and ignored (SKILL.md step 4, "Done when").

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine-backup` | Step 0 conforms the predecessor, step 3 defines the current handoff, and a run from step 1 returns the memory file, committed or reported local and ignored (SKILL.md steps 1, 3 and 4, "Done when"). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `herdr` | Under the orchestrator profile, the state herdr reports for each session's pane, for section 4's roster (SKILL.md lines 94-96). | `unknown` for any field you cannot read (SKILL.md line 96). |
| `handoff` | Its content rules, not its storage instruction (SKILL.md step 2). | Say once that it is not installed, with its source, and continue (SKILL.md step 2). |

## Cases

- `evals/fires-on-request/`: a request for a backup and a handoff before clearing the session loads this skill, looks for the existing memory file, and where no tool can write files reports the handoff unwritten rather than claiming it.
