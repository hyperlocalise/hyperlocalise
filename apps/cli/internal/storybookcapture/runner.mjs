// Opens Storybook stories in Playwright and writes each capture's bundle files to a folder.
//
// The CLI starts it with Node.js. It reads one JSON object from stdin (`RunnerConfig` in
// capture.go) and writes one JSON object per line to stdout: `capture`, `skipped`, `failed`
// and, last, `done`. The CLI checks, zips and uploads what it wrote.
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Storybook's own screens, which are in every canvas.
const STORYBOOK_ELEMENTS = [
  ".sb-wrapper",
  ".sb-preparing-story",
  ".sb-preparing-docs",
  ".sb-nopreview",
  ".sb-errordisplay",
  "#storybook-docs",
  "#storybook-highlights-root",
  "#storybook-a11y-vision-filters",
  "vite-error-overlay",
];
const STATE_GLOBAL = "__HYPERLOCALISE_STORYBOOK__";
const ADDON_GRACE_MS = 3_000;
const DEFAULT_WIDTH = 1280;
const MEASURE_HEIGHT = 720;
const MAX_VIEWPORT_SIDE = 10_000;
const MAX_FONT_BYTES = 8 * 1024 * 1024;
const MAX_TITLE_BYTES = 512;
const LAYOUT_TOLERANCE_PX = 2;
const REPLAY_ORIGIN = "http://preview.invalid";
const FORM_FIELDS =
  "input:not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=range],[type=color],[type=image],[type=hidden],[type=file]),textarea";

const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);

class CaptureError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const describeError = (error) => ({
  code: error instanceof CaptureError ? error.code : error?.name === "TimeoutError" ? "timeout" : "capture_failed",
  message: String(error?.message ?? error).split("\n")[0],
});

async function readConfig() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/** Loads the Playwright of the customer's project, so the CLI needs none of its own. */
async function loadChromium(directory) {
  const require = createRequire(path.join(directory, "package.json"));
  for (const name of ["playwright", "@playwright/test", "playwright-core"]) {
    let file;
    try {
      file = require.resolve(name);
    } catch {
      continue;
    }
    const loaded = await import(pathToFileURL(file).href);
    const chromium = loaded.chromium ?? loaded.default?.chromium;
    if (chromium) return chromium;
  }
  throw new CaptureError(
    "playwright_missing",
    `Playwright is not installed in ${directory}. Run: npm install --save-dev playwright && npx playwright install chromium`,
  );
}

function canvasUrl(base, storyId, globals) {
  const url = new URL("iframe.html", base.endsWith("/") ? base : `${base}/`);
  url.searchParams.set("id", storyId);
  url.searchParams.set("viewMode", "story");
  const entries = Object.entries(globals).sort(([a], [b]) => (a < b ? -1 : 1));
  if (entries.length > 0) {
    url.searchParams.set("globals", entries.map(([name, value]) => `${name}:${value}`).join(";"));
  }
  return url.href;
}

/** Waits for the addon to report the story, and says what is wrong when it does not. */
async function waitForStory(page, storyId, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let withoutAddon = 0;
  for (;;) {
    const seen = await page
      .evaluate((name) => {
        const shows = (value) => document.body?.classList.contains(value) ?? false;
        return {
          addon: Boolean(window[name]),
          state: window[name]?.state ?? null,
          settled: shows("sb-show-main") || shows("sb-show-errordisplay") || shows("sb-show-nopreview"),
          missing: shows("sb-show-nopreview"),
        };
      }, STATE_GLOBAL)
      // The page can reload while Storybook's dev server prepares a dependency.
      .catch(() => null);
    const state = seen?.state;
    if (state?.storyId === storyId) {
      if (state.status === "ready") return state.settings;
      if (state.status === "invalid") {
        const problems = state.problems.map((problem) => `${problem.path} ${problem.message}`).join("; ");
        throw new CaptureError("invalid_settings", `parameters.hyperlocalise is invalid: ${problems}`);
      }
      if (state.status === "failed") {
        throw new CaptureError("story_failed", `The story failed: ${state.error.message}`);
      }
    }
    if (seen?.settled && !seen.addon) {
      withoutAddon ||= Date.now();
      if (Date.now() - withoutAddon > ADDON_GRACE_MS) {
        throw new CaptureError(
          "addon_missing",
          "The @hyperlocalise/storybook addon is not registered. Add it to addons in .storybook/main.ts",
        );
      }
    }
    if (seen?.missing && seen.addon) {
      throw new CaptureError("story_missing", "Storybook has no story with this ID");
    }
    if (Date.now() > deadline) {
      throw new CaptureError("timeout", `The story did not finish within ${timeoutMs / 1000} seconds`);
    }
    await page.waitForTimeout(50);
  }
}

