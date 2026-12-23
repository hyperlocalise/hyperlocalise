# Editing documents

Translate a Markdown or MDX file as one document, with help from AI, the glossary and past
translations.

- `document-editor.tsx`: `DocumentEditor`, to write
- `document-assistant-panel.tsx`: `DocumentEditorAssistantPanel`, help with the selected block
- `document-translation.tsx`: translate many blocks at once, then accept or reject each suggestion
- `document-save-status.tsx` and `document-autosave.ts`: save while someone types, and say so
- `document-assistant.types.ts`: what the app must provide, such as `translateBlock`

The other files at the top read and compare documents without a screen: their blocks, syntax,
glossary terms and suggestions.

Each subfolder is one thing a person does in the editor, or sees there, and is private to this
package.

Imports still to remove are listed in `oxlint-plugin/package-imports.json`: the messages about AI
credits, which the app should pass in, and private files of `editing-markdown`.
