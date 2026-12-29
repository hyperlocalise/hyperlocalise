# Tracking projects

The workspace's projects, its own and those of a connected TMS: find one, see how it is doing, open or change it.

- `projects-page-view.tsx`: `ProjectsPageView`, the page with its totals, search, recent projects, table and dialogs
- `project-figures.tsx`: `ProjectFigures`, how much there is to do in all projects
- `projects-page-store.ts`: `ProjectsPageStore`, the search, the filter, the open dialog and the recent projects. The app creates it
- `projects-table.tsx`: `ProjectsTable`, the projects of every source in one list, in a `ProjectsTableFrame`
- `project-field-table.tsx`: `ProjectFieldTable`, the projects with a column for each of the workspace's own fields
- `projects-empty-state.tsx`: `ProjectsEmptyState`, what a project is for while there is none, and
  `ProjectsEmptyStateReadOnly` for people who can't make one
- `project-avatar.tsx`: `ProjectAvatar`, a project's logo or icon
- `project-due-date.tsx`: `ProjectDueDate`, and `ProjectDueDateButton` to change it
- `project-pin-button.tsx`: `ProjectPinButton`, keeps a project at the top of the person's own list
- `pinned-projects.ts`: `splitPinned`, the pinned projects by name and the others in their order
- `project-list.ts`: `ProjectListRow`, what the list knows about a project, and `ProjectListLinks`
- `recent-projects.ts`: which projects someone opened last, kept in their browser

```tsx
<ProjectAvatar project={project} providerMark={<CrowdinLogo />} />
```

The package doesn't load or save projects, or know the app's addresses. `ProjectsPageContent` in the app does. It also
passes the names and logos of TMSs. `WorkspaceProjectAvatar` in the app is the avatar with that logo.
