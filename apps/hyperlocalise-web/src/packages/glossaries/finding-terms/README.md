# Finding terms

Words and phrases that come up often in the text of the linked projects, for people to add to the glossary or to
ignore.

- `glossary-term-finder.tsx`: `GlossaryTermFinder`, the fields to search with, the words found and the ignored ones
- `glossary-term-search.ts`: `GlossaryTermSearch` and what a search finds, and `LoadedPart` for each list the app loads

```tsx
<GlossaryTermFinder
  search={search}
  onSearchChange={setSearch}
  projects={projects}
  found={found}
  {...rest}
/>
```

`onAdd`, `onIgnore` and `onRestore` reject with an error whose message says why. `WorkspaceGlossaryTermFinder` in the
app searches and saves.
