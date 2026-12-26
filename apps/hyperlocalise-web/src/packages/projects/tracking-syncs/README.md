# Tracking syncs

A project's Sync page: everything that brings content in or sends translations back, wherever it was set up.

- `sync-page.tsx`: `SyncPage`, the whole page with its "Add content" menu
- `sources-table.tsx`: `SourcesTable`, one row for each sync, automation, workflow and group of added files
- `source-state.tsx`: `SourceState`, how a sync is doing and when content last came in; `SourceOutcomeBadge`, how one run went
- `origin-icon.tsx`: `OriginIcon`, the logo of a service or the icon of a tool
- `content-source.ts`: `ProjectSources` and what it consists of

```tsx
<SyncPage
  project={project}
  canManage
  canManageWorkspace
  links={links}
  onRetry={reload}
  onSyncNow={startSync}
/>
```

The package doesn't load anything. The app loads the sources and makes the links, because each row opens the page where it was set up. To change a repository sync, use `syncing-content`.
