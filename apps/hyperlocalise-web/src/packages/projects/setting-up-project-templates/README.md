# Setting up project templates

Templates for new projects: the settings, memories and glossaries that a project starts with.

- `project-templates-page-view.tsx`: `ProjectTemplatesPageView`, the list with its dialogs
- `project-template-dialog.tsx`: `ProjectTemplateDialog`, makes or changes a template
- `project-template-form.ts`: `ProjectTemplate`, and checks what was filled in

```tsx
<ProjectTemplatesPageView templates={templates} resources={resources} onSave={save} {...rest} />
```

The package doesn't load or save. `ProjectTemplatesPageContent` in the app does.
