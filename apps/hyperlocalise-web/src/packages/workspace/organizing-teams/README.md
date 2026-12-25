# Organizing teams

The teams of a workspace and who is in them, vendor teams included.

- `teams.ts`: `TeamSummaryRow`, `TeamDetail`, `TeamRole` and who can be added, changed or removed
- `teams-page-view.tsx`: `TeamsPageView`, the list
- `team-detail-page-view.tsx`: `TeamDetailPageView`, one team: its people, shared projects and AI switch
- `team-dialog.tsx`, `team-form.ts`: makes or renames a team, and checks what people type
- `add-team-member-dialog.tsx`: `AddTeamMemberDialog`, adds several people at once
- `team-role-select.tsx`: `TeamRoleSelect`, manager or member
- `teams.fixture.ts`: teams for stories and tests

```tsx
<TeamsPageView
  teams={teams}
  renderTeamLink={(teamId, props) => <Link href={teamHref(teamId)} {...props} />}
  onCreateTeam={(values) => create(values)}
  {...rest}
/>
```

The package doesn't load or save. `TeamsPageContent` and `TeamDetailPageContent` in the app do.
