# Choosing triggers

What starts an automation: a person, a schedule, or something that happens in another service.

- `automation-trigger.tsx`: `AutomationTrigger`, the menu of triggers, with room for the settings of the chosen one
- `schedule-fields.tsx`: `ScheduleFields`, how often it runs and when
- `github-trigger-fields.tsx`: `GithubTriggerFields`, the branches and the repository
- `contentful-trigger.tsx`: `ContentfulTriggerFields` and `ContentfulTriggerDetails`, which publishes start it and what is wrong when they don't
- `google-drive-trigger-details.tsx`, `web-chat-trigger-details.tsx`: the row under those triggers
- `contentful-content-types.ts`: `resolveContentfulTriggerContentTypes`, which content types start a run
- `github-repository.ts`: `GithubRepositoryOption` and how a repository is named in a list

```tsx
<AutomationTrigger
  trigger="scheduled"
  fields={
    <ScheduleFields
      schedule={schedule}
      weekdays={weekdays}
      timeZoneField={timeZoneField}
      onChange={changeSchedule}
    />
  }
  onSelect={selectTrigger}
/>
```

The app decides what else changes when a trigger is chosen, such as turning on the service it needs.
It also checks branch patterns, and passes its own time zone select, chat address field and link.
