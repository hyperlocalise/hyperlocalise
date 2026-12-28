# Following search

How people find a domain on Google, from Search Console.

- `search-console.tsx`: `SearchConsole`, the figures, queries and pages, or what to do when Google isn't connected
- `search-performance.ts`: `SearchPerformance`, `PageInspection` and the date ranges

The app loads the figures of each date range, and passes its own way to connect Google as
`connectAction`.
