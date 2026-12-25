# Aligning files

Makes entries for a translation memory from a file and its translation. It pairs their texts, people correct the pairs,
and the good ones are imported.

- `align-files-page.tsx`: `AlignFilesPage`, the page with both steps
- `align-files.ts`: `AlignFilesActions`, how the app pairs the files and imports the pairs
- `store/`: `AlignFilesStore`, the files, the pairs and which of them people keep

```tsx
<AlignFilesPage memory={memory} onAlign={align} onImport={startImport} {...rest} />
```

`WorkspaceAlignFilesPage` in the app loads the memory and calls the server.
