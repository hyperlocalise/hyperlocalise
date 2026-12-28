# Setting up queries

What the queries of a project ask for: their columns, and the template and assignee they start with.

- `query-columns-panel.tsx`: `QueryColumnsPanel`, the columns to order, hide, change and delete
- `query-templates-panel.tsx`: `QueryTemplatesPanel`, the default template and who gets each kind of query, saved as they are chosen
- `column-order.ts`: moves a column among the ones people see

```tsx
<QueryColumnsPanel
  columns={columns}
  onReorderColumns={(ids) => saveOrder(ids)}
  renderCreateDialog={(props) => <WorkspaceCreateColumnDialog {...props} />}
  {...rest}
/>
```

The package doesn't load or save. `ProjectIssueColumnsSettings` and `ProjectIssueTemplatesPanel` in the project
settings do. The column dialogs are in [`customizing-columns`](../../queries/customizing-columns/README.md).
