# Showing results

What worked in the open file, where people did it. The other half of `showing-failures`.

- `results.ts`: `ContentEditorResults`, the store. A result shows on its string, under the toolbar
  when that string is not on screen, or as a toast when no editor is open
- `use-results.ts`: `useContentEditorResults`, the results of the open editor
- `result-notices.tsx`: `ContentEditorStringResult`, on a string, and `ContentEditorPageResult`,
  under the toolbar. Both float, so no row grows or moves
- `use-copy-string-link.ts`: copies the link to a string and says so on that string

```tsx
const results = useContentEditorResults();
results.showOnString(segment.id, { title: "Segment split" });
results.showOnPage({ title: "Imported 12 translations.", detail: "Skipped 2 empty rows." });
```
