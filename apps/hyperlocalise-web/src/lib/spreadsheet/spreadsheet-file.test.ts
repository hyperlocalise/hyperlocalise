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

import { parseCsvRows } from "@/lib/csv/parse-csv-rows";

import { spreadsheetBlob, type Spreadsheet } from "./spreadsheet-file";

const table: Spreadsheet = {
  name: "Jobs: all/open",
  headings: ["Name", "Words", "Progress", "Due", "Go live", "Link"],
  rows: [
    [
      '=HYPERLINK("https://evil.test")',
      1200,
      { type: "percent", value: 0.5 },
      // The clocks in Sydney are 11 hours ahead of UTC in December.
      { type: "time", value: "2026-12-28T13:30:00.000Z", timeZone: "Australia/Sydney" },
      { type: "day", value: "2026-12-31" },
      { type: "link", href: "https://app.test/jobs/1" },
    ],
    ['Homepage, "final"', null, null, null, null, null],
  ],
};

describe("spreadsheetBlob", () => {
  it("writes a CSV that spreadsheets read as UTF-8 and never run", async () => {
    const bytes = new Uint8Array(await (await spreadsheetBlob(table, "csv")).arrayBuffer());
    expect(bytes.slice(0, 3).join()).toBe("239,187,191");
    expect(parseCsvRows(new TextDecoder().decode(bytes))).toEqual([
      ["Name", "Words", "Progress", "Due", "Go live", "Link"],
      [
        '\'=HYPERLINK("https://evil.test")',
        "1200",
        "50%",
        "2026-12-29 00:30",
        "2026-12-31",
        "https://app.test/jobs/1",
      ],
      ['Homepage, "final"', "", "", "", "", ""],
    ]);
  });

  it("keeps numbers, dates and links as such in Excel, and text as text", async () => {
    const XLSX = await import("xlsx");
    const blob = await spreadsheetBlob(table, "xlsx");
    const workbook = XLSX.read(await blob.arrayBuffer(), { cellNF: true });
    expect(workbook.SheetNames).toEqual(["Jobs  all open"]);
    const sheet = workbook.Sheets["Jobs  all open"]!;
    expect(sheet.A2).toMatchObject({ t: "s", v: '=HYPERLINK("https://evil.test")' });
    expect(sheet.A2.f).toBeUndefined();
    expect(sheet.B2).toMatchObject({ t: "n", v: 1200 });
    expect(sheet.C2).toMatchObject({ t: "n", v: 0.5, w: "50%" });
    expect(sheet.D2).toMatchObject({ t: "n", w: "2026-12-29 00:30" });
    expect(sheet.E2).toMatchObject({ t: "n", w: "2026-12-31" });
    expect(sheet.F2.l.Target).toBe("https://app.test/jobs/1");
    expect(sheet.B3).toBeUndefined();
    expect(sheet["!autofilter"]).toEqual({ ref: "A1:F3" });
  });

  it("leaves a time that is no time empty", async () => {
    const blob = await spreadsheetBlob(
      { name: "Jobs", headings: ["Due"], rows: [[{ type: "time", value: "", timeZone: "UTC" }]] },
      "csv",
    );
    expect(await blob.text()).toContain(`"Due"\n""\n`);
  });
});
