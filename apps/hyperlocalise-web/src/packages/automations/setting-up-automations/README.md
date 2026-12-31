# Setting up automations

The form of an automation: its instructions, trigger, skills and tools.

- `automation-editor.tsx`: `AutomationEditor`, the whole form, with the run history on a second tab
- `tools-settings.tsx`: the tools, one row each in four groups, and the sheet with the settings of one
- `automation-tools.tsx`: every tool: its group, name, logo, what adding and removing it changes
- `tool-row.tsx`, `tool-values.tsx`: a row, and the values in it, which are changed where they stand
- `add-tool.tsx`: the list to add a tool from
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

## Adding a tool

Add it to `AUTOMATION_TOOLS`. Its row needs at least one value (`ToolRowValues`, or the app's
`renderToolValues` when it loads something) that says what the tool will do. Give it settings only
for what doesn't fit in the row, and leave out what the row already shows in full.
