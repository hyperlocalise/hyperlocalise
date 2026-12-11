# @hyperlocalise/screenshots

Take screenshots in Playwright and Storybook tests and bind them to
[Hyperlocalise](https://hyperlocalise.com) string keys. Markers come from your DOM, not OCR,
so every box is exact and two strings with the same text never get mixed up.

## Install

```bash
npm install --save-dev @hyperlocalise/screenshots
```

## Tag your keys

Add `data-i18n-key` to elements that render a string:

```tsx
<button data-i18n-key="checkout.pay">{t("checkout.pay")}</button>
```

Or tag every message in test builds, with no component changes:

```ts
import { tagMessages, i18nextKeyTagger } from "@hyperlocalise/screenshots/tagging";

// react-intl, next-intl, vue-i18n, ...
const messages = process.env.TAG_I18N_KEYS ? tagMessages(en) : en;

// i18next
i18next.use(i18nextKeyTagger()).init({ postProcess: ["hyperlocaliseKeys"] });
```

Tagging appends each key to the rendered text as invisible characters. Use it in test
builds only, and `stripKeyTags` in assertions that compare text.

## Playwright

```ts
import { hyperlocaliseScreenshot } from "@hyperlocalise/screenshots";

test("checkout", async ({ page }) => {
  await page.goto("/checkout");
  await hyperlocaliseScreenshot(page, "checkout");
});
```

This writes `hyperlocalise-screenshots/checkout.png` and `checkout.markers.json`.

## Storybook test-runner

```ts
// .storybook/test-runner.ts
import { hyperlocaliseTestRunner } from "@hyperlocalise/screenshots";

export default { ...hyperlocaliseTestRunner() };
```

## Upload

```bash
hyperlocalise screenshots upload "hyperlocalise-screenshots/**/*.png"
```

An upload with the same name replaces the image and keeps its markers. See the
[guide](https://docs.hyperlocalise.com/cli/guides/screenshots-from-ci) for the GitHub Action.

## License

MIT
