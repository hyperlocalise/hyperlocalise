# Using glossaries

The glossary while you translate a string: the concepts that match it, and adding a new one.

- `glossary-guidance.tsx`: the panel with the matching concepts.
- `glossary-concept-card.tsx`: one concept with its terms. `glossary-term-status.ts` and
  `glossary-concepts.ts` have the rules for which terms show and how.
- `add-to-glossary.tsx`: the form that adds a concept to a team's glossary, with its state in
  `add-to-glossary-store.ts`. The app gives the requests as `ContentEditorAddToGlossaryRequests`.
- `edit-glossary-term.tsx`: the dialog that changes or deletes one term. `glossary-term-changes.ts` has
  what it saves. The app gives the requests as `ContentEditorGlossaryTermRequests`, and the server says
  with `canEdit` who gets the pencil.
- `team-glossary.ts`: which glossary belongs to which team.
- `glossary-checks.ts`: the checks that a translation uses the glossary's terms.

The panel gets the form as `renderAddToGlossary`, so the app's requests are only set up when somebody
adds a concept, the dialog for one term as `renderEditGlossaryTerm`, and links to glossaries as `renderGlossaryLink`.
