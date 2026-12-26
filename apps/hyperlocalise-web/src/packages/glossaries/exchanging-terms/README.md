# Exchanging terms

Brings terms into a glossary from a file or a TMS, takes them out as a file, and keeps a list of both.

- `glossary-import-form.tsx`: `GlossaryImportForm`, the page that picks a file or a TMS glossary, matches the columns
  and says how to import
- `glossary-import-store.ts`: `GlossaryImportStore`, the choices made there. The app creates one per glossary
- `glossary-import-review.tsx`: `GlossaryImportReview`, what an import would change, with the button that applies it
- `export-glossary-dialog.tsx`: `ExportGlossaryDialog`, the file type, and all concepts or only the ones the list shows
- `glossary-run-history.tsx`: `GlossaryRunHistory`, every import and export of a glossary
- `glossary-run-report.tsx`: `GlossaryRunReport`, the files and the problems of one import or export
- `glossary-exchange.ts`: `GlossaryRun`, `GlossaryImportInspection` and the other types

```tsx
<GlossaryImportForm store={store} onUpload={upload} onPreview={startPreview} {...rest} />
<ExportGlossaryDialog open={open} format="tbx" scope="complete" onExport={startExport} {...rest} />
```

The package doesn't upload, import or export. `GlossaryImportPage`, `GlossaryInterchangeReport` and
`GlossaryInterchangeHistory` in the app do, and open the next page.
