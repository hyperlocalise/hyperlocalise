# Editing workflows

What surrounds the canvas while someone changes a workflow.

- `workflow-header.tsx`: `WorkflowHeader`, with the name, the status, Export and Save
- `editor-panel.tsx`: `WorkflowEditorPanel`, beside the canvas, or over it on a phone
- `undo-buttons.tsx`: `WorkflowUndoRedoButtons`, and `useWorkflowUndoNotice` for the notice after an undo

```tsx
<WorkflowHeader name={name} onNameChange={setName} onSave={save} undoRedo={buttons} {...rest} />
```

The package doesn't save or keep the history. The app does that.
