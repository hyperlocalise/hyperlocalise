# Browsing entries

The entries of a translation memory: find them, open one, or select many.

- `memory-entries-view.tsx`: `MemoryEntriesView`, a page of entries and the bar for the selected ones
- `memory-entry-toolbar.tsx`: `MemoryEntryToolbar`, the review states, search, filters and order
- `memory-entry-filters.ts`: `MemoryEntryFilters`, what narrows and orders the list
- `memory-entry-selection.ts`: `MemoryEntrySelection`, which the app's store implements, and `selectedMemoryEntries`

```tsx
<MemoryEntriesView controls={<MemoryEntryToolbar {...toolbar} />} selection={store} {...rest} />
```

The package doesn't load entries, keep filters in the address or save. `WorkspaceMemoryEntries` in the app does.
