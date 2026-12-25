# Setting up automations

The form of an automation: its instructions, trigger, skills and tools.

- `automation-editor.tsx`: `AutomationEditor`, the whole form, with the run history on a second tab
- `automation-connections.ts`: `AutomationConnections`, what the workspace has connected
- `crowdin-projects.ts`: which projects come from Crowdin
- `use-scroll-to-first-field-error.ts`: `useScrollToFirstFieldError`, which shows the first problem after a save

```tsx
<AutomationEditor
  form={form}
  errors={errors}
  connections={connections}
  onChange={setForm}
  {...rest}
/>
```

The package doesn't load connections or save the automation. The app does that, and connects the
trigger, the owner, the assistant and the tools that load something of their own.
