# Using translation memories

Which translation memories a project uses, and how much it trusts each.

- `project-memory.ts`: `ProjectMemory` and what can be changed about one
- `project-memories-panel.tsx`: `ProjectMemoriesPanel`, the memories of a project, with roles, penalties and "Promote now"
- `memory-role-select.tsx`: `MemoryRoleSelect`, working, master or reference
- `memory-role-option.tsx`: `MemoryRoleOption`, the same choice for a row of a dialog
- `memory-penalty-select.tsx`: `MemoryPenaltySelect`, how much to take off a match

```tsx
<ProjectMemoriesPanel
  memories={memories}
  onChange={(change) => save(change)}
  onPromote={(memoryId) => promote(memoryId)}
  {...rest}
/>
```

The package doesn't load or save. `ProjectTranslationMemoriesPanel` in the project settings does. The
pages of a translation memory and the project templates use the selects.
