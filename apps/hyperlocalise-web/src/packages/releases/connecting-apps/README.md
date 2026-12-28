# Connecting apps

How an app reads a distribution: the code, the addresses and a test.

- `distribution-integration.tsx`: `DistributionIntegration`
- `app-integration.ts`: what apps read, and how a test of an address went
- `integration-snippets.ts`: the code for each platform

```tsx
<DistributionIntegration integration={integration} links={links} onTestAccess={test} {...rest} />
```

`WorkspaceDistributionIntegration` in the app loads the addresses and runs the test.
