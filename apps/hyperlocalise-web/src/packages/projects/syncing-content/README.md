# Syncing content

Keeps a folder of a project in step with a folder in a repository, the entries of a Contentful space, or what people choose in a connected service such as Notion or Webflow. A project can have several of these syncs.

- `content-sync.ts`: `ContentSync`, `SyncRun`, and the draft that people edit
- `create-sync-dialog.tsx`: `CreateSyncDialog`, sets up a new sync over the Sync page
- `content-sync-page.tsx`: `ContentSyncPage`, a saved sync with "Sync now" and "Remove"
- `choosing-options/sync-options.tsx`: `SyncOptions`, the rows both of them show
- `choosing-options/contentful-options.tsx`: `ContentfulOptions`, the rows only Contentful has
- `choosing-options/service-options.tsx`: `ServiceOptions`, the rows of a connected service such as Notion
- `sync-form.ts`: `syncForm`, what the rows show and what each choice changes
- `following-runs/content-sync-runs.tsx`: `ContentSyncRuns`, what each run did
- `content-sync-errors.ts`: `contentSyncRequestError` puts the server's reasons into words, and
  `contentSyncRunError` why a run failed, also for the Inbox

```tsx
<CreateSyncDialog
  connections={connections}
  content={content}
  draft={draft}
  onDraftChange={setDraft}
  onClose={close}
  onCreate={(sync) => create(sync)}
  {...rest}
/>
```

`content` is what the chosen service offers, which the app loads for the draft. The package doesn't load or save, and the app keeps the draft, because which connections it loads depends on it.
`ProjectCreateSyncDialog` and `ProjectContentSyncPage` in the project's `sync` pages do both.
