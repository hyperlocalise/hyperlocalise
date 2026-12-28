# Arranging pictures

The screen for one picture, the same for images and videos: the picture in the middle on a neutral
stage, its tools and its time below it, and its words with the next step beside it.

- `picture-studio.tsx`:
  - `PictureStudio`: the places of the screen. Without room beside the picture, the words are below it
  - `StageFit`: gives a picture as much room as there is, in its own shape. Zoomed in, it scrolls
  - `StageZoom`: the zoom buttons
  - `NextStep`: the end of the words, with what went wrong and the one button for the next step

- `picture-languages.tsx`: every language with a small picture and where it stands, for `languages` of
  `PictureStudio`. The app loads each one: `content-editor-picture-languages.tsx`
- `use-studio-keys.ts`: the three views (`StudioView`) and their keys, F and H. The app keeps the view
  and makes room around the studio: `use-picture-view.ts`

```tsx
<PictureStudio
  bar={title}
  stage={<StageFit ratio={16 / 9}>{picture}</StageFit>}
  tools={<StageZoom zoom={zoom} onZoomChange={setZoom} />}
  panelLabel="Text layers"
  panel={
    <>
      {words}
      <NextStep hint="Saved, but not in the image yet.">{button}</NextStep>
    </>
  }
/>
```

It fills a parent that is a column with a height. `editing-images` and `editing-videos` use it.
