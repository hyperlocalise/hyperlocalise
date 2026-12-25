# Viewing activity

Who did what to a string.

- `activity-list.tsx`: `ContentEditorSegmentActivityList`, one string's activity in one language.
- `activity-kinds.ts`: which kind of change an entry is, and which entries a filter shows.
- `activity-filters.tsx`: `ActivityFilterBar`, by person, kind and date, and what to ask the server for.
- `string-versions.tsx`: `StringVersions`, every saved version, with Restore and Undo.
- `saved-version.ts`: what a version is.
- `activity-opener.ts`: opens the activity of a string from any menu. The app gives the function.

The app loads the entries and versions, and restores and undoes them.
