# Previewing strings

Where a string appears: in a page, a video, an animation or a screenshot, with your translation in it.

- `html-preview.tsx`: a captured page, with the texts replaced as you type
- `video-preview.tsx`: a recording with its captions
- `lottie-preview.tsx`, `lottie-player.tsx`: an animation with the source texts and the translations
- `visual-context-panel.tsx`: screenshots, and adding one
- `string-screenshot-thumbnail.tsx`, `close-up.ts`: a row's small screenshot, moved in on the string
- `preview-loaders.ts`: how the app loads a page or a video for the previews

The app loads the captures and signs their links. Links to other pages, such as the one to a
screenshot's tags, come in as a function that renders them.
