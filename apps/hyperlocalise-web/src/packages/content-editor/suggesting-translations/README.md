# Suggesting translations

A translation to start from.

- `ai-recommendation.tsx`: the AI suggestion in a panel, with its reason.
- `string-suggestion.tsx`: the button beside Approve and the card under the open string: how far AI
  is, the text with what changes, and Use. It floats in a Compact row, so no row grows.
- `use-string-suggestion.ts`: what the button, the card and Alt+0 do.
- `suggestion-store.ts`: which strings wait, failed or show their card. Each string has its own, so
  people can type or open another string meanwhile.
- `row-ai-suggestion.tsx`: the button for identical strings with different translations.
- `row-memory-suggestion.tsx`: the best translation memory match, under a row.

The app asks for the suggestion. Where the plan has no AI, it passes `upgradeButton`, which takes the
place of asking.
