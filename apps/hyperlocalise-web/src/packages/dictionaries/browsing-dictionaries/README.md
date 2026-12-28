# Browsing dictionaries

The workspace's dictionaries: find one, open it, or make a new one.

- `dictionaries-page-view.tsx`: `DictionariesPageView`, the list with its search and the New dictionary dialog
- `dictionaries-empty-state.tsx`: `DictionariesEmptyState`, what a dictionary is for while there are none
- `dictionary-list.ts`: `DictionaryListRow`, what the list knows about a dictionary, and `filterDictionaryListRows`

```tsx
<DictionariesEmptyState onCreate={openCreateDialog} />
```

The package doesn't load dictionaries or know the app's addresses. `DictionariesPageContent` in the app
does both, and passes `renderDictionaryLink` for the link on each row.
