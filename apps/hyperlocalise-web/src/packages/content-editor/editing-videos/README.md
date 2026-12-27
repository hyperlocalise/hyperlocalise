# Editing videos

Translates a video: finds its text on screen, takes the wishes for that text and for the sound, and
generates the translated video. It is for finished files. The time of a text is the moment it was
found, not how long it is on screen.

- `video-workspace.tsx`: `ContentEditorVideoWorkspace`, the whole screen for one video
- `video-stage.tsx`: one video in its own proportions, with what is drawn over it
- `video-timeline.tsx`: the buttons of the player, the sound of both languages, and a mark for each
  moment with text
- `use-sound-peaks.ts`: reads the sound of a video in the browser, which downloads the whole file.
  Files over 100 MB have no wave
- `video-inspector.tsx`: the panel beside the video, with the text and the sound
- `video-text-list.tsx`: every text with its translation. The numbers are those of the frames and
  the marks
- `video-text-state.ts`: where each wording stands against the translated video, and the moments
- `use-video-refinements.ts`: loads and saves the wishes, and knows what the video was made with
- `video-refinement-requests.ts`: what the app has to provide to load and save

The frames, their colors, the statuses and the S key come from `editing-images`.

```tsx
<ContentEditorVideoWorkspace
  key={`${src}:${locale}`}
  {...video}
  findFrameTextFor={findFrameTextFor}
  refinementRequestsFor={refinementRequestsFor}
  describeRefusal={describeRefusal}
/>
```

`findFrameTextFor` finds the text in one frame, and must stay the same function between renders.
Without `refinementRequestsFor` the wishes are gone when people leave. The app's version is
`content-editor-workspace-video.tsx`.

Videos have to come from a server that answers `Range` requests. Chrome can't jump to a moment
otherwise.
