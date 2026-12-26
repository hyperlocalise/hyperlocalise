/**
 * Checks the built SDK in Chromium: a staging page and an editor on two origins, in two windows,
 * with a server that authorizes sessions. Run `pnpm build` first.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

import { chromium } from "playwright";

const PROJECT = "project_1";
const sdk = await readFile(new URL("../dist/live-preview.global.js", import.meta.url));

/** Who the server lets in. The tests change it. */
const server = { origins: new Set(), lifetime: 600, verified: [] };

async function serve(handle) {
  const http = createServer(handle);
  await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
  return { origin: `http://127.0.0.1:${http.address().port}`, close: () => http.close() };
}

const api = await serve(async (request, response) => {
  const { origin } = request.headers;
  response.setHeader("Access-Control-Allow-Origin", origin ?? "null");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (request.method === "OPTIONS") return response.writeHead(204).end();
  let body = "";
  for await (const chunk of request) body += chunk;
  const { token } = JSON.parse(body);
  server.verified.push({ origin, token });
  const allowed = server.origins.has(origin) && token === `token for ${origin}`;
  response.writeHead(allowed ? 200 : 403, { "Content-Type": "application/json" });
  response.end(
    JSON.stringify(
      allowed
        ? { livePreviewSession: { projectId: PROJECT, origin, expiresInSeconds: server.lifetime } }
        : { error: "live_preview_origin_not_allowed" },
    ),
  );
});

const editor = await serve((_request, response) => {
  response.setHeader("Content-Type", "text/html");
  response.end("<!doctype html><title>Editor</title>");
});

const pages = {
  "/": `<nav><a id="next" href="/about">About</a> <button id="route">Route</button></nav>
    <main><button class="narrow" data-i18n-key="cta">Buy now</button>
    <p data-i18n-key="cta">Buy now</p><p data-i18n-key="rich">Save <b>50%</b> now</p></main>`,
  "/about": `<main><h1 data-i18n-key="about">About us</h1></main>`,
};

const staging = await serve((request, response) => {
  if (request.url === "/sdk.js") return response.end(sdk);
  // Inline styles are refused, as on websites with a strict policy.
  response.setHeader(
    "Content-Security-Policy",
    `default-src 'none'; style-src 'self'; script-src 'self' 'unsafe-inline'; connect-src ${api.origin}`,
  );
  if (request.url === "/page.css") {
    response.setHeader("Content-Type", "text/css");
    return response.end(
      "body{font:16px sans-serif}.narrow{width:90px;overflow:hidden;white-space:nowrap}",
    );
  }
  response.setHeader("Content-Type", "text/html");
  return response.end(`<!doctype html><link rel="stylesheet" href="/page.css">${pages[request.url] ?? ""}
    <script src="/sdk.js"></script><script>
      window.preview = HyperlocaliseLivePreview.startLivePreview({
        projectId: "${PROJECT}", editorOrigin: "${editor.origin}", apiUrl: "${api.origin}",
      });
      document.querySelector("#route")?.addEventListener("click", () => {
        document.querySelector("main").innerHTML = '<p data-i18n-key="cta">Buy now</p>';
      });
    </script>`);
});

/** The editor's part of the protocol, as small as it can be. */
function editorScript({ origin, token }) {
  window.log = [];
  window.greetings = 0;
  window.addEventListener("message", (event) => {
    if (event.origin !== origin || event.data?.type !== "hello") return;
    window.greetings += 1;
    const { port1, port2 } = new MessageChannel();
    window.port = port1;
    port1.onmessage = ({ data }) => window.log.push(data);
    event.source.postMessage(
      {
        channel: event.data.channel,
        version: event.data.version,
        type: "connect",
        projectId: event.data.projectId,
        token,
      },
      origin,
      [port2],
    );
  });
}

const browser = await chromium.launch({
  headless: true,
  // For a machine that has a browser of its own.
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});

async function open({ token = `token for ${staging.origin}`, path = "/", from = editor } = {}) {
  const context = await browser.newContext();
  const editorPage = await context.newPage();
  await editorPage.goto(from.origin);
  await editorPage.evaluate(editorScript, { origin: staging.origin, token });
  const [stagingPage] = await Promise.all([
    context.waitForEvent("page"),
    editorPage.evaluate((url) => void window.open(url, "live"), staging.origin + path),
  ]);
  return {
    editorPage,
    stagingPage,
    close: () => context.close(),
    /** The newest message of a type, once there is one that fits. */
    async message(type, fits = () => true) {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const log = await editorPage.evaluate(() => window.log);
        const found = log.findLast((entry) => entry.type === type && fits(entry));
        if (found) return found;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(
        `no ${type} message: ${JSON.stringify(await editorPage.evaluate(() => window.log))}`,
      );
    },
    send: (message) => editorPage.evaluate((data) => window.port.postMessage(data), message),
    text: (selector) => stagingPage.locator(selector).first().textContent(),
  };
}

function draft(revision, text, id = "s1") {
  return { type: "texts", revision, locale: "de", activeId: id, texts: [{ id, text }] };
}

