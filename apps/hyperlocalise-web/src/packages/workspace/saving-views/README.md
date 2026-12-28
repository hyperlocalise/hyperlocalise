# Saving views

Save what a list shows (its filters, search and sort) under a name, and open it again. Any list
with a `ViewToolbar` can use it, whatever its filters are.

- `saved-view.ts`: `SavedViewFormat`, how one list writes its state and reads it back,
  `SavedViewDetails`, what people write about a view, and `resolveSavedViews`, which works out the open
  and the changed view
- `saved-views-store.ts`: `SavedViewsStore` (MobX), the open view and the draft of a new or edited one
- `use-saved-views.ts`: `useSavedViews`, which creates the store and tells it what the list shows
- `view-toolbar-saved-views.tsx`: `ViewToolbarSavedViews`, the views in the toolbar, or
  `savedViewsExtension` for a list whose toolbar is a `ViewToolbarStore`
- `saved-view-editor.tsx`: `SavedViewEditor`, the form with the icon, color, name and description. It
  has no filters of its own: a view saves the ones that are on in the list
- `saved-views.fixture.ts`: views kept in memory, for stories and tests

The package doesn't load or save. In the app, use
[`useWorkspaceSavedViews`](../../../components/saved-views/use-workspace-saved-views.ts), which keeps
each person's views on the server. People in vendor teams reach only their own tasks, so they get no
views.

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

3. Put the views in the toolbar, and the form between it and the active filters:

   ```tsx
   const savedViews = useWorkspaceSavedViews({
     organizationSlug,
     list: "jobs",
     format: jobListViewFormat,
     state,
     onOpen: setState,
   });

   <ViewToolbar>
     <ViewToolbarSavedViews
       savedViews={savedViews}
       views={views}
       selectedViewId={state.view}
       onSelectView={onSelectView}
     />
   </ViewToolbar>
   <SavedViewEditor savedViews={savedViews} />
   ```

Pass `tableId`, the id that the list gives to `useTableLayout`, and views keep the columns too: their
order, widths and which are hidden. While a view is open the list shows the view's columns, and
changing them marks the view as changed. The person's usual columns are never overwritten, and are back
when the view closes. A view that was saved without columns shows the usual ones.

Pass `projectId` when the filters only make sense in one project, such as its labels.

## Add something to every view

What people write about a view passes whole from the form to the server. For a new field, such as who
sees the view:

1. Add it to `SavedViewDetails` and `EMPTY_VIEW_DETAILS`.
2. Add its control to `SavedViewEditor`, with `savedViews.setDetails({ field })`.
3. Add its column to `saved_views`, to `apps/go-svc/settings-saved-views.go` and to `SavedViewRecord`.

The store, the lists and their formats stay as they are.
