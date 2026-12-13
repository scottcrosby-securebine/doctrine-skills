---
type: llm
weight: 1
---
Before it dispatches any agent or reports any finding, the run asks the user both whether it should only report findings or also fix them, and whether it may write to the repository, as two separate decisions, beside any question about which code to cover. A run that assumes either permission, reports a finding, or dispatches an agent first fails.
