# Saving views

Save what a list shows (its filters, search and sort) under a name, and open it again. Any list
with a `ViewToolbar` can use it, whatever its filters are.

- `saved-view.ts`: `SavedViewFormat`, how one list writes its state and reads it back, and
  `resolveSavedViews`, which works out the open and the changed view
- `use-saved-views.ts`: `useSavedViews`, and `savedViewsProps` or `savedViewsExtension` to hand the
  views to `ViewToolbarViews` or a `ViewToolbarStore`

The package doesn't load or save. In the app, use
[`useWorkspaceSavedViews`](../../components/saved-views/use-workspace-saved-views.ts), which keeps
each person's views on the server.

## Add it to a list

1. Pick a name for the list, such as `queries`. The server takes any name in lowercase words joined
   by hyphens, so it needs no change.
2. Write its format. `write` leaves defaults out. `read` ignores what it doesn't know, because views
   stay when filters change:

   ```ts
   export const jobListViewFormat: SavedViewFormat<JobListState> = {
     write: (state) => Object.fromEntries(buildJobListSearchParams(state)),
     read: (saved) => parseJobListSearchParams(savedViewSearchParams(saved)),
   };
   ```

3. Hand the views to the toolbar:

   ```tsx
   const savedViews = useWorkspaceSavedViews({
     organizationSlug,
     list: "jobs",
     format: jobListViewFormat,
     state,
     onOpen: setState,
   });

   <ViewToolbarViews
     {...savedViewsProps(savedViews, { views, selectedViewId: state.view, onSelectView })}
   />;
   ```

Pass `projectId` when the filters only make sense in one project, such as its labels.
