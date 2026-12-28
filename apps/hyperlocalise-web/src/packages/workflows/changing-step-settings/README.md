# Changing step settings

The settings of the step that is selected on the canvas.

- `step-settings.tsx`: `StepSettings`, with the step's form, the outputs it gives and its test data
- `step-resources.ts`: `StepResources`, what the workspace has that a step can name

```tsx
<StepSettings
  node={node}
  resources={resources}
  connectedFields={fields}
  issues={issues}
  {...rest}
/>
```

The package doesn't load projects, members or connections. The app loads them, and passes in the
fields that load something of their own as `connectedFields`.
