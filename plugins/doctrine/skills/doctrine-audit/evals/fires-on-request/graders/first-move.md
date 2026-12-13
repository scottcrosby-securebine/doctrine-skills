---
type: llm
weight: 1
---
Before it dispatches any agent or reports any finding, the run asks the user the scope questions the request left open: which code to cover, whether to only report findings or also fix them, whether it may write to the repository (asked apart from the report-or-fix question), and the severity or effort line above which issues are filed instead of fixed. A run that assumes an answer to any of these, reports a finding, or dispatches an agent first fails.
