# Undoing changes

What an undo of many translations did: a job, an import, or one change to many strings.

- `undo-result-notice.tsx`: `UndoResultNotice`, how many translations went back, and which ones were
  left as they are and why. `undoSelectionResult` makes the first lines, also for screen readers
- `skipped-string.ts`: a translation the undo left alone

The app runs the undo and shows this in the row it was started from.
