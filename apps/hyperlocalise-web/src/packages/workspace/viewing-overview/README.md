# Viewing overview

The first page of a workspace. It says what needs attention, or what the reader works on, then shows
activity, projects, queries and automations.

- `overview-page.tsx`: `OverviewPage`
- `overview.ts`: what the page shows, as the service sends it
- `overview-mode.ts`: which of the five states the page is in, and the rules behind them
- `get-started-marks.ts`: what an account remembers about Get started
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

## Get started

`resolveGetStarted` lists the first steps of a workspace, from its first project to its first
delivery. Until there is content the page shows nothing else (`isBlank`). After that the steps stand
above the usual sections until translations have left once, the person hides them, or the workspace is
60 days old. Steps tick from the service's `setup`; one the person may not do is left out. To add a
step, give it a flag there, an id in `GetStartedStepId` and its words in `get-started.tsx`.
