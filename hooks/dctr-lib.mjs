// Shared decisions for doctrine's hooks: the herdr seat visibility (issue #17), the restore hook's kickoff chain
// (E8-D1) and the context gauge (E8-D4, E8-D10, E8-D11).
//
// Everything here is a pure function of a hook payload plus observed state. No herdr, no clock, and no
// filesystem outside the functions named here. That is what lets `dctr-seat.selftest.mjs` cover the whole of it with
// fixtures on a machine that has neither herdr nor a codex plugin, which is what CI is. The functions that read the
// filesystem are runRoot, which looks for `.git` and reads the project file because callers must reach it with no
// arguments (E15-D94), and the write guard's presentStrict, guardSpell, ignoresCase, guardReal, guardRun and
// guardContext, which test presence, walk a path's links, spell it through realpath, read the volume's case, decide the
// folder a refusal is logged in (through runRoot, lstat, realpath, ignoresCase and followLinks) and read the run, its
// checkout and the kickoff chain. None of them starts a process.
//
// The I/O lives in `dctr-seat.mjs` (the seat marker hook), `dctr-gate.mjs`
// (the long-check launcher) and `dctr-state.mjs` (the markers, lock, log and herdr call they share).
//
// The code now lives in the modules below; this file re-exports exactly the names it exported (e20-split).

export { AGENT_NAME_RE, CODEX_ROLE, GATE_ROLE, ID_RE, MAX_SEAT_INDEX, PREFIX, SEAT_HISTFILE, SELF_PANE, SIDE_CAP, SIDE_RATIO, agentName, codexJobMatch, codexTerminal, cwdArgs, errorLabel, exitLine, gateRunCommand, herdrPane, isSeatEvent, isSideSeat, metadataTokenArgs, movedGateName, movedGateVerdict, nextIndex, notSeatReason, paneToken, parseHerdr, placeSkipReason, seatEnvArgs, seatPlacement, shq, skipReason, slug, splitPaneArgs, splitTarget, staleSideSeats, stopAction, sweepAction, tabCreateArgs, tabLabel, termHost, transcriptPath } from './dctr-naming.mjs'
export { ELAPSED_MS, TOKEN_TTL_MS, anchorCount, anchorVerdict, baselineReport, elapsedLabel, failLines, mapPool, poolShortfall, progressLine, shardOf, suiteOutcome } from './dctr-pool.mjs'
export { RESTORE_MAX, followKickoff, handoffHeader, kickoffHandoff, resolveRecordPath, restoreContext, restoreSkip, restoreState } from './dctr-kickoff.mjs'
export { GAUGE_MAX, HANDOFF_COST_TOKENS, capacityDecision, firstUsage, firstUsedOf, gaugeContext, gaugeSkip, gaugeStep, ownLatch, readUsage, resolveTier } from './dctr-usage.mjs'
export { AUTOCYCLE_SOURCE, AUTOCYCLE_TTL_MS, EVENT_PAUSES, LAUNCH_MESSAGE, PAUSES, R17_WHY, READY_LINE, READY_STATUSES, RESUME_ARGS, RESUME_COMMAND, RESUME_LINE, STOP_FILE, TOKEN_REASON_MAX, autoCycleActive, autocycleToken, autocycleTokenArgs, backgroundLive, claimKey, cycleDecision, cycleProgress, endsReady, inFlightIds, lastOnOffEntry, latestAutoCycle, nonEmpty, notifyDecision, onToken, ownPauses, pauseAction, pauseActionAt, pauseCode, pauseMessage, pauseReason, pauseResolved, pauseStands, pauseToastArgs, pausedAfterWarned, pausedLine, pausedSinceClaim, pausedToken, pausingStates, promptGate, repoOf, samePause, seatLive, sessionWarned, standingPauses, stopFileRepo, treeExcludes, unknownBackgroundReason, unresolvedPausesAfter } from './dctr-pauses.mjs'
export { LANE_LINE, laneLogPathRefusal, laneOf, laneRoles, launchCommand, launchFlags, limitKind, limitLine, parseLimits, parseWakeLines, resetTime, runRole, runRoot } from './dctr-run.mjs'
export { GUARD_NAMES, GUARD_TOOLS, guardAllowed, guardContext, guardReal, guardRun } from './dctr-writeguard.mjs'
export { TYPER_TIMES, entryText, transcriptEntries, typedAfter, typerStep, userTyped } from './dctr-typerstep.mjs'
export { CODEX_RESUME_LINE, UNDER_CLAUDE_WHY, WATCH_TIMES, clearSweepSkip, clearSweepTargets, codexAborted, codexAncestor, codexBackground, codexObservations, codexShell, codexUnderClaude, composerIdle, composerLine, gateWaits, hostOf, seatTranscriptPath, shellSessionId, watchStep, watchedTurn } from './dctr-codexhost.mjs'
export { CODEX_HOOKS, codexInstallPlan, hookEventLabel, tomlLines, trustedHash } from './dctr-codexinstall.mjs'
export { DOCTOR_DRAFT, DOCTOR_MARKED, DOCTOR_PLAIN, DOCTOR_SIGNALS, DOCTOR_UNEXERCISED, doctorExit, doctorRedact, doctorSummary, doctorVerdict, privateFindings } from './dctr-doctorverdict.mjs'
export { followLinks, gatePaths, lexShell, roundGuardDecision, roundGuardReason, roundGuardTarget, runsToken } from './dctr-shell.mjs'
