// Gate for the one artifact in this repo that had none: the prose.
//
// The harness code has tamper fixtures: `round.tamper.json` for the workflow script, and the
// clauses `floor.md` defines for the floor. Both are run by hand. The documents beside it were
// checked only by reading, which is why every hard finding across five review rounds was a claim
// that had gone stale rather than a defect in the code. Each of those
// failures was mechanically detectable. This is the detector.
//
//   node tools/doc-check.mjs            run the gate over the repo
//   node tools/doc-check.mjs --selftest three-clause tamper test, per CLAUDE.md
//
// Exit 0 clean, 1 on any finding, and 2 when `--selftest` could not load its sidecar and so ran no
// clause at all. It reports; it never edits.
//
// Two files. This one holds the checker; `doc-check.selftest.mjs` holds the clauses that test it and
// says why they are not here. The gate runs without it; only `--selftest` loads it.
//
// What this does NOT catch, stated because a silent limitation is worse than a small one.
//
// The corpus is every `.md` under the skills plugin's `plugins/doctrine/skills/` (called `skills/` below) **plus the prose inside `round.tamper.json`** — its
// `_readme` and every fixture `_note`. That second half is not incidental: the echo defect this
// tool was built after happened there, in seven fixture notes. The hub and the wrappers were
// added because the hub is the widest-reaching file in the repo and was the one with no
// mechanical gate at all; the echo rule is what earns their place, since a wrapper restating hub
// posture is an unversioned fork of it and that is the architecture's central law.
//
// The dangling check reads only documents that name at least one *live* hyphenated fixture, so most
// of the corpus is never scanned for dangling references at all. The hyphen requirement is what
// makes that scoping safe rather than lucky: `clean` and `broken` are fixture keys and also
// ordinary English words, and while they armed the scan, one backticked `clean` anywhere turned
// every hyphenated token in that document into a finding, and a single such word added to the hub
// turned every skill name the hub mentions into one. Arming is per document: the findings all land
// against the document carrying the word.
//
// **That requirement has a losing side and it is not disclosed anywhere else.** A document armed
// only by bare-word keys is no longer scanned, so a stale hyphenated reference sitting beside a
// live `clean` is now missed where it once reported. No document in the corpus is in that state
// today, and the trade was taken knowingly: the false-positive side was reachable by one ordinary
// English word, the lost-positive side needs a document that names a bare key, names no hyphenated
// key, and carries a stale hyphenated reference. No roster of which files those are belongs
// here: it would be stale the next time a fixture is named anywhere, which is the same defect the
// roster rule below exists to catch. The scoping is derived from the corpus rather than from an
// allowlist, and it is why `background-image`, `data-theme` and `max-w-3xl` are not read as fixture
// references — though note that those tokens are excluded because the documents carrying them are
// not armed, not because they sit outside the corpus, and not by any judgement about the words. Add one backticked live fixture name to a document and
// every hyphenated CSS token in it becomes a finding.
//
// The derivation check is the one rule that reads the fixture file rather than the prose: every
// fixture must carry `clean` in its `expect`, because that is the rule the documents tell readers to
// classify fixtures by, and one it cannot classify unmoors every known-good claim downstream.
//
// A document naming only a stale fixture and no live one is out of scope: that is the rename
// case where the last reference in a file goes stale, and nothing here will catch it.
//
// **A fenced block is a code sample wherever it appears, and an HTML comment is prose the author
// struck out.** Both come out before every check in this file — not before two of them, which is
// what an earlier version of this sentence claimed while the dangling scan still read raw text.
// Neither carries a citation; neither states a rule a citation may resolve against; neither
// contributes a fixture reference. Fences open on backticks or tildes, may open under any nesting of
// list and block-quote markers in either order, and close only on a bare run at least as long as the
// opener — an info string after the markers opens, it never closes.
//
// **Comments come out before fences, and a comment is only what closes.** A `<!--` with no `-->`
// after it is not taken out as a comment: the comment pass leaves the text under it where it is,
// for the fence pass and the checks to read like any other text, though where that opener really
// opens a comment a reader of the rendered page sees none of it. And a `<!--` that does have a
// `-->` after it is taken as a comment wherever it is written, inside a fenced code sample or an
// inline code span as much as in prose: everything up to that `-->` goes with it, a fence's closing
// line included, and the rest of the document can then read as fenced, where no check sees it.
// Every check here has both, the exemption check with them.
//
// The asymmetry that stood here briefly, keeping fences in the source so a rule written inside one
// could still be quoted, was wrong in the more expensive direction: it let a JSON blob and a diff
// hunk certify a rule that no document states. A citation resolvable only from inside a code fence
// has not found its rule. The cost of the symmetric rule is that a genuine citation written inside
// a fence is invisible, and that a rule genuinely stated only inside a fence cannot source one.
//
// Indented four-space blocks are not treated as fences, because this corpus indents list
// continuations far more often than code and stripping them would silence real citations.
//
// Only `backticked` tokens are read, wherever they sit — a name inside a Markdown link's text is
// still backticked and is still read. A fixture named in plain prose is
// invisible. Fenced blocks and HTML comments are excluded, here as everywhere. Reading unticked words would mean guessing
// which ordinary hyphenated words are fixture names, which is the false-positive problem the
// scoping rule exists to avoid.
//
// **The echo rule cannot see a claim duplicated inside citation syntax, or inside a fence.** Both
// are removed before it compares, for the reasons above, so a rule forked by two documents that each
// wrap it in an attribution is invisible to it — the anchor rule is what covers that case instead.
//
// A fixture whose key has no hyphen — `clean`, `broken` — can never be reported as dangling,
// because a bare English word in backticks is indistinguishable from a fixture reference. Renaming
// one of those is invisible here.
//
// A sentence ends at terminal punctuation followed by any of `*`, `_`, `'`, `"`, `)` or `]`. Without that the echo rule was blind to exactly
// the case it exists for: this corpus bolds the end of a rule constantly, and a sentence glued to
// the bolded one before it never matches the same sentence standing alone elsewhere. A hub rule
// copied verbatim into a wrapper went unreported until this was fixed.
//
// The backtick is deliberately **not** in that set. It was, and inline code containing terminal
// punctuation — a `` `?` `` in a prose sentence — then split mid-sentence and manufactured echoes
// out of two unrelated tails.
//
// Splitting more finely cuts both ways, and the honest statement is not "louder". It lets the echo
// rule see a claim that was previously glued to its neighbour, and it can also drop a long claim
// below the fifteen-word threshold by cutting it in two, hiding an echo the coarser split caught.
// Measured over the corpus when the change was made: nothing that was firing went silent, and no
// sentence came near the roster threshold under either splitter. Re-measure rather than trusting
// this sentence — it is a report of one run, not a property.
//
// The thresholds are three names in a sentence and fifteen words in a repeated claim; a two-name
// list and a shorter repeated phrase pass. A roster spread across bullet points or table rows, one
// name each, passes: a bullet and a table row are each their own sentence, so an ordinary three-item
// list and a fixture table are not false positives. That cuts both ways — a genuine roster written
// one name per row is not caught.
//
// **The skill count and roster rule reads more than the corpus, and catches less than its name.**
// Beside the skills it reads `README.md` and `CLAUDE.md` at the repo root and the top-level and
// `plugins[]` descriptions of every `plugin.json` and `marketplace.json` in the tree, a hidden folder's
// and one under `docs/` included, never one under node_modules and never another field such as a
// `userConfig` description; `docs/` prose is not read. `rootManifests` says how the tree is listed.
// The other checks never read those files, so a claim shared between CLAUDE.md and a skill is no echo.
// The selftest holds one table of what each rule must catch and one of what it must pass; this
// paragraph is written from them. A count is a number, in words up to twenty or in digits, never the
// tail of a version or of a hyphenated compound, then `skills` or `wrappers` as a whole word (not
// "skills-based", "skills/x.md" or "skills/*"), with only spaces or one line break between, never out
// of a heading's line (hashes then a space, after any list or quote markers, so "#123" is not one),
// emphasis ignored, a list marker never read as emphasis, and every code span skipped (a backtick run
// no backslash escapes, closed by a run of the same length within its paragraph). So "fifteen doctrine skills", a count
// whose number or noun sits in a code span and a count in any other words pass, and "run two skills at
// a time" trips and is reworded. A roster is a run of three or more skill names, backticked or bare,
// `doctrine:`- or `/doctrine:`-prefixed or not, each a whole name (not "doctrine-audit.md",
// "doctrine-audit/*.md" or "doctrine:external"), with only commas, `and`, `or`, spaces, round or square brackets and at most one
// line break between them, never out of a heading's line; names each with its own verb, a bulleted list
// or table one name per line, names on either side of a blank line, and a name after another
// namespace's colon pass. A skill name is a folder holding a SKILL.md, so nothing here lists them.
//
// The anchor check reads only an **attributed** citation — `` `floor.md`'s "quote" ``,
// `` `## Section`'s "quote" ``, `item 3's "quote"`. A quote used as a template string an agent must emit verbatim, as an
// illustration, as a paraphrase or as an entry title is not an anchor, and no syntax separates
// those from a citation, so **most quoted spans in the corpus are never read**. Two attribution
// shapes are also skipped on purpose: an unbackticked noun label, and `step N's`, which in this
// corpus names the question a step asks rather than that step's words — widening to it was tried
// and reported template strings as citations. A third is skipped by accident and stated here rather
// than fixed: only the ASCII apostrophe is matched, so a citation written with a typographic `'`
// is invisible. No count of any of these is recorded; re-measure if it matters. Precision was
// chosen over recall on purpose: a first draft that read every quoted span reported mostly
// paraphrases, and a gate that has to be ignored is a review round with extra steps. No count of
// either set is recorded here, because a count in a comment is not re-measured and is then cited
// as fact — the first version of this paragraph carried two and both were wrong.
//
// **Two strengths of resolution, and only one of them is provenance.** A label ending in `.md`
// names a document, so the citation must resolve in *that* document. A `.md` label the corpus does
// not hold is **not judged at all**: it may be a live file outside `skills/` — this repo backticks
// `CLAUDE.md` constantly — or a path that no longer exists, and nothing here can tell those apart,
// so a citation to a document deleted from outside the corpus is a gap this gate does not close. A `## Section` heading or an `item 3` names a
// place without saying which document it is in, so those resolve against the whole corpus instead
// — which passes a citation whose words happen to appear in an unrelated file. That is the weaker
// test, and a false clean there is possible by construction.
//
// A `.md` label resolving to several corpus paths — many documents here are named `SKILL.md` —
// identifies none of them, and is reported as ambiguous rather than searched across all of them,
// which would be the corpus-wide test wearing the strict one's message. An exact corpus key always
// wins, so a label carrying enough path to be a key is unambiguous even when longer paths end with
// it. The namespace is the corpus key, relative to `skills/`. A label may carry that prefix —
// this repo writes `skills/<skill>/FILE.md` in its own prose — or the checkout's
// `plugins/doctrine/skills/`, where the skills sit since the plugin split, and no other. A label that merely
// *ends* with a corpus key, `archive/doctrine/SKILL.md` against a live `doctrine/SKILL.md`, is a
// different path and reads as absent, which is the stale-copy case this rule exists to catch.
//
// A section or item citation is searched across every document including the one carrying it: a
// document may state a rule and cite it elsewhere in itself, and the strip below is what makes that
// safe to allow.
//
// **A citation resolves against source prose only, never against another citation.** Every
// attributed citation is stripped from every document before the search, which is what stops a
// citation satisfying itself and stops one citation certifying another as its source. The cost is
// real: a document whose words exist only inside its own quotations cannot serve as anyone's
// source, and a document that is very largely quotation is exactly that case.
//
// Emphasis is removed from the citation and from its source alike before comparison (fences come
// out earlier, in a pass of their own), and a code span keeps its content whatever length of
// backtick run delimits it, so two citations differing only in a backticked term are told apart.
// The citation is extracted before that removal and its source after it, so an unbalanced backtick
// inside a quotation is not handled. Citations under six words are skipped as too weak to match,
// which silently exempts a short dead citation. A citation carrying an ellipsis is skipped whole
// rather than checked fragment by fragment, so a deliberate elision is never read at all.
//
// **The exemption rule reads three word stems and nothing else.** A sentence is about claims in a
// rewrite when it carries `rewrit` and `claim`, and it carries the exemption when it also carries
// `refut`, each in any case and inside any longer word. So a sentence that preserves claims in other
// words ("keep the author's meaning") is never read. An exemption in the sentence after it does not
// exempt a sentence: where some other sentence in the document carries all three stems, the first is
// reported although its paragraph is right, and the repair is to put the exemption in the sentence
// that states the rule, and where none does the document is quiet, since a sentence carrying `refut`
// without the other two is not read either. `refut` anywhere in a sentence that carries the other
// two exempts it, whatever the sentence says about refuting. The rule compares sentences inside one
// document only, and is quiet in a document where no such sentence carries the exemption, so a
// document that states preservation bare everywhere passes.
//
// Its sentence never crosses a line break, which the other rules' sentences do. That is what keeps a
// heading, a frontmatter field or a comment on the line above out of the sentence under it, and it
// is why the line it names is exact. The cost: a sentence wrapped over two lines is read as two, so
// one with `rewrit` on its first line and `claim` on its second is not a site, and an exemption
// wrapped onto the next line exempts nothing. Two sites on one line are one finding. Inside a line
// its sentences are the shared splitter's, which ends one at any full stop, `!` or `?` followed by
// a space: an abbreviation or an ellipsis between the two stems splits the site in two and neither
// half is read.
//
// **The span-marker rule reads one shape: `from`, a marker in single backticks or double quotes, and
// the word `through`.** That is the shape every span-copy instruction in this corpus has used. It
// reads no further for intent, so a range of values written that way, `from "low" through "high"`, is
// read as an instruction and trips: write such a range with `to`, or unquoted. `from X to Y` is not
// read at all, because this corpus writes commit and version ranges that way and their first endpoint
// is usually first named right there. A marker described rather than quoted ("the bold word
// Blocking") is not read, and that is the repair the rule pushes towards, not a gap in it. A marker in
// a double-backtick code span is not read either.
//
// Only the opening marker is tested; where the extraction ends is not. The span is taken to be the
// marker's one occurrence outside every span-copy instruction, so the marker mentioned again outside
// them, before or after its definition, is reported as ambiguous even where the first hit happens to
// be right: state the marker once. An instruction's extent is its `from … through` words alone, so a
// mention earlier in the instruction's own sentence counts as outside it: beside a definition that
// makes the instruction ambiguous, and with no definition the mention is taken for the span and
// nothing is reported. Everything is looked for in the instruction's own document, so an instruction
// naming a span in another document is judged against the wrong one, and passes or trips by accident.
//
// `CLAUDE.md` and `README.md` are outside the corpus of every rule but the skill count and roster
// rule, so this tool polices its own description only for a count or roster of skills. And these
// rules catch reference, roster, echo, derivation, citation, exemption, span-marker, skill-count and
// skill-roster defects only: any other stale *number*,
// or a claim paraphrased rather than copied, passes untouched. Both the echo rule and the citation
// rule read text through one normalisation: emphasis, case and spacing fall away, and a code span
// keeps its content. A rule copied and then bolded is the same rule; a rule naming `node floor.mjs`
// is not the rule naming `node other.mjs`. These were two different normalisations once, and the
// difference was wrong in both directions. This narrows the class that has to
// be caught by reading; it does not close it.

