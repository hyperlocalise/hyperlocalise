# Showing file progress

How far the open file is, in the bar at the bottom of the editor.

- `file-progress.ts`: adds up the strings and words of the open file, or of several files.
- `file-progress-bar.tsx`: the bar. Each number filters the list, where the connected tool can.
- `use-fitting-detail.ts`: hides the words left, then the meter, then the names, when the bar has no room.

The rule for this place: the bar is about the open file, and the panels on the right are about the
open string. Something about the string goes in a panel.

The app counts the strings, sets the filter and puts the bar in the footer, in
`components/content-editor/file-progress`.
