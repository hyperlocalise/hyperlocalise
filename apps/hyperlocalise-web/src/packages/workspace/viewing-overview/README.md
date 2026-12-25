# Viewing overview

The first page of a workspace. It says what needs attention, or what the reader works on, then shows
activity, projects, queries and automations.

- `overview-page.tsx`: `OverviewPage`
- `overview.ts`: what the page shows, as the service sends it
- `overview-mode.ts`: which of the five states the page is in, and the rules behind them
- `overview-links.ts`: the links and job names that the app gives
- `viewing-overview.fixture.ts`: sample workspaces for stories and tests

Private folders: `acting-on-work` (late work, assignments, first steps), `counting-work` (the
numbers), `listing-work` (the lists) and `greeting-people` (the unicorn).

```tsx
<OverviewPage
  overview={overview}
  adaptive={adaptive}
  links={links}
  jobNames={jobNames}
  renderProjectAvatar={renderProjectAvatar}
  renderLink={renderLink}
  onNewRequest={openChat}
/>
```

The app loads everything, turns its jobs into `OverviewAssignment` and names jobs the way the Jobs
page does. A source that failed to load means "not clear", never "nothing there".
