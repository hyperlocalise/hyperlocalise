# Suggesting translations

A translation to start from.

- `ai-recommendation.tsx`: the AI suggestion in a panel, with its reason.
- `row-ai-suggestion.tsx`: the same under a row, opened with a button.
- `row-memory-suggestion.tsx`: the best translation memory match, under a row.

The app asks for the suggestion. Where the plan has no AI, it passes `upgradeButton`, which takes the
place of asking.
