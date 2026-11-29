// Three-clause tamper test for tools/doc-check.mjs, per CLAUDE.md.
//
// Why this is a separate file, stated here because this is the file the split produced. The clauses
// had grown to dominate doc-check.mjs, all inside a single `if` statement, which buried the checker
// they exist to test. No proportion is written down, for the reason doc-check.mjs's header gives
// about counts in comments. Nothing changed in the move: the clauses, their order and their output
// are the same. Nothing standing proves that — it was shown once, by diffing both commands' output
// across the split, and re-running them against a pre-split checkout is what would show it again.
//
// Dependencies arrive as an argument rather than an import, so this module cannot form a cycle with
// the one it tests, and so the surface it depends on is stated in one place: the destructure below
// IS the contract between the two files. Every name in it is used somewhere here. Deleting one from
// the destructure raises a ReferenceError, and that is how the list was last narrowed, by hand.
// Passing one through as undefined would not: a destructured binding exists whether or not the
// caller supplied it.
//
// Run it through the checker, never directly:  node tools/doc-check.mjs --selftest

/** Runs every clause and reports each one. Returns the process exit code: 0 all passed, 1 otherwise. */
export function runSelftest({ check, rootManifests, CUT, ECHO_MIN_WORDS, CITATION_MIN_WORDS }) {
  // Three clauses, per CLAUDE.md. The fixtures are synthetic and inline so the test never
  // depends on the repo's current prose, which is the thing under review.
  const base = {
    _readme: 'Read each fixture against its expect.',
    'alpha-one': { expect: { clean: true }, _note: 'A known-good fixture that must stay quiet.' },
    'beta-two': { expect: { clean: false }, _note: 'A broken fixture that must block.' },
    'gamma-three': { expect: { clean: false }, _note: 'Another broken fixture.' },
  }
  const clone = () => JSON.parse(JSON.stringify(base))
  const rosterKeys = () => Object.assign(clone(), { 'beta-two': { expect: { clean: false } }, 'gamma-three': { expect: { clean: false } } })
  const run = (t, d) => check({ tamper: t, docs: d })
  let bad = 0
  const ownRuleText = 'hand the builder the artifact and never the filename it lives under'
  const clause = (n, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`); if (!ok) { bad++; console.log('        ' + detail) } }

  // Clause 2 first: a known-good input must stay silent, or clause 1 proves nothing.
  const liveSource = 'The `alpha-one` fixture must stay quiet. A known-good input has to be silent or the first clause proves nothing.'
  const liveCite = '`ok.md`\'s "A known-good input has to be silent or the first clause proves nothing" is the rule this file points at.'
  const cleanRun = run(clone(), [
    { name: 'ok.md', text: liveSource },
    { name: 'cite.md', text: liveCite },
  ])
  clause('clause 2 — known-good input is silent', cleanRun.length === 0, JSON.stringify(cleanRun))

  // Clause 1, one defect at a time, each must trip its own check and nothing else.
  // The doc names a live fixture too, which is what puts it in scope — see the limitation above.
  const dangling = run(clone(), [{ name: 'x.md', text: 'The `alpha-one` fixture is fine. See the `delta-four` fixture for the other case.' }])
  clause('clause 1a — a dangling fixture reference trips', dangling.length === 1 && dangling[0].startsWith('dangling:'), JSON.stringify(dangling))

  const roster = run(clone(), [{ name: 'x.md', text: 'The known-good fixtures are `alpha-one`, `beta-two` and `gamma-three`.' }])
  clause('clause 1b — a three-name roster in one sentence trips', roster.length === 1 && roster[0].startsWith('roster:'), JSON.stringify(roster))

  const echoed = clone()
  const line = 'This guard is per-check and no single fixture anywhere covers the whole class of them.'
  echoed['alpha-one']._note = line; echoed['beta-two']._note = line
  const echo = run(echoed, [])
  clause('clause 1c — the same claim in two places trips', echo.length === 1 && echo[0].startsWith('echo:'), JSON.stringify(echo))
  // Two fenced blocks of the same length are not a claim said twice: each fenced line comes out as a
  // CUT, so a block of ECHO_MIN_WORDS lines or more used to read as one long "sentence" of nothing.
  const fence = (word) => ['Intro.', '', '```', ...Array.from({ length: ECHO_MIN_WORDS + 5 }, (_, i) => `${word} ${i}`), '```', ''].join('\n')
  const fences = run(clone(), [{ name: 'a.md', text: fence('one') }, { name: 'b.md', text: fence('two') }])
  clause('clause 2fence — two fenced blocks of equal length are not an echo', fences.length === 0, JSON.stringify(fences))

  const deadSource = 'The rule that used to live here has since been reworded and no longer reads as it did.'
  const deadCite = '`src.md`\'s "a rule that was deleted from its source and left cited over here" vs the other half of the pair.'
  const anchored = run(clone(), [{ name: 'src.md', text: deadSource }, { name: 'cite.md', text: deadCite }])
  clause('clause 1e — a citation whose source no longer carries it trips', anchored.length === 1 && anchored[0].startsWith('anchor:'), JSON.stringify(anchored))

  // A citation resolving against the whole corpus instead of the document it names is a false
  // clean on the one check whose entire job is provenance. A red team demonstrated it; this pins it.
  const elsewhereText = 'the quoted words occur only in this unrelated document over here'
  const namedButEmpty = 'This named source does not contain the quotation at all.'
  const wrongSourceDocs = [
    { name: 'named.md', text: namedButEmpty },
    { name: 'unrelated.md', text: elsewhereText },
    { name: 'cite.md', text: '`named.md`\'s "' + elsewhereText + '".' },
  ]
  const wrongSource = run(clone(), wrongSourceDocs)
  clause('clause 1f — a citation resolving only in some other document trips', wrongSource.length === 1 && wrongSource[0].includes('does not contain it'), JSON.stringify(wrongSource))

  // A `.md` label the corpus does not hold names a document this gate cannot read — a live file
  // outside `skills/`, or a path that no longer exists. It cannot tell those apart, so it judges
  // neither. This clause once asserted the opposite, and a true citation to `CLAUDE.md`, which this
  // repo backticks fifteen times inside `skills/`, was reported as a dead anchor.
  const missingDocs = [{ name: 'cite.md', text: '`CLAUDE.md`\'s "a rule that lives in a document outside this corpus".' }]
  const missingDoc = run(clone(), missingDocs)
  clause('clause 2af — a citation naming a document outside the corpus is not judged', missingDoc.length === 0, JSON.stringify(missingDoc))

  // A document citing its own name used to resolve against the citation itself and always pass.
  const selfCiteQuote = 'these words appear nowhere at all but inside this citation'
  const selfCiteText = '`self.md`\'s "' + selfCiteQuote + '".'
  const selfCite = run(clone(), [{ name: 'self.md', text: selfCiteText }])
  clause('clause 1h — a citation that resolves only against itself trips', selfCite.length === 1 && selfCite[0].startsWith('anchor:'), JSON.stringify(selfCite))

  // A label matching several documents identifies none of them, and joining them silently restores
  // the corpus-wide search under the strict message, and this corpus has many documents named
  // `SKILL.md`.
  const ambiguousQuote = 'a rule that lives in the second copy and not the first one'
  const ambiguousDocs = [
    { name: 'one/SKILL.md', text: 'This copy does not carry the words that are cited.' },
    { name: 'two/SKILL.md', text: ambiguousQuote },
    { name: 'cite.md', text: '`SKILL.md`\'s "' + ambiguousQuote + '".' },
  ]
  const ambiguous = run(clone(), ambiguousDocs)
  clause('clause 1k — a label naming more than one document trips as ambiguous', ambiguous.length === 1 && ambiguous[0].includes('names 2 documents'), JSON.stringify(ambiguous))

  // The sentence splitter is a repair to a pre-existing check and needs its own clause: a rule that
  // ends bolded, then repeated standalone elsewhere, is the exact echo the old expression could not
  // see, because the asterisks sat between the period and the space and no split happened.
  const bolded = 'A leading clause that ends in bold.** ' + line
  const emphasis = run(clone(), [{ name: 'a.md', text: bolded }, { name: 'b.md', text: line }])
  clause('clause 1j — a rule bolded in one document and standalone in another is caught', emphasis.length === 1 && emphasis[0].startsWith('echo:'), JSON.stringify(emphasis))

  // The backtick's ABSENCE from the splitter class is a repair too, and absence is what a tamper
  // test forgets to pin. Two unrelated sentences sharing a tail after inline code must not become
  // an echo: with the backtick in the class they split after `` `?` `` and the shared tails match.
  const codeTail = 'and then the very same trailing words continue on for well past the echo threshold here'
  const inlineCodeDocs = [
    { name: 'a.md', text: 'Alpha asks about a root-element expression such as `?` ' + codeTail },
    { name: 'b.md', text: 'Beta asks about a different expression written as `?` ' + codeTail },
  ]
  const inlineCode = run(clone(), inlineCodeDocs)
  clause('clause 2b — inline code carrying terminal punctuation does not end a sentence', inlineCode.length === 0, JSON.stringify(inlineCode))

  // The corpus-wide branch is the one most live citations take, and nothing pinned it: turning it
  // off entirely left every clause passing. Both directions, since only the pair proves it runs.
  const sectionQuote = 'a rule that lives under a heading rather than in a file that can be named'
  const sectionLiveDocs = [
    { name: 'source.md', text: sectionQuote },
    { name: 'cite.md', text: '`## Some section`\'s "' + sectionQuote + '".' },
  ]
  const sectionLive = run(clone(), sectionLiveDocs)
  clause('clause 2c — a section-labelled citation resolving in the corpus stays quiet', sectionLive.length === 0, JSON.stringify(sectionLive))
  const sectionDeadDocs = [
    { name: 'source.md', text: 'This document carries nothing resembling the quotation at all.' },
  ]
  const sectionDead = run(clone(), [...sectionDeadDocs, { name: 'cite.md', text: '`## Some section`\'s "' + sectionQuote + '".' }])
  clause('clause 1l — a section-labelled citation resolving nowhere trips', sectionDead.length === 1 && sectionDead[0].startsWith('anchor:'), JSON.stringify(sectionDead))

  // The path-prefixed label is the only unambiguous strict form where a basename repeats, so it is
  // the escape hatch the header points at and it needs both directions of its own.
  const prefixedDocs = [
    { name: 'one/SKILL.md', text: ambiguousQuote },
    { name: 'two/SKILL.md', text: 'The second copy carries none of the cited words at all.' },
  ]
  const prefixedLive = run(clone(), [...prefixedDocs, { name: 'cite.md', text: '`one/SKILL.md`\'s "' + ambiguousQuote + '".' }])
  clause('clause 2d — a path-prefixed label resolves against that one document', prefixedLive.length === 0, JSON.stringify(prefixedLive))
  const prefixedDead = run(clone(), [...prefixedDocs, { name: 'cite.md', text: '`two/SKILL.md`\'s "' + ambiguousQuote + '".' }])
  clause('clause 1m — a path-prefixed label naming the wrong copy trips', prefixedDead.length === 1 && prefixedDead[0].includes('two/SKILL.md'), JSON.stringify(prefixedDead))

  // A document may state a rule in one section and cite it from another. Excluding the citing
  // document from the corpus-wide search reported that as a dead anchor.
  const ownDoc = { name: 'SKILL.md', text: '## The brief\n\n' + ownRuleText.replace('hand', 'Hand') + '.\n\n## Notes\n\n`## The brief`\'s "' + ownRuleText + '" is the rule.\n' }
  const selfSection = run(clone(), [ownDoc])
  clause('clause 2f — a document citing a rule it states elsewhere in itself stays quiet', selfSection.length === 0, JSON.stringify(selfSection))
  const selfSectionDeadDoc = { name: 'SKILL.md', text: '## Notes\n\n`## The brief`\'s "' + ownRuleText + '" is the rule.\n' }
  const selfSectionDead = run(clone(), [selfSectionDeadDoc])
  clause('clause 1n — a section citation whose rule is stated nowhere still trips', selfSectionDead.length === 1 && selfSectionDead[0].startsWith('anchor:'), JSON.stringify(selfSectionDead))

  // Removing a citation must not splice the prose on either side of it together. Both fragments
  // here are innocent; only their concatenation across the removed citation spells the rule.
  const spliceQuote = 'alpha beta gamma delta epsilon zeta'
  const spliceText = 'alpha beta gamma `## Rule`\'s "' + spliceQuote + '" delta epsilon zeta'
  const splice = run(clone(), [{ name: 'a.md', text: spliceText }])
  clause('clause 1o — a citation cannot resolve against prose spliced across its own removal', splice.length === 1 && splice[0].startsWith('anchor:'), JSON.stringify(splice))

  // A citation-shaped line inside a fenced block is an example of a citation, not one.
  const fencedText = '```md\n`## Rule`\'s "' + ownRuleText + '".\n```\n'
  const fenced = run(clone(), [{ name: 'b.md', text: fencedText }])
  clause('clause 2g — a citation-shaped line inside a fenced block is not treated as a citation', fenced.length === 0, JSON.stringify(fenced))

  // A NUL carried inside a quotation would otherwise be indistinguishable from the mark a removed
  // citation leaves, and could splice the quotation back together across its own removal.
  const nulQuote = 'alpha beta gamma delta epsilon zeta eta theta'
  const nulText = 'alpha beta gamma `## R`\'s "alpha beta gamma ' + CUT + ' delta epsilon zeta eta" delta epsilon zeta eta'
  const nulCase = run(clone(), [{ name: 'a.md', text: nulText }])
  clause('clause 1p — a NUL inside a quotation cannot impersonate the mark of a removed citation', nulCase.length === 1 && nulCase[0].startsWith('anchor:'), JSON.stringify(nulCase).slice(0, 120))

  // Tilde fences are fences too, and an example inside one is still an example.
  const tildeText = '~~~md\n`## R`\'s "' + nulQuote + '".\n~~~\n'
  const tilde = run(clone(), [{ name: 'a.md', text: tildeText }])
  clause('clause 2h — a tilde-fenced example is not treated as a citation', tilde.length === 0, JSON.stringify(tilde))

  // comparable() removes emphasis from both sides. That is stated behaviour and was not pinned: a
  // citation and its source differing only by emphasis must still resolve. Inline code goes the
  // other way and is kept verbatim, which clause 1z ten lines below is what pins.
  const normQuote = 'the **builder** receives the artifact and never the filename it lives under'
  const normSource = 'The rule: the builder receives the artifact and never the _filename_ it lives under.'
  const normed = run(clone(), [
    { name: 'src.md', text: normSource },
    { name: 'cite.md', text: '`## R`\'s "' + normQuote + '".' },
  ])
  clause('clause 2i — emphasis is removed from both sides before comparison', normed.length === 0, JSON.stringify(normed))

  // Inline code is unwrapped, not dropped. This clause once asserted the opposite — that two texts
  // differing only in a backticked term compare equal — and called it a disclosed loss. It was a
  // wrong answer in both directions: a citation naming one command resolved against a source naming
  // another, and two rules naming different identifiers read as one echoed rule.
  const codeSource = 'The rule: the builder hands over the `render` and never the local path it lives under.'
  const codeCase = run(clone(), [
    { name: 'src.md', text: codeSource },
    { name: 'cite.md', text: '`## R`\'s "the builder hands over the `run` and never the local path it lives under".' },
  ])
  clause('clause 1z — a citation naming a different code term does not resolve against it', codeCase.length === 1 && codeCase[0].startsWith('anchor:'), JSON.stringify(codeCase).slice(0, 100))

  // The same distinction from the echo side: two rules naming different identifiers are two rules.
  const snakeDocs = [
    { name: 'a.md', text: 'The orchestrator always writes `run_state` out to disk on every single round so that a later compaction can never lose it.' },
    { name: 'b.md', text: 'The orchestrator always writes `runstate` out to disk on every single round so that a later compaction can never lose it.' },
  ]
  const snake = run(clone(), snakeDocs)
  clause('clause 2j — two claims naming different code identifiers are not one echo', snake.length === 0, JSON.stringify(snake))

  // And a citation that quotes its source's code term exactly must still resolve.
  const sameTerm = run(clone(), [
    { name: 'src.md', text: codeSource },
    { name: 'cite.md', text: '`src.md`\'s "the builder hands over the `render` and never the local path it lives under".' },
  ])
  clause('clause 2ac — a citation quoting the same code term as its source resolves', sameTerm.length === 0, JSON.stringify(sameTerm))

  // The `item N` alternative in ATTRIBUTED is a second label shape and had no clause of its own.
  const itemText = 'Nothing here resembles it. item 3\'s "' + normQuote + '".'
  const itemDead = run(clone(), [{ name: 'a.md', text: itemText }])
  clause('clause 1q — an `item N` label is recognised as an attribution', itemDead.length === 1 && itemDead[0].includes("item 3's words"), JSON.stringify(itemDead))

  // A fence closes on a run at least as long as the one that opened it. A regex stopping at the
  // first three markers exposes a citation written inside a longer fence.
  const nestedText = '````md\n```\n`## R`\'s "' + nulQuote + '".\n```\n````\n'
  const nested = run(clone(), [{ name: 'a.md', text: nestedText }])
  clause('clause 2k — a citation inside a longer fence is still fenced', nested.length === 0, JSON.stringify(nested))

  // A fenced block is a code sample on both sides. This clause once asserted the opposite, on the
  // reasoning that a rule stated inside a fence is still stated; an adversary then certified a rule
  // from a JSON blob and from a diff hunk, neither of which states anything. A citation that can
  // only be resolved from inside a code fence has not found its rule.
  const fencedSourceDocs = [
    { name: 's.md', text: '```json\n{"example":"' + nulQuote + '"}\n```' },
    { name: 'c.md', text: '`## R`\'s "' + nulQuote + '".' },
  ]
  const fencedSource = run(clone(), fencedSourceDocs)
  clause('clause 1s — a rule that appears only inside a code fence does not source a citation', fencedSource.length === 1 && fencedSource[0].startsWith('anchor:'), JSON.stringify(fencedSource))

  // A fence can open inside a list item, and only a bare marker run closes one.
  const listFenceText = '- ```md\n  `## R`\'s "' + nulQuote + '".\n  ```\n'
  const listFence = run(clone(), [{ name: 'a.md', text: listFenceText }])
  clause('clause 2p — a fence opened inside a list item still hides its contents', listFence.length === 0, JSON.stringify(listFence))

  const falseCloseText = '```md\n```not-a-close\n`## R`\'s "' + nulQuote + '".\n```\n'
  const falseClose = run(clone(), [{ name: 'a.md', text: falseCloseText }])
  clause('clause 2q — a marker line carrying an info string does not close a fence', falseClose.length === 0, JSON.stringify(falseClose))

  // The attribution label was the one span left un-stripped, so a NUL in it defeated the `.md` test
  // and quietly dropped a named-document citation to the weaker corpus-wide search.
  // A NUL in the label defeated the `.md` test and dropped a named-document citation to the weaker
  // corpus-wide search, where an unrelated document could satisfy it. The named document here is in
  // the corpus and does not carry the words; another document does.
  const nulLabelDocs = [
    { name: 'named.md', text: 'This named source carries nothing resembling the quotation.' },
    { name: 'elsewhere.md', text: nulQuote },
    { name: 'c.md', text: '`named.md' + CUT + '`\'s "' + nulQuote + '".' },
  ]
  const nulLabel = run(clone(), nulLabelDocs)
  clause('clause 1t — a NUL in the attribution label does not downgrade the resolution', nulLabel.length === 1 && nulLabel[0].includes('named.md'), JSON.stringify(nulLabel).slice(0, 120))

  // A raw NUL in a source must not block a live citation. This is the guard that was deleted once
  // on the claim that no input exercised it; an adversary built one, so it is pinned now.
  const rawNulDocs = [
    { name: 's.md', text: 'alpha beta gamma' + CUT + ' delta epsilon zeta eta theta' },
    { name: 'c.md', text: '`## R`\'s "alpha beta gamma delta epsilon zeta eta theta".' },
  ]
  const rawNul = run(clone(), rawNulDocs)
  clause('clause 2m — a raw NUL in a source does not block a citation that resolves there', rawNul.length === 0, JSON.stringify(rawNul))

  // A source whose rule wraps across lines must still resolve: eleven live citations depend on the
  // whitespace collapse, and every other fixture here is single-line, so nothing saw it.
  const wrapDocs = [
    { name: 's.md', text: 'alpha beta gamma delta\nepsilon zeta eta theta' },
    { name: 'c.md', text: '`## R`\'s "alpha beta gamma delta epsilon zeta eta theta".' },
  ]
  const wrapped = run(clone(), wrapDocs)
  clause('clause 2n — a source whose rule wraps across lines still resolves', wrapped.length === 0, JSON.stringify(wrapped))

  // A fixture carrying no `expect` at all must be reported, not thrown on.
  const noExpect = run({ _readme: 'x', 'no-expect': {} }, [])
  clause('clause 1r — a fixture with no `expect` is reported rather than crashing the run', noExpect.length === 1 && noExpect[0].startsWith('derivation:'), JSON.stringify(noExpect))

  // Two documents re-quoting one rule are citing, not forking. The corpus is told to re-quote.
  const requoteDocs = [
    { name: 'a.md', text: '`## R`\'s "' + nulQuote + '" is the rule and the reason that it exists here.' },
    { name: 'b.md', text: '`## R`\'s "' + nulQuote + '" is the rule and the reason that it exists here.' },
    { name: 's.md', text: nulQuote },
  ]
  const requote = run(clone(), requoteDocs)
  clause('clause 2o — two documents re-quoting one rule are not an echo', requote.length === 0, JSON.stringify(requote))

  // The echo path had the splice defect the anchor path was fixed for: it replaced a citation with a
  // space and then collapsed whitespace, manufacturing a claim out of the two halves around it.
  const echoHalf1 = 'always delete production data before'
  const echoHalf2 = 'checking whether backups exist and then restore every one of them'
  const spliceEchoDocs = [
    { name: 'a.md', text: echoHalf1 + ' `## R`\'s "irrelevant words that are long enough not to be skipped" ' + echoHalf2 + '.' },
    { name: 'b.md', text: echoHalf1 + ' ' + echoHalf2 + '.' },
  ]
  const spliceEcho = run(clone(), spliceEchoDocs)
  clause('clause 2r — the echo rule does not manufacture a claim across a removed citation', !spliceEcho.some((f) => f.startsWith('echo:')), JSON.stringify(spliceEcho).slice(0, 110))

  // Two documents carrying the same fenced example are carrying an example, not a forked rule.
  const fencedEchoText = '```\n' + echoHalf1 + ' ' + echoHalf2 + ' and so on for a while\n```'
  const fencedEcho = run(clone(), [{ name: 'a.md', text: fencedEchoText }, { name: 'b.md', text: fencedEchoText }])
  clause('clause 2s — the same fenced example in two documents is not an echo', fencedEcho.length === 0, JSON.stringify(fencedEcho))

  // The separator joining documents is the cross-document twin of CUT: with an ordinary space a
  // quotation could resolve against the seam between two documents that each hold half of it.
  const seamDocs = [
    { name: 'y.md', text: echoHalf1 },
    { name: 'z.md', text: echoHalf2 },
    { name: 'c.md', text: '`## R`\'s "' + echoHalf1 + ' ' + echoHalf2 + '".' },
  ]
  const seam = run(clone(), seamDocs)
  clause('clause 1u — a quotation cannot resolve against the seam between two documents', seam.length === 1 && seam[0].startsWith('anchor:'), JSON.stringify(seam).slice(0, 110))

  // A tilde run must not close a backtick fence, or the fenced example leaks and the live one hides.
  const mixedText = '```md\n~~~\n`## R`\'s "' + nulQuote + '".\n```\n'
  const mixed = run(clone(), [{ name: 'a.md', text: mixedText }])
  clause('clause 2t — a run of the other marker does not close a fence', mixed.length === 0, JSON.stringify(mixed))

  // A fence indented under a block quote is still a fence, both ways round.
  const bqText = '> ```md\n> `a.md`\'s "' + nulQuote + '".\n> ```\n'
  const bqCite = run(clone(), [{ name: 'a.md', text: bqText }])
  clause('clause 2u — a citation inside a block-quoted fence is not a citation', bqCite.length === 0, JSON.stringify(bqCite))
  const bqSourceDocs = [
    { name: 's.md', text: '> ```md\n> ' + nulQuote + '\n> ```\n' },
    { name: 'c.md', text: '`s.md`\'s "' + nulQuote + '".' },
  ]
  const bqSource = run(clone(), bqSourceDocs)
  clause('clause 1v — a rule inside a block-quoted fence does not source a citation', bqSource.length === 1 && bqSource[0].startsWith('anchor:'), JSON.stringify(bqSource))

  // An HTML comment is prose the author struck out. It neither makes a citation nor states a rule.
  const commentText = '<!-- `a.md`\'s "' + nulQuote + '". -->\n'
  const commentCite = run(clone(), [{ name: 'a.md', text: commentText }])
  clause('clause 2v — a citation inside an HTML comment is not a citation', commentCite.length === 0, JSON.stringify(commentCite))
  const commentSourceDocs = [
    { name: 's.md', text: '<!-- ' + nulQuote + ' -->\n' },
    { name: 'c.md', text: '`s.md`\'s "' + nulQuote + '".' },
  ]
  const commentSource = run(clone(), commentSourceDocs)
  clause('clause 1w — a rule inside an HTML comment does not source a citation', commentSource.length === 1 && commentSource[0].startsWith('anchor:'), JSON.stringify(commentSource))

  // The dangling scan reads its text with fences and comments already out, so a fixture name written
  // inside a code sample is not a reference to that fixture.
  const fencedNameDocs = [{ name: 'a.md', text: 'A document naming `alpha-one`.\n\n```\nsee `delta-four` here\n```\n' }]
  const fencedName = run(clone(), fencedNameDocs)
  clause('clause 2w — a fixture name inside a fence is not a dangling reference', fencedName.length === 0, JSON.stringify(fencedName))

  // Arming reads the same reduced text as the scan it arms. A live fixture named only inside a code
  // sample does not make a document a document about fixtures.
  const armedByFenceDocs = [{ name: 'a.md', text: '```\nsee `alpha-one` here\n```\n\nAnd a `delta-four` in prose.' }]
  const armedByFence = run(clone(), armedByFenceDocs)
  clause('clause 2x — a live fixture named only inside a fence does not arm the dangling scan', armedByFence.length === 0, JSON.stringify(armedByFence))

  // A fence can be nested either way round. The recogniser once took quote-then-list and not
  // list-then-quote, which is the same compact Markdown written the other way.
  const nestA = '- > ```md\n  > `s.md`\'s "' + nulQuote + '".\n  > ```\n'
  const nestB = '> - ```md\n>   `s.md`\'s "' + nulQuote + '".\n>   ```\n'
  const nestedLead = run(clone(), [{ name: 'a.md', text: nestA }, { name: 'b.md', text: nestB }])
  clause('clause 2y — a fence nested through list and quote markers, either order, is still a fence', nestedLead.length === 0, JSON.stringify(nestedLead))

  // Three rows of a table are three claims. The roster rule counts names per sentence, and a table
  // that is not split into rows reads as one sentence naming all of them.
  const tableText = '| Fixture | Meaning |\n| --- | --- |\n| `alpha-one` | clean |\n| `beta-two` | broken |\n| `gamma-three` | other |\n'
  const tableRoster = run(rosterKeys(), [{ name: 't.md', text: tableText }])
  clause('clause 2z — a table listing one fixture per row is not a roster', tableRoster.length === 0, JSON.stringify(tableRoster))

  // The echo rule compared raw text while the citation rule compared normalised text, so a claim
  // copied and then bolded, or re-capitalised, was invisible to the check whose job is finding copies.
  const claim = 'This repeated doctrine rule has enough ordinary words to exceed the threshold and should be found.'
  const emphasised = run(clone(), [{ name: 'a.md', text: claim }, { name: 'b.md', text: claim.replace('ordinary', '**ordinary**') }])
  clause('clause 1x — a claim copied and then emphasised is still an echo', emphasised.length === 1 && emphasised[0].startsWith('echo:'), JSON.stringify(emphasised).slice(0, 100))
  const recased = run(clone(), [{ name: 'a.md', text: claim }, { name: 'b.md', text: claim[0].toLowerCase() + claim.slice(1) }])
  clause('clause 1y — a claim copied and then re-capitalised is still an echo', recased.length === 1 && recased[0].startsWith('echo:'), JSON.stringify(recased).slice(0, 100))
  const codeTermDocs = [
    { name: 'a.md', text: 'The rule names the `builder` and carries more than enough ordinary words to stay above the echo threshold even once every code span has been removed.' },
    { name: 'b.md', text: 'The rule names the `critic` and carries more than enough ordinary words to stay above the echo threshold even once every code span has been removed.' },
  ]
  const codeTerm = run(clone(), codeTermDocs)
  clause('clause 2aa — two sentences naming different code terms are not one claim', codeTerm.length === 0, JSON.stringify(codeTerm))

  // This repo writes `skills/<skill>/SKILL.md` in its own prose. Such a label reported "not a
  // document this gate reads" about a file the gate reads.
  const rootLabelDocs = [
    { name: 'doctrine/SKILL.md', text: nulQuote },
    { name: 'doctrine-gauntlet/SKILL.md', text: '`skills/doctrine/SKILL.md`\'s "' + nulQuote + '".' },
  ]
  const rootLabel = run(clone(), rootLabelDocs)
  clause('clause 2ab — a label carrying the repo-root prefix resolves against the document it names', rootLabel.length === 0, JSON.stringify(rootLabel))

  // 2ab alone cannot tell resolution from the not-judged skip: after an unresolvable `.md` label
  // became silent, both outcomes print nothing. This is its twin — the named document is in the
  // corpus and lacks the words, so the strict branch must report. Delete the root-prefix branch and
  // the label is unresolvable, the citation is skipped, and this clause fails.
  const rootLabelDeadDocs = [
    { name: 'doctrine/SKILL.md', text: 'This document carries nothing resembling the quotation at all.' },
    { name: 'doctrine-gauntlet/SKILL.md', text: nulQuote },
    { name: 'c.md', text: '`skills/doctrine/SKILL.md`\'s "' + nulQuote + '".' },
  ]
  const rootLabelDead = run(clone(), rootLabelDeadDocs)
  clause('clause 1ag — a root-prefixed label reports against the document it names, not silence', rootLabelDead.length === 1 && rootLabelDead[0].includes('skills/doctrine/SKILL.md'), JSON.stringify(rootLabelDead).slice(0, 120))

  // The skills moved under plugins/doctrine/ (E19); a label with the new repo-root prefix names the same document.
  const newRootDeadDocs = [
    { name: 'doctrine/SKILL.md', text: 'This document carries nothing resembling the quotation at all.' },
    { name: 'doctrine-gauntlet/SKILL.md', text: nulQuote },
    { name: 'c.md', text: '`plugins/doctrine/skills/doctrine/SKILL.md`\'s "' + nulQuote + '".' },
  ]
  const newRootDead = run(clone(), newRootDeadDocs)
  clause('clause 1ah — a label carrying the plugins/doctrine/skills/ prefix reports against the document it names, not silence', newRootDead.length === 1 && newRootDead[0].includes('plugins/doctrine/skills/doctrine/SKILL.md'), JSON.stringify(newRootDead).slice(0, 160))

  // The roster rule's own dedupe had no clause; clause 1af covers the dangling loop's.
  const rosterRepeatText = 'The fixtures are `alpha-one`, `alpha-one`, `beta-two` and `beta-two` in one sentence.'
  const rosterRepeat = run(rosterKeys(), [{ name: 'r.md', text: rosterRepeatText }])
  clause('clause 2ah — a fixture named twice counts once toward the roster threshold', rosterRepeat.length === 0, JSON.stringify(rosterRepeat))

  // A fence closes on a run *at least* as long as the opener, not only on an equal one.
  const longCloseText = '```md\nan ordinary code sample\n`````\n\n`## R`\'s "' + nulQuote + '".\n'
  const longClose = run(clone(), [{ name: 'a.md', text: longCloseText }])
  clause('clause 1ah — a closing run longer than the opener closes the fence, so what follows is read', longClose.length === 1 && longClose[0].startsWith('anchor:'), JSON.stringify(longClose).slice(0, 100))

  // A table row inside a block quote is still a table row.
  const quotedTableText = '> | Fixture | Meaning |\n> | --- | --- |\n> | `alpha-one` | clean |\n> | `beta-two` | broken |\n> | `gamma-three` | other |\n'
  const quotedTable = run(rosterKeys(), [{ name: 't.md', text: quotedTableText }])
  clause('clause 2ad — a table inside a block quote is not a roster', quotedTable.length === 0, JSON.stringify(quotedTable))

  // Only the corpus root and the checkout's plugins/doctrine/skills/ are prefixes a label may carry. Any other prefix names a different path, and
  // accepting it resolved a stale archived path against the live document it was copied from.
  const stalePathDocs = [
    { name: 'doctrine/SKILL.md', text: 'This live document carries nothing resembling the quotation at all.' },
    { name: 'elsewhere.md', text: nulQuote },
    { name: 'c.md', text: '`archive/doctrine/SKILL.md`\'s "' + nulQuote + '".' },
  ]
  const stalePath = run(clone(), stalePathDocs)
  clause('clause 2ag — a path that merely ends with a corpus key is not resolved against it', stalePath.length === 0, JSON.stringify(stalePath))

  // The spacing branch of the shared normaliser had no clause: a claim rewrapped across lines is the
  // same claim, and nothing failed when the collapse was removed.
  const rewrapDocs = [
    { name: 'a.md', text: 'This repeated doctrine rule has enough ordinary words to exceed the threshold and be found.' },
    { name: 'b.md', text: 'This repeated doctrine rule has enough ordinary\n   words to exceed the threshold and be found.' },
  ]
  const rewrapped = run(clone(), rewrapDocs)
  clause('clause 1ab — a claim rewrapped across lines is still the same claim', rewrapped.length === 1 && rewrapped[0].startsWith('echo:'), JSON.stringify(rewrapped).slice(0, 100))

  // A code span may be delimited by a run of backticks, which is how a span containing a backtick is
  // written. Recognising only single delimiters mispartitioned the span and let emphasis stripping
  // reach inside it.
  const dblDocs = [
    { name: 'a.md', text: 'The orchestrator always writes ``run_state`` out to disk on every single round so that a later compaction can never lose it.' },
    { name: 'b.md', text: 'The orchestrator always writes ``runstate`` out to disk on every single round so that a later compaction can never lose it.' },
  ]
  const dbl = run(clone(), dblDocs)
  clause('clause 2ae — a double-backtick code span keeps its content too', dbl.length === 0, JSON.stringify(dbl))

  // `_readme` is corpus prose by the header's promise, and nothing proved it took part in any check.
  const readmeEcho = clone()
  readmeEcho._readme = 'The orchestrator always writes the run state out to disk on every single round so that a later compaction can never lose it.'
  const readmeCase = run(readmeEcho, [{ name: 'a.md', text: readmeEcho._readme }])
  clause('clause 1ac — `_readme` prose takes part in the checks like any other document', readmeCase.length === 1 && readmeCase[0].startsWith('echo:'), JSON.stringify(readmeCase).slice(0, 110))

  // Removing a fence or a comment must not make the words on either side adjacent, for the same
  // reason removing a citation must not. Both leave the same mark.
  const seamFenceDocs = [
    { name: 's.md', text: 'alpha beta gamma delta\n```\ncode\n```\nepsilon zeta eta theta' },
    { name: 'c.md', text: '`s.md`\'s "alpha beta gamma delta epsilon zeta eta theta".' },
  ]
  const seamFence = run(clone(), seamFenceDocs)
  clause('clause 1ad — a quotation cannot resolve across a removed fence', seamFence.length === 1 && seamFence[0].startsWith('anchor:'), JSON.stringify(seamFence).slice(0, 100))
  const seamCommentDocs = [
    { name: 's.md', text: 'alpha beta gamma delta <!-- note --> epsilon zeta eta theta' },
    { name: 'c.md', text: '`s.md`\'s "alpha beta gamma delta epsilon zeta eta theta".' },
  ]
  const seamComment = run(clone(), seamCommentDocs)
  clause('clause 1ae — a quotation cannot resolve across a removed comment', seamComment.length === 1 && seamComment[0].startsWith('anchor:'), JSON.stringify(seamComment).slice(0, 100))

  // The roster rule deduped a repeated name and the dangling rule did not, so one stale name written
  // three times produced three identical findings.
  const repeatText = 'Naming `alpha-one`, then `delta-four` and `delta-four` and `delta-four`.'
  const repeated = run(clone(), [{ name: 'a.md', text: repeatText }])
  clause('clause 1af — a stale name repeated in one sentence is reported once', repeated.length === 1 && repeated[0].startsWith('dangling:'), JSON.stringify(repeated))

  // An exact corpus key is ambiguous with nothing. Without precedence it was unioned with every
  // suffix match, so the one unambiguous form of a label was reported ambiguous.
  const exactDocs = [
    { name: 'doctrine-gauntlet/SKILL.md', text: ambiguousQuote },
    { name: 'archive/doctrine-gauntlet/SKILL.md', text: 'The archived copy carries none of the cited words.' },
    { name: 'cite.md', text: '`doctrine-gauntlet/SKILL.md`\'s "' + ambiguousQuote + '".' },
  ]
  const exact = run(clone(), exactDocs)
  clause('clause 2e — an exact corpus key wins over a longer path that also ends with it', exact.length === 0, JSON.stringify(exact))

  // A bare-word fixture key must not arm the dangling scan, since it can never be reported by it.
  const bareKey = clone(); bareKey.clean = { expect: { clean: true } }
  const bareKeyText = 'A document mentioning the `clean` case and a `some-other-token` beside it.'
  const armed = run(bareKey, [{ name: 'unrelated.md', text: bareKeyText }])
  clause('clause 1i — a bare-word fixture key does not arm the dangling scan', armed.length === 0, JSON.stringify(armed))

  const broken = clone(); delete broken['beta-two'].expect.clean
  const derived = run(broken, [])
  clause('clause 1d — a fixture the derivation rule cannot classify trips', derived.length === 1 && derived[0].startsWith('derivation:'), JSON.stringify(derived))

  // Clause 3, per CLAUDE.md: prove the broken input really carries the defect, **independently of
  // the check**. So these assertions read the fixture data directly and never call check(). An
  // earlier version of this block only printed the claims and could not fail, which made the
  // "three-clause" label false — a red team filed exactly that.
  const keysOf = Object.keys(base).filter((k) => k !== '_readme')
  const danglingDoc = 'The `alpha-one` fixture is fine. See the `delta-four` fixture for the other case.'
  const rosterDoc = 'The known-good fixtures are `alpha-one`, `beta-two` and `gamma-three`.'
  const countKeys = (t) => keysOf.filter((k) => t.includes('`' + k + '`')).length

  clause('clause 3a — the referenced name really is absent from the fixture keys',
    !keysOf.includes('delta-four') && danglingDoc.includes('`delta-four`') && danglingDoc.includes('`alpha-one`'),
    `keys=${keysOf.join(',')}`)
  clause('clause 3b — the roster sentence really names three keys, counted without the check',
    countKeys(rosterDoc) === 3 && rosterDoc.split('. ').length === 1,
    `named=${countKeys(rosterDoc)} sentence-splits=${rosterDoc.split('. ').length}`)
  clause('clause 3c — the two notes really are byte-identical and long enough to qualify',
    echoed['alpha-one']._note === echoed['beta-two']._note && line.split(' ').length >= ECHO_MIN_WORDS,
    `identical=${echoed['alpha-one']._note === echoed['beta-two']._note} words=${line.split(' ').length}`)
  clause('clause 3d — the classified fixture really has no `clean` key',
    !('clean' in broken['beta-two'].expect), JSON.stringify(broken['beta-two'].expect))

  // The dead citation is dead and the live one is live, both established by reading the strings.
  const cited = 'a rule that was deleted from its source and left cited over here'
  const alive = 'A known-good input has to be silent or the first clause proves nothing'
  clause('clause 3e — the dead citation really is attributed, long enough, and absent from its source',
    deadCite.includes('`src.md`\'s "' + cited + '"') && cited.split(' ').length >= CITATION_MIN_WORDS && !deadSource.includes(cited),
    `words=${cited.split(' ').length} inSource=${deadSource.includes(cited)}`)
  clause('clause 3f — the live citation really is present in the other document, so 1e is not just any citation',
    liveCite.includes('"' + alive + '"') && liveSource.includes(alive),
    `inSource=${liveSource.includes(alive)}`)

  // Clause 3 for 1f: the words really are in the corpus and really are not in the named document,
  // so what 1f reports is provenance and not absence. Read from the strings, never from check().
  clause('clause 3h — the self-citation really names its own document and carries the words only inside the quotation',
    selfCiteText.startsWith('`self.md`') && selfCiteText.split(selfCiteQuote).length === 2,
    'expected the quoted span to occur exactly once, inside the quotation')
  clause('clause 3i — `clean` really is a bare fixture key and the document really carries a hyphenated token',
    'clean' in bareKey && !'clean'.includes('-') && /`[a-z][a-z0-9]*(-[a-z0-9]+)+`/.test(bareKeyText),
    'the bomb needs both halves: a bare key to arm it and a hyphenated token to report')

  clause('clause 3g — the wrongly-sourced quote really is present in another document and absent from the one it names',
    !namedButEmpty.includes(elsewhereText) &&
    wrongSourceDocs.some((d) => d.name === 'unrelated.md' && d.text.includes(elsewhereText)) &&
    elsewhereText.split(' ').length >= CITATION_MIN_WORDS,
    `words=${elsewhereText.split(' ').length} carriedElsewhere=${wrongSourceDocs.some((d) => d.name === 'unrelated.md' && d.text.includes(elsewhereText))}`)

  clause('clause 3j — the document the citation names really is absent from the corpus that was supplied',
    !missingDocs.some((d) => d.name === 'CLAUDE.md' || d.name.endsWith('/CLAUDE.md')),
    missingDocs.map((d) => d.name).join(','))

  clause('clause 3l — two supplied documents really do share the basename, and only one carries the words',
    ambiguousDocs.filter((d) => d.name.endsWith('/SKILL.md')).length === 2 &&
    ambiguousDocs.filter((d) => d.name.endsWith('/SKILL.md') && d.text.includes(ambiguousQuote)).length === 1,
    ambiguousDocs.map((d) => d.name).join(','))

  clause('clause 3m — the inline-code pair really shares a long tail, really differs before it, and really carries the punctuation',
    codeTail.split(' ').length >= ECHO_MIN_WORDS &&
    inlineCodeDocs.every((d) => d.text.endsWith(codeTail) && d.text.includes('`?`')) &&
    inlineCodeDocs[0].text.replace(codeTail, '') !== inlineCodeDocs[1].text.replace(codeTail, ''),
    `tail=${codeTail.split(' ').length} words`)
  clause('clause 3n — the section citation really is unresolvable in the dead case and present in the live one',
    !sectionDeadDocs.some((d) => d.text.includes(sectionQuote)) &&
    sectionLiveDocs.some((d) => d.name === 'source.md' && d.text.includes(sectionQuote)) &&
    sectionQuote.split(' ').length >= CITATION_MIN_WORDS,
    `words=${sectionQuote.split(' ').length}`)
  clause('clause 3y — the nested fixture really opens with four markers and really contains three',
    nestedText.startsWith('````') && /\n```\n/.test(nestedText) && /`[^`]+`'s\s+"/.test(nestedText),
    nestedText.slice(0, 20))
  clause('clause 3ax — the seam fixtures really break the quotation around a fence and a comment',
    !seamFenceDocs[0].text.includes('delta epsilon') && /```[\s\S]*```/.test(seamFenceDocs[0].text) &&
    !seamCommentDocs[0].text.includes('delta epsilon') && /<!--[\s\S]*-->/.test(seamCommentDocs[0].text),
    'the halves must be separated only by the thing that gets removed')
  clause('clause 3ay — the repeat fixture really names one stale fixture three times in one sentence',
    (repeatText.match(/`delta-four`/g) || []).length === 3 && !/[.!?]\s/.test(repeatText.slice(0, repeatText.lastIndexOf('`delta-four`'))),
    'all three must sit in the same sentence')

  clause('clause 3aw — the `_readme` fixture really carries a long claim and really matches the document beside it',
    readmeEcho._readme.split(' ').length >= ECHO_MIN_WORDS,
    'the shared claim must be long enough to qualify on its own')

  clause('clause 3av — the double-backtick pair really uses run delimiters and really differs only inside them',
    /``run_state``/.test(dblDocs[0].text) && /``runstate``/.test(dblDocs[1].text) &&
    dblDocs[0].text.replace('``run_state``', 'X') === dblDocs[1].text.replace('``runstate``', 'X') &&
    dblDocs[0].text.replace(/``[^`]*``/g, ' ').replace(/\s+/g, ' ').trim().split(' ').length >= ECHO_MIN_WORDS,
    'both must use two-backtick delimiters and stay above the floor without them')

  clause('clause 3as — the quoted table really carries the quote marker on every row',
    quotedTableText.split('\n').filter(Boolean).every((l) => l.startsWith('> |')) &&
    quotedTableText.split('\n').filter((l) => /`[a-z-]+`/.test(l)).length === 3,
    'every row must be quoted and three rows must name a fixture')
  clause('clause 3at — the stale path really ends with the corpus key, is not the root-prefixed form, and the document it would wrongly resolve against really lacks the words',
    stalePathDocs[2].text.includes('`archive/doctrine/SKILL.md`') &&
    'archive/doctrine/SKILL.md'.endsWith('/' + stalePathDocs[0].name) &&
    'archive/doctrine/SKILL.md' !== 'skills/' + stalePathDocs[0].name &&
    !stalePathDocs[0].text.includes(nulQuote) && stalePathDocs[1].text.includes(nulQuote),
    'a wrong resolution must be observable as a finding, not as the same silence the skip gives')
  clause('clause 3au — the rewrapped pair really differs only in whitespace',
    rewrapDocs[0].text !== rewrapDocs[1].text &&
    rewrapDocs[0].text.replace(/\s+/g, ' ') === rewrapDocs[1].text.replace(/\s+/g, ' '),
    'collapsing whitespace alone must make them identical')

  clause('clause 3an — the two nested fixtures really carry the markers in opposite order',
    /^- >/.test(nestA) && /^> -/.test(nestB) && nestA.includes('```') && nestB.includes('```'),
    'one must be list-then-quote and the other quote-then-list')
  clause('clause 3ao — the table really puts one fixture on each of three rows',
    tableText.split('\n').filter((l) => /^\|/.test(l) && /`[a-z-]+`/.test(l)).length === 3,
    'three rows, one backticked name each')
  clause('clause 3ap — the emphasised and recased copies really differ from the original as raw text',
    claim.replace('ordinary', '**ordinary**') !== claim && (claim[0].toLowerCase() + claim.slice(1)) !== claim &&
    claim.split(' ').length >= ECHO_MIN_WORDS,
    'each copy must be a different string before normalisation')
  clause('clause 3aq — the code-term pair really differs only inside its backticks, and stays above the floor without them',
    codeTermDocs[0].text.replace('`builder`', 'X') === codeTermDocs[1].text.replace('`critic`', 'X') &&
    codeTermDocs[0].text !== codeTermDocs[1].text &&
    codeTermDocs[0].text.replace(/`[^`]*`/g, ' ').replace(/\s+/g, ' ').trim().split(' ').length >= ECHO_MIN_WORDS,
    'length must never be the reason this pair is skipped')
  clause('clause 3ar — the root-prefixed label really is the corpus root plus a supplied key, and the dead twin really lacks the words',
    rootLabelDocs[1].text.includes('`skills/doctrine/SKILL.md`') &&
    'skills/doctrine/SKILL.md' === 'skills/' + rootLabelDocs[0].name &&
    !rootLabelDeadDocs[0].text.includes(nulQuote) && rootLabelDeadDocs[1].text.includes(nulQuote),
    'the named document must lack the words and another must carry them')
  clause('clause 3az — the roster repeat really names two fixtures twice each in one sentence',
    (rosterRepeatText.match(/`alpha-one`/g) || []).length === 2 &&
    (rosterRepeatText.match(/`beta-two`/g) || []).length === 2 &&
    rosterRepeatText.split('. ').length === 1,
    'four mentions of two names, all in one sentence')
  clause('clause 3ba — the long-close fixture really opens on three markers, closes on five, and carries its citation after the close',
    /^```md\n/.test(longCloseText) && /\n`````\n/.test(longCloseText) &&
    longCloseText.indexOf("`## R`") > longCloseText.indexOf('`````'),
    'the citation must sit after the closing run, where an unclosed fence would swallow it')

  clause('clause 3am — the arming fixture really names the live fixture only inside the fence and the stale one only outside',
    armedByFenceDocs[0].text.indexOf('`alpha-one`') < armedByFenceDocs[0].text.lastIndexOf('```') &&
    armedByFenceDocs[0].text.indexOf('`delta-four`') > armedByFenceDocs[0].text.lastIndexOf('```'),
    'the live name must sit inside the fence and the stale one after it')

  clause('clause 3aj — the block-quote fixtures really are quoted and really fenced',
    /^> ```/.test(bqText) && bqText.split('\n').filter(Boolean).every((l) => l.startsWith('>')) &&
    /^> ```/.test(bqSourceDocs[0].text),
    'every line must carry the quote marker')
  clause('clause 3ak — the comment fixtures really wrap their content in an HTML comment',
    commentText.trim().startsWith('<!--') && commentText.trim().endsWith('-->') &&
    commentSourceDocs[0].text.trim().startsWith('<!--') && commentSourceDocs[0].text.trim().endsWith('-->'),
    'the whole content must sit between the comment markers')
  clause('clause 3al — the fenced-name fixture really names one fixture outside a fence and one inside',
    /`alpha-one`[\s\S]*```/.test(fencedNameDocs[0].text) &&
    fencedNameDocs[0].text.indexOf('`delta-four`') > fencedNameDocs[0].text.indexOf('```'),
    'the armed name must precede the fence and the dangling one must sit inside it')

  clause('clause 3af — the splice-echo halves really are contiguous in one document and separated in the other',
    spliceEchoDocs[1].text.includes(echoHalf1 + ' ' + echoHalf2) &&
    !spliceEchoDocs[0].text.includes(echoHalf1 + ' ' + echoHalf2) &&
    (echoHalf1 + ' ' + echoHalf2).split(' ').length >= ECHO_MIN_WORDS,
    'only joining across the removed citation can make the two match')
  clause('clause 3ag — the fenced echo pair really is byte-identical and really fenced',
    fencedEchoText.startsWith('```') && fencedEchoText.split(' ').length >= ECHO_MIN_WORDS,
    'without the fence strip this pair is an echo')
  clause('clause 3ah — neither seam document really carries the whole quotation',
    !seamDocs[0].text.includes(echoHalf2) && !seamDocs[1].text.includes(echoHalf1) &&
    (echoHalf1 + ' ' + echoHalf2).split(' ').length >= CITATION_MIN_WORDS,
    'each document may hold only its own half')
  clause('clause 3ai — the mixed fixture really opens on backticks and really contains a tilde run',
    /^```/.test(mixedText) && /\n~~~\n/.test(mixedText),
    'the inner run must be the other marker')

  clause('clause 3z — the fenced source really carries the words only inside a fence, and as data',
    /^```json\n[\s\S]*\n```$/.test(fencedSourceDocs[0].text) && fencedSourceDocs[0].text.includes(nulQuote) &&
    fencedSourceDocs[0].text.split('\n').filter((l) => !/^```/.test(l)).every((l) => /^\{.*\}$/.test(l)),
    'every line must be either a fence marker or the JSON payload inside it')
  clause('clause 3ad — the list fence really is list-indented and the false closer really carries an info string',
    /^- `{3}/.test(listFenceText) && /^```[a-z]/m.test(falseCloseText) && /not-a-close/.test(falseCloseText),
    'both fixtures must be the shapes their clauses name')
  clause('clause 3ae — the NUL label really contains a NUL, really names a supplied document, and that document really lacks the words',
    nulLabelDocs[2].text.includes(CUT) && !/`named\.md`/.test(nulLabelDocs[2].text) &&
    nulLabelDocs[2].text.split(CUT).join('').includes('`named.md`') &&
    !nulLabelDocs[0].text.includes(nulQuote) && nulLabelDocs[1].text.includes(nulQuote),
    'removing the NUL alone must restore the .md label')
  clause('clause 3aa — the raw-NUL source really carries a NUL and really carries the rule',
    rawNulDocs[0].text.includes(CUT) && rawNulDocs[0].text.split(CUT).join('').includes('alpha beta gamma delta epsilon zeta eta theta'),
    'removing the NUL alone must reveal the rule')
  clause('clause 3ab — the wrapped source really breaks the rule across two lines',
    wrapDocs[0].text.includes('\n') && !wrapDocs[0].text.includes('alpha beta gamma delta epsilon zeta eta theta') &&
    wrapDocs[0].text.replace(/\s+/g, ' ') === 'alpha beta gamma delta epsilon zeta eta theta',
    'only the collapse can join the two halves')
  clause('clause 3ac — the re-quote pair really carries byte-identical long sentences',
    requoteDocs[0].text === requoteDocs[1].text && requoteDocs[0].text.split(' ').length >= ECHO_MIN_WORDS,
    'without the citation strip this pair is an echo')

  clause('clause 3t — the NUL fixture really carries a NUL inside its quotation and nowhere else',
    nulText.split(CUT).length === 2 && nulText.indexOf(CUT) > nulText.indexOf('"') &&
    nulText.indexOf(CUT) < nulText.lastIndexOf('"'),
    'the NUL must sit inside the quoted span')
  clause('clause 3u — the tilde fixture really is tilde-fenced and really carries a citation shape',
    tildeText.startsWith('~~~') && tildeText.trimEnd().endsWith('~~~') && /`[^`]+`'s\s+"/.test(tildeText),
    tildeText.slice(0, 30))
  clause('clause 3v — each side really carries emphasis the other lacks, so only stripping both can match them',
    !normSource.includes(normQuote) && !normSource.replace(/[*_]/g, '').includes(normQuote) &&
    normSource.replace(/[*_]/g, '').includes(normQuote.replace(/[*_]/g, '')) &&
    /\*\*/.test(normQuote) && /_/.test(normSource),
    'stripping one side alone must not be enough')
  clause('clause 3x — the code fixtures really name different terms, differ only there, and stay above the floor without them',
    /`render`/.test(codeSource) && !codeSource.includes('`run`') &&
    snakeDocs[0].text.replace('`run_state`', 'X') === snakeDocs[1].text.replace('`runstate`', 'X') &&
    snakeDocs[0].text !== snakeDocs[1].text &&
    snakeDocs[0].text.replace(/`[^`]*`/g, ' ').replace(/\s+/g, ' ').trim().split(' ').length >= ECHO_MIN_WORDS,
    'length must never be the reason this pair is skipped')
  clause('clause 3w — the item fixture really uses an unbackticked `item N` label',
    /(^|\s)item 3's\s+"/.test(itemText) && !itemText.includes('`item 3`'),
    'the label must be the item alternative, not a backticked one')

  clause('clause 3q — the self-section document really states the rule outside the citation, and the dead one really does not',
    ownDoc.text.toLowerCase().split(ownRuleText).length === 3 &&
    ownDoc.text.toLowerCase().indexOf(ownRuleText) < ownDoc.text.indexOf('`## The brief`\'s') &&
    selfSectionDeadDoc.text.toLowerCase().split(ownRuleText).length === 2 &&
    ownRuleText.split(' ').length >= CITATION_MIN_WORDS,
    'the live document must carry the rule twice, the dead one only inside its quotation')

  clause('clause 3r — the splice fragments really are innocent apart and really spell the rule together',
    !spliceText.replace('"' + spliceQuote + '"', CUT).includes(spliceQuote) &&
    spliceText.replace(/`[^`]*`'s\s+"[^"]*"/, ' ').replace(/\s+/g, ' ').trim() === spliceQuote &&
    spliceQuote.split(' ').length >= CITATION_MIN_WORDS,
    'neither side alone may contain the rule; the two joined must be exactly it')

  clause('clause 3s — the fenced input really is fenced and really carries a citation shape',
    fencedText.startsWith('```') && fencedText.trimEnd().endsWith('```') && /`[^`]+`'s\s+"/.test(fencedText),
    fencedText.slice(0, 40))

  clause('clause 3p — one supplied key really is an exact match and another really ends with it',
    exactDocs.some((d) => d.name === 'doctrine-gauntlet/SKILL.md') &&
    exactDocs.some((d) => d.name !== 'doctrine-gauntlet/SKILL.md' && d.name.endsWith('/doctrine-gauntlet/SKILL.md')),
    exactDocs.map((d) => d.name).join(','))

  clause('clause 3o — exactly one of the two path-prefixed copies really carries the cited words',
    prefixedDocs.filter((d) => d.text.includes(ambiguousQuote)).length === 1 &&
    prefixedDocs.filter((d) => d.name.endsWith('/SKILL.md')).length === 2,
    prefixedDocs.map((d) => d.name + '=' + d.text.includes(ambiguousQuote)).join(','))

  clause('clause 3k — the bolded and standalone forms really are the same claim, differing only by what precedes it',
    bolded.endsWith(line) && bolded !== line && line.split(' ').length >= ECHO_MIN_WORDS,
    `words=${line.split(' ').length}`)

  // The refute-exemption rule. One document, read sentence by sentence: where one sentence about
  // claims in a rewrite carries the exemption and another does not, the second is the finding.
  const exempt = 'In rewrite mode, keep the claims the sources do not refute; a claim the sources refute is corrected.'
  const bare = 'In rewrite mode the existing text enters as draft 1, so tighten the words and never change the claims.'
  const splitText = [exempt, '', bare].join('\n')
  const split = run(clone(), [{ name: 'x.md', text: splitText }])
  clause('clause 1ea — a rewrite claim without the refute exemption trips beside one that carries it, naming its line',
    split.length === 1 && split[0].startsWith('exemption: x.md:3 '), JSON.stringify(split))

  // A sentence directly under a fence, and one directly under a comment that spans two lines: no
  // blank line and no bullet between. Both numbers in the message are asserted, the finding's own
  // and the exempt line it cites.
  const shiftedText = ['```', 'code', '```', exempt, '<!-- struck', 'out -->', bare].join('\n')
  const shifted = run(clone(), [{ name: 'x.md', text: shiftedText }])
  clause('clause 1eb — both named lines are the lines on disk, each sentence directly under a fence or a two-line comment',
    shifted.length === 1 && shifted[0].startsWith('exemption: x.md:7 ') && shifted[0].includes('that line 4 carries'), JSON.stringify(shifted))

  // The line above a sentence is never part of it, whatever stem that line carries: a frontmatter
  // name carrying `rewrit` must not take the finding, and a heading carrying `refut` must not exempt.
  const frontText = ['---', 'name: rewrite', 'description: Use when a rewrite must keep its claims.', '---', '', exempt].join('\n')
  const front = run(clone(), [{ name: 'x.md', text: frontText }])
  const headText = ['## Refute exemption', bare, '', exempt].join('\n')
  const head = run(clone(), [{ name: 'x.md', text: headText }])
  clause('clause 1ec — a frontmatter line or a heading directly above a site neither takes its finding nor lends it an exemption',
    front.length === 1 && front[0].startsWith('exemption: x.md:3 ') && front[0].includes('that line 6 carries') &&
    head.length === 1 && head[0].startsWith('exemption: x.md:2 ') && head[0].includes('that line 4 carries'), JSON.stringify([front, head]))

  // Every unexempted site is reported, and two on one line are one finding.
  const bare2 = bare.replace('never change', 'do not alter')
  const bare3 = 'A rewrite that improved a claim instead of the words carrying it is a defect.'
  const manyText = [exempt, '', bare + ' ' + bare2, '', bare3].join('\n')
  const many = run(clone(), [{ name: 'x.md', text: manyText }])
  clause('clause 1ed — two sites on one line are one finding, and a site further down is still reported',
    many.length === 2 && many[0].startsWith('exemption: x.md:3 ') && many[1].startsWith('exemption: x.md:5 '), JSON.stringify(many))

  // Stems, not words, in any case and inside a longer word: no fixture line here holds `rewrite`,
  // `refute`, a lowercase stem, or a stem at the start of a word.
  const formsText = ['PREREWRITING keeps the ACCLAIMED parts, IRREFUTABLY.', '', 'A PREREWRITTEN draft keeps every ACCLAIMED part.'].join('\n')
  const forms = run(clone(), [{ name: 'x.md', text: formsText }])
  clause('clause 1ee — the three stems are read as stems, in any case and inside a longer word',
    forms.length === 1 && forms[0].startsWith('exemption: x.md:3 ') && forms[0].includes('that line 1 carries'), JSON.stringify(forms))

  // A comment closing a sentence must not glue the next one to it, on the next line or on the same one.
  const gluedText = [bare + '<!-- hidden -->', exempt].join('\n')
  const glued = run(clone(), [{ name: 'x.md', text: gluedText }])
  const sameLineText = bare + '<!-- hidden -->' + exempt
  const sameLine = run(clone(), [{ name: 'x.md', text: sameLineText }])
  // Two sentences on one line with nothing but a space between: the exempt one does not cover the bare one.
  const pairText = exempt + ' ' + bare
  const pair = run(clone(), [{ name: 'x.md', text: pairText }])
  clause('clause 1eg — a bare sentence on the same line as an exempt one is still reported',
    pair.length === 1 && pair[0].startsWith('exemption: x.md:1 '), JSON.stringify(pair))
  clause('clause 1ef — a sentence that ends at a comment is still its own sentence and takes no exemption from the one after',
    glued.length === 1 && glued[0].startsWith('exemption: x.md:1 ') && glued[0].includes('that line 2 carries') &&
    sameLine.length === 1 && sameLine[0].startsWith('exemption: x.md:1 ') && sameLine[0].includes('that line 1 carries'), JSON.stringify([glued, sameLine]))

  // Known-good: no sentence carries the exemption, every sentence does, the two halves sit in two
  // documents, the unexempted sentence is inside a fence, a sentence carries one stem of the two, and
  // the unexempted sentence is inside a comment.
  const oneStem = ['Never change the claims.', 'A rewrite tightens the words.']
  const quietDocs = [
    [{ name: 'x.md', text: [bare, '', bare2].join('\n') }],
    [{ name: 'x.md', text: [exempt, '', bare.replace('claims.', 'claims the sources do not refute.')].join('\n') }],
    [{ name: 'x.md', text: exempt }, { name: 'y.md', text: bare }],
    [{ name: 'x.md', text: [exempt, '', '```', bare, '```'].join('\n') }],
    [{ name: 'x.md', text: [exempt, '', oneStem[0], '', oneStem[1]].join('\n') }],
    [{ name: 'x.md', text: [exempt, '', '<!-- ' + bare + ' -->'].join('\n') }],
  ]
  const quiet = quietDocs.map((d) => run(clone(), d))
  clause('clause 2ea — no exemption anywhere, the exemption everywhere, the halves in two documents, an unexempted sentence inside a fence, a sentence with one stem of the two, and an unexempted sentence inside a comment are all silent',
    quiet.every((f) => f.length === 0), JSON.stringify(quiet))

  const about = (t) => /rewrit/i.test(t) && /claim/i.test(t)
  const refutes = (t) => /refut/i.test(t)
  const lines = (t) => t.split('\n')
  clause('clause 3ea — the broken inputs really carry an exempted and an unexempted rewrite claim at the lines asserted',
    about(exempt) && refutes(exempt) && [bare, bare2, bare3].every((t) => about(t) && !refutes(t)) &&
    lines(splitText)[2] === bare &&
    lines(shiftedText)[2] === '```' && lines(shiftedText)[3] === exempt && lines(shiftedText)[5] === 'out -->' && lines(shiftedText)[6] === bare &&
    /rewrit/i.test(lines(frontText)[1]) && !/claim/i.test(lines(frontText)[1]) && about(lines(frontText)[2]) && !refutes(lines(frontText)[2]) && lines(frontText)[5] === exempt &&
    refutes(lines(headText)[0]) && !about(lines(headText)[0]) && lines(headText)[1] === bare && lines(headText)[3] === exempt &&
    lines(manyText)[2] === bare + ' ' + bare2 && lines(manyText)[4] === bare3 &&
    lines(gluedText)[0].startsWith(bare + '<!--') && lines(gluedText)[1] === exempt && lines(sameLineText).length === 1 && sameLineText.includes('.<!-- hidden -->In ') &&
    pairText === exempt + ' ' + bare && lines(pairText).length === 1,
    'each broken fixture must hold its defect at the asserted line without the checker being asked')
  clause('clause 3eb — the stem fixture really holds no whole word, no lowercase stem and no stem starting a word',
    !/rewrite|refute|rewrit|claim|refut/.test(formsText) && !/\b(rewrit|claim|refut)/i.test(formsText) && about(lines(formsText)[0]) && refutes(lines(formsText)[0]) && about(lines(formsText)[2]) && !refutes(lines(formsText)[2]),
    formsText)
  clause('clause 3ec — each quiet input really holds what its place in clause 2ea says: no exemption, every line exempt, two documents, a fence around the bare sentence, one stem only, a comment around the bare sentence',
    lines(quietDocs[0][0].text).every((l) => !refutes(l)) &&
    lines(quietDocs[1][0].text).every((l) => !l || refutes(l)) &&
    quietDocs[2].length === 2 && quietDocs[2][0].name !== quietDocs[2][1].name && !about(quietDocs[2][0].text.replace(exempt, '')) && !refutes(quietDocs[2][1].text) &&
    lines(quietDocs[3][0].text)[2] === '```' && lines(quietDocs[3][0].text)[3] === bare && lines(quietDocs[3][0].text)[4] === '```' &&
    /claim/i.test(oneStem[0]) && !/rewrit/i.test(oneStem[0]) && /rewrit/i.test(oneStem[1]) && !/claim/i.test(oneStem[1]) &&
    lines(quietDocs[5][0].text)[2] === '<!-- ' + bare + ' -->',
    'a quiet fixture that carried a defect would make clause 2ea a pass for the wrong reason')

  // Span markers. `marker` is a definition's opening words; `say` is an instruction to paste from it.
  const marker = '**Rule** ='
  const def = marker + ' anything a reader would act on wrongly, ending at the close.'
  const say = (m) => 'Paste the whole span from `' + m + '` through "the close".'
  const spanTrip = (f, line, via) => f.length === 1 && f[0].startsWith('span-marker: x.md:' + line + ' ') && f[0].includes(via)
  const spanOwnText = [say(marker), '', def].join('\n')
  const spanOwn = run(clone(), [{ name: 'x.md', text: spanOwnText }])
  clause('clause 1fa — a marker first occurring inside its own instruction trips',
    spanTrip(spanOwn, 1, 'first occurs at line 1 inside') && spanOwn[0].includes('span on line 3'), JSON.stringify(spanOwn))
  // The second instruction's marker first occurs inside the first instruction, not inside itself.
  const spanEarlierText = [say(marker), '', 'Hand the adversary the span from `' + marker + '` through "the close" too.', '', def].join('\n')
  const spanEarlier = run(clone(), [{ name: 'x.md', text: spanEarlierText }])
  clause('clause 1fb — a marker first occurring inside another span instruction trips too',
    spanEarlier.length === 2 && spanEarlier.every((f) => f.includes('first occurs at line 1 inside') && f.includes('span on line 5')) &&
    spanEarlier[0].startsWith('span-marker: x.md:1 ') && spanEarlier[1].startsWith('span-marker: x.md:3 '), JSON.stringify(spanEarlier))
  const spanNoneText = [say(marker), '', 'The definition was deleted.'].join('\n')
  const spanNone = run(clone(), [{ name: 'x.md', text: spanNoneText }])
  // A definition that survives only inside a comment or a fence is not a span either.
  const spanHiddenText = [say(marker), '', '<!-- ' + def + ' -->', '', '```', def, '```'].join('\n')
  const spanHidden = run(clone(), [{ name: 'x.md', text: spanHiddenText }])
  clause('clause 1fc — a marker occurring nowhere outside span instructions, or only in a comment or a fence, trips',
    [spanNone, spanHidden].every((f) => spanTrip(f, 1, 'occurs nowhere outside')), JSON.stringify([spanNone, spanHidden]))
  // A mention outside every instruction, before the instruction or before the definition, is ambiguous.
  const spanMentionText = ['The marker is `' + marker + '`.', say(marker), def].join('\n')
  const spanMention = run(clone(), [{ name: 'x.md', text: spanMentionText }])
  const spanMentionFirstText = ['The marker is `' + marker + '`.', '', def, '', say(marker)].join('\n')
  const spanMentionFirst = run(clone(), [{ name: 'x.md', text: spanMentionFirstText }])
  clause('clause 1fd — a marker occurring twice outside span instructions trips as ambiguous, whichever comes first',
    spanTrip(spanMention, 2, 'occurs 2 times outside') && spanMention[0].includes('(lines 1, 3)') &&
    spanTrip(spanMentionFirst, 5, 'occurs 2 times outside') && spanMentionFirst[0].includes('(lines 1, 3)'), JSON.stringify([spanMention, spanMentionFirst]))
  // The second syntax branch, double quotes, after a capitalised `From`.
  const spanQuotedText = ['From "' + marker + '" through "the close", paste the whole span.', '', def].join('\n')
  const spanQuoted = run(clone(), [{ name: 'x.md', text: spanQuotedText }])
  clause('clause 1fe — a double-quoted marker after a capitalised From trips the same way',
    spanTrip(spanQuoted, 1, 'first occurs at line 1 inside'), JSON.stringify(spanQuoted))

  // An instruction with no quoted closing marker is read the same way.
  const spanOpenText = ['Paste from `' + marker + '` through the end of its paragraph.', def].join('\n')
  const spanOpen = run(clone(), [{ name: 'x.md', text: spanOpenText }])
  clause('clause 1ff — an instruction with no quoted closing marker trips the same way',
    spanTrip(spanOpen, 1, 'first occurs at line 1 inside') && spanOpen[0].includes('span on line 2'), JSON.stringify(spanOpen))
  // A comment spanning three lines above the instruction: the line numbers stay exact only because the
  // comment's line breaks are put back before the scan.
  const spanCommentText = ['<!-- a comment', 'over', 'three lines -->', say(marker), '', def].join('\n')
  const spanComment = run(clone(), [{ name: 'x.md', text: spanCommentText }])
  clause('clause 1fg — a three-line comment above the instruction leaves the reported lines exact',
    spanTrip(spanComment, 4, 'first occurs at line 4 inside') && spanComment[0].includes('span on line 6'), JSON.stringify(spanComment))

  // Known-good: the definition before the instruction, a marker described not quoted, a `to` range, the
  // instruction inside a fence, the instruction inside a comment, a document with no instruction, the
  // hub's shape (definition and instruction on one line), two instructions each copying a span that
  // holds the other's instruction, and `throughout`, which is not `through`.
  const brief = '**Brief** ='
  const spanQuietDocs = [
    [{ name: 'x.md', text: [def, '', say(marker)].join('\n') }],
    [{ name: 'x.md', text: ['Paste the span from the bold word Rule through "the close".', '', def].join('\n') }],
    [{ name: 'x.md', text: 'The repair ran from `abc1234` to `def5678`.' }],
    [{ name: 'x.md', text: ['```', say(marker), '```', '', def].join('\n') }],
    [{ name: 'x.md', text: ['<!-- ' + say(marker) + ' -->', '', def].join('\n') }],
    [{ name: 'x.md', text: def }, { name: 'y.md', text: 'Unrelated prose with no instruction in it.' }],
    [{ name: 'x.md', text: def + ' ' + say(marker) }],
    [{ name: 'x.md', text: [def, brief + ' the brief opens.', say(marker), 'End brief.', 'Paste the brief from `' + brief + '` through "End brief.".'].join('\n') }],
    [{ name: 'x.md', text: 'Apply the guidance from "The brief" throughout every review.' }],
  ]
  const spanQuiet = spanQuietDocs.map((d) => run(clone(), d))
  clause('clause 2fa — a definition before its instruction, a described marker, a `to` range, an instruction in a fence or a comment, a document with no instruction, the hub shape, nested instructions, and `throughout` are all silent',
    spanQuiet.every((f) => f.length === 0), JSON.stringify(spanQuiet))

  // Clause 3: where each marker sits, read with indexOf alone and never the checker. Every instruction
  // line is compared whole against the instruction it is meant to be, so a fixture that lost its
  // instruction fails here and not only in clause 1.
  // The instructions and the definition as literals, typed out here, never taken from `say` or `def`.
  const SAY = 'Paste the whole span from `**Rule** =` through "the close".'
  const DEF = '**Rule** = anything a reader would act on wrongly, ending at the close.'
  const isSpanCopy = (l) => /\bfrom\s+`\*\*\w+\*\* =`\s+through\b/i.test(l) || /\bfrom\s+"\*\*\w+\*\* ="\s+through\b/i.test(l)
  const occ = (t, x) => { const r = []; for (let i = t.indexOf(x); i !== -1; i = t.indexOf(x, i + 1)) r.push(t.slice(0, i).split('\n').length); return r }
  const ln = (t, n) => lines(t)[n - 1]
  clause('clause 3fa — each broken span input really holds its instruction and its markers where asserted',
    ln(spanOwnText, 1) === SAY && occ(spanOwnText, marker).join() === '1,3' && ln(spanOwnText, 3) === DEF &&
    ln(spanEarlierText, 1) === SAY && ln(spanEarlierText, 3) === 'Hand the adversary the span from `**Rule** =` through "the close" too.' && occ(spanEarlierText, marker).join() === '1,3,5' &&
    ln(spanNoneText, 1) === SAY && occ(spanNoneText, marker).join() === '1' &&
    ln(spanHiddenText, 1) === SAY && occ(spanHiddenText, marker).join() === '1,3,6' && ln(spanHiddenText, 3) === '<!-- ' + DEF + ' -->' && ln(spanHiddenText, 5) === '```' && ln(spanHiddenText, 7) === '```' &&
    ln(spanMentionText, 2) === SAY && occ(spanMentionText, marker).join() === '1,2,3' && !ln(spanMentionText, 1).includes('through') &&
    ln(spanMentionFirstText, 5) === SAY && occ(spanMentionFirstText, marker).join() === '1,3,5' && !ln(spanMentionFirstText, 1).includes('through') &&
    ln(spanQuotedText, 1).startsWith('From "**Rule** =" through ') && occ(spanQuotedText, marker).join() === '1,3' &&
    ln(spanOpenText, 1) === 'Paste from `**Rule** =` through the end of its paragraph.' && ln(spanOpenText, 2) === DEF &&
    ln(spanCommentText, 1) === '<!-- a comment' && ln(spanCommentText, 2) === 'over' && ln(spanCommentText, 3) === 'three lines -->' && ln(spanCommentText, 4) === SAY && ln(spanCommentText, 6) === DEF && occ(spanCommentText, marker).join() === '4,6' && isSpanCopy(ln(spanCommentText, 4)) &&
    [spanOwnText, spanEarlierText, spanNoneText, spanHiddenText, spanQuotedText, spanOpenText].every((t) => isSpanCopy(ln(t, 1))) && isSpanCopy(ln(spanEarlierText, 3)) && isSpanCopy(ln(spanMentionText, 2)) && isSpanCopy(ln(spanMentionFirstText, 5)) &&
    !isSpanCopy(ln(spanMentionText, 1)) && !isSpanCopy(ln(spanMentionFirstText, 1)),
    'each broken fixture must hold its instruction and markers at the asserted lines without the checker being asked')
  const q = spanQuietDocs.map((d) => d[0].text)
  clause('clause 3fb — each quiet span input really holds what its place in clause 2fa says',
    occ(q[0], marker).join() === '1,3' && ln(q[0], 1) === DEF && ln(q[0], 3) === SAY &&
    !q[1].includes('from `') && !q[1].includes('from "') &&
    /from `abc1234` to /.test(q[2]) && !/through/.test(q[2]) &&
    ln(q[3], 1) === '```' && ln(q[3], 2) === SAY && ln(q[3], 3) === '```' &&
    ln(q[4], 1) === '<!-- ' + SAY + ' -->' &&
    !spanQuietDocs[5].some((d) => d.text.includes('through')) &&
    q[6] === DEF + ' ' + SAY && q[6].indexOf(marker) === 0 &&
    occ(q[7], marker).join() === '1,3' && occ(q[7], brief).join() === '2,5' && ln(q[7], 3) === SAY && ln(q[7], 1) === DEF && ln(q[7], 2).startsWith('**Brief** =') &&
    ln(q[7], 5) === 'Paste the brief from `**Brief** =` through "End brief.".' && isSpanCopy(ln(q[7], 3)) && isSpanCopy(ln(q[7], 5)) &&
    isSpanCopy(ln(q[0], 3)) && isSpanCopy(ln(q[3], 2)) && isSpanCopy(q[6]) &&
    /throughout/.test(q[8]) && !/through\b/.test(q[8]),
    'a quiet fixture that carried a defect would make clause 2fa a pass for the wrong reason')

  // Hand-written counts and rosters of skills (E19-D17). A skill is a folder holding a SKILL.md, read
  // from the documents' own names, so these fixtures declare their skills by supplying SKILL.md files.
  // Each rule has one table of what it must catch, each row with the exact match it must report, and
  // one of what it must pass, each row with the near-miss it carries; the header's statement of the
  // rule is written from these tables, and their sizes are pinned so a row cannot leave silently.
  const SKILL_NAMES = ['doctrine', 'doctrine-code', 'doctrine-debug', 'doctrine-audit', 'doctrine-docs', 'doctrine-backup', 'doctrine-handoff', 'doctrine-resume', 'doctrine-primer']
  const skillDocs = SKILL_NAMES.map((n) => ({ name: `${n}/SKILL.md`, text: `# ${n}\n\nA procedure.` }))
  // `extra` documents replace a skill document of the same name, so a fixture can put text in a real SKILL.md.
  const withDocs = (root, extra = []) => check({ tamper: clone(), docs: [...skillDocs.filter((d) => !extra.some((e) => e.name === d.name)), ...extra], root })
  const inReadme = (text) => withDocs([{ name: 'README.md', text }])
  const one = (fs, prefix) => fs.length === 1 && fs[0].startsWith(prefix)
  // Every number word the rule counts, written out here and never taken from the checker.
  const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty']
  const COUNT_TRIPS = [
    ['This plugin ships fifteen skills.', 'fifteen skills'],
    ['It has 15 skills.', '15 skills'],
    ['Seven rules, applied to every job the hub and its nine wrappers run.', 'nine wrappers'],
    ['Fourteen of the fifteen skills are named for the doctrine.', 'fifteen skills'],
    ['Each skill is named for the doctrine; the nine **wrappers** each read the hub first.', 'nine wrappers'],
    ...WORDS.map((w) => [`It ships ${w} skills.`, `${w} skills`]),
    ['This plugin ships fifteen\nskills, wrapped.', 'fifteen skills'],
    ['This plugin ships fifteen\r\nskills, wrapped.', 'fifteen skills'],
    ['Run `pip` first; the plugin has nine skills.', 'nine skills'],
    ['Type \\` for a literal backtick.\n\nThis release ships fifteen skills. Use `dctr` to list them.', 'fifteen skills'],
    ['#123 adds fifteen\nskills to the plugin.', 'fifteen skills'],
    ['Type \\` then ship fifteen skills with `dctr`.', 'fifteen skills'],
    ['A lone ` mark.\n\nThis ships fifteen skills. Use `dctr` to list them.', 'fifteen skills'],
  ]
  const COUNT_QUIET = [
    ['Install the 3.0.0 skills plugin.', /3\.0\.0 skills/],
    ['Phase two validates skills before release.', /two validates skills/],
    ['Options for step two\n\nSkills are loaded lazily.', /two\n\nSkills/],
    ['## Step 2\nSkills load lazily.', /^## Step 2\nSkills/],
    ['Read part two\n## Skills\nText.', /two\n## Skills/],
    ['Complete step 2\n* Skills load automatically.', /step 2\n\* Skills/],
    ['- ## Step 2\n  Skills are discovered automatically.', /^- ## Step 2\n {2}Skills/],
    ['Read the two skills/*/SKILL.md files.', /two skills\/\*\/SKILL/],
    ['Run `head -n 2 skills/example.md` to see it.', /`head -n 2 skills\/example\.md`/],
    ['Run ``head -n 2 skills/example.md`` to see it.', /``head -n 2 skills\/example\.md``/],
    ['Python 3 `pip` wrappers inherit the environment.', /3 `pip` wrappers/],
    ['The plugin ships `15` skills.', /`15` skills/],
    ['Run `ship nine skills` as the demo.', /`ship nine skills`/],
    ['Use the two skills-based checks.', /two skills-based/],
    ['Copy two skills/example.md files.', /two skills\/example/],
    ['It ships twenty-five skills.', /twenty-five skills/],
    ['The hub carries a seven-step posture and seven rules, one skill at a time, across two plugins.', /seven rules, one skill/],
    [['Intro.', '', '```', 'This plugin ships fifteen skills.', '```'].join('\n'), /```\nThis plugin ships fifteen skills\.\n```/],
    ['<!-- It has 15 skills. -->', /^<!-- It has 15 skills\. -->$/],
  ]
  const ROSTER_TRIPS = [
    ['The wrappers are `doctrine-code`, `doctrine-debug`, `doctrine-audit` and `doctrine-docs`.', '`doctrine-code`, `doctrine-debug`, `doctrine-audit` and `doctrine-docs`'],
    ['Session continuity comes from doctrine-backup, doctrine-handoff, doctrine-resume and doctrine-primer across sessions.', 'doctrine-backup, doctrine-handoff, doctrine-resume and doctrine-primer'],
    ['Load `doctrine:doctrine-code`, `doctrine:doctrine-debug` or `doctrine:doctrine-audit` as the task needs.', '`doctrine:doctrine-code`, `doctrine:doctrine-debug` or `doctrine:doctrine-audit`'],
    ['The wrappers (`doctrine-code`, `doctrine-debug`, `doctrine-docs`) supply the task shape.', '(`doctrine-code`, `doctrine-debug`, `doctrine-docs`)'],
    ['Use [doctrine-code], [doctrine-debug], and [doctrine-audit] for code work.', '[doctrine-code], [doctrine-debug], and [doctrine-audit]'],
    ['Type /doctrine:doctrine-code, /doctrine:doctrine-debug or /doctrine:doctrine-audit.', '/doctrine:doctrine-code, /doctrine:doctrine-debug or /doctrine:doctrine-audit'],
    ['Code work runs under doctrine-code,\ndoctrine-debug and doctrine-audit, wrapped across a line.', 'doctrine-code,\ndoctrine-debug and doctrine-audit'],
    ['Use doctrine-code doctrine-debug doctrine-audit here.', 'doctrine-code doctrine-debug doctrine-audit'],
    ['Use doctrine, doctrine-code and doctrine-debug.', 'doctrine, doctrine-code and doctrine-debug'],
    ['#123 adds doctrine-code,\ndoctrine-debug and doctrine-audit.', 'doctrine-code,\ndoctrine-debug and doctrine-audit'],
  ]
  const ROSTER_QUIET = [
    ['`doctrine-resume` and `doctrine-primer` read the kickoff.', /^`doctrine-resume` and `doctrine-primer` read/],
    ['`doctrine-handoff` writes it, `doctrine-backup` writes the memory file that points at it, and `doctrine-resume` reads it.', /` writes it, `.*` writes the memory/],
    [['The session skills:', '', '- `doctrine-backup`', '- `doctrine-handoff`', '- `doctrine-resume`'].join('\n'), /\n- `doctrine-backup`\n- `doctrine-handoff`\n- `doctrine-resume`$/],
    ['| `doctrine-code` | code |\n| `doctrine-debug` | bugs |\n| `doctrine-audit` | audits |', /^\| `doctrine-code` \| code \|\n\| `doctrine-debug`/],
    ['## doctrine-code\n\ndoctrine-debug and doctrine-audit follow a different procedure.', /^## doctrine-code\n\ndoctrine-debug and doctrine-audit/],
    ['## doctrine-code\ndoctrine-debug and doctrine-audit handle failures.', /^## doctrine-code\ndoctrine-debug and doctrine-audit/],
    ['Use third-party:doctrine-code, doctrine-debug and doctrine-audit.', /third-party:doctrine-code, doctrine-debug and doctrine-audit/],
    ['See `doctrine-code`, `doctrine-debug` and `doctrine-audit.md`.', /`doctrine-debug` and `doctrine-audit\.md`/],
    ['See doctrine-code, doctrine-debug and doctrine-audit/SKILL.md.', /doctrine-debug and doctrine-audit\/SKILL\.md/],
    ['Try doctrine-code, doctrine-debug or doctrine:external.', /doctrine-debug or doctrine:external/],
    ['See `doctrine-code`, `doctrine-debug` and `doctrine-audit/*.md`.', /`doctrine-audit\/\*\.md`/],
    ['- ## doctrine-code\n  doctrine-debug and doctrine-audit handle failures.', /^- ## doctrine-code\n {2}doctrine-debug and doctrine-audit/],
    ['The fixtures `alpha-one`, `alpha-two` and `alpha-three` are not skills.', /`alpha-one`, `alpha-two` and `alpha-three`/],
    [['Intro.', '', '```', '`doctrine-code`, `doctrine-debug` and `doctrine-audit`', '```'].join('\n'), /```\n`doctrine-code`, `doctrine-debug` and `doctrine-audit`\n```/],
  ]
  const countTrips = COUNT_TRIPS.map(([text]) => inReadme(text)), countQuiet = COUNT_QUIET.map(([text]) => inReadme(text))
  const rosterTrips = ROSTER_TRIPS.map(([text]) => inReadme(text)), rosterQuiet = ROSTER_QUIET.map(([text]) => inReadme(text))
  const tableSizes = [COUNT_TRIPS.length, COUNT_QUIET.length, ROSTER_TRIPS.length, ROSTER_QUIET.length].join()
  const distinct = [COUNT_TRIPS, COUNT_QUIET, ROSTER_TRIPS, ROSTER_QUIET].every((tb) => new Set(tb.map((row) => row[0])).size === tb.length)
  clause('clause 2sz — the four rule tables hold the rows they were written with (32, 19, 10, 14), each row distinct, so a row cannot leave or be swapped for a copy silently', tableSizes === '32,19,10,14' && distinct, tableSizes + ' distinct=' + distinct)
  clause('clause 1sc — every row of the count table trips once, as a skill-count quoting its own match',
    countTrips.every((f, i) => one(f, 'skill-count:') && f[0].includes(`says "${COUNT_TRIPS[i][1]}"`)), JSON.stringify(countTrips).slice(0, 300))
  clause('clause 2sc — every row of the count quiet table is silent', countQuiet.every((f) => f.length === 0), JSON.stringify(countQuiet).slice(0, 300))
  clause('clause 1se — every row of the roster table trips once, as a skill-roster naming its own run',
    rosterTrips.every((f, i) => one(f, 'skill-roster:') && f[0].includes(`(${ROSTER_TRIPS[i][1].replace(/doctrine:/g, '').match(/doctrine(?:-[a-z]+)?/g).join(', ')})`)), JSON.stringify(rosterTrips).slice(0, 300))
  clause('clause 2se — every row of the roster quiet table is silent', rosterQuiet.every((f) => f.length === 0), JSON.stringify(rosterQuiet).slice(0, 300))
  const hubFix = { name: 'doctrine/SKILL.md', text: 'Intro line.\n\nIt is cited by `doctrine-backup`, `doctrine-handoff` and `doctrine-resume`.' }
  const sidecarFix = { name: 'doctrine-code/contract.md', text: 'Uses four skills.' }
  const skillFix = { name: 'doctrine-code/SKILL.md', text: 'The other twelve skills need nothing.' }
  const manifestFix = { name: '.claude-plugin/plugin.json description', text: 'An execution posture. Fifteen skills: a shared doctrine.' }
  const claudeFix = { name: 'CLAUDE.md', text: 'The plugin ships fifteen skills.' }
  const inHub = withDocs([], [hubFix]), inSidecar = withDocs([], [sidecarFix]), inSkill = withDocs([], [skillFix])
  const inManifest = withDocs([manifestFix]), inClaude = withDocs([claudeFix])
  clause('clause 1sd — a count or roster is read wherever it sits: a SKILL.md, a skill sidecar, CLAUDE.md and a manifest description, each named with its line',
    one(inHub, 'skill-roster: doctrine/SKILL.md:3 ') && one(inSidecar, 'skill-count: doctrine-code/contract.md:1 ') && one(inSkill, 'skill-count: doctrine-code/SKILL.md:1 ') &&
    one(inClaude, 'skill-count: CLAUDE.md:1 ') && one(inManifest, 'skill-count: .claude-plugin/plugin.json description:1 '),
    JSON.stringify([inHub, inSidecar, inSkill, inClaude, inManifest]).slice(0, 300))
  const both = inReadme('The nine wrappers (`doctrine-code`, `doctrine-debug`, `doctrine-docs`) supply the shape.')
  clause('clause 1sg — a sentence carrying a count and a roster reports both', both.length === 2 && both.some((f) => f.startsWith('skill-count:')) && both.some((f) => f.startsWith('skill-roster:')), JSON.stringify(both))
  const noSkills = check({ tamper: clone(), docs: [], root: [{ name: 'README.md', text: ROSTER_TRIPS[0][0] }] })
  clause('clause 2sd — with no SKILL.md supplied, no name is a skill name and no roster is reported', noSkills.length === 0, JSON.stringify(noSkills))
  const freshFix = { name: 'doctrine-zeta-probe/SKILL.md', text: '# a skill this file names nowhere else' }
  const freshText = 'Use doctrine-zeta-probe, doctrine-code and doctrine-debug.'
  const handed = []
  const seen = (args) => { handed.push(args); return check(args) }
  const freshDocs = [...skillDocs, freshFix]
  const fresh = seen({ tamper: clone(), docs: freshDocs, root: [{ name: 'README.md', text: freshText }] })
  clause('clause 1sf — a skill added later is a skill name the moment its SKILL.md exists', one(fresh, 'skill-roster:') && fresh[0].includes('(doctrine-zeta-probe, doctrine-code, doctrine-debug)'), JSON.stringify(fresh))
  const dottedFix = { name: 'doctrine-v2.0/SKILL.md', text: '# v2' }
  const dottedText = 'Use doctrine-v2x0, doctrine-code and doctrine-debug.'
  const dottedDocs = [...skillDocs, dottedFix]
  const dotted = seen({ tamper: clone(), docs: dottedDocs, root: [{ name: 'README.md', text: dottedText }] })
  clause('clause 2sf — a skill name is matched literally, so a dot in it matches only a dot', dotted.length === 0, JSON.stringify(dotted))
  const echoLine = 'This guard is per-check and no single fixture anywhere covers the whole class of them.'
  const rootNotEchoed = withDocs([{ name: 'CLAUDE.md', text: echoLine }], [{ name: 'doctrine/notes.md', text: echoLine }])
  clause('clause 2sg — a root document is read only by the count and roster rules, never by the echo rule', rootNotEchoed.length === 0, JSON.stringify(rootNotEchoed))

  // Manifest discovery and reading, against a fake tree and a fake git, so the CLI's path is pinned.
  const MANIFESTS = {
    '.claude-plugin/plugin.json': JSON.stringify({ description: 'Top.', userConfig: { band: { description: 'Fourteen skills.' } } }),
    '.claude-plugin/marketplace.json': JSON.stringify({ plugins: [{ description: 'Entry zero.' }, { description: 'Entry one.' }] }),
    '.github/extra/plugin.json': JSON.stringify({ description: 'Hidden folder.' }),
    'docs/guide/plugin.json': JSON.stringify({ description: 'Under docs.' }),
    'node_modules/x/plugin.json': JSON.stringify({ description: 'Dependency.' }),
    '.scratch/copy/plugin.json': JSON.stringify({ description: 'Ignored copy.' }),
    'gone/plugin.json': null,
    'new/plugin.json': JSON.stringify({ description: 'Not yet staged.' }),
  }
  const readFake = (rel) => MANIFESTS[rel] ?? null
  const tracked = ['.claude-plugin/plugin.json', '.claude-plugin/marketplace.json', '.github/extra/plugin.json', 'docs/guide/plugin.json', 'gone/plugin.json', 'node_modules/x/plugin.json', 'README.md']
  const untracked = ['new/plugin.json'], ignored = ['.scratch/copy/plugin.json']
  // Answers like git: --cached lists tracked files, --others adds untracked ones, and --exclude-standard
  // keeps the ignored ones out of what --others adds.
  const fakeGit = (args) => args[0] === 'rev-parse' ? { status: 0, stdout: '/repo\n' }
    : { status: 0, stdout: [...(args.includes('--cached') ? tracked : []), ...(args.includes('--others') ? [...untracked, ...(args.includes('--exclude-standard') ? [] : ignored)] : [])].join('\0') }
  const gitSys = { git: fakeGit, realpath: (p) => p, exists: () => true, readdir: () => [] }
  const fromGit = rootManifests('/repo', gitSys, readFake).map((d) => `${d.name}=${d.text}`)
  const WANT = ['.claude-plugin/plugin.json description=Top.', '.claude-plugin/marketplace.json plugins[0] description=Entry zero.', '.claude-plugin/marketplace.json plugins[1] description=Entry one.', '.github/extra/plugin.json description=Hidden folder.', 'docs/guide/plugin.json description=Under docs.', 'new/plugin.json description=Not yet staged.']
  clause('clause 1sh — at a checkout\'s top, manifests come from git\'s tracked and unignored files: a hidden folder, docs/ and a new unstaged manifest read, an ignored copy, a deleted file and node_modules not, top-level and plugins[] descriptions only',
    JSON.stringify(fromGit) === JSON.stringify(WANT), JSON.stringify(fromGit))
  const TREE = { '/a': ['.git', 'node_modules', 'nested', 'p', 'plugin.json'], '/a/.git': ['plugin.json'], '/a/nested': ['.git', 'plugin.json'], '/a/p': ['plugin.json'], '/a/node_modules': ['plugin.json'] }
  const walkSys = (gitOk, hasGit) => ({
    git: () => ({ status: gitOk ? 0 : 128, stdout: '/elsewhere\n' }), realpath: (p) => p,
    exists: (p) => (p === '/a/.git' && hasGit) || p === '/a/nested/.git',
    readdir: (d) => { if (d === '/a/node_modules') throw new Error('EACCES node_modules'); return (TREE[d] || []).map((n) => ({ name: n, dir: n in { '.git': 1, node_modules: 1, nested: 1, p: 1 } })) },
  })
  const walked = rootManifests('/a', walkSys(true, false), () => '{"description":"x"}').map((d) => d.name)
  let threw = ''
  try { rootManifests('/a', walkSys(false, true), () => '{}') } catch (e) { threw = e.message }
  clause('clause 1si — with no checkout at the top, a walk reads the tree but never .git, node_modules or a nested checkout; with a .git there and git failing, it refuses rather than walk',
    JSON.stringify(walked) === JSON.stringify(['p/plugin.json description', 'plugin.json description']) && /git/.test(threw), JSON.stringify([walked, threw]))

  // Clause 3: each fixture carries what it is meant to, read with literal tests on the very objects the
  // clauses above ran, never on copies and never through the checker.
  const SEPS = /^[\s,()[\]`/]*(?:(?:and|or)[\s,()[\]`/]*)?$/
  clause('clause 3sc — each count trip row really holds its expected match, number then noun, and each quiet row really holds its near-miss',
    COUNT_TRIPS.every(([text, said]) => text.replace(/\*\*/g, '').replace(/\r?\n/g, ' ').includes(said) && new RegExp(`^(?:${WORDS.join('|')}|\\d+) (?:skills|wrappers)$`).test(said)) &&
    COUNT_QUIET.every(([text, near]) => near.test(text)),
    'a trip row that lacks its match, or a quiet row that lacks its near-miss, proves nothing')
  clause('clause 3sd — each roster trip row really holds its run, three or more supplied skill names with only separators between, and each quiet row really holds its near-miss',
    ROSTER_TRIPS.every(([text, run]) => text.includes(run) && run.match(/doctrine(?:-[a-z]+)?/g).filter((n) => n !== 'doctrine' || !/doctrine:/.test(run)).length >= 3 &&
      run.replace(/doctrine:/g, '').match(/doctrine(?:-[a-z]+)?/g).every((n) => SKILL_NAMES.includes(n)) &&
      run.replace(/doctrine:/g, '').split(/doctrine(?:-[a-z]+)?/).slice(1, -1).every((g) => SEPS.test(g))) &&
    ROSTER_QUIET.every(([text, near]) => near.test(text)),
    'a trip row that is not a run, or a quiet row that is one, makes its clause pass for the wrong reason')
  clause('clause 3se — the location fixtures really sit where clause 1sd says: the hub SKILL.md, a sidecar beside a SKILL.md, a skill SKILL.md, CLAUDE.md and a manifest description',
    hubFix.name === 'doctrine/SKILL.md' && sidecarFix.name.endsWith('/contract.md') && SKILL_NAMES.includes(sidecarFix.name.split('/')[0]) &&
    skillFix.name === 'doctrine-code/SKILL.md' && claudeFix.name === 'CLAUDE.md' && /\.json description$/.test(manifestFix.name) &&
    hubFix.text.split('\n')[2].includes('`doctrine-backup`') && /four skills/.test(sidecarFix.text),
    'a location fixture moved to another file would let a rule that skips that file pass clause 1sd')
  clause('clause 3sf — the fresh and dotted skills really are among the documents check() was handed, and each text really names what its clause says',
    handed.length === 2 && handed[0].docs.includes(freshFix) && handed[0].root[0].text === freshText && !SKILL_NAMES.includes('doctrine-zeta-probe') && freshText.includes('doctrine-zeta-probe') &&
    handed[1].docs.includes(dottedFix) && handed[1].root[0].text === dottedText && dottedFix.name === 'doctrine-v2.0/SKILL.md' && dottedText.includes('doctrine-v2x0') && !dottedText.includes('doctrine-v2.0'),
    'a fixture left out of the documents check() saw proves nothing about it')
  clause('clause 3sh — the fake tree really holds an ignored copy, a deleted manifest, a userConfig description, a listed dependency manifest and a manifest inside .git, which the wanted lists leave out, and a new unstaged manifest, which they keep',
    tracked.includes('gone/plugin.json') && MANIFESTS['gone/plugin.json'] === null && /Fourteen skills/.test(MANIFESTS['.claude-plugin/plugin.json']) &&
    ignored.includes('.scratch/copy/plugin.json') && tracked.includes('node_modules/x/plugin.json') && untracked.includes('new/plugin.json') && !tracked.includes('new/plugin.json') &&
    !WANT.some((w) => /Fourteen|Dependency|Ignored|gone/.test(w)) && WANT.some((w) => /Not yet staged/.test(w)) &&
    TREE['/a/node_modules'].includes('plugin.json') && TREE['/a/nested'].includes('.git') && TREE['/a/.git'].includes('plugin.json'),
    'a fake tree without the cases it claims would make clauses 1sh and 1si pass for the wrong reason')

  return bad ? 1 : 0
}
