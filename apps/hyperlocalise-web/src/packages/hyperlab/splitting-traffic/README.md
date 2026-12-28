# Splitting traffic

How many visitors take part in an experiment, and which version each part gets.

- `rollout-control.tsx`: `HyperlabRolloutControl`, a slider and a number for one share
- `allocation-bar.tsx`: `HyperlabAllocationBar`, everyone's share in one bar
- `rollout.ts`: shares are saved in hundredths of a percent, and these turn them into percents and back
