# Versioned visual context assets and string occurrences

**Status:** Accepted

How visual context other than a single screenshot is stored and bound to strings (HL-1362), as the base for the rendered translation preview pilot (HL-1236). Builds on the Screenshots library and branch-aware screenshots.

## Context

A screenshot is one image with at most one marker per string (`project_visual_context_bindings`). The preview pilot captures Storybook stories as portable HTML bundles, at several viewports, locales and variants, and later Figma frames and videos. A capture is repeated on every CI run, so it needs a stable identity and versions. A string can appear many times on one screen. Clients that only know screenshots, including installed copies of Iris, must keep working.

## Decision

**Three new tables sit beside screenshots. A capture is a stable screen; a revision is an immutable version of its asset; an occurrence binds a string to a place in one revision.**

- `project_visual_context_captures`: identified by project, branch (null is the default branch), source instance, screen ID, locale, viewport width and height, and variant (`default` when there is one). For Storybook the screen ID is the story ID. `title` is display metadata, so renaming a story keeps its capture. `source` records the producer: `storybook`, `upload`, `figma`, `extension` or `api`.
- `project_visual_context_asset_revisions`: `media_type` is `image`, `html` (a portable bundle zip) or `video`, with its content type, SHA-256, size and a private object storage reference. `fallback_screenshot_id` points at a library screenshot shown when the asset cannot render. Revisions are numbered per capture. The same content for the same capture is the same revision, so retries are idempotent. Registering locks the capture row, so concurrent revisions get consecutive numbers.
- `project_visual_context_occurrences`: one row per place a string appears, in order: an `image_region` (percent rectangle), an `html_node` (node ID from the bundle) or a `video_range` (start and end in ms). A string can have any number of occurrences in one revision. The occurrence kind must match the revision's media type.
- Import names strings by key, plus source file path when the key is not unique on the branch. A key in several files without a path is reported as `ambiguous` with the candidate paths. A key that does not exist is `not_found`. Unresolved occurrences are reported and skipped; the rest are stored.
- The string lookup (`POST …/cat/visual-context`) adds `assets` only when the string has one: each capture's latest ready revision and the string's occurrences in it. Screenshot-only strings get the same response as before. HTML bundles are handed out by the preview route since HL-1364 and rendered in the Content Editor since HL-1368; video playback has its own signed access since HL-1363 (see [recorded walkthroughs as visual context](2026-12-22-video-visual-context-design.md)).
- Branches work as for screenshots: a branch's captures bind to the branch's strings, a branch string also sees the default branch's captures of the same string after its own, and deleting a branch deletes its captures and their bytes.

## Routes

- `POST …/cat/visual-context/captures/revisions?branch=`: register a revision with its occurrences. Returns `capture`, `revision`, `unresolved` and, while the bytes are missing, a signed `upload`. `201` for a new revision, `200` for existing content.
- `POST …/cat/visual-context/captures/revisions/{revisionId}/finalize`: checks the uploaded size and SHA-256 and marks the revision ready. Bytes that do not match are deleted (`422 visual_context_asset_content_mismatch`).
- `DELETE …/cat/visual-context/captures/{captureId}`: removes the capture, its revisions, occurrences and bytes.

## Not in this change

- Bundle validation and sanitising run at finalize since HL-1364. See [portable HTML preview bundles](2026-12-18-portable-html-preview-bundles-design.md).
- Merging a branch leaves its captures on the merged branch. Moving them to the target, and resolving identity clashes there, is not done yet.
- The Screenshots library lists captures since HL-1366. See [captures in the Screenshots library](2026-12-19-visual-context-library-captures-design.md). Iris does not list them yet.
