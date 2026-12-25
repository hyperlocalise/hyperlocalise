# Inserting characters

Puts text at the cursor of the open translation.

- `target-insert.ts`: the translation field registers itself with `registerContentEditorTargetInsert`,
  and panels call `insertTextIntoActiveContentEditorTarget`. It returns false when no field is open
- `unicode-panel.tsx`: `ContentEditorUnicodePanel`, a table of characters that are hard to type
