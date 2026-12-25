# Editing workflows

What surrounds the canvas while someone changes a workflow.

- `workflow-editor.tsx`: `WorkflowEditor`, the whole editor: canvas, settings, test runs and undo
- `workflow-header.tsx`: `WorkflowHeader`, with the name, the status, Export and Save
- `editor-panel.tsx`: `WorkflowEditorPanel`, beside the canvas, or over it on a phone
- `undo-buttons.tsx`: `WorkflowUndoRedoButtons`, and `useWorkflowUndoNotice` for the notice after an undo

```tsx
<WorkflowHeader name={name} onNameChange={setName} onSave={save} undoRedo={buttons} {...rest} />
```

The package doesn't save workflows, run tests on the server or load what a step can name. The app
passes those in, and connects the settings panel, the runs and the assistant.
