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

import { memoryAlignCsvFile } from "./align-files";

describe("memoryAlignCsvFile", () => {
  it("writes the columns the importer needs, and quotes every cell", async () => {
    const file = memoryAlignCsvFile({
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      filename: "manual.csv",
      rows: [{ source: 'Say "hi", then\nleave', target: "Dites « salut »" }],
    });
    expect(file.name).toBe("manual.csv");
    expect(await file.text()).toBe(
      '"source_locale","target_locale","source_text","target_text"\r\n' +
        '"en-US","fr-FR","Say ""hi"", then\nleave","Dites « salut »"\r\n',
    );
  });

  it("marks texts that look like formulas, as the importer expects", async () => {
    const file = memoryAlignCsvFile({
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      filename: "a.csv",
      rows: [{ source: "- Open", target: " =1+1" }],
    });
    expect(await file.text()).toContain(
      '"__HYPERLOCALISE_CSV_FORMULA__- Open","__HYPERLOCALISE_CSV_FORMULA__ =1+1"',
    );
  });
});
