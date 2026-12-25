# Assigning guidelines

Which projects use a guideline.

- `guideline-projects.tsx`: `GuidelineProjects`, all projects or the chosen ones, on the page of a guideline
- `guideline-picker.tsx`: `GuidelinePicker`, gives one more guideline to a project, on the page of a project

```tsx
<GuidelinePicker
  guidelines={assignable}
  loading={loading}
  onAssign={assign}
  onAssigned={showAdded}
/>
```

The callbacks that save reject with an error whose message says why. `WorkspaceGuidelineProjects` and
`WorkspaceGuidelinePicker` in the app load and save.
