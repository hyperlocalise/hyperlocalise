# Checking markets

A UX audit of a website: choose the markets, watch them being checked, and read what gets in a
visitor's way in each one.

- `ux-audit-view.tsx`: `UxAuditView`, which shows the screen that fits the audit: the website and its
  markets, each market while it is checked, the report, or one problem
- `ux-audit.ts`: the types, the score of a market, and the priority and order of problems
- `site-url.ts`: `parseSiteUrl`, which reads the website people type

The app starts and stops audits, and passes the latest one:

```tsx
<UxAuditView
  audit={audit}
  markets={markets}
  maxMarkets={16}
  maxPages={100}
  onStart={start}
  onCancel={cancel}
/>
```

A button shows only when its callback is passed, so a part of the app that isn't built has no button.

- Friction, from impact and confidence, gives a problem its priority and a market its score. Ease is
  left out, so a problem that is hard to fix never makes a market look healthy.
- ICE (impact × confidence × ease) orders problems of the same priority.
- A market that wasn't checked completely has no score.
- A dismissed problem counts for nothing: use `openFindings` or `rankFindings`, not `findings`.
- `previous` holds the last check of a market. `scoreChange` compares with it, and doesn't blame the
  site for a checkout that wasn't checked before.
- The checkout is offered only for a verified site: `audit.siteVerified`, or `onCheckVerified` for one
  that someone types.
