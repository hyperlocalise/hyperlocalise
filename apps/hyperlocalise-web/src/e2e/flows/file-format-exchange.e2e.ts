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
import * as XLSX from "xlsx";

import { useE2eBrowser } from "../fixtures/browser";
import {
  checkRoundTrip,
  delimitedText,
  FRENCH,
  POLISH,
  rewrite,
  ROUND_TRIP_TIMEOUT_MS,
  textCheck,
  type RoundTripCase,
  xmlCheck,
} from "../helpers/file-round-trip";

const XLIFF = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file source-language="en-US" target-language="fr-FR" datatype="plaintext" original="app">
    <body>
      <!-- Home screen -->
      <trans-unit id="zeta">
        <source>Tom &amp; Ana have %1$s "files"</source>
        <target></target>
        <note>Shown on the home screen</note>
      </trans-unit>
      <trans-unit id="cancel">
        <source>Cancel</source>
        <target></target>
      </trans-unit>
    </body>
  </file>
</xliff>
`;

const PO_ENTRIES = `# Home screen
#. Shown when a file is ready
#: src/home.c:12
#, c-format
msgctxt "home"
msgid "Hello, \\"%s\\"\\n"
msgstr ""

#: src/files.c:3
msgid "%d file"
msgid_plural "%d files"
msgstr[0] ""
msgstr[1] ""

msgid "Cancel"
msgstr ""
`;

const PO = `msgid ""
msgstr ""
"Language: en_US\\n"
"Content-Type: text/plain; charset=UTF-8\\n"
"Plural-Forms: nplurals=2; plural=(n != 1);\\n"

${PO_ENTRIES}`;

/** Polish has four plural forms. The unfinished message stays empty. */
const PO_POLISH = rewrite(PO, [
  ["en_US", "pl_PL"],
  [
    "nplurals=2; plural=(n != 1);",
    "nplurals=4; plural=(n==1 ? 0 : (n%10>=2 && n%10<=4) && (n%100<12 || n%100>14) ? 1 : n!=1 && (n%10>=0 && n%10<=1) || (n%10>=5 && n%10<=9) || (n%100>=12 && n%100<=14) ? 2 : 3);",
  ],
  [`\\"%s\\"\\n"\nmsgstr ""`, `\\"%s\\"\\n"\nmsgstr "Cześć, \\"%s\\"\\n"`],
  [
    `msgstr[0] ""\nmsgstr[1] ""\n`,
    `msgstr[0] "%d plik"\nmsgstr[1] "%d pliki"\nmsgstr[2] "%d plików"\nmsgstr[3] "%d pliku"\n`,
  ],
]);

const QT = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE TS>
<TS version="2.1" language="fr_FR" sourcelanguage="en_US">
<context>
    <name>Home</name>
    <message>
        <location filename="home.cpp" line="12"/>
        <source>Tom &amp; Ana have %1 files</source>
        <comment>Shown on the home screen</comment>
        <translation type="unfinished"></translation>
    </message>
    <message>
        <source>Cancel</source>
        <translation type="unfinished"></translation>
    </message>
</context>
</TS>
`;

/** A cell with a comma, a quote and a line break. */
const MULTILINE = 'Hello, "Tom"\nand {name}';
const MULTILINE_FR = 'Bonjour, "Tom"\net {name}';

/** The rows of a delimited file or a workbook's first sheet, read by SheetJS. */
function readRows(content: Buffer | string, type: "buffer" | "string" = "buffer") {
  const workbook = XLSX.read(content, { type, raw: true });
  return XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[workbook.SheetNames[0]!]!, {
    header: 1,
    defval: "",
  });
}

const LANGUAGE_ROWS = [
  ["key", "en-US", "fr-FR", "de-DE"],
  ["zeta", MULTILINE, "", "Hallo"],
  ["cancel", "Cancel", "", ""],
];

function workbookBytes(bookType: "xlsx" | "biff8"): Buffer {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["Key", "en-US", "fr-FR", "Comment"],
      ["zeta", MULTILINE, "", "Shown on the home screen"],
      ["cancel", "Cancel", "", ""],
    ]),
    "Strings",
  );
  return XLSX.write(workbook, { type: "buffer", bookType }) as Buffer;
}

