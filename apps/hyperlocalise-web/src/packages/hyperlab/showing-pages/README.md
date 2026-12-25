# Showing pages

What every Hyperlab page is made of.

- `loaded.ts`: `Loaded<T>`, something the app loads: the data, whether it is still coming, what went
  wrong and how to try again
- `page-shell.tsx`: `HyperlabPageShell`, the title, the actions and the link back
- `table.tsx`: `HyperlabTable`, `HyperlabTableRow` and `HyperlabTableCell`
- `empty-state.tsx`, `load-error.tsx`, `loading-rows.tsx`: what shows when there is no data
- `hyperlab.fixture.ts`, `loaded.fixture.tsx`: sample data and links for stories and tests
