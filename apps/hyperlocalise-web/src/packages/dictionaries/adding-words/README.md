# Adding words

Adds words to a dictionary: one at a time, pasted, or from a file.

- `dictionary-word-form.tsx`: `DictionaryWordForm`, one word or phrase, with the reason when it can't be added
- `dictionary-add-many-dialog.tsx`: `DictionaryAddManyDialog`, pasted words, with which of them are new
- `dictionary-import-dialog.tsx`: `DictionaryImportDialog`, a .txt, .csv or .dic file
- `dictionary-import-result.tsx`: `DictionaryImportResult`, how many words went in and which lines were skipped
- `dictionary-word-input.ts`: what counts as a word, reading the files, and splitting them into requests
- `dictionary-import-summary.ts`: `DictionaryImportSummary`

```tsx
<DictionaryWordForm word={word} onWordChange={setWord} pending={adding} onAdd={addWord} />
```

The package doesn't send anything itself. The app gives the dialogs a `DictionaryImportRunner`, which sends
one part of the words, or only checks it for the preview.
