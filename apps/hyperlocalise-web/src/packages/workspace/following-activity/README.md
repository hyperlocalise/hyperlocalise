# Following activity

What happened in a workspace, and who did it.

- `activity-log.tsx`: `ActivityLog`, the entries with filters for events, people and time
- `activity-log-list.tsx`: `ActivityLogList`, only the entries, and `ActivityLogItem`
- `activity-log-event-type-filter.tsx`: `ActivityLogEventTypeFilter`, chooses kinds of events

```tsx
<ActivityLog
  pages={pages}
  filters={filters}
  links={links}
  onFiltersChange={setFilters}
  onLoadMore={() => loadMore()}
  {...rest}
/>
```

The package doesn't load the log. `ActivityLogsPageContent` in the app does. The content editor shows the entries of one
string with `WorkspaceActivityLogList`, which has the app's links.
