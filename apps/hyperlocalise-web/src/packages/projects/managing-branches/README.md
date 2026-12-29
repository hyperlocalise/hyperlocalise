# Managing branches

A project's Branches page: making, protecting, updating, merging and deleting version branches.

- `branches-page.tsx`: `BranchesPage`, the whole page. Its dialogs go inside it
- `branch-list.tsx`: `BranchList`, the tree of branches with its search and views
- `branch-menu-items.tsx`: `BranchMenuItems` for a row's menu, and `BranchActions`
- `new-branch-dialog.tsx`: `NewBranchDialog`
- `branch-title-dialog.tsx`: `BranchTitleDialog`
- `merge-branch-dialog.tsx`: `MergeBranchDialog`, what changes on the parent and who wins conflicts
- `branch-questions.tsx`: `SyncBranchDialog` and `DeleteBranchDialog`
- `branch-filter.tsx`: `BranchFilter`, which branch another page shows, such as Files
- `branch-not-found.tsx`: `BranchNotFound`, for a link to a branch that is gone
- `project-branch.ts`: `ProjectBranch`, `branchTree`, and how a branch is named and checked

```tsx
<BranchesPage
  branches={branches}
  filters={filters}
  onFiltersChange={setFilters}
  actions={canManage ? { onNew, onSync, onMerge, onEditTitle, onProtectChange, onDelete } : null}
  {...rest}
>
  <NewBranchDialog open={isOpen("new")} branches={branches} onCreate={createBranch} {...rest} />
</BranchesPage>
```

The app loads the branches, saves each change and says which dialog is open. Without `actions` the
page is view only.
