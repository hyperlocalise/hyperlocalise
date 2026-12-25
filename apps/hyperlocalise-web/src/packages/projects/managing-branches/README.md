# Managing branches

A project's Branches page: making, protecting, updating, merging and deleting version branches.

- `branches-page.tsx`: `BranchesPage`, the whole page with its dialogs
- `branch-filter.tsx`: `BranchFilter`, which branch another page shows, such as Files
- `branch-not-found.tsx`: `BranchNotFound`, for a link to a branch that is gone
- `project-branch.ts`: `ProjectBranch`

```tsx
<BranchesPage
  canManage
  branches={branches}
  onCreate={createBranch}
  onOpenMerge={openMerge}
  onDelete={askToDelete}
  {...rest}
/>
```

The app loads the branches, saves each change and says which dialog is open.
