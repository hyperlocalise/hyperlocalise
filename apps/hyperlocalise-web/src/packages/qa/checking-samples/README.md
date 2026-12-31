# Checking samples

A second person checks part of a finished translation task: some strings at random, which give the
score, and the riskiest ones on top, which don't.

- `sample-card.tsx`: `SampleCard`, on the finished task. It offers a check, shows how far it is, then the score and what to do about it
- `start-sample-dialog.tsx`: `StartSampleDialog`, to choose how many strings, and who checks them
- `sample-checker.tsx`: `SampleChecker`, the reviewer's page. One string at a time, by keyboard
- `sample.ts`: a sample and its strings
- `sample-score.ts`: `scoreSample`, the same sum as go-svc, so that the points move with each answer. The stored score is go-svc's
- `sample-text.tsx`: the parts of a sentence that the card and the page share

```tsx
<SampleCard sample={sample} canManage onStart={start} onDecide={decide} … />
```

Nothing here saves. Each action returns a promise, and the card or the page shows when it failed.
