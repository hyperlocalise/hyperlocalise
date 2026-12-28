# Describing strings

What a string is, and the small signs that say how it stands: its status, key, tags, length, and why
someone can't translate it.

- `string-types.ts`: the string itself (`ContentEditorSegment`), its file, checks, comments, glossary
  terms and memory matches. `visual-context.ts` and `content-kind.ts` have the parts about pictures
- `string-status.tsx`: `SegmentStatusBadge`, and `SegmentStatusMark` for narrow rows
- `string-key.tsx`: `ContentEditorSegmentKeyMeta`, the key and its file, cut in the middle when long
- `string-tags.tsx`: `ContentEditorSegmentTags`
- `character-meter.tsx`: `ContentEditorCharacterMeter`, the room a translation has left, and
  `CharactersLeft`, only "8 left" or "2 over"
- `translation-length.ts`: what a character limit counts, the same as in Go. `length-limit.ts`: how far
  a string is over its limit, and the words for it
- `locked-string-badge.tsx`, `hidden-string-badge.tsx`, `outside-task-badge.tsx`,
  `source-changed-badge.tsx`, `source-review.tsx`: why a string can't be translated, or needs another
  look. `isContentEditorSegmentReadOnly` in `read-only.ts` is the rule behind them
- `occurrence-badge.tsx` and `repeat-count.ts`: how many identical strings a row stands for
- `string-in-page.ts`: finds a string's text in a rendered document, and the string behind a click
- `format-check-tone.ts`: the color of a check
- `shared-max-length.ts`: the character limit that several strings have in common
- `share-link.ts`: the address that opens one string

```tsx
<SegmentStatusBadge status={segment.status} />
```

The app passes the string in. `ContentEditorSourceReviewContext` takes the function that approves
source text, for people who may.
