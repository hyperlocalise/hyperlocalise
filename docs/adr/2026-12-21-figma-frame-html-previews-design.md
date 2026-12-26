# HTML previews from Figma frames

**Status:** Accepted

How the Figma plugin exports frames as portable translation previews (HL-1370), a follow-up to the rendered translation preview pilot (HL-1236). Builds on [portable HTML preview bundles](2026-12-18-portable-html-preview-bundles-design.md) and [rendered HTML previews in the Content Editor](2026-12-20-content-editor-html-preview-design.md).

## Context

**Send screenshots** stores each frame as a picture with a marker per linked key. A picture shows where a string sits, but a reviewer cannot see their draft in it. Storybook captures already give reviewers a page that reflows as they type. Designs often exist before the code, so a frame should produce the same kind of page. Figma's node tree is not HTML: some of it maps cleanly to CSS, some of it does not, and fonts cannot be read from the plugin.

## Decision

**The plugin converts each top-level frame with linked layers into one `.hlpreview.zip` (version 1, `source.type` `figma`) in the project's source language and sends it to go-svc. The bundle says how closely it follows the design.**

### Conversion

- The sandbox reads the frame into a snapshot (`frame-preview-sandbox.ts`); pure code in the plugin window writes the page (`frame-preview.ts`). Positions come from each layer's bounding box relative to the frame. The frame is the page and its size is the viewport.
- Auto layout becomes flexbox: direction, wrap, padding, gap, alignment, and fixed, hug and fill sizing, with minimum and maximum width and height, so text wraps at the design's limit. The frame always lays out left to right, as Figma keeps layer order in any language; the page's `dir` follows the locale and each text element takes its own direction (`unicode-bidi: plaintext`). Absolute children and layers outside auto layout keep their offset from their parent. Grid layout keeps positions and is reported.
- Text keeps its font family, weight, style, size, line height, letter spacing, color, decoration, case, alignment and resize mode, so a longer translation grows or wraps as it would in Figma. Fixed and truncated boxes keep their size.
- Solid fills, strokes, corner radius, shadows, layer and background blurs, opacity and CSS blend modes are converted. A layer CSS cannot draw (vectors, boolean shapes, images, gradients, masks, rotated or flipped shapes, other effects) is exported as a picture when it holds no linked text. When it holds linked text it stays live and the problem is reported.
- Each linked layer is its own node with `data-hl-node`, even when two layers show the same key, and its element holds one run of text so the editor can replace it. Linked text with several styles uses the style most of it has. Unlinked text keeps its styled runs.
- The frame's image is always in the bundle as `screenshot`. A picture carries the layer's opacity, so the page does not apply it again.
- The plugin refuses a bundle go-svc would refuse for having over 2,000 files or 5,000 nodes. It saves one over 25 MB to disk instead of sending it. The title is cut to 512 UTF-8 bytes.

### Fidelity

- **High**: nothing was reported.
- **Approximate**: something looks different, but linked text is where the design has it: a font Figma or this machine does not have, mixed styles on linked text, or a fill, effect, blend mode, mask or grid behind linked text.
- **Reference**: linked text is rotated or flipped, so boxes would not match. The page shows the frame's image with each linked layer drawn over it at its box, on the nearest opaque fill.

The plugin lists each frame's fidelity and what it could not convert. The page also carries it in `<meta name="hyperlocalise:design-fidelity">`; the manifest refuses unknown fields, so it is not there.

### Delivery

The plugin sends each bundle to go-svc in one request (HL-1496), `POST /v1/figma/projects/{projectId}/visual-context/previews`. A bundle with its images can pass Vercel's 4.5 MB body limit, and the plugin may only reach Hyperlocalise's own domains, not object storage, so go-svc writes the bytes and then runs the same register and finalize steps as every other capture. The first version saved the files for a manual upload.

- **Credentials.** The route takes the plugin's own headers. go-svc looks up a connection token itself. It asks the web app about an OAuth access token, because the stored digests are keyed by `PROVIDER_CREDENTIALS_MASTER_KEY`, which stays out of go-svc.
- **Who it acts for.** An access token acts for the person who signed in, so their edit access counts and the capture carries their name. A workspace shares one connection, whose API key can belong to someone else. A connection token names no person, so it acts for the key's creator.
- **Which capture.** The frame is matched by screen (`figma:<file key>:<node id>`), locale, viewport and variant. When one capture on the branch matches, it is updated, also when it was uploaded by hand. Otherwise the source instance is `figma`.
- **Same content.** The same bytes return the existing revision. The plugin puts the time in the manifest, so each export is a new revision, and going back to an earlier design makes that design the current preview.
- **Fallback.** A bundle over 25 MB, or for a project of another TMS, is saved to disk.

### Checks

`frame-preview.test.ts` converts a product card fixture and walks the page against the frame: absolute offsets, fixed sizes, auto-layout direction, mapped nodes and repeated keys. The same test writes the bundle go-svc's validator checks (`internal/previewbundle/testdata/fixtures/valid/figma-product-card`), so the two cannot drift.

## Not in this change

- Choosing a version branch in the plugin. The route takes `?branch=`; the plugin has no branch picker yet, so it sends to the default branch.
- Fonts in the bundle. Reviewers see the design's fonts only when they have them installed.
- Measured comparison of the rendered page against the reference image in a browser. Clipping checks in the editor (HL-1371) apply to these pages as to any capture.
