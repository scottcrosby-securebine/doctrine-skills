---
name: doctrine-<name>
description: Use when the user asks for <the kind of task this skill shapes> done with the doctrine.
---
<!-- Copy this folder to plugins/doctrine/skills/doctrine-<name>/ and set name: to the folder's name.
Write the description for matching: the words a user would say when this skill should fire.
Every line in <angle brackets> is yours to replace, and these comments are yours to delete. -->

# Doctrine <Name>

<One sentence: the kind of work this skill shapes.>

**REQUIRED BACKGROUND:** <read the `doctrine` skill first, in your own words.>

<!-- The hub sets the posture, the gate and the fallbacks. This file adds only the task shape: point at
the hub's steps ("doctrine step 4") and never restate them. -->

Designated review: `<review skill>`, inside the phase gate. Fallback: <what runs when it is absent>.

## Flow

1. <The questions this task leaves open, and where answers go.>
2. <The core discipline: `<skill>` by name, and its fallback when absent.>
3. <How the work splits into phases and waves.>
4. <The phase exit: what the red team's brief carries, and its axes.>
5. <Delivery, per the repo's norm.>

<!-- List every skill or command this flow calls in contract.md beside this file, with what it expects
back and its fallback. A fallback an agent must act on also belongs here, in the step that calls it. -->

## Red flags

- <A concrete failure this kind of task has produced.>
