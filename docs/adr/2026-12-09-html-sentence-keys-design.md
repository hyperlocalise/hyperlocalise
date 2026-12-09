# Native HTML sentence keys and head metadata

## Status

Accepted. Supersedes the key layout in
[2026-10-09 Native HTML CAT file view and tag-path keys](2026-10-09-html-cat-file-view-and-path-keys-design.md).
The File view and ingest-state parts of that ADR still stand.

## Context

The 2026-10-09 ADR made inline tags start a new segment, so
`<p>Follow a <b>top trader</b> and copy every trade <a>automatically</a>.</p>`
became five strings: `html.p` (`Follow a `), `html.p.b`, `html.p.2`, `html.p.a`
and the punctuation-only tail. Customer feedback (HL-1002) showed what that
costs. Translators and the model see fragments, cannot reorder words around a
tag, and produce sentences that read badly when put back together. `<title>`
and `<meta name="description">` were also never extracted, so translated pages
kept English titles and search snippets.

Two parsers have to agree on keys. The Go parser
(`internal/i18n/translationfileparser/html_parser.go`) runs inside the sandbox
`hl run` at the version pinned in
`apps/hyperlocalise-web/src/lib/translation/sandbox-cli-version.ts`. The web
app's TypeScript extractor
(`apps/hyperlocalise-web/src/lib/projects/files/html-ingest-entries.ts`)
assigns keys at ingest and reads them back from `hl run` output at collect.
Collect only accepts keys the CLI lock lists as completed. If the extractor
expects keys the pinned CLI does not write, a job stalls at N of M strings.

## Decision

### Keys

One string per block-level sentence. Block elements are the existing fold set
(`p`, `li`, `td`, `h1`–`h6`, `div`, …), plus `x-*` custom elements (Customer.io
Design Studio components). Inline tags (`b`, `a`, `i`, `span`, `strong`, `br`, …)
stay inside the string as placeholder tokens (`\x1eHLHTPH_<hash>_<n>\x1f`),
one per opening or closing tag. Export restores them.

| Source | Key | Text |
| --- | --- | --- |
| `<p>Follow a <b>top trader</b> and copy every trade <a>automatically</a>.</p>` | `html.p` | `Follow a ⟦b⟧top trader⟦/b⟧ and copy every trade ⟦a⟧automatically⟦/a⟧.` |
| `<title>Copy trading</title>` | `html.head.title` | `Copy trading` |
| `<meta name="description" content="…">` | `html.head.meta.description` | the decoded `content` |
| `<img alt="…">` | `html.body.img.alt` | unchanged |

Key paths are built from block elements only. The root `html` element is still
left out, and the first occurrence of a path still has no suffix. An `img alt`
inside a sentence still splits it, as before. `head` stays skipped, except that
`<title>` and `<meta name="description">` directly inside it are read.
`html.excludedElements: ["title"]` or `["meta"]` turns them off. An excluded
void element no longer swallows the rest of the document.

A translation must keep exactly the source's placeholder set. It may reorder
the tokens but not drop, duplicate or invent them, and it may not add raw
markup. Otherwise export keeps the source sentence. Go (`render`) and
TypeScript (`renderHtmlSentence`) make the same checks.

The `title` attribute is not extracted. On an inline element such as
`<a title="…">` it sits inside a placeholder, and translating it would change
the placeholder's bytes. That is follow-up work.

### Lockstep and gating

`tests/html/sentence-keys.html` and `tests/html/sentence-keys.json` are a shared
golden fixture. `html_parser_test.go` and `html-ingest-entries.test.ts` both
assert it, so the two parsers cannot drift.

The web extractor picks its layout from the pinned CLI.
`sandboxCliFoldsHtmlSentences()` is true from
`hyperlocaliseCliHtmlSentenceReleaseVersion` (1.16.0). Every exported helper
takes `{ sentences?: boolean }` and defaults to that check. Merging the web
change while the pin is still 1.15.x changes nothing. Bumping the pin switches
ingest, collect, prefills and the integrations' HTML envelopes together.

Rollout order: release the CLI, bump the sandbox pin, then deploy the web app.
Bumping the pin before the CLI release exists breaks sandbox setup. Deploying
web with the pin bumped against an older CLI stalls jobs.

### Reading older keys

Three layouts can be stored:

1. `html.<16 hex>` hashes (CLI 1.13.3), which hashed the folded paragraph.
2. Split path keys (CLI 1.13.4–1.15.x): `html.p`, `html.p.strong`, `html.p.2`.
3. Sentence keys (CLI 1.16.0+).

Split and sentence keys share names with different meanings (`html.p` is a
fragment in one and a sentence in the other). Readers therefore choose a layout
by fit. They count the stored values each layout can render, meaning the key
exists and the value carries exactly that segment's placeholders, and sentence
layout wins ties. Go `MarshalHTML` and `MarshalHTMLWithTargetFallback` do this,
so the go-svc CAT download and `hl run` still render split values. Hashed
values map onto sentence segments, whose body text is what 1.13.3 hashed.

The web app remaps split keys onto sentence keys
(`remapHtmlEntriesToSentenceKeys`). It rebuilds each sentence from its pieces
by writing them into the source and re-extracting. A sentence with a missing
piece is left out instead of half translated. The remap is used in three places:

- **Export and integrations.** `applyHtmlIngestTranslations` remaps first, so
  HubSpot, Braze, Mailchimp, Customer.io, Iterable and Loops envelopes keep
  their approved split-key translations.
- **Prefills.** `htmlCliPrefillsFromPathEntries` sends sentence-keyed prefills,
  which match the sentence CLI's task keys. Older CLIs still get the folded
  hash.
- **Re-ingest (CAT).** `reconcileSourceFileTranslationKeys` calls
  `carryHtmlSplitTranslationsToSentenceKeys` after the new keys are upserted
  and before missing keys are deleted or hidden. Rebuilt sentences are written
  as `needs_review` (`draft` if any piece was a draft), with `import`
  provenance and a revision. A sentence with a rejected piece is not carried.
  This replaces a stale fragment stored under a shared name such as `html.p`.

## Consequences

- After the pin bump, each existing HTML file moves to sentence keys on its next
  upload, sync or re-ingest. Until then CAT shows its split keys and export
  still renders them.
- Carried sentences need one review pass, because nobody has read the pieces
  joined together.
- Liquid keeps its own fold-inline layout and stable hashes. Head extraction
  applies to native HTML only.
- Jobs translate whole sentences, so the model sees the context it needs. CAT
  shows placeholder chips inside the sentence.
