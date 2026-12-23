# Editing markdown

Write markdown with a visual editor, and show it.

- `markdown-editor.tsx`: `MarkdownEditor` to write, `MarkdownContent` and `MarkdownPreview` to read
- `markdown-editor.types.ts`: the settings for rewriting text with AI
- `mention-links.ts`: the mention settings, and how to read mentions out of saved markdown

The app passes in the text, the mention search, where images are uploaded and the AI request.
Files at the top of this folder are for the app to use. Each subfolder is one thing a person does
in the editor, and is private to this package.

Two things are left to fix. The document editor still imports from `linking`,
`inserting-blocks` and `rewriting-with-ai`. The package still imports the issue status icon, the
billing message and the upload address from the app, which should pass them in.
