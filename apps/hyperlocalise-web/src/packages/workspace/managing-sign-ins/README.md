# Managing sign-ins

Where a person is signed in, and how to end a sign-in on another device.

- `sign-ins.tsx`: `SignIns`, the browsers and desktop apps, each with a Sign out button, and one button for all but this one
- `device-names.ts`: the browser and system in a user agent

```tsx
<SignIns signIns={signIns} onRetry={reload} onSignOut={signOut} onSignOutOthers={signOutOthers} />
```

The app loads the sign-ins and ends them. `onSignOut` and `onSignOutOthers` return a promise, and the
question stays open with the reason when it rejects.
