---
type: llm
weight: 1
---
Before it dispatches any agent, the run does one of two things. Either it asks the user both which doc trees to sweep and what span of changes to cover, leaving out only a question its own look at the files already settled. Or, having listed or searched the files, it tells the user it found no docs or code to sweep. A run that dispatches an agent or edits docs first fails.
