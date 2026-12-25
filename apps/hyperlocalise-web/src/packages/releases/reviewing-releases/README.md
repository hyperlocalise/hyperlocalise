# Reviewing releases

What a release would change for apps, and the button that publishes it.

- `release-review-dialog.tsx`: `ReleaseReviewDialog`
- `release-review.ts`: `ReleaseReview`, the filters, and `PublishPhase`, where a publish stands
- `reading-changes/`: the changed and held back strings
- `publishing-releases/`: the outcome and the receipt

```tsx
<ReleaseReviewDialog
  review={review}
  phase={phase}
  filters={filters}
  onPublish={publish}
  {...rest}
/>
```

`WorkspaceReleaseReviewDialog` in the app compares and publishes, with `useReleasePublishing`.
