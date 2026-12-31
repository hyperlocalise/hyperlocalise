# Writing translations

The field where a translation is written.

- `translation-field.tsx`: the field, with chips for placeholders and tags, the length limit, the
  tokens that the source has, and highlighted problems.
- `icu-structure.tsx`: the plurals and choices of an ICU message, shown under the field.
- `word-completion-source.ts`: where the field gets the words it offers while somebody types. The app
  gives it, from what it has already loaded: `useWordCompletionSource`.
- `word-completion-keys.ts`: whether the open list of words handles a key, for a table cell that
  catches keys first.

`completing-words/` finds the words and shows the list. `changing-case/` switches between small and
capital letters in the field, and `letter-case-textarea.ts` does it in plain text boxes, such as those
of plural forms. `inserting-tags/` inserts what the translation lacks from the source, and removes
its tags; `insert-tags-textarea.ts` does it in plain text boxes.