const TRADOS = `<?xml version="1.0" encoding="utf-8"?><xliff xmlns:sdl="http://sdl.com/FileTypes/SdlXliff/1.0" xmlns="urn:oasis:names:tc:xliff:document:1.2" version="1.2" sdl:version="1.0"><file original="menu.docx" datatype="x-sdlfilterframework2" source-language="en-US" target-language="fr-FR"><body><trans-unit id="menu"><source>Soup. Bread. Cheese.</source><seg-source><mrk mtype="seg" mid="1">Soup.</mrk> <mrk mtype="seg" mid="2">Bread.</mrk> <mrk mtype="seg" mid="3">Cheese.</mrk></seg-source><target><mrk mtype="seg" mid="1">Soupe.</mrk> <mrk mtype="seg" mid="2"/> <mrk mtype="seg" mid="3"/></target><sdl:seg-defs><sdl:seg id="1" conf="ApprovedSignOff" locked="true"/><sdl:seg id="2"/><sdl:seg id="3"/></sdl:seg-defs></trans-unit></body></file></xliff>`;

const MEMOQ = `<?xml version="1.0" encoding="UTF-8"?><xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2" xmlns:mq="MQXliff"><file original="menu.html" source-language="en-US" target-language="fr-FR" datatype="x-html"><body><trans-unit id="1" mq:status="Proofread" mq:locked="locked"><source xml:space="preserve">Soup</source><target xml:space="preserve">Soupe</target></trans-unit><trans-unit id="2" mq:status="NotStarted"><source xml:space="preserve">Bread</source><target xml:space="preserve"></target></trans-unit></body></file></xliff>`;

/** The locked segment stays as it was, whatever the project has for it. */
const CAT_TOOL_CASES: RoundTripCase[] = [
  {
    name: "Trados .sdlxliff",
    filename: "menu.sdlxliff",
    content: TRADOS,
    strings: {
      "menu#segment=1": "Soup.",
      "menu#segment=2": "Bread.",
      "menu#segment=3": "Cheese.",
    },
    downloads: {
      [FRENCH]: {
        translations: { "menu#segment=1": "Potage.", "menu#segment=2": "Pain." },
        filename: "menu-fr-FR.sdlxliff",
        check: xmlCheck(
          rewrite(TRADOS, [
            [
              `mid="2"/> <mrk mtype="seg" mid="3"/>`,
              `mid="2">Pain.</mrk> <mrk mtype="seg" mid="3"/>`,
            ],
            [`<sdl:seg id="2"/>`, `<sdl:seg id="2" conf="Translated" origin="interactive"/>`],
          ]),
        ),
      },
    },
  },
  {
    name: "memoQ .mqxliff",
    filename: "menu.mqxliff",
    content: MEMOQ,
    strings: { "1": "Soup", "2": "Bread" },
    downloads: {
      [FRENCH]: {
        translations: { "1": "Potage", "2": "Pain" },
        filename: "menu-fr-FR.mqxliff",
        check: xmlCheck(
          rewrite(MEMOQ, [
            [`mq:status="NotStarted"`, `mq:status="ManuallyConfirmed"`],
            [
              `<target xml:space="preserve"></target>`,
              `<target xml:space="preserve">Pain</target>`,
            ],
          ]),
        ),
      },
    },
  },
];

