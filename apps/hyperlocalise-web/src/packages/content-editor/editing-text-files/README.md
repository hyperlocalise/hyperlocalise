# Editing text files

Edits a translated document as a whole.

- `document-editor-pane.tsx`: `ContentEditorDocumentEditorPane` for Markdown, MDX, AsciiDoc and text
- `html-editor-pane.tsx`: `ContentEditorHtmlEditorPane`, which edits HTML in its own preview
- `use-document-save.ts`: saving, and what happens when someone else saved first

The app gives `renderAddToGlossary` for the form that adds selected words to a glossary, and
`toPreviewSrcDoc` when the preview is not the file itself. Styles that are only for the preview need
the `PREVIEW_STYLE_MARKER` attribute, so they are never saved.
