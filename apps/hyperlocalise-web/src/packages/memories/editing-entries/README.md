# Editing entries

One entry of a translation memory: read it, change it, bring back an earlier version, or add a new one.

- `memory-entry-sheet.tsx`: `MemoryEntrySheet`, the panel with its texts, where it came from, and its history
- `add-memory-entry-dialog.tsx`: `AddMemoryEntryDialog`, a new entry
- `memory-entry-locale-field.tsx`: `MemoryEntryLocaleField`, a locale from the list or one people type
- `memory-entry-details.ts`: `MemoryEntryDetails`, `MemoryEntryChanges` and `NewMemoryEntry`

```tsx
<MemoryEntrySheet entryId={id} detail={detail} onSave={save} onRestore={restore} {...rest} />
```

`onSave` and `onRestore` answer with `stale` when someone else saved the entry first. The panel then asks people to load it
again. `WorkspaceMemoryEntrySheet` and `WorkspaceAddMemoryEntryDialog` in the app load and save.
