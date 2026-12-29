# Viewing distributions

The page of one distribution.

- `distribution-detail.tsx`: `DistributionDetail`, the heading with its buttons, and the facts at the side
- `live-and-next.tsx`: `LiveAndNext`, what apps get now beside what waits for the next release
- `linked-experiments.tsx`: `LinkedExperiments`
- `previous-addresses.tsx`: `PreviousAddresses`, where it was served from before
- `showing-overview/`: a titled part at the side

```tsx
<DistributionDetail
  distribution={distribution}
  delivery={delivery}
  next={next}
  languages={<DistributionDelivery {...delivery} />}
  releases={<ReleaseHistory {...history} />}
  {...rest}
/>
```

`WorkspaceDistributionDetail` in the app loads each part. Language mapping, connecting an app and one
release are pages of their own under this one.
