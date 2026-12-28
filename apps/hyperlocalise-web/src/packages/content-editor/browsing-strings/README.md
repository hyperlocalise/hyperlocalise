# Browsing strings

The list of strings to translate.

- `string-list-panel.tsx`: the list with its title, its loading and empty states, and Load more.
- `string-list.tsx`: the rows. It draws only the rows on screen and asks for more near the end, and
  opens the same right-click menu as the rows side by side.
- `nearby-strings.ts`, `nearby-string-rows.tsx`: the strings of the file around each string of a filtered list,
  for this list and for side by side.
- `string-list-skeleton.tsx`: the list while it loads.
- `new-strings-notice.tsx`: offers strings that a filtered list has gained.
- `no-strings-reason.ts`: why the list is empty.
- `near-end-pagination.ts`: asks for the next page before the end, for any long list.
- `row-density.ts`: Comfortable and Compact, and how tall their rows are.

The app gives `RowBoundary`, which reports an error in one row and keeps the others.
