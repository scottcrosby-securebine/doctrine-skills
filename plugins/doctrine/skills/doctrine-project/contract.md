# Contract: doctrine-project

## Given

- The mode: start for a repo with no project file, adopt for a repo that tracks work another way, or the lifecycle procedure for any phase in a repo that carries `docs/PROJECT.md`. It comes from the user's request and the repo's state.
- The repo's existing state: `docs/PROJECT.md`, the epic records, and any start or adopt run record under the `Records:` path or `.doctrine/records/`. A run record found there is resumed rather than re-inventoried. A project file with no run record explaining it switches the skill to the lifecycle procedure, and nothing is re-drafted without the owner.
- The owner's interview answers and rulings: put to the owner as the skill proposes, and written into the run record verbatim. Nothing moves to Ruled or Not started without them.
- The repo's instructions: `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md` and the README, read for the work-item tracker and for routing lines to cut over.
- Tracker reads: what each tracker returned, kept as returned. A tracker that cannot be read, because its CLI is missing or unauthenticated or the session is contained, takes the no-tracker branch and is reported as not read.
- Each item's Check and Control runs at the admission revision: their output is the item's admission evidence. Where the Check cannot run there, the item carries the not-yet-shown-failing mark.
- The exit seat's return: PASS, FAIL or UNVERIFIED per item with an evidence reference, plus a `Combined check result:` line on an epic pass. A return missing a result is a failed pass.
- `formats.md`: the file formats and the rule for when a return counts. It ships beside this skill.

## Produces

- `docs/PROJECT.md`: the tracked project file, in the format `formats.md` gives. `dctr project check` and `dctr project status` read it, and so does every later phase in the repo.
- `docs/epics/<ID>.md` records: tracked epic records with Done means, Members, rulings and returns. The exit seat is handed each one with its `return` and `regression` entries removed.
- The run record: under the `Records:` path, or under `.doctrine/records/` excluded through `info/exclude` before a project file exists. It holds the interview, the tracker inventory and reads, and the seat's list of items graded with no admission evidence.
- Admission evidence: the Control and Check runs kept under `Records:`, handed to the exit seat.
- The cutover diff: in adopt, the routing lines the owner ruled, each on its own `cutover` ruling, with every `CLAUDE.md` or `AGENTS.md` edit flagged in the delivery.
- Sidebar tokens: the phase's counters published to herdr, read by whoever watches the pane.
- A lifecycle request: in an orchestrated run, a lane's `request` report to the orchestrator in place of its own write to the project file or epic record.

## Calls

"Skip and name it" below follows the host reference's "The dctr command": the subcommand does not run, and the turn and the record say which one was skipped and that the runtime is missing or too old.

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture: the gate, the record, the prose-deliverable exit both modes adopt, and the hub default that fills the designated-review slot. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `superpowers:brainstorming` | The owner's interview run as a structured conversation, its questions and answers ready to write verbatim into the run record. | The hub's Fallbacks row for superpowers: interview the owner directly before drafting the end state, still writing each question and answer into the run record verbatim. |
| `dctr project check` | Exit 0 for a clean format, exit 1 with a list of findings to fix before any further state change, exit 2 when the project file is absent or unreadable or the arguments were malformed. | Per the host reference's "The dctr command": do not run it, say in the turn that the doctrine runtime is absent or older than 3.0.0 and that `check` was skipped, and write the same in the record. The write it guards is not committed until the check has run. |
| `dctr project status` | A read-only progress view that prints `unknown` for any source it could not read and labels obsolete each return that fails a counting condition. | Per the host reference's "The dctr command": skip it, name the runtime as absent or older and `status` as skipped in the turn and the record. Judge the counting conditions by reading the files against `formats.md`. |
| `dctr send report` | The lane's `request` report delivered to the orchestrator, whose answer later arrives in the lane's held folder. | Runtime absent or below 3.0.0: skip and name it, per the host reference. Take no step that needs the lifecycle write, since only the orchestrator makes it. |
| `dctr token` | The phase's round, exit-count and valve counters shown as herdr tokens, with `--owed` while a ruling is owed. | Runtime absent or below 3.0.0: skip and name it, per the host reference. The counters stay in the record only. |
| `git rev-parse --git-path info/exclude` | The path of the repo's exclude file, where `.doctrine/records/` is listed so no tracked file changes before a project file exists. | SKILL.md states none: without git there is no repo to track, so stop and report it. |

## Cases

- `evals/fires-on-request/`: a request to start tracking a project, or to adopt a repo into project and epic tracking, loads this skill.
