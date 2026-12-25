# Syncing content

Keeps a folder of a project in step with a folder in a repository, or with the entries of a Contentful space. A project can have several of these syncs.

- `content-sync.ts`: `ContentSync`, `SyncRun`, and the draft that people edit
- `create-sync-dialog.tsx`: `CreateSyncDialog`, sets up a new sync over the Sync page
- `content-sync-page.tsx`: `ContentSyncPage`, a saved sync with "Sync now" and "Remove"
- `choosing-options/sync-options.tsx`: `SyncOptions`, the rows both of them show
- `choosing-options/contentful-options.tsx`: `ContentfulOptions`, the rows only Contentful has
- `sync-form.ts`: `syncForm`, what the rows show and what each choice changes
- `following-runs/content-sync-runs.tsx`: `ContentSyncRuns`, what each run did
- `content-sync-errors.ts`: `contentSyncRequestError`, puts the server's reasons into words

```tsx
<CreateSyncDialog
  connections={connections}
  draft={draft}
  onDraftChange={setDraft}
  onClose={close}
  onCreate={(sync) => create(sync)}
  {...rest}
/>
```

The package doesn't load or save, and the app keeps the draft, because which connections it loads depends on it.
`ProjectCreateSyncDialog` and `ProjectContentSyncPage` in the project's `sync` pages do both.
