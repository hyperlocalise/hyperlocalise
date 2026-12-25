# Setting up sign-in

Where admins of an Enterprise workspace connect their company's domain, identity provider (single
sign-on) and directory (user sync, SCIM).

- `sign-in-setup.ts`: `SignInSetup`, what is connected, and `SignInStep`, the three parts
- `sign-in-page-view.tsx`: `SignInPageView`

```tsx
<SignInPageView
  setup={setup}
  isError={isError}
  onRetry={retry}
  onOpenSetup={openSetupPage}
  renderContactLink={() => <a href="/contact" />}
/>
```

The package doesn't load or save. `SignInPageContent` in the app does. The setup itself happens on
WorkOS's pages, which `onOpenSetup` leaves for.
