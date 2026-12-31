# Viewing billing

The plan of a workspace, what it used this cycle and what it paid.

- `billing.ts`: `BillingPlan`, `PlanLimit`, `PlanOffer` and `AiCredit`
- `billing-page-view.tsx`: `BillingPageView`, and `BillingNoticeView` in its place while there is no plan to show
- `ai-credit-by-feature-card.tsx`: `AiCreditByFeatureCard`, this cycle's AI credit by product area
- `auto-topup-card.tsx`: `AutoTopupCard`, which buys AI credit when it runs low, with its rules in `auto-topup.ts`
- `showing-cards/`: the card that every section uses

```tsx
<BillingPageView plan={plan} offers={plans} onSelectPlan={(planId) => attach(planId)} {...rest} />
```

The package doesn't load or save, and doesn't know the billing provider. `BillingSettingsPageContent` in the app does.
