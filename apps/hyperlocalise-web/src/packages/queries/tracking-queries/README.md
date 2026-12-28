# Tracking queries

Which queries are open and with whom: a list by status, its filters and saved views, what to do with
several at once, and how a query's status, priority and type look. The code calls a query an issue.

- `issue-grouped-list.tsx`: `IssueGroupedList`, the queries by status, with checkboxes when it is given `selectionEnabled`
- `issue-row-menu.tsx`: `useIssueRowMenu`, the menu of a query from a right-click or its "..." button. `editing` says what it can change
- `issue-list-toolbar.tsx`: `IssueListToolbar`, the views, search, filters and sort above a list. What it changes is an `IssueListState`, in `issue-list-state.ts`
- `issue-list-empty.tsx`: `IssueListEmpty`, for a list without queries, or none that match
- `issue-bulk-action-bar.tsx`: `IssueBulkActionBar`, for the selected queries: assign, status, priority or type
- `issue-assignee-picker.tsx`, `issue-type-picker.tsx`, `issue-locale-picker.tsx`: choose a person, a type or a language
- `issue-assignee-menu.tsx`: `IssueAssigneeMenu`, a person, the agent or a team, as a field of a side panel
- `issue-status-icon.tsx`, `issue-priority-icon.tsx`: the circle of a status and of a priority
- `issue-labels.ts`: the statuses, priorities, types and kinds of link, and the word for each

```tsx
<IssueGroupedList
  issues={issues}
  summary={{ open: 2, inProgress: 1, resolved: 4, wontFix: 0 }}
  renderIssueLink={({ issue, ...link }) => <a href={`/queries/${issue.identifier}`} {...link} />}
  renderAssignee={({ issue }) => issue.assignee}
  onIssueActivate={openIssue}
  isLoading={false}
  isError={false}
  empty={<IssueListEmpty isFiltered={false} />}
  error="Couldn't load queries"
/>
```

The package doesn't load or save queries, or know the app's addresses. In the app,
`WorkspaceIssueGroupedList` adds the links and saves a changed person, `WorkspaceIssueBulkActionBar`
loads the people of a project, and `issue-list-url-state.ts` keeps the list's state in its address.
