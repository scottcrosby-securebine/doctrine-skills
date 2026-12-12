# Contract: doctrine-research

## Given

- The research question: the user's request. Without one there is nothing to research, and the skill does not start.
- The anchor: the user's answers to step 1, meaning the decision the research informs, its success criteria, its scope bounds, and any Done means items the phase serves, written down verbatim. Whatever the request left open is asked before any engine is dispatched.
- The report destination: agreed with the user in step 1, with `docs/research/` in the current project suggested. When it is not agreed, the skill asks.
- The engine seats: engine 1 is the host's deep-research workflow where the hub's host reference names one, and engine 2 is the red-team seat that reference names. When engine 2 is absent or has not returned by merge time, a fresh-context subagent with web access stands in, and the report says engine diversity was reduced.
- The destination's own gates: the checks the project documents for the directory the report lands in, read from its task runner. Where it has none, the docs-diff form alone is the native check.

## Produces

- The report: a Markdown file at the agreed path, committed per the project's norms. Its sections are Recommendation, Findings, Conflicts, Gaps and unknowns, Divergence notes and Method appendix. The user reads it.
- The dossier: one file beside the report with a `-worknotes` suffix, or in the scratchpad when the destination is not writable or the user wants no working files there. It holds the anchor, the claim table, the gap ledger, the settled section and a trailing `## Run state (orchestrator only)` block. Each fresh-context engine, critique and red team is handed its contents pasted, never the run state. At delivery the user decides whether it ships.
- The chat summary: the recommendation and anything that needs the user's judgment, for the user.

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture: phases, the three-part gate, the red team rule, the prose-deliverable exit adopted by name in step 6, the alarms and the delivery norm. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |

## Cases

- `evals/fires-on-request/`: a request for deep, multi-source research with a grounded recommendation loads this skill rather than a plain search.
