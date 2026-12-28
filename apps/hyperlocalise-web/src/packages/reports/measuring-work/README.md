# Measuring work

What Reports counts in: words and characters, steps, match bands, dates and time. No components, so the server can use it too.

- `report-units.ts`: the units, steps and other choices a report can be asked for
- `match-bands.ts`: the memory match bands and the post-edit bands, and counts by band
- `report-period.ts`: `resolvePeriod`, the days a report covers and the ones it compares with
- `duration.ts`: reads and writes time such as `1h 30m`
- `ai-usage-origins.ts`: which part of the app each kind of AI use belongs to

The days are UTC days, written as `YYYY-MM-DD`.
