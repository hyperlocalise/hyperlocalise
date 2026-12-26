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
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { SUPPORTED_APP_LOCALES } from "./locales";

const goSvcDir = path.resolve(import.meta.dirname, "../../../../go-svc");

describe("interface languages parity with go-svc", () => {
  it("lets every language the app offers be saved as a preference", () => {
    const source = readFileSync(path.join(goSvcDir, "session-account-preferences.go"), "utf8");
    const list = /var supportedUserAppearanceLocales = [^\n]*\{\n([\s\S]*?)\n\}/.exec(source)?.[1];
    const saved = [...(list ?? "").matchAll(/"([^"]+)":/g)].map((match) => match[1]);
    expect(saved.sort()).toEqual([...SUPPORTED_APP_LOCALES].sort());
  });
});
