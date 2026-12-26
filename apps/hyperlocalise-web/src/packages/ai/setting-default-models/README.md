# Setting default models

The parts of the AI engine page: which model each task uses, and whose API keys are connected.

- `default-models.tsx`: `DefaultModels`, a model picker for each task, with "Saved" or the failure beside it
- `language-models.tsx`: `LanguageModels`, the languages that translate on a model of their own
- `model-providers.tsx`: `ModelProviders`, the companies whose key a workspace can use
- `included-models.tsx`: `IncludedModels`, the models that can't be changed

```tsx
<DefaultModels
  tasks={tasks}
  onChange={(task, choice) => save(task, choice)}
  renderPicker={(task, picker) => <WorkspaceModelPicker {...picker} />}
/>
```

The app says which tasks, models and providers there are, and saves the choices. It draws the picker
and the dialog for a key with [`choosing-models`](../choosing-models/README.md).