import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const GAUNTLET = path.join(ROOT, 'plugins/doctrine/skills/doctrine-gauntlet')
const SKILLS = path.join(ROOT, 'plugins/doctrine/skills')
// Corpus keys are relative to `skills/`, and this repo writes `skills/<skill>/FILE.md` in its own
// prose, so that prefix is accepted on a label, and so is CHECKOUT_ROOT below. Any other prefix names a different path.
const CORPUS_ROOT = 'skills/'
// Where the skills sit in this checkout since the plugin split (E19); a label may carry either prefix.
const CHECKOUT_ROOT = 'plugins/doctrine/skills/'

// A roster is a list in one sentence. Individual claims about named fixtures are separate
// sentences and are legitimate — that distinction is the whole reason this is per-sentence.
// Both thresholds are deliberately loose. A two-name list and a short repeated phrase pass;
// the rules exist to catch registers and copied rules, not to police every recurrence.
const ROSTER_IN_ONE_SENTENCE = 3
// Long enough that an echoed rule trips it and an ordinary shared phrase does not.
const ECHO_MIN_WORDS = 15
// Short citations match half the corpus by accident; six words is where that stops.
const CITATION_MIN_WORDS = 6

// A citation is a quote attributed to a named source. Anything else in double quotes here is a
// template, an illustration, a paraphrase or a title, and none of those is an anchor.
const ATTRIBUTED = /(?:`([^`\n]+)`|(item \d+))'s?\s+"([^"]*?)"/g
// A fenced block is an illustration, and a citation-shaped line inside one is an example of a
// citation, not a citation. Discovery has to see the text with fences already gone, or it reports
// the example as a dead anchor.
// Everything a reader would not read as prose comes out here, so every check reads prose alone. One
// check does not take the text exactly as this leaves it: the exemption and span-marker checks take
// comments out themselves first, to keep their line breaks, and only then call this for the fences,
// so a change to how a comment is recognised is a change in every place that does it. An HTML comment is prose the author struck out: a citation inside one is not made, and a
// rule inside one is not stated. A fenced block is a code sample the same way.
/** Strips everything a reader would not read as prose: HTML comments and fenced blocks, each
    replaced by a CUT so the text on either side never becomes adjacent. */
const prose = (text) => {
  const uncommented = text.replace(/<!--[\s\S]*?-->/g, CUT)
  let open = null
  return uncommented.split('\n').map((line) => {
    // A fence can open inside a list item or a block quote, so leading markers are skipped. It only
    // *closes* on a line that is nothing but the marker run: ```` ```not-a-close ```` opens an info
    // string, it does not close anything.
    const lead = '^(?:[ \\t]*(?:>|[-*+][ \\t]|\\d+[.)][ \\t]))*[ \\t]*'
    const opener = line.match(new RegExp(lead + '(`{3,}|~{3,})'))
    const closer = line.match(new RegExp(lead + '(`{3,}|~{3,})[ \\t]*\\r?$'))
    if (open) {
      if (closer && closer[1][0] === open[0] && closer[1].length >= open.length) open = null
      return CUT
    }
    if (opener) { open = opener[1]; return CUT }
    return line
  }).join('\n')
}
// Removing a citation must not let the prose on either side of it become adjacent: replacing it
// with a space and then collapsing whitespace manufactures a sentence that was never written, and
// a citation can then resolve against text assembled out of its own removal. A NUL is not
// whitespace, so it survives the collapse and keeps the two sides apart.
const CUT = '\u0000'
// Reduce a citation and its source to the same shape before comparing: code is formatting, not
// text, and so is emphasis. One function rather than two composed at each call site, because the
// two halves are never wanted apart and splitting them is how a comparison ends up applying one
// side's reduction and not the other's.
// Two texts say the same thing when only emphasis, case and spacing differ. Code spans keep their
// content and are protected from the emphasis pass: `run_state` and `runstate` are different names,
// and a rule naming `node floor.mjs` is not the rule naming `node other.mjs`. Deleting code spans
// instead, which this did, made those pairs indistinguishable in opposite directions — a false echo
// one way, a false resolution the other. One normaliser now, correct for both rules.
const HOLD = '\u0001'
/** Reduces a text to the form two claims are compared in: emphasis and case dropped, whitespace
    collapsed, code spans kept verbatim. */
