# Importing translations

The choices someone makes before a file of translations is imported.

- `translation-import-status-toggle.tsx`: `TranslationImportStatusToggle`, whether the import approves the rows
- `translation-import-protection-options.tsx`: `TranslationImportProtectionOptions`, what the import may replace, and `TranslationImportReviewOnlyNote`, for people who can't approve
- `importing-translations.types.ts`: the values of both

```tsx
<TranslationImportStatusToggle value={status} onChange={setStatus} canApprove={canApprove} />
<TranslationImportProtectionOptions value={protections} onChange={setProtections} canApprove={canApprove} />
```

The app reads the file and runs the import. It passes `canApprove`, and calls
`allowedTranslationImportProtections` before it sends the choices, so that someone who can't approve
never replaces an approved translation. The server checks this too.
