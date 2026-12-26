/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
/**
 * Takes Playwright's place in the website audit's script (see audit-browser.ts). It has the calls
 * that the script makes, and reads a page as the server sends it, without running its JavaScript.
 * To measure a page's layout it draws that HTML in a real browser, which has no network: a page of a
 * test website keeps its styles in the page.
 */
const { chromium } = require("playwright");

/** Draws pages. It starts with the first page that is measured. */
class LayoutBrowser {
  #browser;

  async open(viewport, html) {
    this.#browser ??= chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
      // Chromium's own sandbox does not start as root, which the container runs as.
      args: ["--no-sandbox"],
    });
    const browser = await this.#browser;
    const context = await browser.newContext({ viewport, offline: true, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.setContent(html);
    return page;
  }

  async close() {
    await (await this.#browser)?.close();
  }
}

class Page {
  #headers;
  #viewport;
  #layoutBrowser;
  #layout;
  #url = "about:blank";
  #html = "";

  constructor(layoutBrowser, { userAgent, viewport }) {
    this.#headers = { "user-agent": userAgent };
    this.#viewport = viewport;
    this.#layoutBrowser = layoutBrowser;
  }

  /** The script refuses private addresses with this, and again for the address a page ends at. */
  async route() {}

  async goto(url, { timeout }) {
    let response;
    try {
      response = await fetch(url, {
        headers: this.#headers,
        signal: AbortSignal.timeout(timeout),
      });
      this.#html = await response.text();
    } catch (error) {
      if (error.name === "TimeoutError") {
        throw new Error(`page.goto: Timeout ${timeout}ms exceeded.`);
      }
      throw new Error(`page.goto: ${error.cause?.message ?? error.message} at ${url}`);
    }
    if (response.headers.has("content-disposition")) {
      throw new Error("page.goto: Download is starting");
    }
    this.#url = response.url;
    return { status: () => response.status };
  }

  async waitForLoadState() {}
  async waitForTimeout() {}
  url = () => this.#url;
  content = async () => this.#html;

  async setViewportSize(viewport) {
    this.#viewport = viewport;
    await (await this.#layout)?.setViewportSize(viewport);
  }

  async evaluate(measure, argument) {
    this.#layout ??= this.#layoutBrowser.open(this.#viewport, this.#html);
    return (await this.#layout).evaluate(measure, argument);
  }

  async close() {
    await (await this.#layout)?.context().close();
  }
}

exports.chromium = {
  launch: async () => {
    const layoutBrowser = new LayoutBrowser();
    return {
      newContext: async (options) => ({ newPage: async () => new Page(layoutBrowser, options) }),
      close: () => layoutBrowser.close(),
    };
  },
};