/** Waits for fonts, images and the layout, with animations at their end. */
async function settlePage(page, timeoutMs) {
  const settled = await page.evaluate(async (limit) => {
    const deadline = Date.now() + limit;
    const within = (promise) =>
      Promise.race([promise, new Promise((resolve) => setTimeout(resolve, Math.max(0, deadline - Date.now())))]);
    for (const image of document.images) image.loading = "eager";
    await within(Promise.allSettled(Array.from(document.images, (image) => image.decode())));
    await within(document.fonts.ready);

    const finishAnimations = () => {
      for (const animation of document.getAnimations()) {
        try {
          if (animation.effect?.getComputedTiming().iterations === Infinity) animation.cancel();
          else animation.finish();
        } catch {
          // An animation without an end, or one the page took away.
        }
      }
    };
    const layout = () => {
      let text = `${document.documentElement.scrollWidth}x${document.documentElement.scrollHeight}`;
      for (const element of document.querySelectorAll("body *")) {
        const box = element.getBoundingClientRect();
        text += `|${box.x},${box.y},${box.width},${box.height}`;
      }
      return text;
    };
    // A theme changes classes without moving anything.
    const look = () => Array.from(document.querySelectorAll("*"), (element) => element.getAttribute("class")).join("|");
    let previous = "";
    let previousLook = "";
    let same = 0;
    let sameLook = 0;
    while (Date.now() < deadline) {
      finishAnimations();
      const current = layout();
      same = current === previous ? same + 1 : 0;
      previous = current;
      const currentLook = look();
      sameLook = currentLook === previousLook ? sameLook + 1 : 0;
      previousLook = currentLook;
      if (same >= 3 && sameLook >= 3 && document.fonts.status === "loaded") return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // Something that keeps changing its classes, such as a ticker, does not stop the capture.
    return same >= 3;
  }, timeoutMs);
  if (!settled) {
    throw new CaptureError("layout_unstable", `The layout still changed after ${timeoutMs / 1000} seconds`);
  }
}

/** The height the story needs at the current width. */
async function storyHeight(page, exclude) {
  const height = await page.evaluate((excluded) => {
    const scroll = document.documentElement.scrollHeight;
    if (scroll > window.innerHeight) return scroll;
    let bottom = 0;
    for (const element of document.querySelectorAll("body *")) {
      if (element.closest(excluded)) continue;
      const box = element.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) bottom = Math.max(bottom, box.bottom + window.scrollY);
    }
    const padding = Number.parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
    return Math.min(Math.ceil(bottom + padding), window.innerHeight);
  }, exclude.join(","));
  return Math.min(Math.max(height, 1), MAX_VIEWPORT_SIDE);
}

/** Empties fields and hides excluded elements, so the picture shows no more than the page does. */
async function hidePrivateContent(page, exclude, redact) {
  await page.evaluate(
    ({ excluded, redacted, fields }) => {
      for (const field of document.querySelectorAll(fields)) field.value = "";
      const style = document.createElement("style");
      style.textContent =
        '[contenteditable]:not([contenteditable="false"]) *{opacity:0!important}' +
        '[contenteditable]:not([contenteditable="false"]){color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important}';
      document.head.append(style);
      for (const selector of excluded) {
        for (const element of document.querySelectorAll(selector)) {
          element.style.setProperty("display", "none", "important");
        }
      }
      for (const selector of redacted) {
        for (const element of document.querySelectorAll(selector)) {
          // Opacity cannot be undone by what is inside, unlike a color or visibility.
          element.style.setProperty("opacity", "0", "important");
        }
      }
    },
    { excluded: exclude, redacted: redact, fields: FORM_FIELDS },
  );
}

