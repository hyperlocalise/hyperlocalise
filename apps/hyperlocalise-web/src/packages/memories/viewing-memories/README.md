# Viewing memories

The top of a translation memory's page.

- `memory-header.tsx`: `MemoryHeader`, its name, size, languages and projects, and the menu with everything people can do

```tsx
<MemoryHeader memory={memory} can={can} links={links} onOpenDialog={openDialog} />
```

The header only says which dialog people ask for. `TranslationMemoryDetailPageContent` in the app opens it.
