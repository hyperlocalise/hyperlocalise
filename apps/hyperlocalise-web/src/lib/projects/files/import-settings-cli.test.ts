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

import { cliImportSettings } from "./import-settings-cli";
import { repositorySourceFileImportSettingsSchema } from "./source-file-import-settings-schema";

describe("cliImportSettings", () => {
  const json = repositorySourceFileImportSettingsSchema.parse({
    json: { keyPaths: ["*.text"] },
  });
  const html = repositorySourceFileImportSettingsSchema.parse({
    html: { excludedElements: ["nav"] },
  });
  const excel = repositorySourceFileImportSettingsSchema.parse({
    excel: { firstLineContainsHeader: false, columns: { source: 1, targets: { fr: 2 } } },
  });

  it("sends the normalised settings when the section for the file's format is active", () => {
    expect(cliImportSettings("records.json", json)).toEqual(json);
    expect(cliImportSettings("records.jsonc", json)).toEqual(json);
    expect(cliImportSettings("pages/home.html", html)).toEqual(html);
    expect(cliImportSettings("pages/home.htm", html)).toEqual(html);
    expect(cliImportSettings("copy/strings.xlsx", excel)).toEqual(excel);
    expect(cliImportSettings("copy/strings.xls", excel)).toEqual(excel);
  });

  it("sends nothing when only another format's section is active", () => {
    expect(cliImportSettings("records.json", html)).toBeNull();
    expect(cliImportSettings("pages/home.html", excel)).toBeNull();
    expect(cliImportSettings("copy/strings.xlsx", json)).toBeNull();
  });

  it("sends nothing for files without settings or formats without a section", () => {
    expect(cliImportSettings("records.json", null)).toBeNull();
    expect(cliImportSettings("records.json", undefined)).toBeNull();
    expect(cliImportSettings("messages.po", json)).toBeNull();
  });

  it("fills defaults for partial saved settings", () => {
    expect(
      cliImportSettings("copy/strings.xlsx", { excel: { columns: { source: 1 } } } as never),
    ).toEqual(
      repositorySourceFileImportSettingsSchema.parse({ excel: { columns: { source: 1 } } }),
    );
  });
});
