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

import {
  columnWidths,
  SHOWN_ROWS_LIMIT,
  stringFileView,
  subtitleLines,
  tableRows,
  textLines,
} from "./string-file-content";
import { longCsv, SAMPLE_SRT, SEMICOLON_CSV, WORST_CSV, WORST_VTT } from "./string-files.fixture";

describe("stringFileView", () => {
  it.each([
    ["Tickets.CSV", "table"],
    ["tickets.tsv", "table"],
    ["film.srt", "subtitles"],
    ["film.vtt", "subtitles"],
    ["film.sbv", "subtitles"],
    ["ticket.svg", "picture"],
    ["guide.xlf", "document"],
    ["strings.xml", "document"],
    ["Resources.resx", "document"],
    ["fr.json", "text"],
    ["fr.po", "text"],
    ["Localizable.strings", "text"],
  ])("shows %s as %s", (filename, view) => {
    expect(stringFileView(filename)).toBe(view);
  });
});

describe("tableRows", () => {
  it("fills short rows, so that every row is as wide as the widest", () => {
    expect(tableRows("a.csv", "key,en,fr\nday,Day pass\n").rows).toEqual([
      ["key", "en", "fr"],
      ["day", "Day pass", ""],
    ]);
  });

  it("reads a file with semicolons, as Excel writes it in most of Europe", () => {
    expect(tableRows("a.csv", SEMICOLON_CSV).rows[1]).toEqual([
      "day_pass",
      "Day pass, adult",
      "Billet journée",
    ]);
  });

  it("reads a semicolon inside a quoted heading as text", () => {
    expect(tableRows("a.csv", '"a;b;c",en\n1,2').rows[0]).toEqual(["a;b;c", "en"]);
  });

  it("reads tabs", () => {
    expect(tableRows("a.tsv", "key\ten\nday\tDay, pass").rows[1]).toEqual(["day", "Day, pass"]);
  });

  it("says when it leaves rows out", () => {
    const shown = tableRows("a.csv", longCsv(SHOWN_ROWS_LIMIT + 5));
    expect(shown.isCut).toBe(true);
    expect(shown.rows).toHaveLength(SHOWN_ROWS_LIMIT);
    expect(tableRows("a.csv", "a,b").isCut).toBe(false);
  });

  it("shows nothing for an empty file", () => {
    expect(tableRows("a.csv", "").rows).toEqual([]);
  });
});

describe("columnWidths", () => {
  it("keeps the key narrow enough for the text beside it", () => {
    const [key, english] = columnWidths(tableRows("a.csv", WORST_CSV).rows);
    expect(key).toBe(12);
    expect(english).toBe(20);
  });

  it("keeps an empty column wide enough to see", () => {
    expect(columnWidths([["a", ""]])).toEqual([6, 6]);
  });
});

describe("subtitleLines", () => {
  it("reads SRT without its numbers and markup", () => {
    expect(subtitleLines(SAMPLE_SRT).rows).toEqual([
      { start: "00:00:01.000", end: "00:00:03.000", text: "Welcome to the harbour." },
      { start: "00:00:04.000", end: "00:00:06.500", text: "Bring water.\nAnd a hat." },
    ]);
  });

  it("reads WebVTT without its header, styles, names and settings", () => {
    const { rows } = subtitleLines(WORST_VTT);
    expect(rows.map((row) => row.start)).toEqual([
      "00:01.000",
      "100:00:01.000",
      "00:05.000",
      "00:07.000",
    ]);
    expect(rows[0]!.end).toBe("00:03.500");
    expect(rows[0]!.text).toMatch(/^Donau/);
    expect(rows[2]!.text).toBe("");
  });

  it("keeps signs that are not part of a tag", () => {
    const [line] = subtitleLines("00:01.000 --> 00:02.000\nI <3 <i>boats</i>\n<<b>Ahoy</b>>").rows;
    expect(line!.text).toBe("I <3 boats\n<Ahoy>");
  });

  it("reads SBV", () => {
    expect(subtitleLines("0:00:01.000,0:00:03.000\nWelcome").rows).toEqual([
      { start: "0:00:01.000", end: "0:00:03.000", text: "Welcome" },
    ]);
  });
});

describe("textLines", () => {
  it("keeps empty lines, except the one after the last line break", () => {
    expect(textLines("a\r\n\r\nb\n").rows).toEqual(["a", "", "b"]);
  });
});
