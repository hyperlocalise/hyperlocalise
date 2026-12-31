# Filtering strings

Which strings the list shows.

- `queue-filter.ts`: the quick filters and the orders, and which of them each provider supports.
- `filter-fields.ts`: turns a choice in the menu into the filters, and back. Also whether a string
  has to match all of the filters or any of them.
- `filter-menu.tsx`: every field in one menu. `ContentEditorQueueFilterRegistration` adds the fields
  to the toolbar's store, and clears them with a shortcut.
- `filter-names.ts`: the name of each filter and order.
- `tag-search.tsx`: `tag:` words in the search box, with suggestions.
- `list-size.tsx`: how many strings the filters leave, and their source words.
- `no-strings.tsx`: the empty list, with the filters that hide every string.
- `saved-view-format.ts`: how a saved view keeps the filters.
- `translated-by-options.ts`: the members and jobs of "Translated by".

The app loads the project's tags, members and jobs, in `content-editor-workspace-queue-filters.tsx`.
It loads them once `onOpenLabels` or `renderTranslatedByOptions` is called.
