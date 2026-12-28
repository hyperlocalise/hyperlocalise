# Adding steps

Where someone picks the next step of a workflow.

- `step-picker.tsx`: `StepPicker`, the searchable list of steps in groups; `stepTitleMessage` and `stepHintMessage` give the name and the explanation of a step
- `step-context-picker.tsx`: `StepContextPicker`, the same list at the pointer

```tsx
<StepPicker disableTriggers={hasTrigger} onPick={(type) => addStep(type)} />
```

The package only says which step was picked. The editor puts it into the workflow.
