# Portable HTML preview bundles

**Status:** Accepted

How an HTML capture is packaged, checked and stored (HL-1364), for the rendered translation preview pilot (HL-1236). Builds on [versioned visual context assets](2026-12-18-visual-context-assets-design.md), which records HTML revisions but never serves them.

## Context

A reviewer's browser renders a saved page so they can see whether a draft fits. The page comes from a customer's Storybook in CI, from a manual upload and later from Figma or a browser extension. All of it is untrusted: an archive can try to escape its folder, expand to gigabytes, run scripts, or load from other hosts. Storybook is the first producer, but the format must not depend on it. CI captures every story on every run, so unchanged captures must not be uploaded again.

## Decision

**One format, `.hlpreview.zip` version 1, and one validator in `internal/previewbundle`, shared by go-svc and the CLI. A bundle is one screen at one viewport and locale. Only a validated, sanitized copy is ever published.**

### Format

- The archive root holds `manifest.json` and `index.html`, plus CSS, PNG, JPEG, GIF, WebP and AVIF images, and WOFF, WOFF2, TrueType and OpenType fonts in any folders. Nothing else is accepted: no second page, no scripts, no SVG files, since an SVG can carry scripts.
- `manifest.json` has `format: "hlpreview"`, `version: 1`, `source` (`type` is `storybook`, `html`, `figma` or `extension`; a stable `screenId`, which is the story ID for Storybook; display `title`; `variant`, default `default`), `locale`, `direction` (`ltr` or `rtl`), `viewport` (`width`, `height`), an optional `screenshot` path, `nodes`, an optional `capturedAt` and an optional `digest`. Unknown fields are refused, so a typo is reported.
- Each node is `{id, key, sourcePath?}`. The element that shows it carries `data-hl-node="<id>"`. Every node must be on exactly one element, and several nodes can show the same key.

### Validation

- Archive limits: 25 MB compressed, 50 MB expanded, 20 MB per entry, 2,000 entries, and at most 100× expansion for entries over 1 MB. Sizes are counted while reading, not taken from the headers.
- Entry paths are relative, use forward slashes, have no `.` or `..` segments and no `:`, `?`, `#`, `%` or control characters, and differ by more than letter case. Symbolic links, encrypted entries and other compression methods are refused. macOS `__MACOSX/` and `.DS_Store` entries are dropped with a warning.
- Each file's bytes must match its extension (image and font signatures; UTF-8 for text).
- HTML: scripts, frames, objects, `<base>`, `http-equiv` meta, SVG animation, comments, event handlers and attributes that send requests (`srcdoc`, `formaction`, `ping` and similar) are removed. `src`, `srcset`, `poster`, SVG image `href` and `<link rel="stylesheet">` must name a file in the archive. Links to other pages are dropped; in-page `#` links stay. A Content-Security-Policy meta is added. The result is parsed and sanitized a second time and must not change, which refuses markup that relies on a parser quirk (mutation XSS).
- CSS is tokenized as a browser does. `url()` in both forms, `@import` and strings in `image-set()` and `src()` must name a file in the archive. Identifiers are compared after their escapes are decoded. `expression()`, `behavior` and `-moz-binding` are neutralized.
- A URL with a scheme or host (`https:`, `data:`, `javascript:`, `//`) is removed with a warning, so a capture that links a web font still works. A relative URL to a missing file, one that leaves the bundle, or one that names the wrong kind of file is an error. Every problem is listed with a stable `code`, the entry `path` and a message.

### Digest

The digest is `sha256:` over a canonical JSON of the manifest without `capturedAt` and `digest`, the nodes in ID order and the SHA-256 of every other file as packaged, in path order. Timestamps, entry order and compression do not change it, so a client computes it before uploading. A manifest that states a digest must match.

### Storage and access

- Finalize (`POST …/captures/revisions/{revisionId}/finalize`) checks the registered size and SHA-256, then validates. It also checks that the manifest's screen ID, variant, locale and viewport match the capture, and that every occurrence the revision registered names a mapped node with the same key. Any failure answers `422 visual_context_bundle_invalid` with `details.problems`, deletes the upload and leaves the revision pending. The capture keeps its previous ready revision.
- A valid bundle is written again as a deterministic, sanitized zip (`preview.zip` beside the upload). The revision stores `content_digest`, `preview_object_key` and `preview_manifest` and becomes ready. The response lists `warnings` for what was removed.
- `GET …/captures/revisions/{revisionId}/preview` returns the manifest, digest and a signed URL to the sanitized zip, to anyone who can read the project. It is scoped to the organization and project in the path. Pending and refused revisions are not found.
- `POST …/captures/digest-check?branch=` takes up to 500 capture identities with digests and answers `unchanged`, `changed` or `new` for each, against the latest ready revision on that branch. It needs edit access, like registering.
- Deleting a capture or a branch deletes the sanitized copies with the uploads.

## Not in this change

- The editor renderer loads the sanitized bundle in a sandboxed frame since HL-1368. See [rendered HTML previews in the Content Editor](2026-12-20-content-editor-html-preview-design.md). The policy meta in the page is a second line of defense, not the only one.
- The CLI capture (`hyperlocalise previews storybook`, HL-1365) builds bundles with this package. It uploads through `POST /v1/projects/{projectId}/previews` in the public API, which stores a bundle in one request with the same code as finalize (`internal/visualcapture`). The page copier is `internal/previewcapture/page-capture.mjs`, shared with the browser extension. It reads the DOM and the style rules that the browser holds, so styles made at runtime are kept.
- Fonts are checked by signature only. The browser's font sanitizer parses them.
