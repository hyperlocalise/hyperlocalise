# Showing the connection

What the app says when it can't reach our servers, and what happens to the person's edits meanwhile.

- `connection-store.ts`: `ConnectionStore`, what is known and which sign that makes
- `connection-controller.ts`: `ConnectionController`, finds out what is wrong and keeps trying
- `connection-sign.tsx`: `ConnectionSign`, the sign in the header with its card
- `explaining/connection-card.tsx`: `ConnectionCard`, what is safe, what still works and what waits
- `connection-page.tsx`: `ConnectionPage`, in place of a page that can't open

| State   | When                                                                    |
| ------- | ----------------------------------------------------------------------- |
| offline | Neither our servers nor our status page answer                          |
| outage  | Our servers don't answer and our status page does                       |
| paused  | Our servers answer, but the connection for live updates is down         |
| slow    | An edit has been on its way for four seconds                            |
| back    | The connection is back. Leaves four seconds after the last edit is sent |

Say that an edit is safe only when it is stored in the browser (`kept`). An edit that exists only in the open tab (`inTab`) turns the sign red. A setting that the app saves by itself is not an edit: give its mutation `meta: { isPersonsWork: false }`.

The app does the asking and counting: see `components/app-shell/connection`.
