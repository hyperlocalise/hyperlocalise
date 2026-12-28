# Browsing memories

The workspace's translation memories, its own and those of a TMS: find one, open it, or make a new one.

- `translation-memories-page-view.tsx`: `TranslationMemoriesPageView`, the list with its totals, search and filters,
  and the dialog that makes a memory from a file
- `create-memory-dialog.tsx`: `CreateMemoryDialog`, an empty memory with its languages and projects
- `translation-memories-empty-state.tsx`: `TranslationMemoriesEmptyState`, what a memory is for while there are none
- `memory-list.ts`: `MemoryListRow`, what the list knows about a memory, its filters, `MemoryCreateForm` and
  `MemoryListLinks`

```tsx
<CreateMemoryDialog open projects={projects} onCreate={createMemory} {...rest} />
```

The package doesn't load memories or know the app's addresses. `TranslationMemoriesPageContent` in the app does both,
and passes the TMS logos.
