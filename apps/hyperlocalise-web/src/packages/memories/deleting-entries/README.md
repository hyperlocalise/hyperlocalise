# Deleting entries

The questions before entries of a translation memory go.

- `delete-memory-entry-dialog.tsx`: `DeleteMemoryEntryDialog`, for one entry
- `delete-memory-entries-dialog.tsx`: `DeleteMemoryEntriesDialog`, for the selected ones or a clean up, with an export first
- `memory-cleanup-submenu.tsx`: `MemoryCleanupSubmenu`, the drafts to review and the entries a clean up can delete

```tsx
<DeleteMemoryEntryDialog entry={entry} onDelete={deleteEntry} onDeleted={markRow} onClose={close} />
```

The app deletes many entries in batches, and says how far it is with `progress`.
