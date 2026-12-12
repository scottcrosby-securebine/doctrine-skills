# Contract: doctrine-primer

<!-- A sidecar for the people who change this skill and the skills that call it. It is never loaded into
an agent's prompt: what an agent must do belongs in SKILL.md. -->

## Given

- A repo the agent has not seen: the working directory. The skill discovers its shape and never assumes `src/`.
- The project instruction files: the one the host loaded, which the hub's host reference names, and the other where present, read by the agent. AGENTS.md usually holds the issue-tracking and session-completion norms. A missing one is simply not read.
- `doctrine-resume`'s inputs: the memory file, the kickoff, the handoff and the record. Where no memory file exists the primer does not stop: it says so, offers `doctrine-backup` at session end and runs `doctrine-resume` step 2's batch anyway. Where the kickoff is absent it says the last handoff was lost.
- `README.md` and any `docs/` index: read where they exist, the root README for the product and the docs index for the engineering map.
- Open issues on GitHub: the count from `gh`, and titles only for the few the kickoff names.

## Produces

- The reply's head: `doctrine-resume`'s Session Restored report at the very top, with the kickoff quoted or its absence flagged. The user reads it, and its kickoff is a live instruction.
- The project explanation: structure from the real directories listed, purpose and goals, key files, important dependencies, configuration files, and open work with the issue count. The user and the agent read it.
- A build-workflow note: the workflow `doctrine-resume`'s drift check picked, with the verdict marked as based on that pick, or said to be ambiguous.

## Calls

<!-- Each skill or command this skill calls by name, what it expects back, and the fallback when it is
not installed. A call with no fallback is a defect. -->

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine-resume` | Loaded first, its steps 1 to 4 run as written, giving the Session Restored report with the phase's wrapper and the doctrine loaded where the record reads Open or Blocked, and its step 5 on drift or an interrupted backup. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `gh` | `gh issue list --state open --limit 200 --json number --jq 'length'` printing the open-issue count, written "200+" when it prints 200, plus titles for the issues the kickoff names. | SKILL.md states none for this call. When `gh` errors, report the open-issue count as unknown with the error instead of a number, and still cover every step 3 bullet. |
| `tree` | A directory tree of the project, used only after `command -v tree` finds it. | Step 2: `command -v tree` first, since many hosts lack it, and skip the tree when it is absent. The `ls` of the root and of its two or three real source directories runs either way. |

## Cases

<!-- Scenario cases live in evals/ beside this file, one folder per case: a prompt.md and its graders
under graders/, the layout `claude plugin eval init --bare` writes for a skill folder. -->

- `evals/fires-on-request/`: a request to prime on an unfamiliar repo puts `doctrine-resume`'s report first and then explains the directories the listing really shows.
