# Starting first strings

What a translator sees on their first visits to the editor: a slim bar with four real actions
instead of a tour.

- `first-strings-bar.tsx`: the bar. Each step ticks when it has happened, the next one is tinted.
- `first-strings-store.ts`: which steps are done and whether the bar is open. It keeps its marks in
  the memory it is given.

The app decides who is a translator and which steps the project has, and reports each step when a
match is used, a check is fixed, a draft is saved or a query is sent.
