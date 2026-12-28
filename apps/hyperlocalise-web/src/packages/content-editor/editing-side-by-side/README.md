# Editing side by side

The source and the translation of every string, next to each other.

- `row-list.tsx`: `ContentEditorSideBySideVirtualList`, the rows. It draws only those on screen, and asks for
  more near the end.
- `string-row.tsx`: `ContentEditorSideBySideRow`, one string, or all forms of a plural.
- `side-by-side-header.tsx`: the file name with the position, and the names of the columns.
- `columns.ts`: the columns that the header and every row share.
- `rows-on-screen.ts`: which strings are on screen and which to load.
- `row-context-menu.tsx`: the right-click menu of a row, for one string or for the ticked ones.

The app gives what the menu can do. An action that it leaves out is not offered.
With `renderRow` the app adds what it loads to a row, such as earlier versions and words to complete.
