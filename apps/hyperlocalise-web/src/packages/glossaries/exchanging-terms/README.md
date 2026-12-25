# Exchanging terms

Takes a glossary's terms out as a file.

- `export-glossary-dialog.tsx`: `ExportGlossaryDialog`, the file type, and all concepts or only the ones the list shows

```tsx
<ExportGlossaryDialog open={open} format="tbx" scope="complete" onExport={startExport} {...rest} />
```

The package doesn't start the export. The app does, and then opens its report.
