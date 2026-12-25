# Managing captures

HTML previews and recordings of a project's screens, listed above its screenshots.

- `captures-section.tsx`: `CapturesSection`, one card per screen. `capture-groups.ts` groups the sizes and variants of a screen
- `capture-bindings-dialog.tsx`: `CaptureBindingsDialog`, which string each part of a preview shows, and `StringSearch`, which finds a string by key or text

```tsx
<CapturesSection
  captures={captures}
  onOpenBindings={openPreview}
  onOpenVideo={openVideo}
  {...rest}
/>
```

The app loads, uploads and deletes the captures, and opens the dialogs.
