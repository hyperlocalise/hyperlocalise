# Marking screenshots

One screenshot full screen, to say where each string is on it.

- `screenshot-editor.tsx`: `ScreenshotEditor`, draw a box or drag a string onto the image, move boxes, and accept or reject the ones matching found

```tsx
<ScreenshotEditor
  open
  onOpenChange={setOpen}
  detail={detail}
  onSearchKeys={searchStrings}
  onCreateBinding={addString}
  onUpdateMarker={moveString}
  {...rest}
/>
```

The app loads the screenshot and saves each change.
