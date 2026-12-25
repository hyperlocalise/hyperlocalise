# Editing glossaries

One glossary: its name, settings and projects, and deleting it.

- `glossary-header.tsx`: `GlossaryHeader`, the name, languages and projects, above the tabs
- `glossary-tabs.tsx`: `GlossaryTabs`, the parts of the page, each with its own address
- `glossary-menu.tsx`: `GlossaryMenu`, import, export and delete
- `glossary-settings-panel.tsx`: `GlossarySettingsPanel`, how terms match, required languages and proposals
- `glossary-projects-dialog.tsx`: `GlossaryProjectsDialog`, which projects use it, and before which other glossaries
- `delete-glossary-dialog.tsx`: `DeleteGlossaryDialog`
- `glossary-page-skeleton.tsx`: `GlossaryPageSkeleton`, the page while it loads
- `glossary-project.ts`: `GlossaryProject` and `GlossaryProjectChanges`

```tsx
<GlossarySettingsPanel settings={settings} canManage onSave={saveSettings} {...rest} />
```

The package doesn't load or save. `NativeGlossaryDetail` in the app does that, and passes the links.
