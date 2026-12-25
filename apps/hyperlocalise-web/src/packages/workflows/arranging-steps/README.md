# Arranging steps

The canvas where the steps of a workflow are placed and wired together.

- `canvas.tsx`: `WorkflowCanvas`, with zoom, the overview map and the Test workflow button
- `canvas-actions.tsx`: `WorkflowCanvasActionsProvider`, what the cards on the canvas can do and which steps are marked
- `step-summary.ts`: `summarizeStep`, the lines on a step's card
- `drawing-steps/`: the cards, wires and toolbars, private to this package

```tsx
<WorkflowCanvasActionsProvider onAddFromNode={addFrom} issueNodeIds={stepsWithProblems}>
  <WorkflowCanvas nodes={nodes} edges={edges} {...handlers} />
</WorkflowCanvasActionsProvider>
```

The package doesn't keep the steps. The editor holds them, saves them and passes the names of
projects and people in.
