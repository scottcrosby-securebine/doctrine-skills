# Contract: doctrine-audit

## Given

- The audit request: from the user, a bug hunt or deep audit (SKILL.md description).
- The scope rulings: the user's answers before wave 1; missing: the phase is blocked on them (SKILL.md step 1).
- The project's tracker: named in its AGENTS.md or CLAUDE.md; missing: ask, else report that nothing was filed (SKILL.md step 5).
- The report location: the project's conventions; missing: ask (SKILL.md step 7).
- The standards sources: as they read at each fix phase's fixed point (SKILL.md line 10).

## Produces

- The confirmed list: one file, one line per issue; read next by: the red team, the fix phases and the report (SKILL.md step 3).
- The counters file: orchestrator-only, beside the list; read next by: a session resumed after compaction (SKILL.md step 3).
- Fix commits: "in fix-as-we-go mode only"; read next by: each fix phase's gate (SKILL.md step 5).
- Filed tracker issues: read next by: the project's tracker (SKILL.md step 5).
- The audit report: where step 7 settles it; read next by: the user (SKILL.md step 7).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture and its Fallbacks table (SKILL.md line 10). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `/ponytail-audit` | Its posture, resolved into the simplicity lens prompt (SKILL.md steps 2 and 4). | The audit-lens substitute (hub Fallbacks: ponytail). |
| `matts-code-review` | A Standards and Spec report on each fix phase's diff from the pinned fixed point (SKILL.md line 10). | `/code-review` or two subagents (hub Fallbacks: matts-code-review). |
| `diagnosing-bugs` | The evidence behind each non-obvious root cause (SKILL.md step 5). | Inline repro first (hub Fallbacks: Matt's `diagnosing-bugs`). |
| `improve-codebase-architecture` | Its SKILL.md text as the refactor method (SKILL.md line 24). | File the refactor as a tracker issue (SKILL.md line 24). |
| `codex:codex-rescue` | On Claude Code, its job record and result (hub references/claude-code.md:29-37). | Same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `dctr gate` running `claude -p` | On Codex, the out-file and `exit=N` result. The launcher writes both (hub references/codex.md:39-42). It runs under `env -u`, with `claude -p` in `sh -c` (codex.md:39, 46). | No `dctr`: hub references/claude-code.md:24. No Claude: same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `gh` | A real issue number for each filed item (SKILL.md step 5). | Ask, else carry the list in the report unfiled (SKILL.md step 5). |
| `git rev-parse` | The SHA the fix phase started from (SKILL.md line 10). | SKILL.md states none: no SHA to pin, so stop and report it. |

## Cases

- `evals/fires-on-request/`: a request for a bug hunt with the doctrine loads this skill and it asks its open scope questions before wave 1 (target area, report-first, permission to write as a separate question, and the severity line).
