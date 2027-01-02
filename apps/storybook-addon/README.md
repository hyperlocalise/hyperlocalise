# @hyperlocalise/storybook

Storybook addon that tells Hyperlocalise how to capture your stories as
[HTML previews](https://docs.hyperlocalise.com/platform/developers/html-preview-bundles),
so translators see their text in your real components.

You configure viewports, locales, variants and string bindings next to your stories. The
Hyperlocalise capture runner opens each story with Playwright, reads these settings from the
addon, and captures, bundles and uploads the previews. The addon itself captures nothing.

Needs Storybook 11. Works with every renderer.

Full guide: [Storybook addon](https://docs.hyperlocalise.com/platform/developers/storybook-addon).

## Install

```bash
npm install --save-dev @hyperlocalise/storybook
```

```ts
// .storybook/main.ts
const config: StorybookConfig = {
  addons: ["@hyperlocalise/storybook"],
  // …
};
```

## Configure stories

Put `data-i18n-key` on the elements that show strings:

```tsx
<h2 data-i18n-key="checkout.title">{t("checkout.title")}</h2>
```

or bind keys to selectors, and set what to capture:

```ts
import type { HyperlocaliseParameters } from "@hyperlocalise/storybook";

export const Default: Story = {
  parameters: {
    hyperlocalise: {
      viewports: [375, 768, 1440],
      bindings: { "checkout.pay": "[data-testid='pay-button']" },
    } satisfies HyperlocaliseParameters,
  },
};
```

| Field                 | Default                 | Notes                                                                                          |
| --------------------- | ----------------------- | ---------------------------------------------------------------------------------------------- |
| `viewports`           | `[1280]`                | Widths, or `{ width, height }`. No height: the story's rendered height.                        |
| `bindings`            | `{}`                    | Key to selector, or `{ selector, sourcePath }`. `null` removes one.                            |
| `sourcePath`          | none                    | The file the keys come from, when a key is in several files.                                   |
| `keyAttribute`        | `data-i18n-key`         | Attribute naming an element's key.                                                             |
| `sourcePathAttribute` | `data-i18n-source-path` | Attribute naming an element's file.                                                            |
| `locales`             | the story's locale      | `"fr-FR"` sets the `localeGlobal` global; `{ locale, globals }` for more.                      |
| `localeGlobal`        | `locale`                | The global that switches the locale.                                                           |
| `variants`            | `{ default: {} }`       | Name to `{ globals }`, such as `{ dark: { globals: { theme: "dark" } } }`. `null` removes one. |
| `exclude`             | `[]`                    | Selectors of elements to leave out, such as a debug bar.                                       |
| `redact`              | `[]`                    | Selectors of elements to keep with their text and images hidden.                               |
| `disable`             | `false`                 | Skip the story.                                                                                |

Storybook merges project, component and story parameters: `bindings` and `variants` merge key
by key, `viewports`, `locales` and the other fields are replaced.

## For capture runners

In the canvas (`iframe.html?id=<story>&viewMode=story`), `window.__HYPERLOCALISE_STORYBOOK__.state`
is `null` or `{ status, storyId, … }` with `status` `pending`, `ready` (with `settings`),
`invalid` (with `problems`) or `failed` (with `error`). Always match `storyId`.

```ts
import { storyCanvasUrl, waitForStorySettings } from "@hyperlocalise/storybook";

await page.goto(storyCanvasUrl(storybookUrl, storyId, variant.globals));
const settings = await waitForStorySettings(page, storyId); // throws for invalid or failed stories
```

## Develop

This package lives in `apps/storybook-addon` of the Hyperlocalise repository.

```bash
vp install
vp check
vp test
vp pack                      # builds dist/
pnpm run verify:pack         # packs, installs the tarball in an empty project, loads ESM, CJS and types
```

The web app's Storybook registers this folder by path. Its fixture stories are in
`apps/hyperlocalise-web/src/components/visual-context/hyperlocalise-capture-fixture.stories.tsx`.
To check the addon against it, build the addon, start Storybook, and run the verification:

```bash
vp pack
(cd ../hyperlocalise-web && vp run storybook)
STORYBOOK_URL=http://localhost:6006 pnpm run verify:storybook
```

For a static build, run `vp exec storybook build -o /tmp/sb` in the web app, serve the folder
(for example `python3 -m http.server 6007 -d /tmp/sb`) and set `STORYBOOK_URL` to it.

In this repository `package.json` exports point at `src/`, so Storybook and Vite load the
source. `publishConfig.exports` points the published package at `dist/`. Always pack with
`pnpm pack`, which applies `publishConfig`; `npm pack` does not.

## Release

1. Update `version` in `package.json` (`0.2.0`, or `0.2.0-beta.1` for a prerelease).
2. Merge to `main`, then tag the merge commit and push the tag:

   ```bash
   git tag storybook-addon-v0.2.0
   git push origin storybook-addon-v0.2.0
   ```

3. The **Storybook Addon Publish** workflow checks the tag against the version, tests, builds,
   verifies the packed tarball and stages the release on npm with provenance. Prereleases are
   tagged `next` on npm.
4. A maintainer approves the staged release on npmjs.com (**Staged Packages → Approve**) or
   with `npm stage approve <stage-id>`.

Run the workflow by hand with **dry run** on to check a release without publishing. The npm
package must have this repository and workflow set up as a trusted publisher.

## License

MIT
