# Importing translations

The choices someone makes before a file of translations is imported.

- `translation-import-options.tsx`: `TranslationImportOptions`, the rows of a dialog: which rows the import approves, and what it may replace. It tells people who can't approve that their rows wait for review
- `importing-translations.types.ts`: the values of both

```tsx
<TranslationImportOptions
  status={status}
  onStatusChange={setStatus}
  protections={protections}
  onProtectionsChange={setProtections}
  canApprove={canApprove}
/>
```

The app reads the file and runs the import. It passes `canApprove`, and calls
`allowedTranslationImportProtections` before it sends the choices, so that someone who can't approve
never replaces an approved translation. The server checks this too.
