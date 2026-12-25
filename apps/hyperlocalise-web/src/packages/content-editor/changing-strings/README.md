# Changing strings

The controls that change a string itself, not its translation.

- `source-text-editor.tsx`: `ContentEditorSourceTextEditor`, to fix the source text
- `length-limit.tsx`: `ContentEditorSegmentMaxLengthEditor`, the character limit
- `lock-toggle.tsx`: `ContentEditorSegmentLockToggle`
- `string-checkbox.tsx`: `ContentEditorSegmentCheckbox`, to select a string for an action on many
- `split-points.ts`: where a string can be split into two
- `use-undo-toast.ts`: `useUndoToast`, which offers back what one click removed

```tsx
<ContentEditorSegmentMaxLengthEditor maxLength={60} canEdit onSave={saveLimit} />
```

The app saves. A control waits for the promise its callback returns, and says when it fails.
