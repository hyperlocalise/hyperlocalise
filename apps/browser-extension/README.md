# Hyperlocalise browser extension

Chrome extension that captures the page in front of you, signed in or not, as context for
translators. A capture is an HTML preview bundle (`.hlpreview.zip`, the same format as CI) or a
screenshot with its strings marked. People review it and hide private details before it is sent.
It also shows translations in place on the live page, and saves the ones people change there.

How people use it: [Capture private pages](../../docs/platform/connections/browser-extension.mdx).

## Quick start

Needs Node.js `^22` or `^24` and [Vite+](https://vite.plus) (`vp`).

```bash
cd apps/browser-extension
vp install
vp run build:dev   # talks to the public API on http://localhost:8081
vp run build       # talks to https://public-api.hyperlocalise.com
```

Then open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select
`dist`. The API address is set at build time in [`vite/api-url.ts`](./vite/api-url.ts).

## How a capture works

1. The popup or a shortcut asks the background worker (`src/background/`) to capture the tab. This
   is what gives access to the tab (`activeTab`): there is no access to websites otherwise.
2. The worker injects `capture-page.js` (`src/capture/`) into the extension's isolated world. It
   measures where text, field values and pictures sit, and copies the page with
   [`internal/previewcapture/page-capture.mjs`](../../internal/previewcapture/page-capture.mjs),
   which the CLI's Storybook capture uses too. The page itself is not changed.
3. Files are read in the page first. Files of other sites are only read after the person allows
   it (`optional_host_permissions`).
4. The review page (`src/review/`) matches the project's strings, applies the person's edits
   (`src/page/`) and shows the result. It builds the bundle from the same result.
5. `src/api/client.ts` sends it through the public API.

## How translating on a page works

The popup opens Chrome's side panel (`src/live/live-panel.tsx`) for the tab. The panel injects the
same script and talks to it through a port. `src/live/page.ts` reads the page's texts, puts
translations in their place and reports clicks. It changes text nodes only, and puts them back when
the port closes. Highlights use the CSS Custom Highlight API, so elements stay as they are. The
page's texts go to the panel and no further: only the keys of strings that matched are sent, to load
their translations.

## Privacy rules

Keep these when you change the extension:

- The capture is in memory only, and is gone when the review page or Chrome closes.
- What the review shows is what is sent. Never add a file or field that the review leaves out.
- The page's address and the text of strings that did not match are never sent, also not to find
  strings: matching happens in the review page.
- Text that is not a string of the project is hidden from the start. In doubt, cover it.
- Never read cookies or storage of a site.

## Checks

```bash
vp check --fix
vp test
vp run build:dev && vp run verify:chromium
```

`verify:chromium` starts a made-up website behind a sign-in, presses the real toolbar button in
Chromium, sends a preview and screenshots to a stand-in for the public API, checks that none of the
private values on the page were sent, and opens the bundle with the website gone. Set
`CHROMIUM_PATH` to use another Chromium than Playwright's, and `VERIFY_OUTPUT` to keep screenshots.

## Publishing

`vp run build`, zip the content of `dist` and upload it to the Chrome Web Store. Raise `version` in
`public/manifest.json` first. The store asks why each permission is needed: `activeTab` and
`scripting` read the page someone captures, `storage` keeps settings and the list of captures, `sidePanel` shows the translations beside a page, and
the optional site access reads styles, fonts and pictures of other sites.

## License

Licensed under the Business Source License 1.1. See [LICENSE](./LICENSE).
