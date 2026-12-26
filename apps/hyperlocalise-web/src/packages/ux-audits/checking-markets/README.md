# Checking markets

The first UX audit of a website: choose the markets, watch them being checked, and see what gets in
a visitor's way in each one.

- `ux-audit-view.tsx`: `UxAuditView`, which shows the screen that fits the audit: the website and its
  markets, each market while it is checked, or what was found
- `ux-audit.ts`: the types, and how markets are ordered and labelled
- `site-url.ts`: `parseSiteUrl`, which reads the website people type

The app starts and cancels audits, and passes the latest one:

```tsx
<UxAuditView audit={audit} markets={markets} onStart={start} onCancel={cancel} />
```

Two scores decide what shows, and neither is shown on the first results:

- ICE (impact × confidence × ease) picks the one problem to fix first.
- Friction (impact and confidence only) orders the markets and says which of them work well. Ease is
  left out, so a problem that is hard to fix never makes a market look healthy.
