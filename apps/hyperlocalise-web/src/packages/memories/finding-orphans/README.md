# Finding orphans

Entries of a memory whose source text no project has any more: the project was deleted, the string was removed from its
file, or it has a new text. Translators still get them as suggestions. This page lists them, to delete or to keep.

- `orphans-page.tsx`: `OrphansPage`, the page with one view for each reason
- `orphans.ts`: `Orphan`, and what is counted for each reason

Nothing is selected for people. The old translation of a text that changed is often the best match for the new one.
Imported entries and those added by hand never count, because they had no string to lose. The server decides what an
orphan is, in `internal/memoryentries/orphans.go`.

```tsx
<OrphansPage
  memory={memory}
  counts={counts}
  reason={reason}
  orphans={orphans}
  onDelete={ask}
  {...rest}
/>
```

`WorkspaceOrphansPage` in the app loads the entries, and asks before it deletes them.
