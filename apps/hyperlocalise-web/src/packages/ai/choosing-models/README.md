# Choosing models

Pick the AI model a task runs on, and connect a provider's API key to pay for it directly.

- `model-picker.tsx`: `ModelPicker`, the list of models in groups, with a search and an optional default
- `provider-dialog.tsx`: `ProviderDialog`, which connects a key, replaces it or disconnects it
- `provider-logo.tsx`: `ProviderLogo`, and `ModelProvider`, the providers that have one

```tsx
<ModelPicker
  label="Translation"
  value={current}
  groups={groups}
  onChange={(key) => save(key)}
  onConnectProvider={() => setConnecting(true)}
/>
```

The package knows no models. The app says which there are, what they are called and who pays, and it
saves the choice and the keys: see `src/components/model-picker`. `onSave` and `onRemove` return a
promise, and the dialog shows the failure when it rejects. The logos are in `public/images`.
