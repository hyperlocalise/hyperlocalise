# Translating identical strings

A merged row stands for every string with the same source text. These parts show its copies, and
their translations where they differ.

- `different-translations.tsx`: `ContentEditorGroupVariantList`, one field for each translation, with
  save, approve and apply to all. Also the cell for the table of all languages, the badge, and the
  states while loading and after a failure.
- `copy-notes.tsx`: `ContentEditorMergedRowNotes`, the context notes and character limits of the copies.
- `group-variants-registry.ts`: which lists are on screen, so a panel can put text in the translation
  that is being edited. The app creates one for each open file.
- `group-variants-controller.ts` and `group-variants-store.ts`: save and check the translations.
- `string-copies.ts`: the types, and how copies are grouped by note.

The app loads the translations, saves them and passes the checks in.
