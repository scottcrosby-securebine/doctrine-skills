# Contract: doctrine-<name>

<!-- A sidecar for the people who change this skill and the skills that call it. It is never loaded into
an agent's prompt: what an agent must do belongs in SKILL.md. Replace every line in <angle brackets>. -->

## Given

- <input>: <where it comes from, and what happens when it is missing>

## Produces

- <output>: <its path or form, and who reads it next>

## Calls

<!-- Each skill or command this skill calls by name, what it expects back, and the fallback when it is
not installed. A call with no fallback is a defect. -->

| Calls | Expects back | Fallback when absent |
|---|---|---|
| `<skill>` | <what it returns> | <the fallback> |

## Cases

<!-- Scenario cases live in evals/ beside this file, one folder per case: a prompt.md and its graders
under graders/, the layout `claude plugin eval init --bare` writes for a skill folder. -->

- `evals/<case>/`: <what the case shows>
