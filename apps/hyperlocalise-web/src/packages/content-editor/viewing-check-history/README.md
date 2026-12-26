# Viewing check history

What the QA checks found in one string over time, grouped by version of its translation.

- `check-history-list.tsx`: the history, with a filter for issues and reviews.
- `check-history.ts`: turns the loaded pages into versions, and folds scans that found the same.
- `check-history-page.ts`: a page of history, as go-svc sends it.

The app loads the pages and names the checks.
