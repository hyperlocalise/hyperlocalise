# Reviewing proposals

Terms that people suggest for a glossary, and what a glossary manager decides about them.

- `glossary-proposals-table.tsx`: `GlossaryProposalsTable`, the terms that wait, to approve or reject one at a time or
  many at once
- `propose-term-popover.tsx`: `ProposeTermPopover`, a button with a small form to suggest a term
- `glossary-proposal.ts`: `GlossaryProposal`, `GlossaryProposalReview`, `GlossaryTermSuggestion`

```tsx
<GlossaryProposalsTable
  proposals={proposals}
  status="ready"
  canReview
  onReview={review}
  {...rest}
/>
```

`onReview` and `onPropose` reject with an error whose message says why, and the package shows it where people acted.
`WorkspaceGlossaryProposals` and `WorkspaceProposeTermPopover` in the app load and save.
