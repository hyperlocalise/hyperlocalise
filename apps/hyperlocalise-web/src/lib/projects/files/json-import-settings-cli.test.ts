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
import { describe, expect, it } from "vite-plus/test";

import { sandboxCliRunsJsonImportSettings } from "@/lib/translation/sandbox-cli-version";

import { jsonCliImportSettings } from "./json-import-settings-cli";
import { defaultRepositorySourceFileImportSettings } from "./source-file-import-settings-schema";

describe("jsonCliImportSettings", () => {
  it("sends only the JSON filters of a JSON file that has them", () => {
    const settings = defaultRepositorySourceFileImportSettings();
    settings.json.keyPaths = ["*.content"];
    settings.json.contextFields = ["context"];
    settings.html.excludedElements = ["nav"];

    expect(jsonCliImportSettings("records.json", settings)).toEqual({ json: settings.json });
    expect(jsonCliImportSettings("records.jsonc", settings)).toEqual({ json: settings.json });
  });

  it("is null for other files and for JSON without active filters", () => {
    const settings = defaultRepositorySourceFileImportSettings();
    expect(jsonCliImportSettings("records.json", settings)).toBeNull();
    expect(jsonCliImportSettings("records.json", null)).toBeNull();

    settings.json.keyPaths = ["*.content"];
    expect(jsonCliImportSettings("page.html", settings)).toBeNull();
  });
});

describe("sandboxCliRunsJsonImportSettings", () => {
  it("starts with the 1.17.0 CLI", () => {
    expect(sandboxCliRunsJsonImportSettings("1.16.0")).toBe(false);
    expect(sandboxCliRunsJsonImportSettings("1.17.0")).toBe(true);
  });
});
