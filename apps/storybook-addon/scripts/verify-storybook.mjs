#!/usr/bin/env node
// Opens a running Storybook that registers the addon and checks the settings each fixture
// story exposes in the canvas. Works with `storybook dev` and a served `storybook build`.
//
//   pnpm run build
//   STORYBOOK_URL=http://localhost:6006 pnpm run verify:storybook
//
// The fixture stories are in
// apps/hyperlocalise-web/src/components/visual-context/hyperlocalise-capture-fixture.stories.tsx.
import assert from "node:assert/strict";

import { chromium } from "playwright";

import { storyCanvasUrl, waitForStorySettings, waitForStoryState } from "../dist/index.js";

const storybookUrl = process.env.STORYBOOK_URL ?? "http://localhost:6006";
const SWITCH_TIMEOUT_MS = 30_000;
const fixture = (name) => `visual-context-capture-fixture--${name}`;

const checks = [
  {
    name: "inherited settings and data attributes",
    storyId: fixture("data-attributes"),
    keyedElements: 2,
    expect: (settings) => {
      assert.deepEqual(settings.viewports, [
        { width: 375, height: null },
        { width: 1280, height: null },
      ]);
      assert.equal(settings.sourcePath, "lang/en.json");
      assert.equal(settings.keyAttribute, "data-i18n-key");
      assert.deepEqual(settings.bindings, []);
      assert.deepEqual(
        settings.variants.map((variant) => variant.name),
        ["default", "dark"],
      );
    },
  },
  {
    name: "story overrides and explicit selectors",
    storyId: fixture("explicit-selectors"),
    keyedElements: 0,
    expect: (settings) => {
      assert.deepEqual(
        settings.viewports.map((viewport) => viewport.width),
        [375, 768, 1440],
      );
      assert.equal(settings.sourcePath, "lang/en.json");
      assert.deepEqual(settings.bindings, [
        { key: "checkout.pay", selector: "[data-testid='pay-button']", sourcePath: null },
        {
          key: "checkout.total",
          selector: "[data-testid='order-total']",
          sourcePath: "lang/checkout.json",
        },
      ]);
      assert.deepEqual(settings.variants, [{ name: "default", globals: {} }]);
    },
  },
  {
    name: "locales",
    storyId: fixture("locales"),
    expect: (settings) => {
      assert.deepEqual(settings.locales, [
        { locale: "en", globals: { locale: "en" } },
        { locale: "vi", globals: { locale: "vi", theme: "light" } },
      ]);
    },
  },
  {
    name: "disabled story",
    storyId: fixture("disabled"),
    expect: (settings) => assert.equal(settings.skip, true),
  },
  {
    name: "absent parameters",
    storyId: "ui-separator--overview",
    expect: (settings) => {
      assert.deepEqual(settings.viewports, [{ width: 1280, height: null }]);
      assert.deepEqual(settings.locales, [{ locale: null, globals: {} }]);
      assert.deepEqual(settings.variants, [{ name: "default", globals: {} }]);
      assert.deepEqual(settings.bindings, []);
    },
  },
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const check of checks) {
    await page.goto(storyCanvasUrl(storybookUrl, check.storyId));
    const settings = await waitForStorySettings(page, check.storyId);
    assert.equal(settings.storyId, check.storyId);
    check.expect(settings);
    // Every key the runner would look for is on exactly one element of the canvas.
    for (const binding of settings.bindings) {
      assert.equal(await page.locator(binding.selector).count(), 1, binding.selector);
    }
    if (check.keyedElements !== undefined) {
      assert.equal(await page.locator(`[${settings.keyAttribute}]`).count(), check.keyedElements);
    }
    console.log(`ok - ${check.name}`);
  }

  await page.goto(storyCanvasUrl(storybookUrl, fixture("invalid-configuration")));
  const invalid = await waitForStoryState(page, fixture("invalid-configuration"));
  assert.equal(invalid.status, "invalid");
  assert.deepEqual(
    invalid.problems.map((problem) => `${problem.code} ${problem.path}`),
    [
      "invalid_type hyperlocalise.viewports[0]",
      'invalid_selector hyperlocalise.bindings["checkout.pay"]',
    ],
  );
  console.log("ok - invalid configuration is reported, not captured");

  // Switch stories in the manager, as a person does, and make sure the canvas never reports
  // the old story's settings for the new one.
  const first = fixture("data-attributes");
  const target = fixture("explicit-selectors");
  await page.goto(new URL(`?path=/story/${first}`, storybookUrl.replace(/\/?$/, "/")).toString());
  const frame = await (await page.waitForSelector("#storybook-preview-iframe")).contentFrame();
  assert.ok(frame, "the manager shows the canvas");
  await waitForStorySettings(frame, first);
  const recording = frame.evaluate(
    ({ storyId, timeoutMs }) =>
      new Promise((resolve, reject) => {
        const states = [];
        const timer = setTimeout(
          () =>
            reject(
              new Error(
                `${storyId} did not settle within ${timeoutMs} ms; saw ${JSON.stringify(states)}`,
              ),
            ),
          timeoutMs,
        );
        window.addEventListener("hyperlocalise:storystate", (event) => {
          states.push(event.detail);
          if (event.detail.storyId === storyId && event.detail.status !== "pending") {
            clearTimeout(timer);
            resolve(states);
          }
        });
      }),
    { storyId: target, timeoutMs: SWITCH_TIMEOUT_MS },
  );
  await page.locator(`[data-item-id="${target}"]`).first().click();
  const seen = await recording;
  const settled = seen.at(-1);
  assert.equal(settled.status, "ready");
  assert.equal(settled.settings.storyId, target);
  assert.equal(settled.settings.viewports.length, 3);
  for (const state of seen) {
    if (state.status === "ready") assert.equal(state.settings.storyId, state.storyId);
  }
  assert.ok(
    seen.every((state) => state.storyId === target),
    "only the new story is reported after the switch",
  );
  console.log("ok - switching stories never returns stale settings");

  console.log(`Verified ${storybookUrl}`);
} finally {
  await browser.close();
}
