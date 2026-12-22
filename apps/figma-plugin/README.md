# Hyperlocalise Figma plugin

Figma plugin that connects a Hyperlocalise workspace, collects source text from
selected pages, starts translation jobs, and applies one locale at a time back
onto stamped text nodes.

## Requirements

- Node.js `^22` or `^24`
- [Vite+](https://vite.plus) (`vp`)
- A Hyperlocalise workspace with a native project
- A Figma **connection** (Integrations), plus OAuth in production or a
  localhost **connection token**
- Token scopes `files:read`, `files:write`, `jobs:read`, and `jobs:write`

## Quick start

```bash
cd apps/figma-plugin
vp install
vp run dev   # talks to http://localhost:3000, and go-svc on http://localhost:8080
```

Vite writes `dist/ui.html` and `dist/code.js`. `vp run build` embeds
`https://www.hyperlocalise.com` and `https://api.hyperlocalise.com` instead (see `vite/app-url.ts`). Import the plugin in Figma using `manifest.json`.

1. In Figma, go to **Plugins → Development → Import plugin from manifest…**
2. Select `apps/figma-plugin/manifest.json`.
3. Run **Plugins → Development → Hyperlocalise**.
4. Connect (OAuth, or paste a localhost connection token), pick a project, then
   Upload / Apply / Translate.

Use `vp check --fix` for formatting, oxlint, and TypeScript checks. Use `vp test` for Vitest.

Production bundles:

```bash
vp run build
```

## Workflow

Two actions: **Upload** sends source text, **Apply** brings translations back.
AI translation from the plugin (`translatePages` in `src/store/translate-actions.ts`)
is hidden for now.

1. **Connect** — OAuth in production (`X-Hyperlocalise-Access-Token`). On
   `localhost`, paste a connection token from workspace Integrations.
2. **Choose a project** — source and target locales come from that native
   project. `zh-CN` is not `zh-TW`.
3. **Upload** — collects source segments as
   `figma/files/{file-name-slug}-{file-key-suffix}/{page-title-slug}-{pageId}.json`
   (one stored file per page). The preview shows pages, texts and words, the
   number of texts changed since the last upload, and warns when only the canvas
   selection will be uploaded. Canvas text is remapped to stored source by stamp
   key before collect, so a page showing a translation still uploads the source.
4. **Languages** — one row per project language for the selected pages, built
   from `GET …/figma/locales` (`src/language-status.ts`). Rows also choose what
   Apply writes.
5. **Apply** — `applyTarget` in settings picks where text goes:
   - `copies` (default): each chosen language is written to a page copy
     (`src/locale-copy.ts`, marker `hyperlocalise:locale-copy:v1`), rebuilt from
     the original on every Apply. Copies are hidden from the page list. Several
     languages can be applied in one run (`applyLocales`).
   - `originals`: one language replaces text on the original pages;
     `appliedLocaleByPage` tracks what the canvas shows.

   `sourceByKey` is the stored source file, not live canvas text. Stamped nodes
   (`figma.k.*`) get the translation or reset to stored source. Apply reports
   layers that overflow after writing (`overflowNodeIds`).

### Upload options

`uploadOptions` in settings (`src/upload-options.ts`) shape Upload. Extraction with
`uploadOptions` runs the pure pipeline in `src/upload-segments.ts`:

- skips hidden, locked, or untranslatable layers (no letters, or a layer name starting with `#`)
- re-keys a layer that carries a copied stamp with different text (Figma duplicates keep plugin data)
- names new stamps from a pattern (`src/key-naming.ts`, `figma.k.<page>.<frame>.<element>`) or a random id
- optionally merges identical texts into one segment. The other layers keep their own stamps, and Apply
  matches them by source text through `sourceByKey`.
- adds `context` ("Page › Frame › Layer") and `maxLength` (a percentage of the source length)

Collect sends `segments[].context`, `segments[].maxLength`, `tags`, and
`keepApprovedTranslations`. The stored file stays a flat `figma.k.* → text` map. The
metadata rides in the stored file's metadata (`figmaKeyMetadata`). Source ingest puts it on
the keys (`apps/hyperlocalise-web/src/lib/figma/figma-key-metadata.ts`).

### Plurals, placeholders and pseudo-localization

- Plural forms are stored on a text layer (`hyperlocalise:plural:v1`, `src/plural-forms.ts`).
  Upload, Apply and remapping read the ICU message built from them, not the canvas text.
- `src/icu-format.ts` renders ICU placeholders and plurals with `sampleValues`. Apply
  formats copies (never uploaded) and plural layers only, so original pages keep raw
  placeholders for the next upload.
- **Pseudo-localize** (`src/pseudo-localize.ts`) builds a locale copy for `qps-ploc` and
  reports overflow. It runs on the canvas only.

### Variables

The **Variables** tab (`src/variables-sandbox.ts`) sends each local collection's default mode
through collect with `pageId` = the collection id. Keys come from the collection, group and
name, stamped in variable plugin data. **Sync into modes** pulls each project locale for that
"page" and writes one mode per locale. Modes are found or created by language code. The
default mode is never written. Figma's mode limits are reported as skipped languages.

### Strings from code

For projects whose strings already exist as keys (for example repository JSON), the
**Strings from code** tab links text layers to those keys instead of uploading text:

- **Link to strings** links layers by key-shaped layer name, or by unique source-text match
  (`POST /api/integrations/figma/keys/match`). **Link the selected layer to a string…**
  searches keys (`GET …/keys/search`) for manual links.
- **Send screenshots** exports each top-level frame with linked layers and stores it as CAT
  visual context with a marker per key (`POST …/visual-context`). Re-sending a frame
  replaces its screenshot. The file link (Share → Copy link) is asked for on first send
  and saved in root plugin data because published plugins cannot read `figma.fileKey`.
- **Send HTML previews** converts each top-level frame with linked layers into a portable
  HTML preview bundle (`.hlpreview.zip`, see
  [`docs/adr/2026-12-21-figma-frame-html-previews-design.md`](../../docs/adr/2026-12-21-figma-frame-html-previews-design.md))
  and sends it to go-svc (`POST /v1/figma/projects/{projectId}/visual-context/previews`), one
  frame at a time. The panel lists each frame's fidelity, the strings go-svc could not connect,
  its warnings, and the problems of a refused bundle. A bundle over 25 MB, or for a project of
  another TMS, is saved to disk instead. `src/frame-preview-sandbox.ts` reads the frame;
  `src/frame-preview.ts` writes the HTML and labels its fidelity.
- **Preview** writes one locale's current translations onto linked layers
  (`POST …/keys/translations`) and flags overflow and character-limit breaks. **Restore
  source** puts the original text back.

Each page stores `{ projectId, jobId, sourcePath }` in page plugin data
(`hyperlocalise:binding:v1`). On boot and page change, the plugin asks
Hyperlocalise for the latest job for that Figma file and page. The server is
the source of truth. `lastJobId` in client storage is only a local pointer.

**Review translations in Hyperlocalise** opens `/org/{slug}/projects/{projectId}`.

## Code layout

- `src/store/plugin-store.ts` — all UI state as `@preact/signals`, derived values, shared helpers.
- `src/store/*-actions.ts` — connect and upload/apply actions.
- `src/store/use-plugin-effects.ts` — keeps the store in sync with the sandbox and server.
- `src/screens/` — one component per screen or section.
- `src/design-panel/` — Strings from code: controller, panel, key linker.

## Publishing to Figma Community

1. Replace the placeholder `id` in `manifest.json` with the numeric plugin ID
   Figma assigns (Plugins → Development → New plugin, or on first publish).
2. Build with `vp run build`. It embeds `https://www.hyperlocalise.com`; the
   apex domain redirects, and CORS preflight requests do not follow redirects.
3. Re-import `manifest.json` and test Connect, Upload, and Apply on
   several pages against production.
4. In Figma desktop, open Plugins → Development → Manage plugins in
   development → Publish. Provide the icon, cover image, description, category,
   support contact, and the network access and data security answers. The
   publishing account needs two-factor authentication.
5. Wait for Figma review. Ship updates by publishing again with release notes.

The plugin icon is set in Figma’s plugin listing, not in Hyperlocalise
Integrations.

## License

Licensed under the Business Source License 1.1. See [LICENSE](./LICENSE).
