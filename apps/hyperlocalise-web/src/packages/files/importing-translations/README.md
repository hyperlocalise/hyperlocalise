# Importing translations

Choosing files of translations, what the import does with them, and how each import went.

- `import-translations-dialog.tsx`: `ImportTranslationsDialog`, the whole dialog. Each file gets a source file and a locale before it can be imported
- `translation-import-results.tsx`: `TranslationImportResults`, one line for each import, and `translationImportsPhase`, whether they still run
- `translation-import-options.tsx`: `TranslationImportOptions`, which rows an import approves and what it may replace. Uploads and the content editor use it too

The app reads the files, starts the imports and follows them. `readFile` returns what a file says about
itself, once for each locale it holds, and `canBelongTo` compares formats. `onImport` gets only files with
a source file and a locale. Pass `results` once the imports are started, and the dialog shows those.

People who can't approve are told that their rows wait for review. Call
`allowedTranslationImportProtections` before sending the options from anywhere else, so that they never
replace an approved translation. The dialog does it itself, and the server checks it too.
