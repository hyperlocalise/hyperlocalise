# @hyperlocalise/live-preview

Shows unsaved Hyperlocalise translations on your staging website while a
translator types, and tells them when the text does not fit.

- Opt-in: saved HTML previews and screenshots work without it.
- No dependencies. Works with any framework, also with single-page navigation.
- Drafts stay in memory. The page gets its own text back on disconnect.
- Does nothing on a page that the Hyperlocalise editor did not open.

## Usage

```html
<button data-i18n-key="checkout.cta">Buy now</button>
```

```ts
import { startLivePreview } from "@hyperlocalise/live-preview";

const preview = startLivePreview({ projectId: "your-project-id" });
```

Start it after the page has rendered, on staging only. Then list the website in
the project's settings under **Content editor > Live website previews**.

Without a bundler, load `dist/live-preview.global.js` and call
`HyperlocaliseLivePreview.startLivePreview(…)`.

The [guide](https://hyperlocalise.dev/platform/developers/live-preview-sdk)
covers the options, security and common problems.

## Development

```bash
pnpm install
pnpm test
pnpm build && pnpm verify:browser
```

`verify:browser` runs the built SDK in Chromium, with a staging page and an
editor on two origins. To use a browser you already have, set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

The editor has its own copy of `src/protocol.ts`
(`apps/hyperlocalise-web/src/lib/visual-context/live-preview-protocol.ts`).
Change both together.

## Release

Set the version in `package.json` and push the tag `live-preview-v<version>`.
