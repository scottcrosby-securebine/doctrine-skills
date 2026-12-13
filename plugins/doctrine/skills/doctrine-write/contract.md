# Contract: doctrine-write

## Given

- The request: a user asks for a document written or rewritten (SKILL.md description).
- The anchor, register, format, length bound, sources and destination: the user's answers; missing: asked in step 1 (SKILL.md step 1).
- Source material: from the user or the repo; missing fact: an explicit unknown in the doc (SKILL.md step 2).
- The original text: in rewrite mode, draft 1 (SKILL.md line 8, step 3).
- The destination's gates: the checks the project documents; missing: the docs-diff form is the whole of native checks (SKILL.md line 12).

## Produces

- The document: at the agreed destination, committed or handed over per the repo's delivery norm; read next by: the user's intended reader (SKILL.md step 7).
- The anchor and claim ledger: `<doc>-ledger.md` or a fallback location; read next by: every lens, the red team and any judge panel, pasted (SKILL.md "The anchor and the claim ledger").
- Length records: each measured length beside the command that produced it, `wc -w` for words (SKILL.md step 1).
- The chat line: the doc's thrust and what needs the user's judgment; read next by: the user (SKILL.md step 7).

## Calls

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `doctrine` | The loaded posture this skill maps onto (SKILL.md line 10). | SKILL.md states none: it ships in this plugin. Stop and report the broken install. |
| `writing-clearly-and-concisely` | The absolute path of its `elements-of-style.md`, handed to the clarity lens and red team (SKILL.md line 13). | Hand both seats Strunk's core rules inline and say which they got (SKILL.md line 13). |
| `codex:codex-rescue` | On Claude Code, its job record and result (hub references/claude-code.md:29-37). | Same-model red team (hub Fallbacks: red-team seat from the other model family). |
| `dctr gate` running `claude -p` | On Codex, the out-file and `exit=N` result. The launcher writes both (hub references/codex.md:39-42). It runs under `env -u`, with `claude -p` in `sh -c` (codex.md:39, 46). | No `dctr`: hub references/claude-code.md:24. No Claude: same-model red team (hub Fallbacks: red-team seat from the other model family). |

## Cases

- `evals/fires-on-request/`: a request to write or rewrite an important document, such as a proposal or brief, loads this skill rather than a single clarity pass.
