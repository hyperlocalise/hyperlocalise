import { expect, test } from "vite-plus/test";

import { base64ToBytes } from "../bytes";
import { captureOf, PNG_BASE64 } from "../test/capture";

import { buildPage } from "./build-page";
import { buildBundle, bundleFileName, screenIdOf } from "./bundle";
import { INITIAL_EDITS } from "./edits";
import { bundleFileOf, extensionOf } from "./resources";

const text = (zip: Uint8Array) => new TextDecoder("latin1").decode(zip);

test("gives the same name the same screen, in any script", () => {
  expect(screenIdOf("Account – Pay button")).toBe("account-pay-button");
  expect(screenIdOf("  account / PAY button ")).toBe("account-pay-button");
  expect(screenIdOf("アカウント 設定")).toBe("アカウント-設定");
  expect(screenIdOf("!!!")).toBe("page");
  expect(bundleFileName("Account")).toBe("account.hlpreview.zip");
});

test("tells files apart by their content", async () => {
  expect(extensionOf(base64ToBytes(PNG_BASE64))).toBe("png");
  const font = { token: "hl-asset-1", kind: "font" as const, base64: PNG_BASE64 };
  expect(await bundleFileOf(font)).toBeNull();
  expect(await bundleFileOf({ ...font, kind: "image" })).toMatchObject({ path: "assets/1.png" });
  expect(await bundleFileOf({ ...font, base64: null })).toBeNull();
});

test("writes the format CI writes, without the extension's own marks", async () => {
  const capture = captureOf(
    `<p data-hl-capture-id="1">Pay now</p><img data-hl-capture-id="2" src="hl-asset-1"><img src="hl-asset-2">`,
    {
      resources: [
        { token: "hl-asset-1", kind: "image", base64: PNG_BASE64 },
        { token: "hl-asset-2", kind: "image", base64: null },
      ],
    },
  );
  const page = buildPage(
    capture,
    INITIAL_EDITS,
    [{ captureId: 1, text: "Pay now", key: "pay", filePath: "en.json", candidates: [] }],
    "Account",
  );
  const file = await bundleFileOf(capture.snapshot!.resources[0]!);
  const zip = text(
    await buildBundle({
      capture,
      page,
      resources: [file!],
      screenshot: null,
      name: "Account",
      locale: "en-US",
    }),
  );
  const manifest = JSON.parse(zip.slice(zip.indexOf("{"), zip.indexOf("\n}\n") + 2)) as object;
  expect(manifest).toMatchObject({
    format: "hlpreview",
    version: 1,
    source: { type: "extension", screenId: "account", title: "Account" },
    locale: "en-US",
    viewport: { width: 1000, height: 700 },
    nodes: [{ key: "pay", sourcePath: "en.json" }],
  });
  expect(manifest).not.toHaveProperty("screenshot");
  expect(zip).toContain('src="assets/1.png"');
  expect(zip).not.toMatch(/hl-asset-|data-hl-capture-/);
});
