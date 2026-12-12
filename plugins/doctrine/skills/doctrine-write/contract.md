# Contract: doctrine-write

## Given

- The writing request: the user asks for a document written or rewritten. Without one the skill does not start.
- The anchor: the user's words for the audience and what the reader should know or do afterward, plus any Done means items the phase serves. Asked in step 1 when the request leaves it open.
- Register, format and length: the user's step 1 answers. The length bound is recorded in one unit, words where the user names none.
- Source material: supplied by the user or found in the repo. A fact with no source becomes an explicit unknown in the doc. Web sources are used only when the user authorizes them.
- The original text: in rewrite mode, the user's existing text, which enters as draft 1 and goes to the accuracy lens and the red team for the drift diff.
- The destination: agreed in step 1. That agreement is the authorization to write there.
- The destination's own gates: the checks the project documents for where the doc lands, read from its `CLAUDE.md`, README, review doc or task runner. Where it has none, the docs-diff form alone is the native check.

## Produces

- The document: written to the agreed destination and committed per the repo's delivery norm, or handed over as a diff where the norm is patch handoff. The user's intended reader reads it.
- The anchor and claim ledger: one file beside the doc with a `-ledger` suffix, or in the project's working-notes location, or in the scratchpad. It ends in a `## Run state (orchestrator only)` block. Every lens, the red team and any judge panel get its contents pasted, never the run state. At delivery the user decides whether it ships.
- Length records: each measured length beside the exact command that produced it, kept in the ledger.
- The chat line: the doc's one-line thrust and anything that needs the user's judgment, including each refuted claim corrected in a rewrite.

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture: the three-part gate, the red team rule, the prose-deliverable exit adopted by name in step 6, simplification order and the delivery norm. | Ships in this plugin beside this skill. If it is missing the install is broken: stop and report it. |
| `writing-clearly-and-concisely` | The absolute path of its installed `elements-of-style.md`, located before dispatch, which the clarity lens and the red team are told to Read. | Hand the clarity lens and the red team Strunk's core rules inline (omit needless words, active voice, definite concrete language, one idea per paragraph), and say in the report which of the two they got. |
| `wc -w` | A word count of the named file, recorded beside the exact command so a rerun gives the same count. | Measure with another command that counts the same unit and record that exact command beside the count. |

## Cases

- `evals/fires-on-request/`: a request to write or rewrite an important document, such as a proposal or brief, loads this skill rather than a single clarity pass.
