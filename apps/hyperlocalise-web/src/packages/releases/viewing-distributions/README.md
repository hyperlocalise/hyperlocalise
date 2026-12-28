# Viewing distributions

The page of one distribution.

- `distribution-detail.tsx`: `DistributionDetail`, the heading, the tabs and the overview
- `translation-readiness.tsx`: `TranslationReadiness`, what each language still needs before a first release
- `linked-experiments.tsx`: `LinkedExperiments`
- `previous-addresses.tsx`: `PreviousAddresses`, where it was served from before
- `showing-overview/`: the section that the overview is made of

```tsx
<DistributionDetail
  distribution={distribution}
  view="overview"
  history={history}
  onViewChange={open}
  {...rest}
/>
```

`WorkspaceDistributionDetail` in the app fills the tabs and loads each part.
