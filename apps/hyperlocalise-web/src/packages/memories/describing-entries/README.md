# Describing entries

What an entry of a translation memory is, and how it looks wherever people see one.

- `memory-entry.ts`: `MemoryEntry`, `MemoryEntryUsage` and the review statuses
- `memory-entry-origin.tsx`: `MemoryEntryOrigin`, where an entry came from, as an icon and a word
- `memory-entry-review.tsx`: `MemoryEntryReviewBadge`, and `MemoryEntryReviewField`, which says what saving a status does
- `memory-locale-options.ts`: `memoryLocaleOptions`, the locales to pick from for an entry

```tsx
<MemoryEntryReviewBadge status={entry.reviewStatus} />
```
