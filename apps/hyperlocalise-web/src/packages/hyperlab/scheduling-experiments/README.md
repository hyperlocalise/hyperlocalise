# Scheduling experiments

When an experiment starts and ends, in the timezone people choose.

- `schedule-fields.tsx`: `HyperlabScheduleFields`, the dates, times and timezone. It asks which one is
  meant when clocks go back over a time
- `experiment-schedule.ts`: turns a date and time in a timezone into an instant and back
