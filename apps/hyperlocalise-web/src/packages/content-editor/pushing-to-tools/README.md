# Pushing to tools

Sending approved translations to a connected tool, such as Braze or Webflow.

- `push-dialog.tsx`: picks the files and, when there are several, the automation that pushes.
- `push-progress.tsx`: how much of each language is translated and approved.
- `push-tool.ts`: what a tool, a file and an automation look like to the dialog.
- `push-candidates.ts`, `use-push-selection.ts`: which automations and files can be pushed.

The app loads the files, starts the push, and says what differs for each tool.
