# Editing markdown

Write markdown with a visual editor, and show it.

- `markdown-editor.tsx`: `MarkdownEditor`, to write
- `markdown-content.tsx`: `MarkdownContent` and `MarkdownPreview`, to read
- `markdown-editor.types.ts`: the settings for images and for rewriting text with AI
- `mention-links.ts`: the settings for mentions, and how to read mentions out of saved markdown

```tsx
<MarkdownEditor
  value={description}
  onChange={setDescription}
  variant="minimal"
  mentions={{ search, onOpen }}
  images={{ upload }}
/>
```

The app passes in the text and what each feature needs. Leave a setting out to turn its feature
off. In the web app, `organizationImages` in `src/lib/files` stores the images.

Files at the top of this folder are for the app to use. Each subfolder is one thing a person does
in the editor, with its own text, and is private to this package.

The document editor still imports from `linking`, `inserting-blocks` and `rewriting-with-ai`. Those
imports are listed in `oxlint-plugin/package-imports.json`, and end when it becomes a package too.
