# Replacing text

Find and replace over the string list.

- `find-replace-dialog.tsx`: the dialog. It shows every match with its change before it replaces.
- `find-replace.ts`: what can be found and what came of it. The app finds and replaces through
  `ContentEditorFindReplaceHandlers`, and throws `InvalidFindPatternError` for a regular expression
  that is not valid.
