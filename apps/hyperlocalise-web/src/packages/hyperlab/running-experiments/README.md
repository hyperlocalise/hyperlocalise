# Running experiments

What an experiment is, what state it is in, and what stops it from running.

- `experiment.ts`: `HyperlabExperiment`, its variants and its problems
- `experiment-state.ts`: what visitors get now, what can be done next, and the server's readiness rules
  for an experiment that isn't saved yet
- `status-badge.tsx`: `HyperlabStatusBadge`
- `experiment-issues.tsx`: `ExperimentIssues`, the problems as a list, and `issueText`, one as a sentence
- `pack-select.tsx`: `HyperlabPackSelect`, which strings a version delivers
- `control-mark.tsx`: `ControlMark`, beside the name of the control
- `flag-line.tsx`: `FlagLine`, one flag of a version with its value, on one line
- `experiment-words.messages.ts`: words that several Hyperlab packages use
- `experiment-store.ts`: `HyperlabExperimentStore` (MobX), the unsaved changes on the experiment page

The app loads and saves experiments and gives the links.
