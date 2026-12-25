# Describing screenshots

What a screenshot, an HTML preview and a recording are, for the packages that show them. No components.

- `screenshot.ts`: `ProjectScreenshot`, the strings on it, its matching and its upload
- `capture.ts`: `ProjectCapture`, a screen in one size and language, with the strings on it, and `ProjectCaptureVideo`, a recording with the times its strings are on screen
- `video-time.ts`: reads and writes times such as `1:02.5`

What the server answers with is built from these types in `src/lib/visual-context`.
