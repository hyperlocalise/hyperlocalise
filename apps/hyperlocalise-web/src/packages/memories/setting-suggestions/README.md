# Setting suggestions

How a translation memory makes suggestions in the editor, and what projects add to it.

- `memory-settings-form.tsx`: `MemorySettingsForm`, fallback languages, the lowest match, the penalty
  for drafts, and who sees the people and projects behind matches. Each setting is saved by itself
- `choosing-locales/fallback-rules.tsx`: the fallback languages; a rule is saved as soon as it is right
- `memory-settings.ts`: `MemorySettings` and `MemoryLocaleFallback`

```tsx
<MemorySettingsForm
  settings={settings}
  locales={locales}
  onSave={save}
  onDirtyChange={setIsDirty}
/>
```

The package doesn't load or save. `TmSettingsPageContent` in the app does, and asks before people leave unsaved changes.
