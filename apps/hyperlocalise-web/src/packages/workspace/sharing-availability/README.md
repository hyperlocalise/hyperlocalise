# Sharing availability

People say when they are away or have time for more work, and whoever gives out work sees it.

- `my-availability.tsx`: `MyAvailability`, the button and dialog for a person's own days
- `availability-badge.tsx`: `AvailabilityBadge`, beside a person's name in lists of people
- `availability.ts`: `AvailabilityPeriod` and how a period reads in words

```tsx
<MyAvailability periods={periods} onRetry={reload} onAdd={add} onRemove={remove} />
<AvailabilityBadge periods={person.availability} />
```

The app loads the periods and saves the changes. `onAdd` and `onRemove` return a promise, and the
dialog stays open with the reason when it rejects.
