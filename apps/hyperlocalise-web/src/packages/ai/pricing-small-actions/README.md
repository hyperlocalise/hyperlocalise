# Pricing small actions

What a small AI action costs, for buttons deep in a screen, such as one suggestion in a row of the editor.

- `small-ai-costs.ts`: `SmallAiCostsContext`, which the app fills in once per screen, and `useSmallAiCost`

```tsx
const cost = useSmallAiCost("suggestion");

<Tooltip>
  <TooltipTrigger render={<Button disabled={isOutOfCredit(cost)} />}>Suggest</TooltipTrigger>
  <TooltipContent>
    {aiCostHint(cost)}
  </TooltipContent>
</Tooltip>
<NoAiCredit cost={cost} />
```

The package doesn't load the costs. `SmallAiCostsProvider` in the app does.
