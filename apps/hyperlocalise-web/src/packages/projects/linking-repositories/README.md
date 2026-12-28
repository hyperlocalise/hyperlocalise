# Linking repositories

The code repositories the assistant searches for a project, in the order it searches them.

- `linked-repositories-panel.tsx`: `LinkedRepositoriesPanel`, the list to add to and order; each change is saved at once

```tsx
<LinkedRepositoriesPanel
  linked={linked}
  connected={connected}
  onSave={(repositories) => save(repositories)}
  {...rest}
/>
```

The package doesn't load or save. `ProjectRepositoriesPanel` in the project settings does.
