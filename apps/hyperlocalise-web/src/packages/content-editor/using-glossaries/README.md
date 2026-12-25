# Using glossaries

The glossary while you translate a string: the concepts that match it, and adding a new one.

- `glossary-guidance.tsx`: the panel with the matching concepts, floating or docked in a tab.
- `glossary-guidance-event.ts`: opens the floating panel, and says how many concepts match.
- `glossary-concept-card.tsx`: one concept with its terms. `glossary-term-status.ts` and
  `glossary-concepts.ts` have the rules for which terms show and how.
- `add-to-glossary.tsx`: the form that adds a concept to a team's glossary, with its state in
  `add-to-glossary-store.ts`. The app gives the requests as `ContentEditorAddToGlossaryRequests`.
- `team-glossary.ts`: which glossary belongs to which team.
- `glossary-checks.ts`: the checks that a translation uses the glossary's terms.

The panel gets the form as `renderAddToGlossary`, so the app's requests are only set up when somebody
adds a concept, and links to glossaries as `renderGlossaryLink`.