const SIGNATURES = [
  ["png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["jpg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["gif", (b) => /^GIF8[79]a/.test(b.toString("latin1", 0, 6))],
  ["webp", (b) => b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP"],
  ["avif", (b) => /^ftypavi[fs]/.test(b.toString("latin1", 4, 12))],
  ["woff2", (b) => b.toString("latin1", 0, 4) === "wOF2"],
  ["woff", (b) => b.toString("latin1", 0, 4) === "wOFF"],
  ["otf", (b) => b.toString("latin1", 0, 4) === "OTTO"],
  ["ttf", (b) => b.readUInt32BE(0) === 0x00010000 || b.toString("latin1", 0, 4) === "true"],
];
const FONT_TYPES = new Set(["woff2", "woff", "otf", "ttf"]);

function fileType(bytes) {
  if (bytes.length < 12) return null;
  const known = SIGNATURES.find(([, matches]) => matches(bytes));
  if (known) return known[0];
  return /<svg[\s>]/i.test(bytes.toString("utf8", 0, 4096)) ? "svg" : null;
}

/** An address without its query, which can hold a token. */
function describeUrl(raw) {
  if (/^(data|blob):/.test(raw)) return `a ${raw.slice(0, 4)}: address`;
  const url = new URL(raw);
  return `${url.origin}${url.pathname}`;
}

/** Fetches what pages load, from what the browser already received where it can. */
class Resources {
  #responses = new Map();
  #cache;

  constructor(page, context, cache) {
    this.page = page;
    this.context = context;
    this.#cache = cache;
    page.on("response", (response) => {
      if (["image", "font", "stylesheet"].includes(response.request().resourceType())) {
        this.#responses.set(response.url(), response);
      }
    });
  }

  seen(url) {
    return this.#responses.has(url);
  }

  async fetch(url) {
    if (url.startsWith("data:")) return Buffer.from(await (await fetch(url)).arrayBuffer());
    if (url.startsWith("blob:")) {
      const encoded = await this.page
        .evaluate(async (address) => {
          const bytes = new Uint8Array(await (await fetch(address)).arrayBuffer());
          let text = "";
          for (const byte of bytes) text += String.fromCharCode(byte);
          return btoa(text);
        }, url)
        .catch(() => null);
      return encoded === null ? null : Buffer.from(encoded, "base64");
    }
    if (!this.#cache.has(url)) this.#cache.set(url, this.#load(url));
    return this.#cache.get(url);
  }

  async #load(url) {
    const response = this.#responses.get(url);
    if (response) {
      if (!response.ok()) return null;
      const body = await response.body().catch(() => null);
      if (body) return body;
    }
    const fetched = await this.context.request.get(url, { timeout: 15_000 }).catch(() => null);
    return fetched?.ok() ? fetched.body() : null;
  }
}

/** Draws an SVG file as a picture, because a bundle cannot hold SVG files. */
async function drawSvg(page, bytes) {
  return page.evaluate(async (encoded) => {
    const image = new Image();
    image.src = `data:image/svg+xml;base64,${encoded}`;
    await image.decode();
    const width = image.naturalWidth || 300;
    const height = image.naturalHeight || 150;
    const side = Math.max(width, height);
    const density = Math.min(side <= 64 ? 4 : 2, Math.max(1, Math.floor(4096 / side)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    return { png: canvas.toDataURL("image/png").split(",")[1], density };
  }, bytes.toString("base64"));
}

/** Fetches the captured page's images and fonts. */
async function collectResources(captured, resources, blank, problems) {
  const placed = {};
  const files = {};
  let fontBytes = 0;
  // Fonts the page already loaded come first, so the size limit leaves out the others.
  const ordered = captured.resources.toSorted((a, b) => Number(resources.seen(b.url)) - Number(resources.seen(a.url)));
  for (const { url, token, kind } of ordered) {
    placed[token] = null;
    const bytes = await resources.fetch(url).catch(() => null);
    if (!bytes) {
      problems.push({ code: "asset_missing", message: `Could not load the ${kind} ${describeUrl(url)}` });
      continue;
    }
    const type = fileType(bytes);
    const isFont = FONT_TYPES.has(type);
    if (!type || isFont !== (kind === "font")) {
      problems.push({ code: "asset_unsupported", message: `The ${kind} ${describeUrl(url)} has a type previews cannot hold` });
      continue;
    }
    if (isFont) {
      if (fontBytes + bytes.length > MAX_FONT_BYTES) {
        problems.push({ code: "font_left_out", message: `The font ${describeUrl(url)} is left out: fonts add up to more than 8 MB` });
        continue;
      }
      fontBytes += bytes.length;
    }
    const name = `assets/${token.slice("hl-asset-".length)}`;
    if (type === "svg") {
      const drawn = await drawSvg(blank, bytes).catch(() => null);
      if (!drawn) {
        problems.push({ code: "asset_unsupported", message: `Could not draw the SVG image ${describeUrl(url)}` });
        continue;
      }
      placed[token] = { path: `${name}.png`, density: drawn.density };
      files[`${name}.png`] = Buffer.from(drawn.png, "base64");
      continue;
    }
    placed[token] = { path: `${name}.${type}` };
    files[`${name}.${type}`] = bytes;
  }
  return { placed, files };
}

const CONTENT_TYPES = {
  html: "text/html", css: "text/css", png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  avif: "image/avif", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
};

/** Opens the bundle on its own, without Storybook, and compares where its strings are. */
async function checkReplay(context, files, viewport, nodes, problems) {
  const page = await context.newPage();
  try {
    await page.setViewportSize(viewport);
    await page.route("**/*", (route) => {
      const name = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
      const body = route.request().url().startsWith(`${REPLAY_ORIGIN}/`) ? files[name] : undefined;
      if (body === undefined) return route.abort();
      return route.fulfill({ body, contentType: CONTENT_TYPES[name.split(".").pop()] });
    });
    await page.goto(`${REPLAY_ORIGIN}/index.html`);
    const boxes = await page.evaluate(async () => {
      await document.fonts.ready;
      const found = {};
      for (const element of document.querySelectorAll("[data-hl-node]")) {
        const box = element.getBoundingClientRect();
        found[element.getAttribute("data-hl-node")] = [box.left + scrollX, box.top + scrollY, box.width, box.height];
      }
      return found;
    });
    const moved = nodes.filter(({ id, box }) => {
      const replayed = boxes[id];
      const original = [box.left, box.top, box.width, box.height];
      return !replayed || original.some((value, index) => Math.abs(value - replayed[index]) > LAYOUT_TOLERANCE_PX);
    });
    if (moved.length > 0) {
      const keys = moved.slice(0, 3).map(({ key }) => key).join(", ");
      const more = moved.length > 3 ? ` and ${moved.length - 3} more` : "";
      problems.push({ code: "layout_differs", message: `The preview places some strings differently than Storybook: ${keys}${more}` });
    }
  } finally {
    await page.close();
  }
}

function shorten(text, maxBytes) {
  let result = text;
  while (Buffer.byteLength(result) > maxBytes) result = result.slice(0, -1);
  return result;
}

async function run() {
  const config = await readConfig();
  const { capturePage, placeResources } = await import(pathToFileURL(config.pageCapture).href);
  const chromium = await loadChromium(config.projectDir);
  const browser = await chromium.launch({ executablePath: config.browserPath || undefined }).catch((error) => {
    throw new CaptureError("browser_missing", `Could not start Chromium: ${describeError(error).message}`);
  });
  const stop = () => browser.close().finally(() => process.exit(130));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  const captureSource = `(${capturePage.toString()})`;
  const cache = new Map();
  const replay = await browser.newContext({ javaScriptEnabled: false, reducedMotion: "reduce" });
  const tools = await browser.newContext();
  const blank = await tools.newPage();
  let count = 0;
  let addonMissing = null;

  // Every capture has its own context: open pages of one context share local storage, and a
  // theme or locale one of them saves there would reach the others.
  const open = async (storyId, globals, width, height) => {
    const context = await browser.newContext({
      bypassCSP: true,
      colorScheme: "light",
      deviceScaleFactor: 1,
      locale: "en-US",
      reducedMotion: "reduce",
      timezoneId: "UTC",
      viewport: { width, height },
    });
    try {
      context.setDefaultTimeout(config.timeoutMs);
      const page = await context.newPage();
      const resources = new Resources(page, context, cache);
      await page.goto(canvasUrl(config.url, storyId, globals), { waitUntil: "commit", timeout: config.timeoutMs });
      const settings = await waitForStory(page, storyId, config.timeoutMs);
      return { context, page, resources, settings };
    } catch (error) {
      await context.close();
      throw error;
    }
  };

  const capture = async ({ page, resources }, story, settings, { locale, variant, viewport }) => {
    const exclude = [...STORYBOOK_ELEMENTS, ...(settings.exclude ?? [])];
    const redact = settings.redact ?? [];
    await settlePage(page, config.timeoutMs);
    let height = viewport.height;
    if (height === null) {
      height = await storyHeight(page, exclude);
      await page.setViewportSize({ width: viewport.width, height });
      await settlePage(page, config.timeoutMs);
    }
    const options = {
      keyAttribute: settings.keyAttribute,
      sourcePathAttribute: settings.sourcePathAttribute,
      sourcePath: settings.sourcePath,
      bindings: settings.bindings,
      exclude,
      redact,
      keepChoices: true,
      stylesheets: {},
    };
    const copyPage = () => page.evaluate(`${captureSource}(${JSON.stringify(options)})`);
    let captured = await copyPage();
    const problems = [];
    // Imported stylesheets can import others.
    for (let round = 0; round < 5 && captured.wantedStylesheets.length > 0; round += 1) {
      let added = false;
      for (const url of captured.wantedStylesheets) {
        if (Object.hasOwn(options.stylesheets, url)) continue;
        const body = await resources.fetch(url).catch(() => null);
        if (!body) continue;
        options.stylesheets[url] = body.toString("utf8").replace(/^\ufeff/, "");
        added = true;
      }
      if (!added) break;
      captured = await copyPage();
    }
    for (const url of captured.wantedStylesheets) {
      problems.push({ code: "asset_missing", message: `Could not load the stylesheet ${describeUrl(url)}` });
    }
    problems.unshift(...captured.problems);

    if (captured.nodes.length === 0) {
      if (settings.bindings.length === 0) return null;
      throw new CaptureError("mapping_missing", `No element matches parameters.hyperlocalise.bindings: ${settings.bindings.map(({ key }) => key).join(", ")}`);
    }
    const shownLocale = locale.locale ?? captured.locale;
    if (!shownLocale) {
      throw new CaptureError("locale_missing", "Set lang on <html>, or locales in parameters.hyperlocalise");
    }

    const { placed, files: assets } = await collectResources(captured, resources, blank, problems);
    await hidePrivateContent(page, exclude, redact);
    const size = { width: viewport.width, height };
    const screenshot = await page.screenshot({ animations: "disabled", caret: "hide" });
    const files = { ...placeResources(captured.files, placed), ...assets, "screenshot.png": screenshot };
    await checkReplay(replay, files, size, captured.nodes, problems);
    const manifest = {
      format: "hlpreview",
      version: 1,
      source: {
        type: "storybook",
        screenId: story.id,
        title: shorten(`${settings.title}/${settings.name}`, MAX_TITLE_BYTES),
        variant: variant.name,
      },
      locale: shownLocale,
      direction: captured.direction,
      viewport: size,
      screenshot: "screenshot.png",
      nodes: captured.nodes.map(({ id, key, sourcePath }) => ({ id, key, ...(sourcePath ? { sourcePath } : {}) })),
      capturedAt: config.capturedAt,
    };
    count += 1;
    const directory = path.join(config.outputDir, String(count));
    for (const [name, content] of Object.entries({ ...files, "manifest.json": JSON.stringify(manifest, null, 2) })) {
      const file = path.join(directory, name);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, content);
    }
    return { directory, fitHeight: viewport.height === null, problems };
  };

  const captureStory = async (story) => {
    if (addonMissing) {
      // The addon is registered for the whole Storybook, so no other story has it either.
      emit({ type: "failed", storyId: story.id, ...describeError(addonMissing) });
      return;
    }
    let first = null;
    try {
      first = await open(story.id, {}, DEFAULT_WIDTH, MEASURE_HEIGHT);
      const { settings } = first;
      if (settings.skip) {
        emit({ type: "skipped", storyId: story.id, reason: "disabled" });
        return;
      }
      let empty = true;
      let failed = false;
      for (const locale of settings.locales) {
        for (const variant of settings.variants) {
          for (const viewport of settings.viewports) {
            // The variant wins, so that a locale with its own theme cannot turn the dark variant light.
            const globals = { ...locale.globals, ...variant.globals };
            const target = { locale: locale.locale ?? "", variant: variant.name, width: viewport.width };
            let opened = null;
            try {
              const reuse =
                first !== null && Object.keys(globals).length === 0 &&
                viewport.width === DEFAULT_WIDTH && (viewport.height ?? MEASURE_HEIGHT) === MEASURE_HEIGHT;
              if (reuse) {
                opened = first;
                first = null;
              } else {
                opened = await open(story.id, globals, viewport.width, viewport.height ?? MEASURE_HEIGHT);
              }
              const result = await capture(opened, story, settings, { locale, variant, viewport });
              if (result) {
                empty = false;
                emit({ type: "capture", storyId: story.id, ...result });
              }
            } catch (error) {
              failed = true;
              emit({ type: "failed", storyId: story.id, target, ...describeError(error) });
            } finally {
              await opened?.context.close();
            }
          }
        }
      }
      if (empty && !failed) emit({ type: "skipped", storyId: story.id, reason: "no_strings" });
    } catch (error) {
      if (error.code === "addon_missing") addonMissing = error;
      emit({ type: "failed", storyId: story.id, ...describeError(error) });
    } finally {
      await first?.context.close();
    }
  };

  const queue = [...config.stories];
  const worker = async () => {
    for (let story = queue.shift(); story; story = queue.shift()) await captureStory(story);
  };
  try {
    await Promise.all(Array.from({ length: Math.min(config.concurrency, queue.length) }, worker));
  } finally {
    await browser.close();
  }
  emit({ type: "done" });
}

run().catch((error) => {
  emit({ type: "fatal", ...describeError(error) });
  process.exitCode = 1;
});
