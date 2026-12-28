# Reusing translations

What the translation memories know about a string.

- `tm-match-list.tsx`, `tm-fragment-list.tsx`: whole matches, and parts of the string
- `tm-match-details.ts`, `tm-match-details-menu.tsx`: which details of a match people can hide, and the
  menu to do it. The app keeps the choice and gives it to the list as `hiddenDetails`
- `tm-match-shortcuts.tsx`: `useContentEditorTmMatchUse`, which uses a match with 1 to 3 and asks
  before a weak one
- `tm-match-quality.ts`: how good a match is
- `memory-difference.ts` and `use-memory-difference.ts`: which exact matches say something else than
  the translation, once the person stops typing. `tm-differs-badge.tsx` marks them, and
  `tm-differences.tsx` marks the words
- `tm-search.tsx`: looks up a word in memories, glossaries and earlier translations. The app gives the
  search with `ContentEditorTmSearchContext`
- `edit-tm-segment.tsx`: changes an entry of a memory. The app gives the requests as
  `ContentEditorTmSegmentRequests` when it renders the dialog. Give the same object between renders, because a new one loads the
  entry again
- `plural-suggestion-coverage.tsx`: which plural forms a suggestion lacks