const LONG = "Jetzt kostenpflichtig bestellen und bezahlen";
const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

const checks = {
  async "shows drafts, warns while the text does not fit, and restores the page"() {
    const live = await open();
    const { strings } = await live.message("strings");
    assert.deepEqual(
      strings.map(({ key, count }) => [key, count]),
      [
        ["cta", 2],
        ["rich", 1],
      ],
    );

    await live.send(draft(1, LONG));
    const long = await live.message("layout", ({ revision }) => revision === 1);
    assert.equal(await live.text(".narrow"), LONG);
    assert.equal(long.counts.clipped, 1);
    assert.equal(long.counts.fits, 1);
    const outline = (selector) =>
      live.stagingPage
        .locator(selector)
        .first()
        .evaluate((node) => getComputedStyle(node).outlineStyle);
    assert.equal(await outline(".narrow"), "dashed");
    assert.equal(await outline("p"), "solid");

    await live.send(draft(2, "Kaufen"));
    const short = await live.message("layout", ({ revision }) => revision === 2);
    assert.equal(short.counts.fits, 2);
    assert.equal(await outline(".narrow"), "solid");

    await live.send(draft(3, "<img src=x onerror=alert(1)>"));
    await live.message("layout", ({ revision }) => revision === 3);
    assert.equal(await live.stagingPage.locator("img").count(), 0);

    await live.send({ type: "disconnect" });
    await settle();
    assert.equal(await live.text(".narrow"), "Buy now");
    assert.equal(await outline(".narrow"), "none");
    await live.close();
  },

  async "follows a route change and a real navigation"() {
    const live = await open();
    await live.message("strings");
    await live.send(draft(1, "Kaufen"));
    await live.message("layout");
    await live.stagingPage.click("#route");
    const { strings } = await live.message("strings", (entry) => entry.strings.length === 1);
    assert.deepEqual(strings, [{ id: "s1", key: "cta", count: 1 }]);
    assert.equal(await live.text("main p"), "Kaufen");

    await live.stagingPage.click("#next");
    await live.message("bye");
    const about = await live.message("strings", (entry) => entry.strings[0]?.key === "about");
    assert.equal(about.strings.length, 1);
    assert.equal(await live.editorPage.evaluate(() => window.greetings), 2);
    await live.close();
  },

  async "refuses a website that is not on the list"() {
    server.origins.delete(staging.origin);
    const live = await open();
    assert.equal((await live.message("refused")).reason, "unauthorized");
    await live.send(draft(1, "Kaufen"));
    await settle();
    assert.equal(await live.text(".narrow"), "Buy now");
    server.origins.add(staging.origin);
    await live.close();
  },

  async "refuses a made-up token"() {
    const live = await open({ token: "made up" });
    assert.equal((await live.message("refused")).reason, "unauthorized");
    await live.close();
  },

  async "does not answer a window on another origin"() {
    const other = await serve((_request, response) => {
      response.setHeader("Content-Type", "text/html");
      response.end("<!doctype html>");
    });
    const before = server.verified.length;
    const live = await open({ from: other });
    // It never hears the greeting, so it also sends a connect message on its own.
    await live.editorPage.evaluate((origin) => {
      const { port2 } = new MessageChannel();
      window.open("", "live").postMessage(
        {
          channel: "hyperlocalise.live-preview",
          version: 1,
          type: "connect",
          projectId: "project_1",
          token: "x",
        },
        origin,
        [port2],
      );
    }, staging.origin);
    await settle();
    assert.equal(await live.editorPage.evaluate(() => window.greetings), 0);
    assert.equal(server.verified.length, before);
    assert.equal(await live.stagingPage.evaluate(() => window.preview.status), "idle");
    other.close();
    await live.close();
  },

  async "restores the page when the session expires"() {
    server.lifetime = 1;
    const live = await open();
    await live.message("strings");
    await live.send(draft(1, "Kaufen"));
    await live.message("bye");
    assert.equal(await live.text(".narrow"), "Buy now");
    server.lifetime = 600;
    await live.close();
  },

  async "restores the page when the editor closes"() {
    const live = await open();
    await live.message("strings");
    await live.send(draft(1, "Kaufen"));
    await live.message("layout");
    await live.editorPage.close();
    await live.stagingPage.waitForFunction(
      () => document.querySelector(".narrow").textContent === "Buy now",
    );
    await live.close();
  },

  async "does nothing on a page someone opened themselves"() {
    const before = server.verified.length;
    const page = await browser.newPage();
    await page.goto(staging.origin);
    assert.equal(await page.evaluate(() => window.preview.status), "idle");
    assert.equal(server.verified.length, before);
    await page.close();
  },
};

server.origins.add(staging.origin);
let failed = 0;
for (const [name, check] of Object.entries(checks)) {
  try {
    await check();
    console.log(`ok      ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`failed  ${name}\n`, error);
  }
}
await browser.close();
for (const { close } of [api, editor, staging]) close();
process.exitCode = failed > 0 ? 1 : 0;
