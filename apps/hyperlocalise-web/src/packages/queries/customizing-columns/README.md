# Customizing columns

The fields a workspace adds to its queries, next to the ones every query has. The code calls a field
a column.

- `create-column-dialog.tsx`: `CreateColumnDialog`, to add a field
- `edit-column-dialog.tsx`: `EditColumnDialog`, to change its name, icon and choices
- `issue-column-type-icon.tsx`: `IssueColumnTypeIcon`, whether a field holds words, a choice or a person
- `issue-column-icon.tsx`: `IssueColumnIcon`, the icon of a field, and which one it gets when nobody chose one
- `issue-column-icon-picker.tsx`: `IssueColumnIconPicker`, to choose the icon

```tsx
<IssueColumnIconPicker value={icon} onChange={setIcon} />
```

The package doesn't save anything. In the app, `WorkspaceCreateColumnDialog` and
`WorkspaceEditColumnDialog` do.
