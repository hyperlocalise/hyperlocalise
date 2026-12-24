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
import { e2eBrowserType } from "./fixtures/browser-type";

type ProvideContext = {
  provide(key: "e2eBrowserWsEndpoint", value: string): void;
};

/**
 * Launches one browser server for the entire e2e run so test files connect and isolate with
 * BrowserContexts instead of cold-starting a browser process per file.
 */
export default async function setupE2eBrowserServer(project: ProvideContext) {
  const browserServer = await e2eBrowserType().launchServer({ headless: true });
  project.provide("e2eBrowserWsEndpoint", browserServer.wsEndpoint());

  return async () => {
    await browserServer.close();
  };
}
