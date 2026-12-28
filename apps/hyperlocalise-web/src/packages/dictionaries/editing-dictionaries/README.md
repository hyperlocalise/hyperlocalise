# Editing dictionaries

One dictionary: its words in each locale, who uses it, whether it is on, and what happened to it.

- `dictionary-header.tsx`: `DictionaryHeader`, the name, status and size, with the actions on the whole dictionary
- `dictionary-status.tsx`: the badge, the menu that changes the status, and the banner while it is off
- `dictionary-words-panel.tsx`: `DictionaryWordsPanel`, the words of one locale. A few are chips, and more than
  `DICTIONARY_WORD_TABLE_THRESHOLD` are a table with search, sort and bulk actions
- `dictionary-locale-picker.tsx`: `DictionaryLocalePicker`, the locale whose words are on show
- `dictionary-projects-panel.tsx`: `DictionaryProjectsPanel`, the projects that use the dictionary
- `dictionary-variants-panel.tsx`: `DictionaryVariantsPanel`, regional locales that can share their words. Which ones
  is in `dictionary-variants.ts`
- `dictionary-activity-sheet.tsx`: `DictionaryActivitySheet`, what people did, by day
- `dictionary-edit-details-dialog.tsx` and `dictionary-delete-dialog.tsx`
- `dictionary-word.ts`: `DictionaryWord`

```tsx
<DictionaryStatusMenu status="active" canChange pending={saving} onChange={saveStatus} />
```

The package doesn't load or save. `DictionaryDetailPageContent` in the app does that and puts the parts on
the page, and `WorkspaceDictionaryActivitySheet` loads the activity.