const comparable = (t) => {
  const spans = []
  const held = t.replace(/(`+)([\s\S]*?)\1/g, (_, __, body) => HOLD + (spans.push(body) - 1) + HOLD)
  return held
    .replace(/[*_]/g, '')
    .replace(new RegExp(HOLD + '(\\d+)' + HOLD, 'g'), (_, i) => spans[Number(i)])
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}


// A bullet is its own sentence. Without the list-marker boundaries a three-item list reads as
// one sentence and trips the roster rule, which is a false positive in a gate.
//
// The five ways a sentence can end, in the order the alternation tries them:
//   1. terminal punctuation, with trailing quotes and emphasis pulled along
//   2. a blank line
//   3. the next bullet
//   4. the next numbered item
//   5. the next table row, however deeply nested in quotes or lists
// Written as one literal rather than a joined array of commented parts: a literal is checked by the
// parser on every run, where a constructed pattern is checked by nothing here.
const SENTENCE_BOUNDARY = /(?<=[.!?][*_"')\]]*)\s+|\n\n+|\n(?=\s*[-*+]\s)|\n(?=\s*\d+[.)]\s)|\n(?=(?:[ \t]*(?:>|[-*+][ \t]|\d+[.)][ \t]))*[ \t]*\|)/

/** Splits prose into sentence-like units. Three checks count against these: the roster/dangling
    pass, the echo pass, and the exemption pass, which hands it one line at a time. Derivation reads
    fixture objects and the anchor pass scans whole prose. */
const sentences = (text) => text.split(SENTENCE_BOUNDARY).map((s) => s.trim()).filter(Boolean)
/** Every backticked span in a text, contents only, in source order. */
const ticked = (text) => [...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1])
// A fixture name is lowercase-hyphenated with no dot or slash — `clean-exits`, not `floor.md`.
/** True when a token could name a fixture. Shape only; says nothing about whether one exists. */
const fixtureShaped = (t) => /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(t)

// What every check runs against.

/** The fixture names, `_readme` excluded because it is prose rather than a fixture. */
const fixtureKeys = (tamper) => Object.keys(tamper).filter((k) => k !== '_readme')

/** Assembles what every check but the count and roster rule runs against, from the corpus the
    header defines: `.md` under `plugins/doctrine/skills/`, plus the `_note` and `_readme` prose inside
    the fixture file. Root files such as CLAUDE.md and README.md are outside it; only the count and
    roster rule reads them. */
function buildCorpus(keys, tamper, docs) {
  const noted = keys.filter((k) => tamper[k]._note).map((k) => ({
    name: `round.tamper.json → ${k}._note`, text: tamper[k]._note,
  }))
  const sources = [...docs, ...noted]
  if (tamper._readme) sources.push({ name: 'round.tamper.json → _readme', text: tamper._readme })
  return sources
}

/** The set of source names that name at least one real fixture, and are therefore documents *about*
    fixtures. Without this scoping, `background-image`, `data-theme`, `max-w-3xl` and every skill
    name are fixture-shaped and the dangling check drowns in them. Derived from the corpus, so
    there is no allowlist to rot. */
function documentsAboutFixtures(sources, keySet) {
  return new Set(sources
    .filter((src) => ticked(prose(src.text)).some((t) => keySet.has(t) && fixtureShaped(t)))
    .map((s) => s.name))
}

// The six checks. Each returns its own findings rather than pushing into a shared array, so
// none of them can silently depend on what another one did first.

/** The rule the documents tell readers to use, asserted against the fixture file itself. If this
    ever fails, every "known-good" claim downstream is unmoored. */
function checkDerivation(keys, tamper) {
  return keys
    .filter((k) => !(tamper[k].expect && 'clean' in tamper[k].expect))
    .map((k) => `derivation: fixture \`${k}\` has no \`clean\` in its expect — the known-good rule cannot classify it`)
}

/** Roster and dangling, together and in this order on purpose. Both read the same sentence, and a
    document carrying one of each reports them interleaved. Splitting these into two passes would
    reorder real findings, and no clause below pins that, so this comment is the only thing keeping
    it. */
function checkFixtureReferences(sources, keySet) {
  const aboutFixtures = documentsAboutFixtures(sources, keySet)
  const findings = []
  for (const src of sources) {
    for (const s of sentences(prose(src.text))) {
      const named = [...new Set(ticked(s).filter((t) => keySet.has(t)))]
      if (named.length >= ROSTER_IN_ONE_SENTENCE) {
        findings.push(`roster: ${src.name} names ${named.length} fixtures in one sentence (${named.join(', ')}) — a roster goes stale whenever any other fixture is added`)
      }
      for (const t of new Set(ticked(s))) {
        if (aboutFixtures.has(src.name) && fixtureShaped(t) && !keySet.has(t)) {
          findings.push(`dangling: ${src.name} references \`${t}\`, which is not a fixture in round.tamper.json`)
        }
      }
    }
  }
  return findings
}

/** An anchor must still resolve in source prose somewhere: outside the citation, though not
    necessarily outside the citing document. A citation whose source has moved on is worse than no
    citation, because the reader greps it, finds nothing, and cannot tell whether the rule was
    deleted or merely reworded. A rule that stated this about itself, with nothing enforcing it, sat
    cited for ten rounds after the quote was deleted.

    On the NUL handling, which is the same rule in three places and is stated once here. Raw NULs
    come out of a text BEFORE anything inserts one. Afterwards, the strip would erase the marks
    `prose()` just left where a fence or comment was removed, and the words on either side of the
    removal would become adjacent again — which is exactly what the mark exists to prevent. That
    applies to the searchable text, to the label, and to the quotation alike. */
function checkAnchors(sources) {
  const findings = []
  const searchable = new Map(sources.map((o) =>
    [o.name, comparable(prose(o.text.split(CUT).join('')).replace(ATTRIBUTED, CUT))]))

  for (const src of sources) {
    for (const m of prose(src.text).matchAll(ATTRIBUTED)) {
      const label = (m[1] || m[2]).split(CUT).join('')
      const quote = comparable(m[3].split(CUT).join(''))
      // Too short to be distinctive, or elided, so it cannot be matched against anything.
      if (quote.split(' ').length < CITATION_MIN_WORDS || quote.includes('…') || quote.includes('...')) continue

      // A label ending in `.md` names a document, so the citation resolves against that one document
      // and nothing else. Searching the whole corpus instead passes a citation whose words happen to
      // appear in an unrelated file, which is a false clean on the one check whose entire job is
      // provenance. A section heading or an item number names a place inside some document without
      // saying which, so those keep the corpus-wide search — the weaker test, recorded in the header.
      const target = resolveLabel(label, searchable)

      // A `.md` label the corpus does not hold names a document this gate cannot read. It may be a
      // live file outside `skills/` or a path that no longer exists, and nothing here can tell those
      // apart, so the citation is not judged either way.
      if (target && target.length === 0) continue
      if (target && target.length > 1) {
        findings.push(`anchor: ${src.name} attributes a quotation to \`${label}\`, which names ${target.length} documents (${target.join(', ')}) — the citation cannot resolve against one of them`)
        continue
      }
      const haystack = target ? searchable.get(target[0]) : [...searchable.values()].join(CUT)
      if (!haystack.includes(quote)) {
        findings.push(target
          ? `anchor: ${src.name} quotes "${quote.slice(0, 70)}" as \`${label}\`'s words, and \`${label}\` does not contain it`
          : `anchor: ${src.name} quotes "${quote.slice(0, 70)}" as ${label}'s words, and no document in the corpus contains it outside a citation`)
      }
    }
  }
  return findings
}

/** Which documents a citation label points at. Returns null for a label that names no document —
    a section heading or an item number — which is the caller's signal to search the whole corpus
    instead. Otherwise an array: empty when the label resolves nowhere in the corpus, longer than
    one when it is ambiguous. */
function resolveLabel(label, searchable) {
  if (!/\.md$/.test(label)) return null
  if (searchable.has(label)) return [label]
  return [...searchable.keys()].filter((n) => n.endsWith('/' + label) || label === CORPUS_ROOT + n || label === CHECKOUT_ROOT + n)
}

/** A claim restated in two places is an unversioned fork: correcting one cannot reach the other.
    Fences and attributed citations come out first, and the citation is replaced by the same CUT the
    anchor path uses. This corpus is told to re-quote rather than echo, so two documents citing one
    rule are obeying that; a space here instead would splice the halves around a citation into a
    claim nobody wrote. */
function checkEchoes(sources) {
  const placesByClaim = new Map()
  for (const src of sources) {
    for (const s of sentences(prose(src.text).replace(ATTRIBUTED, CUT))) {
      const claim = comparable(s)
      // A CUT is where a fenced line or a comment was, never a word: a fenced block is not a claim.
      if (claim.split(' ').filter((w) => w !== CUT).length < ECHO_MIN_WORDS) continue
      if (!placesByClaim.has(claim)) placesByClaim.set(claim, [])
      placesByClaim.get(claim).push(src.name)
    }
  }
  const findings = []
  for (const [claim, where] of placesByClaim) {
    if (where.length > 1) {
      findings.push(`echo: the same ${claim.split(' ').length}-word claim appears in ${where.length} places (${where.join('; ')}) — "${claim.slice(0, 70)}…"`)
    }
  }
  return findings
}

/** A document that limits claim preservation to unrefuted claims in one sentence and states it bare
    in another tells a rewriter two things, and the bare one wins wherever it is the one read. The
    unit is a sentence inside one line: one about claims in a rewrite either carries the exemption or
    does not. Quiet where no sentence in the document carries it, since there is then nothing to
    disagree with.

    One line at a time, because the splitter does not end a sentence at a single line break: it hands
    back a heading, a frontmatter field or a stripped fence together with the line under it, and that
    line above then takes the finding or lends its words to the test. `prose()` drops a comment's
    line breaks with the comment, so they are put back first, and the space put in front of the mark
    keeps a sentence that ends at a comment from running into the next one. */
function checkRefuteExemption(sources) {
  const findings = []
  for (const src of sources) {
    const text = prose(src.text.replace(/<!--[\s\S]*?-->/g, (m) => ' ' + CUT + m.replace(/[^\n]/g, '')))
    const sites = text.split('\n').flatMap((l, i) => sentences(l)
      .filter((s) => /rewrit/i.test(s) && /claim/i.test(s))
      .map((s) => ({ line: i + 1, exempt: /refut/i.test(s) })))
    const exempt = sites.find((s) => s.exempt)
    if (!exempt) continue
    for (const line of new Set(sites.filter((s) => !s.exempt).map((s) => s.line))) {
      findings.push(`exemption: ${src.name}:${line} speaks of claims in a rewrite without the refute exemption that line ${exempt.line} carries — a claim the sources refute is corrected, and a sentence that does not say so reads as keeping it`)
    }
  }
  return findings
}

// A span-copy instruction: `from`, a quoted or backticked opening marker, then the word `through`.
const SPAN_COPY = /\bfrom\s+(?:`([^`\n]+)`|"([^"\n]+)")\s+through\b/gi

/** An instruction that names the text to paste by its opening words sends an agent searching for
    those words, and what it pastes starts at the first hit. The span is the marker's one occurrence
    outside every span-copy instruction. Where the first occurrence sits inside such an instruction,
    its own or another's, the paste is the instruction: a gauntlet round once went out with an empty
    blocking definition that way. Where the marker occurs nowhere outside them there is no span, and
    where it occurs more than once outside them the first hit may be a mention, not the span. One
    document at a time, fences and comments out first, a comment's line breaks kept so the lines named
    are exact. */
function checkSpanMarkers(sources) {
  const findings = []
  for (const src of sources) {
    const text = prose(src.text.replace(/<!--[\s\S]*?-->/g, (m) => CUT + m.replace(/[^\n]/g, '')))
    const spans = [...text.matchAll(SPAN_COPY)].map((m) => ({ at: m.index, end: m.index + m[0].length, marker: m[1] ?? m[2] }))
    const inside = (i) => spans.some((s) => i >= s.at && i < s.end)
    const lineOf = (i) => text.slice(0, i).split('\n').length
    for (const s of spans) {
      const all = []
      for (let i = text.indexOf(s.marker); i !== -1; i = text.indexOf(s.marker, i + 1)) all.push(i)
      const outside = all.filter((i) => !inside(i))
      const head = `span-marker: ${src.name}:${lineOf(s.at)} names its span from "${s.marker}", which`
      if (!outside.length) findings.push(`${head} occurs nowhere outside a span-copy instruction — a literal search has no span to land on`)
      else if (inside(all[0])) findings.push(`${head} first occurs at line ${lineOf(all[0])} inside a span-copy instruction, not at the span on line ${lineOf(outside[0])} — a literal search pastes the instruction`)
      else if (outside.length > 1) findings.push(`${head} occurs ${outside.length} times outside span-copy instructions (lines ${outside.map(lineOf).join(', ')}) — a literal search takes the first, which may be a mention and not the span`)
    }
  }
  return findings
}

// The gate itself.

// A number, never the tail of a version (3.0.0) or of a compound (twenty-five), then skills or wrappers
// with only spaces or one line break between, and the noun a whole word, not the head of
// "skills-based" or "skills/x.md": "Phase two validates skills" is not a count.
const COUNT = /(?<![\w.-])(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|\d+)(?:[ \t]+|[ \t]*\r?\n[ \t]*)(?:skills|wrappers)(?![\w-]|[./]\S)/gi
// A heading's line: hashes then a space or the line's end, after any list or quote markers, so "#123"
// is not one and "- ## Step 2" is.
const HEADING = /^[ \t]*(?:(?:[-*+]|\d+[.)]|>)[ \t]+)*#{1,6}(?:[ \t]|$)/
// A code span: a backtick run no backslash escapes, closed by a run of the same length, never across a
// blank line.
const CODE_SPAN = /(?<![\\`])(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\1(?!`)/g
// What may stand between two names of one roster: separators, and at most one line break.
const rosterGap = (g) => /^[\s,()[\]]*(?:\b(?:and|or)\b)?[\s,()[\]]*$/.test(g) && (g.match(/\n/g) || []).length <= 1
const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A hand-written count or roster of skills goes stale the day a skill is added, and adding one is
    meant to change one folder and nothing else. A skill is a folder holding a SKILL.md, read from
    the documents' own names, so no list of skills is kept here either. Reads every document handed
    to it, the skill documents and the root ones (README.md, CLAUDE.md, manifest descriptions);
    fences and comments come out first, their line breaks kept so the lines named are exact. */
function checkSkillCounts(sources) {
  const names = [...new Set(sources.map((s) => s.name.match(/^([^/]+)\/SKILL\.md$/)?.[1]).filter(Boolean))]
  const nameAt = names.length && new RegExp('`?/?(?:doctrine:)?(' + names.sort((a, b) => b.length - a.length).map(literal).join('|') + ')(?![\\w-]|[.:/]\\S)`?', 'g')
  const findings = []
  for (const src of sources) {
    const text = prose(src.text.replace(/<!--[\s\S]*?-->/g, (m) => CUT + m.replace(/[^\n]/g, '')))
    const lineOf = (i, t = text) => t.slice(0, i).split('\n').length
    const lineAt = (t, i) => t.slice(t.lastIndexOf('\n', i - 1) + 1, (t.indexOf('\n', i) + 1 || t.length + 1) - 1)
    // For the count alone, emphasis goes, so `nine **wrappers**` reads as the count it is, and every code
    // span, of any backtick run and across a line, becomes a run of marks that is neither space nor word,
    // since a command is not prose; only `*` and `_` go and line breaks stay, so the lines named are exact.
    // A list marker at a line's start is marked before emphasis goes, so "2" then "* Skills" stays two lines' words.
    const counted = text.replace(CODE_SPAN, (s) => s.replace(/[^\n]/g, HOLD)).replace(/^([ \t>]*)[*+-](?=[ \t])/gm, `$1${HOLD}`).replace(/[*_]/g, '')
    for (const m of counted.matchAll(COUNT)) {
      // A count may wrap onto the next line, never out of a heading's line.
      // The heading test reads the number's line in `text`, since `counted` has marked its list markers.
      if (m[0].includes('\n') && HEADING.test(text.split('\n')[lineOf(m.index, counted) - 1])) continue
      findings.push(`skill-count: ${src.name}:${lineOf(m.index, counted)} says "${m[0].replace(/\s+/g, ' ')}" — a hand-written count of skills goes stale when one is added; say what they do, not how many there are`)
    }
    if (!nameAt) continue
    // A name right after a word, a hyphen, a dot, a slash or another namespace's colon is not this plugin's.
    const hits = [...text.matchAll(nameAt)].filter((m) => !/[\w.:/-]/.test(text[m.index - 1] ?? ''))
    for (let i = 0; i < hits.length;) {
      let j = i
      // A run may wrap onto the next line, never out of a heading's line.
      const joins = (a, b) => { const g = text.slice(a.index + a[0].length, b.index); return rosterGap(g) && !(g.includes('\n') && HEADING.test(lineAt(text, a.index))) }
      while (j + 1 < hits.length && joins(hits[j], hits[j + 1])) j++
      const run = [...new Set(hits.slice(i, j + 1).map((m) => m[1]))]
      if (run.length >= ROSTER_IN_ONE_SENTENCE) {
        findings.push(`skill-roster: ${src.name}:${lineOf(hits[i].index)} lists ${run.length} skills in a row (${run.join(', ')}) — a hand-written roster of skills goes stale when one is added`)
      }
      i = j + 1
    }
  }
  return findings
}

/** Runs every check over one corpus and returns the findings as printable strings, in the order
    they are reported. Pure: it reads nothing and writes nothing. The order below is the output
    contract. Nothing standing verifies it across checks: one selftest clause asserts two findings
    of one check in order, and none asserts findings of two checks together. `root` is the documents
    outside the skills that only the count and roster rule reads. */
function check({ tamper, docs, root = [] }) {
  const keys = fixtureKeys(tamper)
  // Derivation first, which is the order the reads happened in before this was split up.
  const derivation = checkDerivation(keys, tamper)
  const sources = buildCorpus(keys, tamper, docs)
  return [
    ...derivation,
    ...checkFixtureReferences(sources, new Set(keys)),
    ...checkAnchors(sources),
    ...checkEchoes(sources),
    ...checkRefuteExemption(sources),
    ...checkSpanMarkers(sources),
    ...checkSkillCounts([...docs, ...root]),
  ]
}

/** Every `.md` path under a directory, recursively. */
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : (e.name.endsWith('.md') ? [path.join(dir, e.name)] : []))

/** The manifest descriptions the count and roster rule reads, under `root`: the top-level and
    `plugins[]` descriptions of every plugin.json and marketplace.json in the tree, none under
    node_modules, never another field such as a `userConfig` description. At the top of a checkout the
    tree is git's tracked and unignored files, so an ignored scratch copy is never read; where `root`
    holds a `.git` and git cannot answer, it refuses rather than walk past what git would ignore; with
    no checkout at the top (a `git archive` copy) it walks, skipping `.git`, node_modules and any folder
    holding a `.git` of its own. A listed manifest that `read` cannot find (deleted, not yet staged) is
    skipped; one that does not parse throws. `sys` and `read` are passed in so the selftest can drive a
    fake tree; the CLI passes the real ones. */
function rootManifests(root, sys, read) {
  const top = sys.git(['rev-parse', '--show-toplevel'])
  let files
  if (top.status === 0 && sys.realpath(top.stdout.trim()) === sys.realpath(root)) {
    const ls = sys.git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
    if (ls.status !== 0) throw new Error(`doc-check: git ls-files failed in ${root}`)
    files = ls.stdout.split('\0').filter(Boolean)
  } else if (sys.exists(path.join(root, '.git'))) {
    throw new Error(`doc-check: ${root} holds a .git but git cannot list it, so its manifests cannot be told from an ignored copy`)
  } else {
    const walkAll = (dir) => sys.readdir(dir).flatMap((e) => {
      const p = path.join(dir, e.name)
      if (!e.dir) return [path.relative(root, p)]
      return e.name === '.git' || e.name === 'node_modules' || sys.exists(path.join(p, '.git')) ? [] : walkAll(p)
    })
    files = walkAll(root)
  }
  const docs = []
  for (const rel of files.filter((p) => /(^|\/)(plugin|marketplace)\.json$/.test(p) && !/(^|\/)node_modules\//.test(p))) {
    const raw = read(rel)
    if (raw === null) continue
    let j
    try { j = JSON.parse(raw) } catch (e) { throw new Error(`doc-check: ${rel} is not valid JSON: ${e.message}`) }
    if (typeof j.description === 'string') docs.push({ name: `${rel} description`, text: j.description })
    for (const [i, p] of (Array.isArray(j.plugins) ? j.plugins : []).entries()) {
      if (typeof p?.description === 'string') docs.push({ name: `${rel} plugins[${i}] description`, text: p.description })
    }
  }
  return docs
}

const realSys = {
  git: (args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }),
  realpath: (p) => fs.realpathSync(p),
  exists: (p) => fs.existsSync(p),
  readdir: (d) => fs.readdirSync(d, { withFileTypes: true }).map((e) => ({ name: e.name, dir: e.isDirectory() })),
}
const realRead = (rel) => fs.existsSync(path.join(ROOT, rel)) ? fs.readFileSync(path.join(ROOT, rel), 'utf8') : null

/** README.md, CLAUDE.md and the manifest descriptions: what the count and roster rule reads beyond
    the skills. */
function rootDocs() {
  return [
    ...['README.md', 'CLAUDE.md'].filter((f) => fs.existsSync(path.join(ROOT, f))).map((f) => ({ name: f, text: fs.readFileSync(path.join(ROOT, f), 'utf8') })),
    ...rootManifests(ROOT, realSys, realRead),
  ]
}

/** Reads the fixture file, the whole `.md` corpus and the root documents off disk. The only
    functions here that do I/O are this one and the ones it calls. */
function loadRepo() {
  const tamper = JSON.parse(fs.readFileSync(path.join(GAUNTLET, 'harness/round.tamper.json'), 'utf8'))
  const docs = walk(SKILLS).map((f) => ({ name: path.relative(SKILLS, f), text: fs.readFileSync(f, 'utf8') }))
  return { tamper, docs, root: rootDocs() }
}

if (process.argv.includes('--selftest')) {
  // Exit 2, distinct from the 1 a failing clause gives, so "the tamper test failed" and "the tamper
  // test never ran" are never the same signal. A sidecar that has gone missing is the quiet
  // direction: the gate itself still exits 0 while its own test silently stops existing.
  const sidecar = await import('./doc-check.selftest.mjs').catch((e) => {
    console.error(`doc-check: the selftest sidecar did not load — ${e.message}`)
    console.error('doc-check: tools/doc-check.selftest.mjs must sit beside this file. No clause ran.')
    process.exit(2)
  })
  process.exit(sidecar.runSelftest({ check, rootManifests, CUT, ECHO_MIN_WORDS, CITATION_MIN_WORDS }))
}

const findings = check(loadRepo())
for (const f of findings) console.log(f)
console.log(`\n${findings.length} finding(s)`)
process.exit(findings.length ? 1 : 0)
