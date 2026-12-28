# Rewriting with AI

Select text in an editor and ask AI to rewrite, shorten or fix it, then use the result or not.

- `rewrite-popover.tsx`: `RewritePopover`, the button and the popover for a TipTap editor
- `rewriting-with-ai.types.ts`: what the app must provide

```tsx
<RewritePopover
  editor={editor}
  config={{ sourceLocale, targetLocale, request, getErrorMessage }}
  open={open}
  onOpenChange={setOpen}
/>
```

The app sends the request. `getErrorMessage` returns text for a failure that trying again can't fix,
such as running out of credits, or null for the usual message and a "Try again" button.
