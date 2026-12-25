# Describing strings

What a string is, and the small signs that say how it stands: its status, key, tags, length, and why
someone can't translate it.

- `string-types.ts`: the string itself (`ContentEditorSegment`), its file, checks, comments, glossary
  terms and memory matches. `visual-context.ts` and `content-kind.ts` have the parts about pictures
- `string-status.tsx`: `SegmentStatusBadge`, and `SegmentStatusMark` for narrow rows
- `string-key.tsx`: `ContentEditorSegmentKeyMeta`, the key and its file, cut in the middle when long
- `string-tags.tsx`: `ContentEditorSegmentTags`
- `character-meter.tsx`: `ContentEditorCharacterMeter`, the length against the limit
- `locked-string-badge.tsx`, `hidden-string-badge.tsx`, `outside-task-badge.tsx`,
  `source-changed-badge.tsx`, `source-review.tsx`: why a string can't be translated, or needs another
  look. `isContentEditorSegmentReadOnly` in `read-only.ts` is the rule behind them
- `format-check-tone.ts`: the color of a check
- `share-link.ts`: the address that opens one string

```tsx
<SegmentStatusBadge status={segment.status} />
```

The app passes the string in. `ContentEditorSourceReviewContext` takes the function that approves
source text, for people who may.
