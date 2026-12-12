# Contract: doctrine-audit

## Given

- The audit request: from the user, naming a bug hunt or deep audit. Scope questions it leaves open block wave 1 until answered.
- The scope rulings: target area, fix-as-we-go or report-first, read-only or not, and the severity and effort line for filing. From the user, before wave 1. Where no answer comes the phase is blocked, never run on the narrower reading.
- The project's tracker: named in its AGENTS.md or CLAUDE.md. Where none is named or the CLI is not authenticated, the skill asks, and failing that carries the full list in the report and says nothing was filed.
- The project's report convention: from its conventions. Where none exists the skill asks. Under read-only the report is built in the scratchpad.
- The project's standards sources: read at each fix phase's fixed point. SKILL.md states none for their absence: the review then has no documented standard and says so.

## Produces

- The confirmed list: one file, the report's path or a run-state file, written as findings are verified, one line per issue with an id, `file:line`, severity, evidence and state. The red team, the fix phases and the report read it.
- The counters file: a separate orchestrator-only file beside the list, holding the dry-round count and each open fix phase's counters. A resumed session restores from it.
- Finder and fixer prompts: each carrying the binding scope rulings and its lens. The finders and fixers read them.
- Fix commits, in fix-as-we-go mode only: confirmed issues in phases, highest severity first, each under the gate, and new round findings in new phases. The user reads them at delivery.
- Filed tracker issues: for confirmed items above the filing line, and every confirmed item in report-first mode. Under a read-only ruling, a tracker inside the repo gets nothing and those items go in the report as unfiled. The project's tracker holds them.
- The audit report: where the project keeps reports, or in the scratchpad under read-only, delivered with the confirmed list and anything filed, naming what was left unfiled. The user reads it.

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture: phases, the red-team gate, doctrine step 5's gate and its outer-loop exception, the prose-deliverable exit, delivery, and the Fallbacks table. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `/ponytail-audit` | Its posture, resolved into the simplicity lens prompt and scoped to the target area. The red team also gets its SKILL.md by path, read as data and report-only. | The hub's ponytail row for the audit lens: a manual YAGNI and dead-code read of the named area that reports and changes nothing, stated in the lens prompt. Never `/simplify` there. |
| `matts-code-review` | A two-axis report, Standards and Spec, on each fix phase's diff from the pinned fixed point, with the confirmed-list entries as its spec. | Per the hub's Fallbacks row, run `/code-review`. Or dispatch two parallel subagents, Standards and Spec. Each gets the fixed point, the spec, the diff command and the commit list. Each also gets the standards sources, and the smell baseline where its file exists. Without that file the seat uses documented standards and says so. |
| `diagnosing-bugs` | The root cause of any confirmed issue whose cause is not obvious, with evidence that goes to that fix phase's review and red team. | The hub's row: inline, repro first, regression test before the fix. |
| `improve-codebase-architecture` | Its SKILL.md text, read from the host's skill directory, as the method for an architectural refactor surfaced by the audit. | This skill's own rule: file the refactor as a tracker issue instead of rewriting mid-audit. |
| `gh` | Authenticated access to file confirmed issues on the project's tracker, returning a real issue number. Never used on a tracker inside the repo under a read-only ruling. | Check the project's conventions and ask. Failing that, carry the full list in the report and say plainly that nothing was filed. Never invent an issue number. |
| `git rev-parse` | The SHA each fix phase started from, pinned as that phase's fixed point. | SKILL.md states none: no git repo means no fixed point to pin. Stop and report it before the fix phase. |

## Cases

- `evals/fires-on-request/`: a request for a bug hunt with the doctrine loads this skill and it asks the scope questions, report-first and read-only among them, before wave 1.
