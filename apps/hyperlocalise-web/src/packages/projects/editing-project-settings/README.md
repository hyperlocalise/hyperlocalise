# Editing project settings

The sections of the project settings page that belong to the project itself, and what every section shares.

- `project-settings-nav.tsx`: `ProjectSettingsNav`, the menu of sections, with a mark on unsaved ones
- `general-settings.tsx`, `style-guide-settings.tsx`, `locales-settings.tsx`: name and identifier, style guide, languages
- `use-locales-setting.ts`: `useLocalesSetting`, saves the languages at once and asks before some are removed
- `project-target-locale-removal.ts`, `project-target-locale-removal-dialog.tsx`: finds removed languages and asks first
- `project-source-details.tsx`: `ProjectSourceDetails`, where a project of a connected TMS comes from
- `default-job-template-settings.tsx`: `DefaultJobTemplateSettings`, the template new jobs start with
- `project-ai-settings.tsx`: `ProjectAiSettings`, turns AI off for the project
- `project-native-connect-cli-panel.tsx`: `ProjectNativeConnectCliPanel`, the config for the command line

```tsx
const name = useTextSetting({ saved: project.name, onSave: saveName, failed });

<GeneralSettings name={name} identifier={identifier} description={description} {...rest} />;
```

Each setting is saved by itself. The page holds their state, so what is typed outlives a visit to another section.

It looks like the workspace settings: `SettingsLayoutFrame` and `SettingsPageBody` around it, a visible `PageHeader`
for each section, and `SettingsSection` with `SettingsItem` rows inside.

The package doesn't load or save. `ProjectSettingsPageContent` in the app does. Other sections are packages of
their own, such as [`sharing-projects`](../sharing-projects/README.md).
