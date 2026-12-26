# Creating experiments

- `create-experiment-page.tsx`: `HyperlabCreateExperimentPage`, the three steps of a new experiment
- `create-experiment-store.ts`: `CreateExperimentStore` (MobX), the draft of a new experiment: its
  steps, the problems beside each field and what is sent to the server

Inside, one folder for each step: `choosing-content`, `choosing-traffic` and `reviewing-drafts`.
