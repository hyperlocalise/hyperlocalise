# Translating all languages

A table with every string and its translation in each target language, edited in place.

- `all-languages-table.tsx`: the table, with its columns, row height, highlight and keyboard moves.
  It keeps only the rows and languages on screen in the page.
- `translation-cell.tsx` and `plural-cell.tsx`: one string, or the forms of one plural, in one language.
- `plural-forms-of-locale.ts`: which forms of a plural a language shows.
- `all-languages.ts`: what the app passes in.

The app loads the saved translation of each cell, and passes the cells in with `renderCell` and
`renderPluralCell`. Unsaved text is in `keeping-drafts`.

A right-click on a row opens the same menu as in the other views (`editing-side-by-side/row-context-menu.tsx`).
Approve, Send back, Lock and queries belong to the language the page is on, so the menu leaves them out
on a translation in another language.
