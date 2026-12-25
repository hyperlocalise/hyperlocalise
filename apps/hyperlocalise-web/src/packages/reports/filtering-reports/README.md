# Filtering reports

The dates and filters above a report, and how they are kept in the page's address.

- `reports-filter-bar.tsx`: `ReportsFilterBar`, the filters the open report can use. `use-reports-filters.tsx` says which those are
- `reports-date-range.tsx`: `ReportsDateRange`, set periods or days the person picks
- `task-picker.tsx` and `tasks-picker.tsx`: `TaskPicker` finds one task, `TasksPicker` several
- `reports-url-state.ts`: `ReportsUrlState`, everything chosen on the page, read from and written to the address
- `report-dates.ts`: the days a choice covers
- `report-settings.ts`: what the workspace lets this person see and choose

```tsx
<ReportsFilterBar
  tab={tab}
  state={state}
  settings={settings}
  taskSearch={taskSearch}
  chosenTask={chosenTask}
  people={people}
  tasksPicker={<TasksPicker {...picker} />}
  onChange={update}
  onOpenRates={openRates}
/>
```

The app keeps the state, finds tasks and people, and opens the rates.
