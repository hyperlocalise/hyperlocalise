# Sending translations

Sending the translation of a file to another project of the workspace, where it becomes the source file.

- `send-translation-dialog.tsx`: `SendTranslationDialog`, which project gets it, and what it replaces there

The app loads the projects and sends the file. The chosen project is a prop, because the app reads what
that project has at the same path (`destinationFile`). People see that before they replace it, and
`onSend` gets the version they saw. How a row of the file list shows sent files is in
[`browsing-files`](../browsing-files/README.md).
