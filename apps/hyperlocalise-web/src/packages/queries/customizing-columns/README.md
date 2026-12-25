# Customizing columns

The fields a workspace adds to its queries, next to the ones every query has. The code calls a field
a column.

- `issue-column-icon.tsx`: `IssueColumnIcon`, the icon of a field, and which one it gets when nobody chose one
- `issue-column-icon-picker.tsx`: `IssueColumnIconPicker`, to choose the icon

```tsx
<IssueColumnIconPicker value={icon} onChange={setIcon} />
```
