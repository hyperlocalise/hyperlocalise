# Changing strings

The controls that change a string itself, not its translation.

- `source-text-editor.tsx`: `ContentEditorSourceTextEditor`, to fix the source text
- `length-limit.tsx`: `ContentEditorSegmentMaxLengthEditor`, the character limit
- `lock-toggle.tsx`: `ContentEditorSegmentLockToggle`
- `string-checkbox.tsx`: `ContentEditorSegmentCheckbox`, to select a string for an action on many
- `split-and-join.tsx`: `ContentEditorSegmentEditsProvider`, to split a string or join it with the next
- `send-back.tsx`: `ContentEditorSegmentSendBackProvider`, to return a translation with a reason
- `string-actions-menu.tsx`: `ContentEditorSegmentActionsMenu`, the ⋯ menu of a string
- `use-split-and-join-shortcuts.ts`: the keys to split a string and to join it
- `string-actions.messages.ts`: the names of the actions, for every menu that has them
- `split-points.ts`: where a string can be split into two
- `use-removed-value.tsx`: `useRemovedValue`, which says "Removed" and offers Undo in place of a value

```tsx
<ContentEditorSegmentMaxLengthEditor maxLength={60} canEdit onSave={saveLimit} />
```

The app saves. A control waits for the promise its callback returns, and says when it fails.
