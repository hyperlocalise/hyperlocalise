# Creating queries

Asking a query, one at a time or from a spreadsheet. The code calls a query an issue.

- `create-issue-dialog.tsx`: `CreateIssueDialog`, for one query, about a string when it is given a `stringLink`
- `import-issues-dialog.tsx`: `ImportIssuesDialog`, which turns the rows of a spreadsheet into queries: choose a file, say what each column is, and look before anything is saved
- `import-issues-menu.tsx`: `ImportIssuesMenu`, to choose the kind of file first
- `issue-sheet-templates.ts`: the templates a query can start with, and their words. `issue-sheet-template-description.ts` puts one in the description without losing what someone wrote
- `issue-sheet-csv-import.ts`, `issue-sheet-spreadsheet-import.ts`, `issue-sheet-import-format.ts`: read a CSV or Excel file, and suggest what its columns are

```tsx
<ImportIssuesDialog
  open={open}
  onOpenChange={setOpen}
  columns={columns}
  onImport={({ content, mapping, dryRun }) => importQueries(content, mapping, dryRun)}
  onImported={refresh}
/>
```

The package doesn't load or save anything. In the app, `WorkspaceCreateIssueDialog` loads the people,
fields and templates of the project, and saves the query. `WorkspaceImportIssuesDialog` sends the
file.
