# Contract: doctrine-<name>

A sidecar for the people who change this skill and the skills that call it. It is never loaded into an agent's prompt: what an agent must do belongs in `SKILL.md`.

## Given

What the skill is handed when it starts: the user's request, and any file, record or state it reads.

- <input>: <where it comes from, and what happens when it is missing>

## Produces

What exists when the skill is done, and where.

- <output>: <its path or form, and who reads it next>

## Calls

Each skill or command this skill calls by name, what it expects back, and the fallback when that skill or command is not installed. A call with no fallback is a defect.

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `<skill or command>` | <what this skill reads from its result> | <what runs instead> |

## Cases

Scenario cases for this skill live in `evals/` beside this file, one folder per case, each a `prompt.md` and its graders under `graders/`, the layout `claude plugin eval init --bare` writes for a skill folder.
