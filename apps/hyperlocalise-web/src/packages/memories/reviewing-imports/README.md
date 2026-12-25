# Reviewing imports

The page of one import or export of a translation memory. People choose where each language of the file is saved, see what
the import changes, and confirm it. After that the page says what was saved, what was left out and how to fix it.

- `memory-import-report.tsx`: `MemoryImportReport`, the page
- `memory-import-report-placeholder.tsx`: `MemoryImportReportPlaceholder`, while it loads or when there is none
- `memory-import.ts`: `MemoryImport` and `MemoryImportActions`, what the page shows and can do
- `memory-import-review.ts`: reads the counts of an import: its languages, changes, outcome and problems

```tsx
<MemoryImportReport
  memoryImport={attempt}
  diagnostics={diagnostics}
  memory={memory}
  canConfirm
  {...actions}
/>
```

`WorkspaceMemoryImportReport` in the app loads the import, runs the actions and downloads the files.
