# Viewing activity

Who did what to a string or a file.

- `string-history.tsx`: `StringHistory`, everything that happened to one string in one language, with
  Restore and Undo. It is a `Timeline` from the design system.
- `string-history-entries.ts`: `readStringHistory`, which makes one list out of the saved versions and
  the activity log. An edit is in both and becomes one row.
- `file-history.tsx`: `FileHistory`, everything that happened to a source file and its strings: uploads
  and syncs with what they added, changed and removed, and what people and jobs did.
- `file-history-entries.ts`: `readFileHistory`, which makes rows out of the activity log. The strings of
  one job, or of one change to many strings, are one row.
- `saved-text.tsx`: `SavedText`, a saved text marked against the one before it.
- `activity-kinds.ts`: which kind of change an entry is.
- `activity-filters.tsx`: `ActivityFilterBar`, by person, kind and date, and what to ask the server for.
- `saved-version.ts`: what a version is.
- `version-status.tsx`: `VersionStatus`, the review status a version was saved with.
- `activity-opener.ts`: opens the activity of a string from any menu. The app gives the function.

The app loads the entries and versions, and restores and undoes them.
