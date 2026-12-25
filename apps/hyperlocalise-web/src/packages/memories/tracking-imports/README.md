# Tracking imports

The imports into a translation memory and the exports from it.

- `memory-import-history.tsx`: `MemoryImportHistory`, the dialog that lists them
- `memory-import-attempt.ts`: `MemoryImportAttempt`, one import or export
- `memory-import-status.ts`: what each status means, and `isMemoryImportActive`

```tsx
<MemoryImportHistory open={open} attempts={attempts} renderReportLink={(attempt) => <Link href={...} />} {...rest} />
```

`WorkspaceMemoryImportHistory` in the app loads the list, again and again while something is running.
