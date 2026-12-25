# Showing checks

What the QA checks found in a translation, and fixing it.

- `format-checks-section.tsx` and `format-checks.tsx`: every check in a panel, problems first.
- `row-checks.tsx`: the problems under a row, with Fix and Explain. `row-check-status.tsx` is the
  icon with a count, for rows that are not open.
- `check-fixes.ts`: what each problem says, and the translation with its fix applied.
- `guideline-check-rules.ts`: which checks come from a guideline, and which can be explained.
- `add-to-dictionary.tsx`: adds a word that spelling flagged to one of the project's dictionaries. The list of
  checks then says so where the word was flagged.
- `spellcheck-dictionary.tsx`: the project's dictionaries. The app loads them and adds the words, in
  `useProjectSpellcheckDictionary`.
