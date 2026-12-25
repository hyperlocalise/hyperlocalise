# Editing automations

What the agent form and the workflow canvas share while someone changes an automation: undo,
keyboard shortcuts and the owner.

- `automation-undo-controls.tsx`: `AutomationUndoRedoButtons`, and `useAutomationUndoNotice` for the notice after an undo
- `assistant-undo-steps.tsx`: `useAssistantUndoSteps`, which makes a turn of the assistant one step and asks before undoing it
- `automation-shortcut-hint.tsx`: `ShortcutHintAnchor`, a shortcut under its button while Ctrl or Cmd is held
- `automation-shortcut-keys.ts`: the keys of each shortcut
- `use-automation-power-shortcuts.ts`: `useAutomationPowerShortcuts`, which listens for the keys and lists them under `?`
- `automation-owner-picker.tsx`: `AutomationOwnerPicker`, who an automation belongs to
- `automation-change.ts`: `AutomationChange`, what one undo step changed

```tsx
<ShortcutHintAnchor shortcut="save">
  <Button onClick={save}>Save</Button>
</ShortcutHintAnchor>
```

The package doesn't keep the history. The form and the workflow editor do that with `useUndoStack`,
and pass the steps in.
