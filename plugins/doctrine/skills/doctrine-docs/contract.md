# Contract: doctrine-docs

## Given

- The sweep request: from the user, asking for docs to match the current implementation. Code changes are out of scope.
- The scope rulings: which doc trees count, the Coverage horizon where history does not settle it, and how the sweep lands. From the user, or from the repository where it can answer. No Coverage agent is dispatched before the horizon is a concrete ref.
- The project's gates: whatever its CLAUDE.md, README, review doc or task runner lists. Where none are documented the skill reads `package.json` scripts or their equivalent itself.
- The project's tracker: named in its CLAUDE.md. Where an issue cannot be filed the doc is annotated without a number and the item goes in the sweep summary.
- The repo's delivery norm: its CLAUDE.md or the pattern in its history. Where there is no remote, no `gh`, or the user said local-only, the skill commits locally and asks before pushing.

## Produces

- Accuracy and Coverage agent prompts: per area, each Accuracy prompt with the command boundary and each Coverage prompt with a concrete horizon ref. The agents return stale claims and gaps with evidence.
- The doc edits: accuracy fixes, new coverage, and annotations for code bugs. The red team, then the user or the PR reviewers, read them.
- Filed issues for code bugs found: on the project's tracker, numbered in the annotation. Where unfiled, listed in the summary.
- The red team brief: the diff and each edited doc whole, the cleared findings, the command and history evidence, the named axes, the rules, the clarity method, and the scope rulings. The red team reads it and doubles as the designated review.
- The sweep summary: docs touched, stale claims fixed, gaps filled, bugs filed and not filed, with edits to CLAUDE.md or AGENTS.md flagged separately. The user or PR reviewers read it.
- The delivery: a PR, a patch handoff, or a local commit, per the repo's norm. The user, or the PR reviewers where it is a PR, take it next.

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture: native checks, the red-team gate, doctrine step 5's gate with the prose-deliverable exit, the direction test, and delivery. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `writing-clearly-and-concisely` | Its clarity method for the edits, and the absolute path of its `elements-of-style.md`, which goes to the red team to read. | This skill's own rule: apply Strunk's core rules (omit needless words, active voice, definite concrete language), and hand the red team those rules inline. |
| `gh` | Authenticated access to file code bugs on the tracker with a real number, and to open the sweep's PR where the norm is a PR. | For filing: annotate without a number and carry the item in the sweep summary. For delivery: commit locally and ask before pushing. Never invent an issue number. |

## Cases

- `evals/fires-on-request/`: a request for a documentation sweep loads this skill and it settles the doc trees and a concrete Coverage horizon before dispatching any agent.
