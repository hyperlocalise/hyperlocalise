# Assigning memories

Which projects use a translation memory, and how.

- `memory-projects-dialog.tsx`: `MemoryProjectsDialog`, the projects, their role, penalty and memory order, in one save
- `memory-project.ts`: `MemoryProject`, `AssignableMemoryProject` and `MemoryProjectChanges`

```tsx
<MemoryProjectsDialog memory={memory} canEdit projects={projects} onSave={saveProjects} {...rest} />
```

`onSave` gets only what changed. When someone else changed the projects first, it answers with `stale` and the projects
as they are now. `WorkspaceMemoryProjectsDialog` in the app loads, searches and saves.
