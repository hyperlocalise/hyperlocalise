# Editing guidelines

One guideline: its page, and the dialog that writes or changes it.

- `guideline-view.tsx`: `GuidelineView`, the page of a guideline
- `guideline-text-dialog.tsx`: `GuidelineTextDialog`, for the title and the text or file
- `always-apply-switch.tsx`: `GuidelineAlwaysApplySwitch`, also in the list
- `guideline.ts`: `Guideline`, and `hasEditableText`
- `guideline-template.ts`: the text behind Use template

```tsx
<GuidelineTextDialog
  open={open}
  onOpenChange={setOpen}
  guideline={guideline}
  savedText={text}
  onSave={save}
/>
```

`onSave` gets the title, and a file only when the text or file changed. The callbacks that save reject with an error
whose message says why. `GuidelineDocumentDetailContent` and `WorkspaceGuidelineTextDialog` in the app load and save.
