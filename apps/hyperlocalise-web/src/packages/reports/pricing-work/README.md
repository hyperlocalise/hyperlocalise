# Pricing work

What work costs: rates, budgets, a task's own pricing, and quotes.

- `manage-rates-sheet.tsx`: `ManageRatesSheet`, the rate cards, a line per language and step
- `set-budget-dialog.tsx`: `SetBudgetDialog`, a project's budget
- `task-pricing-dialog.tsx`: `TaskPricingDialog`, one step of a task
- `quote-dialog.tsx`: `QuoteDialog`, a cost estimate as a quote to download. `quote-document.ts` writes it
- `rate-text.ts`: how a rate is written
- `rate-card.ts`, `budget.ts`, `cost-estimate.ts` and `task-pricing.ts`: the data

```tsx
<SetBudgetDialog
  budgets={read}
  projects={projects}
  rateCardNames={names}
  projectId={projectId}
  onSave={saveBudget}
  onSaved={showSaved}
  onClose={close}
/>
```

Money is in US dollars, as text, so nothing is lost to rounding.
