# Syncing content

Keeps a folder of a project in step with a folder in a repository. A project can have several of these syncs.

- `content-sync.ts`: `ContentSync`, `SyncRun`, and the draft that people edit
- `content-sync-panel.tsx`: `ContentSyncPanel`, where to sync, how often, "Sync now" and "Remove"
- `content-sync-runs.tsx`: `ContentSyncRuns`, what each run did
- `content-sync-errors.ts`: `contentSyncRequestError`, puts the server's reasons into words

```tsx
<ContentSyncPanel
  contentSync={contentSync}
  connections={connections}
  draft={draft}
  onDraftChange={setDraft}
  onSave={(sync) => save(sync)}
  {...rest}
/>
```

The package doesn't load or save, and the app keeps the draft, because which connections it loads depends on it.
`ProjectContentSyncPanel` in the project's `sync` pages does both.
