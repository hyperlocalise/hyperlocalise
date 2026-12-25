# Sharing projects

Who can work on a project: the team that owns it, the people and teams it is shared with, and the languages each works on.

- `project-sharing.ts`: `ProjectSharing`, `ProjectGrant` and `grantPrincipalName`, the name to show for a person or team
- `project-sharing-panel.tsx`: `ProjectSharingPanel`, the list, with the dialogs that share, change and remove access
- `project-access-people-section.tsx`: `ProjectAccessPeopleSection`, everyone who reaches the project, and how
- `project-access-path.tsx`: `ProjectAccessPathList` and `ProjectAccessLanguages`, the ways one person reaches a project
- `project-grant-roles.ts`: the roles a project can be shared with

```tsx
<ProjectSharingPanel
  sharing={sharing}
  choices={choices}
  onAddGrant={(grant) => addGrant(grant)}
  onRemoveGrant={(id) => removeGrant(id)}
  {...rest}
/>
```

The package doesn't load or save. `ProjectPeoplePanel` in the project settings does.
