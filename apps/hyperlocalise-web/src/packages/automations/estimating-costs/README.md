# Estimating costs

What an automation costs for each run and each month, from what its last runs were charged.

- `automation-cost.tsx`: `AutomationCost`, the line under the trigger
- `runs-per-month.ts`: `runsPerMonth`, how often a schedule runs in a month

```tsx
<AutomationCost cost={cost} runs={10} runsPerMonth={runsPerMonth({ cadence: "daily" })} />
```

The app loads the cost of one run and the AI credit left. Translations are charged on their own, so
pass `translates` for an automation that makes them.
