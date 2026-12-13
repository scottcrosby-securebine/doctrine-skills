# Contract: doctrine-docs

## Given

- The sweep request: from the user, docs only (SKILL.md description, line 8).
- The scope rulings: from the repository where it answers, else the user (SKILL.md step 1, "Coverage").
- The project's gates: whatever its CLAUDE.md, README, review doc or task runner lists (SKILL.md line 10).
- The project's tracker: named in its CLAUDE.md; missing: annotate without a number (SKILL.md line 8).
- The delivery norm: its CLAUDE.md or history; missing a remote or `gh`: commit locally and ask (SKILL.md step 6).

## Produces

- Accuracy and Coverage prompts: per area; read next by: the axis agents (SKILL.md lines 14-15, step 2).
- The doc edits and annotations: read next by: the red team (SKILL.md steps 4 and 5).
- Filed issues for code bugs: read next by: the project's tracker (SKILL.md line 8).
- The red team brief: read next by: the red team, also the designated review (SKILL.md step 5).
- The delivery and sweep summary: read next by: the user or the PR reviewers (SKILL.md step 6).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture and its gate (SKILL.md line 10). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `writing-clearly-and-concisely` | Its clarity method, and the path of its `elements-of-style.md` (SKILL.md steps 4 and 5). | Strunk's core rules, inline (SKILL.md step 4). |
| `codex:codex-rescue` | On Claude Code, its job record and result (hub references/claude-code.md:29-37). | Same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `dctr gate` running `claude -p` | On Codex, the out-file and `exit=N` result. The launcher writes both (hub references/codex.md:39-42). It runs under `env -u`, with `claude -p` in `sh -c` (codex.md:39, 46). | No `dctr`: hub references/claude-code.md:24. No Claude: same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `gh` | A real issue number, and the sweep's PR where that is the norm (SKILL.md line 8, step 6). | Annotate unfiled, or commit locally and ask (SKILL.md line 8, step 6). |

## Cases

- `evals/fires-on-request/`: a request for a documentation sweep loads this skill and, before dispatching any agent, it asks which doc trees and what span to cover, or reports that it looked and found nothing to sweep.
