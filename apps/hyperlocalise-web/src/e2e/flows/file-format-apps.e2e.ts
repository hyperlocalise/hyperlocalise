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
import { parse as parseIcu } from "@formatjs/icu-messageformat-parser";
import { describe, expect, it } from "vite-plus/test";

import { useE2eBrowser } from "../fixtures/browser";
import {
  checkRoundTrip,
  FRENCH,
  POLISH,
  rewrite,
  ROUND_TRIP_TIMEOUT_MS,
  textCheck,
  type RoundTripCase,
  xmlCheck,
} from "../helpers/file-round-trip";

const ANDROID = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <!-- Shown on the home screen -->
    <string name="offers">Don\\'t miss %1$s: \\"two\\" for one\\nTom &amp; Ana</string>
    <string name="app_id" translatable="false">com.example.app</string>
    <string name="cancel">Cancel</string>
    <plurals name="files">
        <item quantity="one">%d file</item>
        <item quantity="other">%d files</item>
    </plurals>
</resources>
`;

const STRINGSDICT = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<!-- Files in a folder -->
	<key>files</key>
	<dict>
		<key>NSStringLocalizedFormatKey</key>
		<string>%#@count@</string>
		<key>count</key>
		<dict>
			<key>NSStringFormatSpecTypeKey</key>
			<string>NSStringPluralRuleType</string>
			<key>NSStringFormatValueTypeKey</key>
			<string>d</string>
			<key>one</key>
			<string>%d file &amp; folder</string>
			<key>other</key>
			<string>%d files</string>
		</dict>
	</dict>
</dict>
</plist>
`;

const XCSTRINGS = `{
  "sourceLanguage" : "en-US",
  "strings" : {
    "greeting" : {
      "comment" : "Shown on the home screen",
      "extractionState" : "manual",
      "localizations" : {
        "en-US" : {
          "stringUnit" : {
            "state" : "translated",
            "value" : "Hello, %@!\\n\\"Welcome\\""
          }
        }
      }
    },
    "cancel" : {
      "localizations" : {
        "en-US" : {
          "stringUnit" : {
            "state" : "translated",
            "value" : "Cancel"
          }
        }
      }
    }
  },
  "version" : "1.0"
}
`;

const ARB = `{
  "@@locale": "en_US",
  "zeta": "Hello, {name}!\\nIt's \\"new\\"",
  "@zeta": {
    "description": "Shown on the home screen",
    "placeholders": {
      "name": {}
    }
  },
  "files": "{count, plural, one{{count} file} other{{count} files}}",
  "cancel": "Cancel"
}
`;
const ARB_FILES_PL =
  "{count, plural, one{{count} plik} few{{count} pliki} many{{count} plików} other{{count} pliku}}";

const PROPERTIES = `# Shown on the home screen
zeta.title=Hello, {0}!\\nIt''s new
cafe = Caf\\u00e9

! Buttons
cancel = Cancel
`;

const RESX = `<?xml version="1.0" encoding="utf-8"?>
<root>
  <!-- Home screen -->
  <resheader name="resmimetype">
    <value>text/microsoft-resx</value>
  </resheader>
  <data name="Zeta" xml:space="preserve">
    <value>Tom &amp; Ana have {0} "files"</value>
    <comment>Shown on the home screen</comment>
  </data>
  <data name="Cancel" xml:space="preserve">
    <value>Cancel</value>
  </data>
</root>
`;

const FLUENT = `# Shown on the home screen
zeta = Hello, { $name }!
    .title = It's "new"

## Buttons

cancel = Cancel
`;

const JSONC = `{
  // Home screen
  "home": {
    "zeta": "Hello, {name}!",
    "cancel": "Cancel",
  },
}
`;

