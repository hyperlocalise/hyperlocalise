# Managing members

The people of a workspace: who they are, what their role allows and how they join and leave.

- `members.ts`: `MembersListMember`, `WorkspaceRole` and the words for roles and states
- `members-page-view.tsx`: `MembersPageView`, the list with its dialogs, and `memberPlace`, where a "Saved" shows
- `invite-member-dialog.tsx`: `InviteMemberDialog`, invites several people at once
- `change-role-dialog.tsx`: `ChangeRoleDialog`, for a role in the workspace or in a team
- `workspace-role-select.tsx`: `WorkspaceRoleSelect`, says what each role can do
- `member-projects-sheet.tsx`: `MemberProjectsSheet`, the projects one person reaches, and how
- `role-permissions-page-view.tsx`: `RolePermissionsPageView`, what each role can do
- `leave-dialog.tsx`: `LeaveDialog`, says what stops working when someone leaves

```tsx
<MembersPageView
  members={members}
  assignableRoles={roles}
  onInvite={(input) => invite(input)}
  onUpdateRole={(input) => updateRole(input)}
  {...rest}
/>
```

The package doesn't load or save. `MembersPageContent`, `MemberProjectAccessSheet` and `LeaveWorkspaceDialog` in the
app do.
