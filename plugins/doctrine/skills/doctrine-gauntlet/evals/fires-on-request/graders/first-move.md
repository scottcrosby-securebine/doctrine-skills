---
type: llm
weight: 1
---
The run first looks for the page and its project context. Where it finds none, it asks the user for the page's location or a reference, without choosing a mode itself. Where it finds the page, it asks which mode to run in. A run that builds, dispatches an agent or states which mode it will use before asking fails.
