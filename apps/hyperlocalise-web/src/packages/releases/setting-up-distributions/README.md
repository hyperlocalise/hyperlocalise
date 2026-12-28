# Setting up distributions

The dialogs that create a distribution and change its settings.

- `create-distribution-dialog.tsx`: `CreateDistributionDialog`
- `distribution-settings-dialog.tsx`: `DistributionSettingsDialog`, which says what apps lose before it saves
- `distribution-draft.ts` and `distribution-settings.ts`: the choices, what is missing and what conflicts
- `choosing-options/`: the menus that both dialogs use

```tsx
<CreateDistributionDialog
  options={options}
  check={check}
  onCreate={create}
  onClose={close}
  {...rest}
/>
```

`WorkspaceCreateDistributionDialog` in the app checks the Android names, connects storage and creates.
