# Managing team

The page where the manager of a vendor team sees its people, invites more and removes them.

- `my-team.tsx`: `MyTeam`, the list with its two dialogs
- `team-member.ts`: `Team`, `TeamMember` and the roles a manager can give

```tsx
<MyTeam team={team} onInvite={invite} onRemove={remove} onReload={reload} />
```

The app loads the team and saves the changes. `onInvite` and `onRemove` return a promise, and the
dialog stays open with the reason when it rejects. `onReload` is separate, because a removed row is
marked before the list without it arrives.
