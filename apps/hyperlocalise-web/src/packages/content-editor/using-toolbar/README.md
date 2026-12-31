# Using the toolbar

The search, filters and menus above the list of strings.

- `strings-toolbar.tsx`: the whole row. It makes room for the bar for ticked strings, and says when
  the list has only the strings of one task.
- `searching-strings/`: the search, with `tag:` words where the project has tags.
- `view-menu.tsx`: sort, merging identical strings, and the files panel.
- `more-menu.tsx`: find and replace, export, copying the whole translation, import, the file's activity and keyboard shortcuts.

The app passes in the filter menu and the two menus, and opens the dialogs.
