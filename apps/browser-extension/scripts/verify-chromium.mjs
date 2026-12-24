/**
 * Loads the built extension in Chromium, captures a page behind a sign-in through the real
 * toolbar button, and checks that nothing private leaves and that the page still shows once its
 * site is gone. Run `vp run build:dev` first.
 */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import { SECRETS, STRINGS, startPrivateSite, startPublicApi } from "./private-site.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const extension = path.join(root, "dist");
const output = process.env.VERIFY_OUTPUT;

const { site, cdn } = await startPrivateSite();
const api = await startPublicApi(8081);
const context = await chromium.launchPersistentContext("", {
  // The full browser: the headless shell Playwright starts by default loads no extensions.
  ...(process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : { channel: "chromium" }),
  headless: true,
  acceptDownloads: true,
  viewport: { width: 1000, height: 700 },
  args: [
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`,
    "--enable-unsafe-extension-debugging",
  ],
});

function step(message) {
  console.log(`✓ ${message}`);
}

async function shot(page, name) {
  if (!output) return;
  await mkdir(output, { recursive: true });
  // Playwright hides the text cursor with a style that it leaves on the fields.
  await page.screenshot({ path: path.join(output, `${name}.png`), caret: "initial" });
}

context.setDefaultTimeout(10_000);

/** The files of a bundle. The extension stores them without compression. */
function readZip(zip) {
  const files = new Map();
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
    const size = zip.readUInt32LE(at + 18);
    const nameEnd = at + 30 + zip.readUInt16LE(at + 26);
    const start = nameEnd + zip.readUInt16LE(at + 28);
    files.set(zip.toString("utf8", at + 30, nameEnd), zip.subarray(start, start + size));
    at = start + size;
  }
  return files;
}

function typeOf(route) {
  const types = { document: "text/html", stylesheet: "text/css" };
  return types[route.request().resourceType()] ?? "application/octet-stream";
}

/** Playwright does not treat a popup or side panel as a page, so these are driven over CDP. */
async function attachTo(browser, file) {
  let target;
  for (let tries = 0; !target && tries < 50; tries += 1) {
    await new Promise((done) => setTimeout(done, 100));
    const { targetInfos } = await browser.send("Target.getTargets");
    target = targetInfos.find(({ type, url }) => type === "page" && url.includes(file));
  }
  assert.ok(target, `${file} did not open`);
  const { sessionId } = await browser.send("Target.attachToTarget", {
    targetId: target.targetId,
    flatten: false,
  });
  const waiting = new Map();
  browser.on("Target.receivedMessageFromTarget", (event) => {
    if (event.sessionId !== sessionId) return;
    const { id, result, error } = JSON.parse(event.message);
    waiting.get(id)?.(result ?? { error });
    waiting.delete(id);
  });
  const answerAll = () => {
    for (const answer of waiting.values()) answer(null);
    waiting.clear();
  };
  // Choosing an area closes the popup at once, which can come before the answer.
  browser.on(
    "Target.targetDestroyed",
    ({ targetId }) => targetId === target.targetId && answerAll(),
  );
  browser.on("Target.detachedFromTarget", (event) => event.sessionId === sessionId && answerAll());

  let id = 0;
  const send = async (method, params) => {
    id += 1;
    const answered = new Promise((resolve) => waiting.set(id, resolve));
    await browser.send("Target.sendMessageToTarget", {
      sessionId,
      message: JSON.stringify({ id, method, params }),
    });
    return answered;
  };
  return {
    close: () => browser.send("Target.closeTarget", { targetId: target.targetId }),
    screenshot: async () =>
      Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"),
    /** Runs `act` on the first element that `find` returns, once there is one. */
    async act(find, act, what) {
      const expression = `(async () => {
        for (let tries = 0; tries < 100; tries += 1) {
          const found = (${find})();
          if (found) return (${act})(found) ?? true;
          await new Promise((done) => setTimeout(done, 50));
        }
        return false;
      })()`;
      const answer = await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      });
      assert.notEqual(answer?.result?.value, false, `${file} has no ${what}`);
      return answer?.result?.value;
    },
    press(label) {
      const find = `() => [...document.querySelectorAll("button")]
        .find((button) => button.textContent === ${JSON.stringify(label)} && !button.disabled)`;
      return this.act(find, "(button) => button.click()", `“${label}” button`);
    },
    waitForText(text) {
      const find = `() => document.body.innerText.includes(${JSON.stringify(text)})`;
      return this.act(find, "() => true", `“${text}”`);
    },
  };
}

try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  worker.on("console", (message) => console.log("extension:", message.text()));
  const extensionId = new URL(worker.url()).host;
  const page = context.pages()[0];
  const browser = await context.browser().newBrowserCDPSession();

  /** Presses the toolbar button on the website's tab and then a button of the popup. */
  const pressInPopup = async (button) => {
    await page.bringToFront();
    const { targetInfos } = await browser.send("Target.getTargets", { filter: [{ type: "tab" }] });
    const tab = targetInfos.find(({ url }) => url === page.url());
    await browser.send("Extensions.triggerAction", { id: extensionId, targetId: tab.targetId });
    await (await attachTo(browser, "popup.html")).press(button);
  };
  const captureWith = async (button, act = async () => {}) => {
    const reviewed = context.waitForEvent("page", (next) => next.url().includes("review.html"));
    await pressInPopup(button);
    await act();
    const review = await reviewed;
    await review.getByRole("heading", { name: "Review before you send" }).waitFor();
    return review;
  };

  await page.goto(`${site.url}/login`);
  await page.goto(`${site.url}/account`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("dialog").waitFor();
  const before = await page.content();

  const review = await captureWith("Capture as a preview");
  assert.equal(await page.content(), before);
  step("captured without changing the page");

  await review.getByLabel("API key").fill("test-key");
  await review.getByRole("button", { name: "Connect" }).click();
  await review.getByRole("combobox", { name: "Project", exact: true }).selectOption("project_1");
  await review.getByRole("heading", { name: "5 strings on this page" }).waitFor();
  const frame = review.frameLocator("iframe");
  await frame.getByRole("heading", { name: "Confirm your payment" }).waitFor();
  assert.equal(await frame.getByText("Jane Example").count(), 0);
  await shot(review, "review-page");
  // The page serializer cannot copy a shadow root yet, so that string has the screenshot only.
  assert.equal(await review.getByText("Only in the screenshot").count(), 1);
  step("matched the project's strings, the open dialog and a shadow root among them");

  assert.match(await review.getByLabel("Not captured").innerText(), new RegExp(cdn.url));
  step("reported the frame and the stylesheet it may not read");

  await frame.locator("img").first().click();
  await review.getByRole("button", { name: "Hide text and pictures" }).click();
  await review.getByRole("tab", { name: "Screenshot" }).click();
  await review.getByAltText("Screenshot as it will be sent").waitFor();
  await shot(review, "review-screenshot");

  const send = review.getByRole("button", { name: "Send to Hyperlocalise" });
  await send.click();
  await review.getByText("4 strings have this as context").waitFor();
  const [bundle] = api.received.previews;
  assert.ok(bundle);
  for (const sent of [bundle, ...api.received.others]) {
    for (const secret of [...SECRETS, site.url, cdn.url]) {
      assert.ok(!sent.includes(secret), `“${secret}” was sent`);
    }
  }
  if (output) await writeFile(path.join(output, "account.hlpreview.zip"), bundle);
  step("sent the bundle, with nothing private in it");

  const downloaded = review.waitForEvent("download");
  await review.getByRole("button", { name: "Save as file" }).click();
  assert.equal((await downloaded).suggestedFilename(), "account.hlpreview.zip");
  step("saved the same bundle as a file");
  await review.close();

  const screenshot = await captureWith("Whole page");
  await screenshot.getByAltText("Screenshot as it will be sent").waitFor();
  await shot(screenshot, "whole-page");
  await screenshot.getByRole("heading", { name: "4 strings in this picture" }).waitFor();
  await screenshot.getByRole("button", { name: "Send to Hyperlocalise" }).click();
  await screenshot.getByText("Sent to Web app").waitFor();
  const [sent] = api.received.screenshots;
  assert.ok(sent.height > 1200, `whole page is ${sent.height} high`);
  // The dialog hides “Save changes”.
  assert.equal(sent.markers.length, 4);
  if (output) await writeFile(path.join(output, "whole-page-sent.png"), api.received.uploads[0]);
  assert.equal(await page.evaluate(() => scrollY), 0);
  assert.equal(await page.content(), before);
  step("sent a screenshot of the whole page with its strings marked");
  await screenshot.close();

  const element = await captureWith("One element", async () => {
    await page.waitForTimeout(500);
    await page.mouse.move(100, 30);
    await page.mouse.click(100, 30);
  });
  await element.getByAltText("Screenshot as it will be sent").waitFor();
  assert.match(await element.getByRole("textbox", { name: "Name" }).inputValue(), /Your account/);
  await element.getByRole("heading", { name: "1 string in this picture" }).waitFor();
  await shot(element, "element");
  step("took a screenshot of one element and named it after its heading");
  await element.close();

  const settings = await context.newPage();
  await settings.goto(`chrome-extension://${extensionId}/review.html`);
  await settings.getByText("4 strings · Web app").first().waitFor();
  step("listed what was sent");

  await pressInPopup("Translate this page");
  const panel = await attachTo(browser, "live.html");
  await panel.waitForText("5 strings on this page");
  await page.getByText("Payer maintenant").waitFor();
  step("showed translations on the page, beside the side panel");

  // Links do nothing while strings are chosen by clicking.
  await page.getByText("Payer maintenant").click();
  assert.equal(page.url(), `${site.url}/account`);
  await panel.act(
    `() => document.querySelector("textarea")`,
    `(field) => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, "Régler");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }`,
    "translation field",
  );
  await page.getByRole("link", { name: "Régler" }).waitFor();
  await shot(page, "live-page");
  if (output) await writeFile(path.join(output, "live-panel.png"), await panel.screenshot());
  await panel.press("Save");
  await panel.waitForText("Saved.");
  assert.deepEqual(api.received.translations, [
    {
      path: `/project_1/strings/${STRINGS[1].id}/translations/fr-FR`,
      text: "Régler",
      status: "needs_review",
    },
  ]);
  step("saved a translation someone typed for the text they clicked");

  // The page adds text on its own, as an app does.
  await page.evaluate(() =>
    document.body.insertAdjacentHTML("beforeend", "<p id=more>Pay now</p>"),
  );
  await page.locator("#more").getByText("Régler").waitFor();
  await page.evaluate(() => document.querySelector("#more").remove());
  step("translated text that the page added later");

  await panel.close();
  await page.getByRole("link", { name: "Pay now" }).waitFor();
  assert.equal(await page.content(), before);
  step("put the page back when the side panel closed");

  site.close();
  cdn.close();
  const files = readZip(bundle);
  const asked = [];
  const replay = await context.newPage();
  await replay.route("**/*", (route) => {
    const file = files.get(new URL(route.request().url()).pathname.slice(1));
    asked.push(route.request().url());
    return file ? route.fulfill({ body: file, contentType: typeOf(route) }) : route.abort();
  });
  await replay.goto("http://replay.test/index.html");
  await replay.getByRole("heading", { name: "Confirm your payment" }).waitFor();
  assert.equal(await replay.locator("[data-hl-node]").count(), 4);
  const { width } = await replay.locator("header img").last().boundingBox();
  assert.equal(width, 24);
  for (const url of asked) {
    assert.ok(files.has(new URL(url).pathname.slice(1)), `the page asked for ${url}`);
  }
  await shot(replay, "replay");
  step("showed the page from the bundle alone, with its site gone");
} finally {
  await context.close();
  site.close();
  cdn.close();
  api.close();
}
