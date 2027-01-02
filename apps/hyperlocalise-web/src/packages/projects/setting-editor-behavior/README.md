# Setting editor behavior

How a project's content editor works: what is filled in, what needs review and what counts as a placeholder.

- `editor-behavior.ts`: `EditorBehavior` and the values it can have
- `editor-behavior-settings.tsx`: `EditorBehaviorSettings`, which asks before a change that affects existing work
- `pretranslation-settings.tsx`: `PretranslationSettings`, how a project fills strings before people translate
- `pretranslation-fields.tsx`, `pretranslation-options.tsx`: the same choices for a form and for the rows of a dialog
- `placeholder-patterns-settings.tsx`: `PlaceholderPatternsSettings`, the patterns of a project's own placeholders,
  with Cancel and Save in their field
- `live-preview-settings.tsx`: `LivePreviewSettings`, the staging websites that may show a project's drafts, saved the same way
- `live-preview-sites.ts`: which addresses can be on that list, and the page to open for a language
- `delivery-needs.tsx`: `DeliveryNeeds`, what a translation needs before it is delivered, in words

```tsx
<EditorBehaviorSettings
  behavior={behavior}
  onPreviewGrouping={() => preview()}
  onChange={(change) => save(change)}
  {...rest}
/>
```

The package doesn't load or save. The project settings do.
