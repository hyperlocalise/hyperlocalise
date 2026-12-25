# Editing one string

The panel that shows one string at a time, with its text, translation and buttons.

- `string-header.tsx`: position, status, lock, the string's menu, and previous and next.
- `source-section.tsx`: the key and the source text.
- `translation-section.tsx`: the translation, a card per plural form, and Copy source and Clear.
- `translation-buttons.tsx`: Approve and Save as draft.
- `use-editing-shortcuts.ts`: the keyboard shortcuts for all of these.

The app puts these together with checks, suggestions and comments, and passes in the string's menu,
the words to complete and what changed since a saved version.
