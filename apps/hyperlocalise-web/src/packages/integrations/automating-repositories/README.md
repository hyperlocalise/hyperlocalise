# Automating repositories

What happens by itself with the translations of a GitHub repository, and when.

- `repository-automation-settings-action.tsx`: `RepositoryAutomationSettingsAction`, the button that opens the settings at the side
- `repository-automation-settings-panel.tsx`: `RepositoryAutomationSettingsPanel`, the form, and `RepositoryAutomationRefused`, what `onSave` rejects with when the server says which field is wrong
- `github-repository-automation-view-model.ts`: the form's values, its checks and the branch patterns, which automations use too

```tsx
<RepositoryAutomationSettingsAction
  renderSettings={(onSaved) => <RepositoryAutomationSettingsPanel {...settings} />}
/>
```

`workspace-repository-automation-settings-panel.tsx` in the app loads and saves.
