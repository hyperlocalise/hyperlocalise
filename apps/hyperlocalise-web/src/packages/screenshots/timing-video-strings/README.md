# Timing video strings

When each string is on screen in a recording.

- `capture-video-dialog.tsx`: `CaptureVideoDialog`, the player with its strings, captions and suggestions
- `capture-video-suggestions.tsx`: `CaptureVideoSuggestions`, strings found on screen, to accept, correct or dismiss
- `video-time-range.tsx`: `VideoTimeRangeFields`, a start and an end, and `parseVideoTimeRange`

```tsx
<CaptureVideoDialog
  open
  onOpenChange={setOpen}
  name="Product tour"
  video={video}
  onAddRange={addString}
  onRemoveRange={removeString}
  {...rest}
/>
```

The app loads the recording, reads its pictures to find strings and saves each change.