const CASES: RoundTripCase[] = [
  {
    name: "XLIFF",
    filename: "messages.xlf",
    content: XLIFF,
    // A string holds the unit's XML, because it can have inline tags.
    strings: { zeta: "Tom &amp; Ana have %1$s &#34;files&#34;", cancel: "Cancel" },
    downloads: {
      [FRENCH]: {
        translations: { zeta: `Tom &amp; Ana ont %1$s "fichiers"` },
        filename: "messages-fr-FR.xlf",
        check: xmlCheck(
          rewrite(XLIFF, [
            [
              `"files"</source>\n        <target></target>`,
              `"files"</source>\n        <target>Tom &amp; Ana ont %1$s "fichiers"</target>`,
            ],
          ]),
        ),
      },
    },
  },
  ...(["po", "pot"] as const).map((extension): RoundTripCase => ({
    name: `gettext .${extension}`,
    filename: `messages.${extension}`,
    content: PO,
    strings: {
      'home||Hello, "%s"': 'Hello, "%s"\n',
      "%d file||one": "%d file",
      "%d file||few": "%d files",
      "%d file||many": "%d files",
      "%d file||other": "%d files",
      Cancel: "Cancel",
    },
    downloads: {
      [POLISH]: {
        translations: {
          'home||Hello, "%s"': 'Cześć, "%s"\n',
          "%d file||one": "%d plik",
          "%d file||few": "%d pliki",
          "%d file||many": "%d plików",
          "%d file||other": "%d pliku",
        },
        // A template with translations is a catalog.
        filename: "messages-pl-PL.po",
        check: textCheck(PO_POLISH),
      },
    },
  })),
  {
    name: "Qt Linguist .ts",
    filename: "app.ts",
    content: QT,
    strings: {
      "Home|Tom & Ana have %1 files|Shown on the home screen": "Tom & Ana have %1 files",
      "Home|Cancel": "Cancel",
    },
    downloads: {
      [FRENCH]: {
        translations: {
          "Home|Tom & Ana have %1 files|Shown on the home screen": "Tom & Ana ont %1 fichiers",
        },
        filename: "app-fr-FR.ts",
        check: xmlCheck(
          rewrite(QT, [
            [
              `home screen</comment>\n        <translation type="unfinished"></translation>`,
              `home screen</comment>\n        <translation>Tom &amp; Ana ont %1 fichiers</translation>`,
            ],
          ]),
        ),
      },
    },
  },
  ...(
    [
      [".csv", ","],
      [".tsv", "\t"],
    ] as const
  ).flatMap(([extension, separator]): RoundTripCase[] => {
    const rows = [
      ["key", "value", "comment"],
      ["zeta", MULTILINE, "Shown on the home screen"],
      ["cancel", "Cancel", ""],
    ];
    const strings = { zeta: MULTILINE, cancel: "Cancel" };
    const download = (expected: string[][]) => ({
      translations: { zeta: MULTILINE_FR },
      filename: `messages-fr-FR${extension}`,
      check: (content: Buffer) => {
        textCheck(delimitedText(expected, separator))(content);
        expect(readRows(content)).toEqual(expected);
      },
    });
    return [
      {
        name: `${extension} with keys and values`,
        filename: `messages${extension}`,
        content: delimitedText(rows, separator),
        strings,
        downloads: {
          [FRENCH]: download([rows[0]!, ["zeta", MULTILINE_FR, rows[1]![2]!], rows[2]!]),
        },
      },
      {
        name: `${extension} with a column for each language`,
        filename: `messages${extension}`,
        content: delimitedText(LANGUAGE_ROWS, separator),
        strings,
        downloads: {
          [FRENCH]: download([
            LANGUAGE_ROWS[0]!,
            ["zeta", MULTILINE, MULTILINE_FR, "Hallo"],
            LANGUAGE_ROWS[2]!,
          ]),
        },
      },
    ];
  }),
  // A legacy .xls workbook downloads as .xlsx.
  ...(
    [
      ["strings.xlsx", "xlsx"],
      ["strings.xls", "biff8"],
    ] as const
  ).map(([filename, bookType]): RoundTripCase => ({
    name: `${filename} with a column for each language`,
    filename,
    content: workbookBytes(bookType),
    strings: { zeta: MULTILINE, cancel: "Cancel" },
    downloads: {
      [FRENCH]: {
        translations: { zeta: MULTILINE_FR },
        filename: "strings-fr-FR.xlsx",
        check: (content) => {
          // An .xlsx workbook is a zip archive; an .xls one is not.
          expect(content.subarray(0, 2).toString("latin1")).toBe("PK");
          expect(readRows(content)).toEqual([
            ["Key", "en-US", "fr-FR", "Comment"],
            ["zeta", MULTILINE, MULTILINE_FR, "Shown on the home screen"],
            ["cancel", "Cancel", "", ""],
          ]);
        },
      },
    },
  })),
];

const GEMS = "{0:plural:{} gem|{} gems} in your bag";
const GEMS_FR = "{0:plural:{} gemme|{} gemmes} dans votre sac";

/** What Unity's Localization package writes when people export a string table as CSV. */
const UNITY_ROWS = [
  ["Key", "Id", "Shared Comments", "English(en)", "French(fr)"],
  ["bag.gems", "1001", "Shown in the bag", GEMS, ""],
  ["shop.title", "1002", "", "Gems, arrows and more", ""],
];

const UNITY_CASE: RoundTripCase = {
  name: "a Unity string table keeps its IDs and comments, and gets French in its own column",
  filename: "Shop.csv",
  content: delimitedText(UNITY_ROWS, ","),
  strings: { "bag.gems": GEMS, "shop.title": "Gems, arrows and more" },
  downloads: {
    [FRENCH]: {
      translations: { "bag.gems": GEMS_FR },
      filename: "Shop-fr-FR.csv",
      check: textCheck(
        delimitedText(
          [UNITY_ROWS[0]!, [...UNITY_ROWS[1]!.slice(0, -1), GEMS_FR], UNITY_ROWS[2]!],
          ",",
        ),
      ),
    },
  },
};

describe("round trips of exchange catalogs and tables", () => {
  useE2eBrowser();

  // @journey files.format.exchange
  it.each(CASES)("$name", checkRoundTrip, ROUND_TRIP_TIMEOUT_MS);

  // @journey files.format.cat
  it.each(CAT_TOOL_CASES)("$name", checkRoundTrip, ROUND_TRIP_TIMEOUT_MS);

  // @journey files.format.games
  it.each([UNITY_CASE])("$name", checkRoundTrip, ROUND_TRIP_TIMEOUT_MS);
});
