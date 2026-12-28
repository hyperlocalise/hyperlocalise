# Choosing people

One list for every place where people are chosen: who has a query or a job, who reviews, who may
claim a task, who owns an automation. Each person has two lines: the name with the languages they
have worked in, and under it how much they have to do and whether they are away.

- `people-menu.tsx`: `PeopleMenu`, a field that holds several people, and the agent
- `people-options.tsx`: `peopleGroups`, `teamsGroup` and `withTeams`, the groups of a `PropertyMenu`
  with rows of its own
- `person-facts.tsx`: `PersonMenuRow` for a menu of actions, and the parts of a row
- `person-choice.ts`: `PersonChoice` and `TeamChoice`, and the order people are in

```tsx
<PropertyMenu
  width="xl"
  groups={peopleGroups(intl, {
    people,
    locales: job.targetLocales,
    isChecked: (id) => id === assigneeId,
    onSelect: assign,
  })}
/>
```

Pass `locales`, the languages of the work, wherever it has any. Then people who have worked in them
come first, under their own heading. After that comes whoever is not away, then whoever has the
fewest open jobs.

The app loads the people. `languages`, `workload` and `availability` come with go-svc's lists of
people (`people-workload.go`). Leave out what is not known: a person from a connected TMS has none of
it, and their `description` shows instead.
