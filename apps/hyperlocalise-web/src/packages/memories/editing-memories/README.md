# Editing memories

One translation memory: its details, and deleting it.

- `memory-details-dialog.tsx`: `MemoryDetailsDialog`, the name, description and languages
- `delete-memory-dialog.tsx`: `DeleteMemoryDialog`, which projects lose it, then its name to confirm
- `memory-details.ts`: `MemoryDetails`, `MemoryDetailsChanges` and `MemoryToDelete`

```tsx
<MemoryDetailsDialog memory={memory} isSaving={false} error={null} onSave={save} onClose={close} />
```

The package doesn't load or save. The `Workspace...` dialogs in the app do that, for the list and the memory's page.
