# Describing keys

What a translator needs to know about a string's key, in the Key details panel.

- `details-sections.tsx`: the titled cards of the Details tab, which can be collapsed. The state is in
  `details-sections-store.ts`. The app gives the boundary that catches and reports errors.
- `key-details.tsx`: the design link, the tags and where the string is used. Set
  `ContentEditorKeyDetailsEditingContext` where people may change them.
- `key-context-editor.tsx`: the note that came with the string's file
- `row-context-note.tsx`: the same note under the source text of a row, cut to a line or two
- `find-context-button.tsx`, `agent-context.tsx`: the search for how the string is used in code, and
  what it found. `split-agent-context.ts` reads the parts of the answer.
- `string-questions.tsx`: what a person asked the team about the string, and asking
