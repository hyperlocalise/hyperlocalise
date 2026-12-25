# Onboarding

Welcome someone to a screen with a card, or show them around it with tips that point at things.

- `onboarding-flow.ts`: `defineOnboardingFlow`, to write the steps, and `onboardingAnchorProps`, to mark what a tip points at
- `onboarding-store.ts`: `OnboardingStore`, which runs the flows and knows which ones someone has seen
- `onboarding-flow-host.tsx`: `OnboardingFlowHost`, which draws the current step
- `onboarding-tip-storage.ts`: where the store remembers what was seen, in the browser or in memory

```tsx
const store = new OnboardingStore({
  flows: [tour],
  storage: createLocalOnboardingTipStorage({ prefix: "my-screen:" }),
});
store.startFlow(tour.id);

<OnboardingFlowHost store={store} />;
```

The app writes the flows and creates the store, so both are at the top of this folder. A flow shows
once: ending it marks its id as seen. To remember that on every device, the app copies
`sessionSeenTips` to the account and passes what the account knows to `syncSeen`.
