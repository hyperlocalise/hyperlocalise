# Editing images

Translates a picture: finds its text, generates the translated picture and edits it with AI.

- `image-workspace.tsx`: `ContentEditorImageWorkspace`, the whole screen for one picture
- `image-canvas.tsx`: the picture and the comparison slider
- `text-frames.tsx`: the frame around each text, which videos use too
- `text-number.tsx`: the number of a text, the same in the list, on its frame and on the time of a
  video. Amber is a text that may not fit
- `image-text-list.tsx`: every text with its translation, beside the picture. The numbers are those
  of the frames
- `may-not-fit.tsx`: `MayNotFit`, which videos use too, for a translation that needs more room
- `image-text-state.ts`: where each wording stands against the localised image. "Matches" and
  "Doesn't match" need the image to be read again after it is made, which the app does not do yet
- `use-hold-to-compare.ts`: the original in place of the localised image while S is held
- `image-edit-actions.tsx`, `image-edit-overlay.tsx`, `image-edit-store.ts`: markup, comments and
  erasing, also used in the gallery of all languages
- `image-text-requests.ts`: what the app has to provide to read and save the text

```tsx
<ContentEditorImageWorkspace
  {...picture}
  textRequestsFor={textRequestsFor}
  describeRefusal={describeRefusal}
/>
```

`textRequestsFor` must stay the same function between renders, because a new one loads the text again.
Without it the text can't be read. The app's version is `content-editor-workspace-image.tsx`.
