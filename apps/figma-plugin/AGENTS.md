# Figma Plugin Agent Instructions

## Tooling

This plugin uses [Vite+](https://vite.plus) (`vp`) for formatting (oxfmt), linting (oxlint), type checks, tests (Vitest), and production builds.

- `vp install` — install dependencies
- `vp check --fix` — format, lint, and typecheck
- `vp test` — run Vitest
- `vp run dev` — watch and rebuild `dist/ui.html` and `dist/code.js`
- `vp run build` — production Vite bundle for import or publish

Do not install Vitest, Oxlint, or Oxfmt directly. Import test utilities from `vite-plus/test`.

The plugin UI talks to `hyperlocalise-web`, and to go-svc for HTML previews only. Both URLs are embedded at build
time from the Vite mode in [`vite/app-url.ts`](./vite/app-url.ts): `vp run build`
uses `https://www.hyperlocalise.com` and `https://api.hyperlocalise.com`, and `vp run dev` and tests use
`http://localhost:3000` and `http://localhost:8080`. There is no env var.

The plugin UI uses **Preact** and [`@create-figma-plugin/ui`](https://yuanqing.github.io/create-figma-plugin/ui/) for Figma-native controls (`Button`, `Dropdown`, `Textbox`, etc.). Import `@create-figma-plugin/ui/css/base.css` from `ui.css`.

Figma bundling uses two Vite builds:

- `vite.config.ts` — Preact UI inlined into `dist/ui.html` via `vite-plugin-singlefile`
- `vite.code.config.ts` — plugin sandbox logic bundled to `dist/code.js`

## Workflow invariants

- **Upload** is collect-only (`POST /api/integrations/figma/collect`). Do not enqueue a translation job from Upload.
- **Apply** remaps to the stored source file (`pullFigmaSourcePage` + `remapExtractedSegmentsToSource`) before writing. Do not use live canvas text as `sourceByKey`.
- Stamped nodes get the requested locale or reset to stored source. They must not keep a previous target locale when the new locale has no real translation.
- **Design context** links text layers to existing project keys (`hyperlocalise:key-link:v1`), not to `figma.k.*` stamps. Match never overwrites an existing link.
- **Preview** keeps the original text in `hyperlocalise:preview-source:v1` until Restore. Upload and design scans read that text (`sourceTextOf`), never the preview. Apply clears it.
- **Sample values** (ICU placeholders and plurals) render only on page copies, pseudo pages, and plural layers (`hyperlocalise:plural:v1`). Original pages keep raw placeholders, because Upload reads their canvas text as source.
- **Upload metadata** (context, character limit, labels) never goes into the stored `figma.k.* → text` file. It rides in the stored file's `figmaKeyMetadata`, and source ingest applies it.
- **Sync to editor** sends one frame per request (PNG, or JPEG when the PNG is over ~4 MB of base64) to `POST /api/integrations/figma/visual-context`. Keep requests under Vercel's 4.5 MB body limit.

- **HTML previews** (`.hlpreview.zip`) go to go-svc (`uploadFigmaPreview`), not the web app: a bundle can pass Vercel's body limit and the plugin cannot reach object storage. They are saved to disk only when a bundle is over 25 MB or the project belongs to another TMS. Keep `capturedAt` in the manifest: it makes each export new content, so sending an earlier version of a design again makes it the current preview. A linked layer's element holds one run of text, so the editor can replace it; each linked layer is its own manifest node, even when two show the same key. When the fixture output changes on purpose, run `UPDATE_FIGMA_PREVIEW_FIXTURE=1 vp test src/frame-preview.test.ts` so go-svc's validator fixture (`internal/previewbundle/testdata/fixtures/valid/figma-product-card`) matches.

End-user steps: [Localize Figma](../../docs/platform/connections/figma.mdx). Plugin overview: [README.md](./README.md).

## Before Finalizing

Run `vp check --fix` and `vp test` in `apps/figma-plugin`.
