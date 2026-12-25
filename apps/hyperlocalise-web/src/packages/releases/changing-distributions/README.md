# Changing distributions

Changes that apps notice: a new hash, a move to other storage and a revoke.

- `distribution-change-dialogs.tsx`: `RotateHashDialog`, `RevokeDistributionDialog` and `MoveDistributionDialog`
- `affected-experiments.tsx`: `AffectedExperiments`, the experiments that read the distribution
- `distribution-change.ts`: how a change went, and `DistributionRefusal` for one that the server refused
- `asking-first/`: the question, its outcome and the notices about the cache and old files

```tsx
<RotateHashDialog
  distribution={distribution}
  impact={impact}
  onRotate={rotate}
  onClose={close}
  {...rest}
/>
```

Throw a `DistributionRefusal` when nothing changed. After any other error the dialog says that it couldn't confirm the result.
