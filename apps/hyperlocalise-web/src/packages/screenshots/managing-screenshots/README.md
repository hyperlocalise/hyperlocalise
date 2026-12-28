# Managing screenshots

A project's Screenshots page: finding, uploading, renaming, matching and deleting screenshots.

- `screenshots-page.tsx`: `ScreenshotsPage`, the whole page with its dialogs
- `screenshots-view-format.ts`: how the filters are kept in a saved view

```tsx
<ScreenshotsPage
  screenshots={screenshots}
  total={total}
  query={query}
  onQueryChange={changeQuery}
  onMatch={match}
  onDelete={remove}
  {...rest}
/>
```

The app loads the page, uploads files and runs what a person starts for many screenshots. It passes
the branch picker, saved views, previews and coverage as elements.
