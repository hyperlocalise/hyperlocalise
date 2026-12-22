# Rendered HTML previews in the Content Editor

**Status:** Accepted

How the Content Editor shows a string in its captured HTML pages and applies the unsaved draft (HL-1368), for the rendered translation preview pilot (HL-1236). Builds on [portable HTML preview bundles](2026-12-18-portable-html-preview-bundles-design.md) and [captures in the Screenshots library](2026-12-19-visual-context-library-captures-design.md).

## Context

The string lookup already lists the string's captures with their latest ready revision and the bundle nodes that show the string. go-svc serves a ready HTML revision's sanitized bundle through a short-lived signed link. A reviewer needs to see the draft in that layout as they type, switch between the stories and viewports that show the string, and keep editing and approving when a page cannot be shown. The bundle is customer content: it must not run code, read the editor, or send the draft anywhere.

## Decision

**The browser downloads the sanitized bundle, rebuilds the page with object URLs, and shows it in an `<iframe srcdoc>` sandboxed without scripts. The editor writes draft text into the page's mapped nodes directly. Nothing is rendered on a server and no request is made per keystroke.**

### Loading

- The visual context lookup stays as it is; the intelligence controller loads it when the Visual view is visible. The controller also loads bundles (`loadVisualContextPreview`): one download per revision, shared by concurrent callers, the six most recently used kept in memory. A failed load is forgotten, so **Try again** downloads again. Revisions are immutable, so the cache needs no invalidation beyond a change of service.
- The host service calls `GET …/captures/revisions/{id}/preview` and downloads `bundleUrl` without credentials or referrer. It is offered on native projects to people who can read the project; task-scoped (vendor) sessions see screenshots only, since the preview route is not a task route. Object storage must allow `GET` from the app's origin, as it already allows the browser's signed `PUT`.
- The bundle is unpacked with the same limits go-svc enforces, counted while reading. Unsupported entries are skipped.

### Isolation

- The frame's `sandbox` is `allow-same-origin` only. Without `allow-scripts` nothing in the page runs, and without `allow-forms`, `allow-popups` or `allow-top-navigation` it cannot submit, open or navigate anything. Same origin lets the editor (and the clipping checks of HL-1371) write and measure the page; the page cannot use it without scripts.
- The page is sanitized again in the browser, with an inert `DOMParser` document: scripts, frames, objects, `<base>`, `http-equiv` metas, SVG animation, comments, event handlers and request attributes are removed; links to other pages lose their `href`. The bundle's policy meta is replaced with a stricter one placed first in `<head>`: `default-src 'none'`, `connect-src 'none'`, `form-action 'none'`, and images, fonts and stylesheets from `blob:` only. A referrer meta sets `no-referrer`.
- A srcdoc page has no base URL, so every reference to a bundle file (`src`, `srcset`, `poster`, SVG image `href`, stylesheet links, and `url()`, `@import`, `image-set()` and `src()` strings in CSS, escaped identifiers included) becomes an object URL of that file. A stylesheet's references resolve against its own folder. Anything else becomes `url("")` or is removed. Object URLs are revoked when the frame unmounts.
- The frame takes no focus (`tabindex="-1"`) and no pointer events, so typing in the editor is never interrupted and nothing in the page can be clicked.

### Text

- Each mapped node shows: for the string being edited, the editor's text (the unsaved draft), or its source when the draft is empty; for another mapped string the editor has loaded (matched by key, and by file when the node names one, only when exactly one string matches), its current translation or source; otherwise the captured text. **Source** shows source text everywhere it is known.
- Text is written with `textContent` or a text node's `data`, never as markup. A node whose element holds only text is replaced whole; one that holds icons or wrappers and a single run of text has that run replaced; one with several runs is rich text and is left as captured.
- The page's `lang` and `dir` follow the locale shown. The string's nodes get an outline (no fill, so layout and colours are unchanged) and the first one is scrolled into view inside the frame only.
- When any of the string's nodes is rich text, or the page has none of them, the live page is hidden and the fallback screenshot is shown with the reason: the revision's fallback screenshot, else the bundle's `screenshot`. A failed download shows the revision's fallback screenshot when there is one, and **Try again**.

### Screens and viewports

- The string's HTML captures are grouped by source and screen ID (a Storybook story or a page uploaded by hand), narrowest viewport first. A default-branch capture with the same identity as a branch capture is dropped. The section shows a **Screen** picker when there are several and a **Viewport** toggle when the screen has several captures; variant and locale are added to a viewport's label only when they differ. Switching screens keeps the viewport when the new screen has it.
- One frame is mounted at a time, keyed by revision and viewport, so switching starts from a fresh frame with no measurements from the previous one. A reply for a revision the frame no longer shows is dropped. The draft lives in the editor, so switching never touches it.
- The page keeps its captured size and is scaled with a transform to the panel's width (never enlarged), so it lays out as it was captured.

### Layout checks (HL-1371)

- After a pause in typing, or when the frame's own size changes, the page is laid out with the source text and then with the draft, in the same frame and without yielding, so the source never shows. A result counts only when no font was loading around it.
- The text's line boxes, not the mapped element's box, are followed up through every ancestor that contains them: a hidden overflow cuts, a scrollable one absorbs, a visible one spills. This finds a label cut by a card two levels up, which the localisation audit's element checks cannot. Text gets 1px of tolerance for rounding, and 15% of a line vertically, because a line box is taller than its glyphs.
- A problem the source has too is reported as existing, not as a warning. Hidden, rotated or shape-clipped text, a frame that is not at its captured width, and a missing font give "can't tell", never a pass. A font is missing when its `@font-face` failed, or when the page names one that is neither declared nor installed and is not part of a system font stack.
- The renderer hides the page's scrollbar, which would narrow the page below its captured width, and turns transitions off, which would have checks measure where an element starts.
- Results live in the frame component, which is keyed by revision and viewport, so one capture's result is never shown for another. They are advisory and stay in the browser.

## Not in this change

- Image captures are not shown in the editor yet. Videos are since HL-1363. See [recorded walkthroughs as visual context](2026-12-22-video-visual-context-design.md).
- Iris does not show HTML previews.
