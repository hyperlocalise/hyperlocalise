# Showing unsent edits

`unsent-edits.tsx` lists text that the server refused, with the reason and a button to copy it, and tells
screen readers when a save is done. The app passes in the edits. Edits that only wait for the connection
are in the app's header, from `packages/workspace/showing-connection`.
