# Exporting entries

Puts the entries of a translation memory in a TMX, XLIFF, XLSX or CSV file.

- `export-memory-dialog.tsx`: `ExportMemoryDialog`, for a whole memory or one pair of its locales
- `export-selected-entries-dialog.tsx`: `ExportSelectedEntriesDialog`, for the entries people picked
- `memory-export.ts`: `MemoryExportOptions`, what they start with and `exportedLocalePair`

```tsx
<ExportMemoryDialog
  options={options}
  onOptionsChange={setOptions}
  estimate={1234}
  onExport={start}
  {...rest}
/>
```

The app holds the options of the first dialog, because it counts the entries for them. `WorkspaceExportMemoryDialog` and
`WorkspaceExportSelectedEntriesDialog` in the app make the file and download it.
