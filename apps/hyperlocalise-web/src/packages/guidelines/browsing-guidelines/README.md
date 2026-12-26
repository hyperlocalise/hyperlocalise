# Browsing guidelines

The guidelines of the workspace or of one project.

- `guideline-list.tsx`: `GuidelineList`, the table with search, views and what people can do with each guideline
- `guidelines-empty-state.tsx`: `GuidelinesEmptyState`, shown before the first guideline

```tsx
<GuidelineList
  guidelines={guidelines}
  state={state}
  inProject={false}
  onDelete={remove}
  {...rest}
/>
```

The callbacks that save reject with an error whose message says why, and the list shows it under the row.
`GuidelineDocumentsSection` in the app loads and saves.
