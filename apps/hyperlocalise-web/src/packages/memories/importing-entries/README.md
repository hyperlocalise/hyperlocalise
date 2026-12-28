# Importing entries

Takes a file for a translation memory. What the file changes is reviewed after that, in `reviewing-imports`.

- `import-memory-dialog.tsx`: `ImportMemoryDialog`, which takes the file
- `memory-import-options-fields.tsx`: `MemoryImportOptionsFields`, the review status of new entries and what happens to
  entries that exist
- `memory-import-options.ts`: `MemoryImportOptions` and the safe defaults

```tsx
<ImportMemoryDialog open={open} onImport={upload} onClose={close} />
```

`useStartMemoryImport` in the app uploads the file and opens the report.
