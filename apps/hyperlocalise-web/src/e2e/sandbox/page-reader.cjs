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
 * It cannot measure a layout, so the audit's visual checks do not apply here.
 */
class Page {
  #headers;
  #url = "about:blank";
  #html = "";

  constructor(userAgent) {
    this.#headers = { "user-agent": userAgent };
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
  async close() {}

  async evaluate() {
    throw new Error("The stand-in for the browser does not lay pages out.");
  }
}

exports.chromium = {
  launch: async () => ({
    newContext: async ({ userAgent }) => ({ newPage: async () => new Page(userAgent) }),
    close: async () => {},
  }),
};