const CASES: RoundTripCase[] = [
  {
    name: "Android strings.xml",
    filename: "strings.xml",
    content: ANDROID,
    strings: {
      offers: `Don\\'t miss %1$s: \\"two\\" for one\\nTom &amp; Ana`,
      cancel: "Cancel",
      "files.one": "%d file",
      "files.other": "%d files",
      "files.few": "%d files",
      "files.many": "%d files",
    },
    downloads: {
      [FRENCH]: {
        // The apostrophe and quotes are typed as a translator does, without Android's escapes.
        translations: {
          offers: `L'offre "deux" de %1$s\\nTom & Ana`,
          "files.one": "%d fichier",
          "files.other": "%d fichiers",
        },
        filename: "strings-fr-FR.xml",
        check: xmlCheck(
          rewrite(ANDROID, [
            [
              `Don\\'t miss %1$s: \\"two\\" for one\\nTom &amp; Ana`,
              `L\\'offre \\"deux\\" de %1$s\\nTom &amp; Ana`,
            ],
            ["%d file<", "%d fichier<"],
            ["%d files<", "%d fichiers<"],
          ]),
        ),
      },
      [POLISH]: {
        translations: {
          "files.one": "%d plik",
          "files.few": "%d pliki",
          "files.many": "%d plików",
          "files.other": "%d pliku",
        },
        filename: "strings-pl-PL.xml",
        check: xmlCheck(
          rewrite(ANDROID, [
            ["%d file<", "%d plik<"],
            [
              "%d files</item>\n",
              `%d pliku</item>
        <item quantity="few">%d pliki</item>
        <item quantity="many">%d plików</item>
`,
            ],
          ]),
        ),
      },
    },
  },
  {
    name: "Apple .stringsdict",
    filename: "Localizable.stringsdict",
    content: STRINGSDICT,
    strings: {
      "files.count.one": "%d file & folder",
      "files.count.other": "%d files",
      "files.count.few": "%d files",
      "files.count.many": "%d files",
    },
    downloads: {
      [POLISH]: {
        translations: {
          "files.count.one": "%d plik & folder",
          "files.count.few": "%d pliki",
          "files.count.many": "%d plików",
          "files.count.other": "%d pliku",
        },
        filename: "Localizable-pl-PL.stringsdict",
        check: xmlCheck(
          rewrite(STRINGSDICT, [
            ["%d file &amp; folder", "%d plik &amp; folder"],
            [
              "<string>%d files</string>\n",
              `<string>%d pliku</string>
			<key>few</key>
			<string>%d pliki</string>
			<key>many</key>
			<string>%d plików</string>
`,
            ],
          ]),
        ),
      },
    },
  },
  {
    name: "Apple .xcstrings",
    filename: "Localizable.xcstrings",
    content: XCSTRINGS,
    strings: {
      cancel: "Cancel",
      greeting: `Hello, %@!\n"Welcome"`,
    },
    downloads: {
      [FRENCH]: {
        translations: { greeting: `Bonjour, %@ !\n"Bienvenue" l'ami` },
        filename: "Localizable-fr-FR.xcstrings",
        check: (content) => {
          const source = JSON.parse(XCSTRINGS);
          source.strings.greeting.localizations[FRENCH] = {
            stringUnit: { state: "translated", value: `Bonjour, %@ !\n"Bienvenue" l'ami` },
          };
          expect(JSON.parse(content.toString("utf8"))).toEqual(source);
        },
      },
    },
  },
  {
    name: "Flutter ARB",
    filename: "app_en.arb",
    content: ARB,
    strings: {
      zeta: `Hello, {name}!\nIt's "new"`,
      files: "{count, plural, one{{count} file} other{{count} files}}",
      cancel: "Cancel",
    },
    downloads: {
      [POLISH]: {
        translations: { zeta: `Cześć, {name}!\nTo "nowe"`, files: ARB_FILES_PL },
        filename: "app_en-pl-PL.arb",
        check: (content) => {
          const text = content.toString("utf8");
          expect(text).toBe(
            rewrite(ARB, [
              // The locale is written as the project names it.
              [`"en_US"`, `"pl-PL"`],
              [`Hello, {name}!\\nIt's \\"new\\"`, `Cześć, {name}!\\nTo \\"nowe\\"`],
              ["{count, plural, one{{count} file} other{{count} files}}", ARB_FILES_PL],
            ]),
          );
          const [plural] = parseIcu(JSON.parse(text).files);
          expect(Object.keys((plural as { options: object }).options)).toEqual([
            "one",
            "few",
            "many",
            "other",
          ]);
        },
      },
    },
  },
  {
    name: "Java .properties",
    filename: "messages.properties",
    content: PROPERTIES,
    strings: {
      "zeta.title": "Hello, {0}!\nIt''s new",
      cafe: "Café",
      cancel: "Cancel",
    },
    downloads: {
      [FRENCH]: {
        translations: { "zeta.title": "Bonjour, {0} !\nC''est nouveau, été" },
        filename: "messages-fr-FR.properties",
        // A file that spells é as \u00e9 stays ASCII: older Java versions do not read UTF-8 here.
        check: textCheck(
          rewrite(PROPERTIES, [
            ["Hello, {0}!\\nIt''s new", "Bonjour, {0} !\\nC''est nouveau, \\u00E9t\\u00E9"],
          ]),
        ),
      },
    },
  },
  ...([".resx", ".resw"] as const).map((extension): RoundTripCase => ({
    name: `.NET ${extension}`,
    filename: `Resources${extension}`,
    content: RESX,
    strings: {
      Zeta: `Tom & Ana have {0} "files"`,
      Cancel: "Cancel",
    },
    downloads: {
      [FRENCH]: {
        translations: { Zeta: `Tom & Ana ont {0} "fichiers", c'est <tout>` },
        filename: `Resources-fr-FR${extension}`,
        check: xmlCheck(
          rewrite(RESX, [
            [
              `Tom &amp; Ana have {0} "files"`,
              `Tom &amp; Ana ont {0} "fichiers", c'est &lt;tout&gt;`,
            ],
          ]),
        ),
      },
    },
  })),
  {
    name: "Fluent .ftl",
    filename: "messages.ftl",
    content: FLUENT,
    strings: {
      zeta: "Hello, { $name }!",
      "zeta.title": `It's "new"`,
      cancel: "Cancel",
    },
    downloads: {
      [FRENCH]: {
        translations: { zeta: "Bonjour, { $name } !", "zeta.title": `C'est "nouveau"` },
        filename: "messages-fr-FR.ftl",
        check: textCheck(
          rewrite(FLUENT, [
            ["Hello, { $name }!", "Bonjour, { $name } !"],
            [`It's "new"`, `C'est "nouveau"`],
          ]),
        ),
      },
    },
  },
  {
    name: ".jsonc",
    filename: "messages.jsonc",
    content: JSONC,
    strings: { "home.zeta": "Hello, {name}!", "home.cancel": "Cancel" },
    downloads: {
      [FRENCH]: {
        translations: { "home.zeta": "Bonjour, {name} !" },
        filename: "messages-fr-FR.jsonc",
        // The download is plain JSON: comments and trailing commas are not kept.
        check: (content) =>
          expect(JSON.parse(content.toString("utf8"))).toEqual({
            home: { zeta: "Bonjour, {name} !", cancel: "Cancel" },
          }),
      },
    },
  },
  ...(
    [
      [
        ".ini",
        "; Home screen\n[home]\nzeta=Hello, {name}!\ncancel=Cancel\n",
        ["home.zeta", "home.cancel"],
      ],
      [
        ".toml",
        `# Home screen\n[home]\nzeta = "Hello, {name}!"\ncancel = "Cancel"\n`,
        ["home.zeta", "home.cancel"],
      ],
      [
        ".php",
        `<?php\n\n// Home screen\nreturn [\n    'zeta' => 'Hello, {name}!',\n    'cancel' => 'Cancel',\n];\n`,
        ["zeta", "cancel"],
      ],
      [
        ".js",
        `// Home screen\nexport default {\n  zeta: "Hello, {name}!",\n  cancel: "Cancel",\n};\n`,
        ["zeta", "cancel"],
      ],
      [
        ".xml",
        `<?xml version="1.0" encoding="UTF-8"?>\n<locale>\n  <!-- Home screen -->\n  <message key="zeta">Hello, {name}!</message>\n  <message key="cancel">Cancel</message>\n</locale>\n`,
        ["zeta", "cancel"],
      ],
      [
        ".svg",
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40">\n  <!-- Home screen -->\n  <text id="zeta" x="0" y="15">Hello, {name}!</text>\n  <text id="cancel" x="0" y="35">Cancel</text>\n</svg>\n`,
        ["svg.0001", "svg.0002"],
      ],
      [
        ".liquid",
        `{% comment %}Home screen{% endcomment %}\n<h1 class="big">Hello, {name}!</h1>\n{% if shop %}<p>Cancel</p>{% endif %}\n`,
        // The keys are hashes of the text.
        ["liquid.48e1645a3bf4c08f", "liquid.19766ed6ccb2f4a3"],
      ],
    ] as const
  ).map(([extension, content, [zeta, cancel]]): RoundTripCase => ({
    name: extension,
    filename: `messages${extension}`,
    content,
    strings: {
      [zeta]: "Hello, {name}!",
      [cancel]: "Cancel",
    },
    downloads: {
      [FRENCH]: {
        translations: { [zeta]: "Bonjour, {name} !" },
        filename: `messages-fr-FR${extension}`,
        check: textCheck(rewrite(content, [["Hello, {name}!", "Bonjour, {name} !"]])),
      },
    },
  })),
];

describe("round trips of app files", () => {
  useE2eBrowser();

  // @journey files.format.apps
  it.each(CASES)("$name", checkRoundTrip, ROUND_TRIP_TIMEOUT_MS);
});
