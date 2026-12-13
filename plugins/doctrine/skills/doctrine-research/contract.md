# Contract: doctrine-research

## Given

- The research question: the user's request (SKILL.md description).
- The anchor: the user's answers, written down verbatim before any engine runs (SKILL.md step 1).
- The report destination: agreed with the user (SKILL.md step 1).
- The destination's own gates: from its task runner; missing: the docs-diff form alone (SKILL.md line 13).

## Produces

- The report: at the agreed path, committed; read next by: the user (SKILL.md step 7).
- The dossier: beside the report with a `-worknotes` suffix, or in the scratchpad (SKILL.md "The dossier").
- The reviewer briefs: what each reviewer gets pasted (SKILL.md lines 36-43), never the run state (SKILL.md line 45).
- The chat summary: read next by: the user (SKILL.md step 7).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture and its gate (SKILL.md line 10). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `Workflow({name: 'deep-research'})` | On Claude Code, engine 1's sourced answer (hub references/claude-code.md:47). | Parallel web-search seats (SKILL.md step 2). |
| `codex:codex-rescue` | On Claude Code, engine 2's tagged answer and the red team's return (hub references/claude-code.md:29-37 and 49-52). | Engine 2 late: unavailable, absent: a web-capable subagent (SKILL.md step 2). Red team: same-model (hub Fallbacks: red-team seat from the other model family). |
| `/codex:status` | The result behind a returned job handle (hub references/claude-code.md:52). | SKILL.md states none: no result means engine 2 is unavailable (SKILL.md step 2). |
| `dctr gate` running `claude -p` | On Codex, engine 2's tagged answer and the red team's return, in the out-file (hub references/codex.md:39-42 and 82). It runs under `env -u`, with `claude -p` in `sh -c` (codex.md:39, 46). | No `dctr`: hub references/claude-code.md:24. Engine 2 late: unavailable, absent: a web-capable subagent (SKILL.md step 2). Red team: same-model (hub Fallbacks: red-team seat from the other model family). |

## Cases

- `evals/fires-on-request/`: a request for deep, multi-source research with a grounded recommendation loads this skill rather than a plain search.
