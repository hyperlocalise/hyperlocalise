# Managing branches

A project's Branches page: making, protecting, updating, merging and deleting version branches.

- `branches-page.tsx`: `BranchesPage`, the whole page with its dialogs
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
