# Tracking automations

Every automation in one list, agents and workflows together, with where each one stands and when it
last ran.

- `automation-list.tsx`: `AutomationList`, the rows, with a Project column when it is given `showProject`
- `automation-toolbar.tsx`: `AutomationSearch` for the page's header, `AutomationStatusFilter` and `AutomationActiveFilters` for above the list
- `automations-empty-state.tsx`: `AutomationsEmptyState`, what an automation is, before there is one
- `github-auto-review-row.tsx`: `GithubAutoReviewRow`, the built-in review of pull requests, with its settings in a side panel, each saved by itself
- `automation-icon-tile.tsx`: `AutomationIconTile`, and what its colours stand for on every automations screen
- `automation-type-icon.ts`: the icons for an agent and a workflow
- `automations-view-format.ts`: how a saved view keeps the list's filters
- `tracked-automation.ts`: `TrackedAutomation`, what the list knows about an automation, and how to filter and count them

```tsx
<AutomationList
  automations={filterAutomations(automations, filters, projectNames)}
  projectNames={projectNames}
  showProject
  isLoading={false}
  renderLink={({ href, className, children }) => (
    <Link href={href} className={className}>
      {children}
    </Link>
  )}
/>
```

The package doesn't load automations or know the app's addresses. The app turns its own agents and
workflows into `TrackedAutomation`s with `useTrackedAutomations`.
