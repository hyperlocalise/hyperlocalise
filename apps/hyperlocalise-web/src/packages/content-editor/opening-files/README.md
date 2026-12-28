# Opening files

Choosing which file, language and repository the content editor is open on.

- `files-sidebar.tsx`: the project's files beside the strings, with a search and hidden files.
- `page-with-files.tsx`: the page of the editor, with the files panel that people resize or collapse.
  `use-collapsible-panel.ts` keeps such a panel in step with the button that collapses it.
- `file-picker.tsx`: the file in the header and the dialog to choose another, for narrow windows.
- `language-picker.tsx`: the language to translate into, with how much of the project is done in each.
- `repository-picker.tsx`: the repositories that Find context searches, as a select and as a menu.
  `repositories.ts` says what their keys mean.
- `visible-files.ts`: which files the list shows when hidden files are off.

The app says which files there are and moves to the one that someone chose.
