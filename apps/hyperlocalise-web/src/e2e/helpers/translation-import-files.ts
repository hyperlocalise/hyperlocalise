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
 *
 * Source files and finished translations of them, as a team brings them from another tool.
 *
 * Each translated file has the layout of its source, so the file the app writes from the imported
 * translations must equal it.
 */
import * as XLSX from "xlsx";

import { delimitedText, FRENCH, POLISH, rewrite } from "./file-round-trip";

export type TranslationImportCase = {
  name: string;
  /** The source file, named as teams name it. */
  source: { filename: string; content: string | Buffer };
  locale: string;
  /** The translated file. It keeps the source's name where the format's tools do. */
  translated: { filename: string; content: string | Buffer };
  /** The translations the import must save, by string key. */
  translations: Record<string, string>;
};

const ANDROID = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <!-- Shown on the home screen -->
    <string name="offers">Don\\'t miss %1$s: \\"two\\" for one\\nTom &amp; Ana</string>
    <string name="promo">Save <b>half</b> today</string>
    <plurals name="files">
        <item quantity="one">%d file</item>
        <item quantity="other">%d files</item>
    </plurals>
</resources>
`;

const STRINGS = `/* Shown on the home screen */
"greeting" = "Hello, %@!\\n\\"Welcome\\" back";

// Buttons
"sign.out" = "Sign out";
`;

const STRINGSDICT = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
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

const ARB = `{
  "@@locale": "en-US",
  "greeting": "Hello, {name}!\\nIt's \\"new\\"",
  "@greeting": {
    "description": "Shown on the home screen",
    "placeholders": {
      "name": {}
    }
  },
  "files": "{count, plural, one{{count} file} other{{count} files}}"
}
`;

const PO = `msgid ""
msgstr ""
"Language: en_US\\n"
"Content-Type: text/plain; charset=UTF-8\\n"
"Plural-Forms: nplurals=2; plural=(n != 1);\\n"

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

msgid "Sign out"
msgstr ""
`;

const YAML = `# Shown on the home screen
home:
  greeting: "Hello, {name}!"
  steps:
    - Upload
    - Translate
  sign_out: Sign out
`;

/** A Rails file: the language is the file's first key. */
const RAILS_YAML = `en-US:
  home:
    greeting: "Hello, %{name}!"
    files:
      one: "%{count} file"
      other: "%{count} files"
`;

const PROPERTIES = `# Shown on the home screen
home.greeting=Hello, {0}!\\nIt''s new
cafe = Caf\\u00e9 menu
`;

const RESX = `<?xml version="1.0" encoding="utf-8"?>
<root>
  <resheader name="resmimetype">
    <value>text/microsoft-resx</value>
  </resheader>
  <data name="Files" xml:space="preserve">
    <value>Tom &amp; Ana have {0} "files"</value>
    <comment>Shown on the home screen</comment>
  </data>
  <data name="SignOut" xml:space="preserve">
    <value>Sign out</value>
  </data>
</root>
`;

const FLUENT = `# Shown on the home screen
greeting = Hello, { $name }!
    .title = It's "new"

## Buttons

sign-out = Sign out
`;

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
        <source>Sign out</source>
        <translation type="unfinished"></translation>
    </message>
</context>
</TS>
`;

/** A cell with a comma, quotes and a line break. */
const GREETING = 'Hello, "Tom"\nand {name}';
const GREETING_FR = 'Bonjour, "Tom"\net {name}';

function workbook(rows: readonly (readonly string[])[]): Buffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet(rows.map((row) => [...row])),
    "Strings",
  );
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

const LANGUAGE_ROWS = (greeting: string, signOut: string) => [
  ["key", "en-US", "fr-FR", "de-DE"],
  ["greeting", GREETING, greeting, "Hallo"],
  ["sign_out", "Sign out", signOut, "Abmelden"],
];

export const TRANSLATION_IMPORT_CASES: TranslationImportCase[] = [
  {
    name: "Android strings.xml",
    source: { filename: "strings.xml", content: ANDROID },
    locale: FRENCH,
    translated: {
      filename: "strings.xml",
      content: rewrite(ANDROID, [
        [
          `Don\\'t miss %1$s: \\"two\\" for one\\nTom &amp; Ana`,
          `L\\'offre \\"deux\\" de %1$s\\nTom &amp; Ana`,
        ],
        ["Save <b>half</b> today", "Moitié <b>prix</b> aujourd\\'hui"],
        ["%d file<", "%d fichier<"],
        ["%d files<", "%d fichiers<"],
      ]),
    },
    translations: {
      // Android's escapes and tags are part of a string's text.
      offers: `L\\'offre \\"deux\\" de %1$s\\nTom &amp; Ana`,
      promo: "Moitié <b>prix</b> aujourd\\'hui",
      "files.one": "%d fichier",
      "files.other": "%d fichiers",
    },
  },
  {
    name: "Android strings.xml with Polish plurals",
    source: { filename: "strings.xml", content: ANDROID },
    locale: POLISH,
    translated: {
      filename: "strings.xml",
      content: rewrite(ANDROID, [
        [`Don\\'t miss %1$s: \\"two\\" for one\\nTom &amp; Ana`, `Oferta %1$s\\nTom &amp; Ana`],
        ["Save <b>half</b> today", "Dziś <b>połowa</b> ceny"],
        ["%d file<", "%d plik<"],
        [
          "%d files</item>\n",
          `%d pliku</item>
        <item quantity="few">%d pliki</item>
        <item quantity="many">%d plików</item>
`,
        ],
      ]),
    },
    translations: {
      offers: "Oferta %1$s\\nTom &amp; Ana",
      promo: "Dziś <b>połowa</b> ceny",
      "files.one": "%d plik",
      "files.few": "%d pliki",
      "files.many": "%d plików",
      "files.other": "%d pliku",
    },
  },
  {
    name: "Apple .strings",
    source: { filename: "Localizable.strings", content: STRINGS },
    locale: FRENCH,
    translated: {
      filename: "Localizable.strings",
      content: rewrite(STRINGS, [
        [`Hello, %@!\\n\\"Welcome\\" back`, `Bonjour, %@ !\\nC'est \\"nouveau\\"`],
        [`"Sign out"`, `"Se déconnecter"`],
      ]),
    },
    translations: {
      greeting: `Bonjour, %@ !\nC'est "nouveau"`,
      "sign.out": "Se déconnecter",
    },
  },
  {
    name: "Apple .stringsdict",
    source: { filename: "Localizable.stringsdict", content: STRINGSDICT },
    locale: FRENCH,
    translated: {
      filename: "Localizable.stringsdict",
      content: rewrite(STRINGSDICT, [
        ["%d file &amp; folder", "%d fichier &amp; dossier"],
        ["%d files", "%d fichiers"],
      ]),
    },
    translations: {
      "files.count.one": "%d fichier & dossier",
      "files.count.other": "%d fichiers",
    },
  },
  {
    name: "Apple .stringsdict with Polish plurals",
    source: { filename: "Localizable.stringsdict", content: STRINGSDICT },
    locale: POLISH,
    translated: {
      filename: "Localizable.stringsdict",
      content: rewrite(STRINGSDICT, [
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
    },
    translations: {
      "files.count.one": "%d plik & folder",
      "files.count.few": "%d pliki",
      "files.count.many": "%d plików",
      "files.count.other": "%d pliku",
    },
  },
  {
    name: "Flutter ARB",
    source: { filename: "app_en.arb", content: ARB },
    locale: FRENCH,
    translated: {
      filename: "app_fr.arb",
      content: rewrite(ARB, [
        [`"en-US"`, `"fr-FR"`],
        [`Hello, {name}!\\nIt's \\"new\\"`, `Bonjour, {name} !\\nC'est \\"nouveau\\"`],
        ["one{{count} file} other{{count} files}", "one{{count} fichier} other{{count} fichiers}"],
      ]),
    },
    translations: {
      greeting: `Bonjour, {name} !\nC'est "nouveau"`,
      files: "{count, plural, one{{count} fichier} other{{count} fichiers}}",
    },
  },
  {
    name: "Flutter ARB with Polish plurals",
    source: { filename: "app_en.arb", content: ARB },
    locale: POLISH,
    translated: {
      filename: "app_pl.arb",
      content: rewrite(ARB, [
        [`"en-US"`, `"pl-PL"`],
        [`Hello, {name}!\\nIt's \\"new\\"`, `Cześć, {name}!\\nTo \\"nowe\\"`],
        [
          "one{{count} file} other{{count} files}",
          "one{{count} plik} few{{count} pliki} many{{count} plików} other{{count} pliku}",
        ],
      ]),
    },
    translations: {
      greeting: `Cześć, {name}!\nTo "nowe"`,
      files:
        "{count, plural, one{{count} plik} few{{count} pliki} many{{count} plików} other{{count} pliku}}",
    },
  },
  {
    name: "gettext .po",
    source: { filename: "messages.po", content: PO },
    locale: FRENCH,
    translated: {
      filename: "fr.po",
      content: rewrite(PO, [
        ["en_US", "fr_FR"],
        ["plural=(n != 1);", "plural=(n > 1);"],
        [`\\"%s\\"\\n"\nmsgstr ""`, `\\"%s\\"\\n"\nmsgstr "Bonjour, \\"%s\\"\\n"`],
        [`msgstr[0] ""\nmsgstr[1] ""\n`, `msgstr[0] "%d fichier"\nmsgstr[1] "%d fichiers"\n`],
        [`"Sign out"\nmsgstr ""`, `"Sign out"\nmsgstr "Se déconnecter"`],
      ]),
    },
    translations: {
      // Keys are saved without the line break this msgid ends in.
      'home||Hello, "%s"': 'Bonjour, "%s"\n',
      "%d file||one": "%d fichier",
      "%d file||other": "%d fichiers",
      "Sign out": "Se déconnecter",
    },
  },
  {
    name: "gettext .po with Polish plurals",
    source: { filename: "messages.po", content: PO },
    locale: POLISH,
    translated: {
      filename: "pl.po",
      content: rewrite(PO, [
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
        [`"Sign out"\nmsgstr ""`, `"Sign out"\nmsgstr "Wyloguj się"`],
      ]),
    },
    translations: {
      'home||Hello, "%s"': 'Cześć, "%s"\n',
      "%d file||one": "%d plik",
      "%d file||few": "%d pliki",
      "%d file||many": "%d plików",
      "%d file||other": "%d pliku",
      "Sign out": "Wyloguj się",
    },
  },
  {
    name: "YAML",
    source: { filename: "messages.yaml", content: YAML },
    locale: FRENCH,
    translated: {
      filename: "messages.fr.yaml",
      content: rewrite(YAML, [
        ["Hello, {name}!", "Bonjour, {name} !"],
        ["- Upload", "- Envoyer"],
        ["- Translate", "- Traduire"],
        ["sign_out: Sign out", "sign_out: Se déconnecter"],
      ]),
    },
    translations: {
      "home.greeting": "Bonjour, {name} !",
      "home.steps[0]": "Envoyer",
      "home.steps[1]": "Traduire",
      "home.sign_out": "Se déconnecter",
    },
  },
  {
    name: "Rails YAML",
    source: { filename: "en-US.yml", content: RAILS_YAML },
    locale: FRENCH,
    translated: {
      filename: "fr-FR.yml",
      content: rewrite(RAILS_YAML, [
        ["en-US:", "fr-FR:"],
        ["Hello, %{name}!", "Bonjour, %{name} !"],
        [`"%{count} file"`, `"%{count} fichier"`],
        [`"%{count} files"`, `"%{count} fichiers"`],
      ]),
    },
    translations: {
      "en-US.home.greeting": "Bonjour, %{name} !",
      "en-US.home.files.one": "%{count} fichier",
      "en-US.home.files.other": "%{count} fichiers",
    },
  },
  {
    name: "Rails YAML with Polish plurals",
    source: { filename: "en-US.yml", content: RAILS_YAML },
    locale: POLISH,
    translated: {
      filename: "pl-PL.yml",
      content: rewrite(RAILS_YAML, [
        ["en-US:", "pl-PL:"],
        ["Hello, %{name}!", "Cześć, %{name}!"],
        [`"%{count} file"`, `"%{count} plik"`],
        [
          `other: "%{count} files"`,
          `few: "%{count} pliki"
      many: "%{count} plików"
      other: "%{count} pliku"`,
        ],
      ]),
    },
    translations: {
      "en-US.home.greeting": "Cześć, %{name}!",
      "en-US.home.files.one": "%{count} plik",
      "en-US.home.files.few": "%{count} pliki",
      "en-US.home.files.many": "%{count} plików",
      "en-US.home.files.other": "%{count} pliku",
    },
  },
  {
    name: "Java .properties",
    source: { filename: "messages.properties", content: PROPERTIES },
    locale: FRENCH,
    translated: {
      filename: "messages_fr.properties",
      content: rewrite(PROPERTIES, [
        ["Hello, {0}!\\nIt''s new", "Bonjour, {0} !\\nC''est nouveau, \\u00E9t\\u00E9"],
        ["Caf\\u00e9 menu", "Menu du caf\\u00E9"],
      ]),
    },
    translations: {
      "home.greeting": "Bonjour, {0} !\nC''est nouveau, été",
      cafe: "Menu du café",
    },
  },
  {
    name: ".NET .resx",
    source: { filename: "Resources.resx", content: RESX },
    locale: FRENCH,
    translated: {
      filename: "Resources.fr.resx",
      content: rewrite(RESX, [
        [`Tom &amp; Ana have {0} "files"`, `Tom &amp; Ana ont {0} "fichiers", c'est &lt;tout&gt;`],
        ["<value>Sign out</value>", "<value>Se déconnecter</value>"],
      ]),
    },
    translations: {
      Files: `Tom & Ana ont {0} "fichiers", c'est <tout>`,
      SignOut: "Se déconnecter",
    },
  },
  {
    name: "Fluent .ftl",
    source: { filename: "messages.ftl", content: FLUENT },
    locale: FRENCH,
    translated: {
      filename: "messages.ftl",
      content: rewrite(FLUENT, [
        ["Hello, { $name }!", "Bonjour, { $name } !"],
        [`It's "new"`, `C'est "nouveau"`],
        ["sign-out = Sign out", "sign-out = Se déconnecter"],
      ]),
    },
    translations: {
      greeting: "Bonjour, { $name } !",
      "greeting.title": `C'est "nouveau"`,
      "sign-out": "Se déconnecter",
    },
  },
  {
    name: "Qt Linguist .ts",
    source: { filename: "app.ts", content: QT },
    locale: FRENCH,
    translated: {
      filename: "app_fr.ts",
      content: rewrite(QT, [
        [
          `home screen</comment>\n        <translation type="unfinished"></translation>`,
          `home screen</comment>\n        <translation>Tom &amp; Ana ont %1 fichiers</translation>`,
        ],
        [
          `Sign out</source>\n        <translation type="unfinished"></translation>`,
          `Sign out</source>\n        <translation>Se déconnecter</translation>`,
        ],
      ]),
    },
    translations: {
      "Home|Tom & Ana have %1 files|Shown on the home screen": "Tom & Ana ont %1 fichiers",
      "Home|Sign out": "Se déconnecter",
    },
  },
  ...(
    [
      [".csv", ","],
      [".tsv", "\t"],
    ] as const
  ).flatMap(([extension, separator]): TranslationImportCase[] => [
    {
      name: `${extension} with keys and values`,
      source: {
        filename: `messages${extension}`,
        content: delimitedText(
          [
            ["key", "value", "comment"],
            ["greeting", GREETING, "Shown on the home screen"],
            ["sign_out", "Sign out", ""],
          ],
          separator,
        ),
      },
      locale: FRENCH,
      translated: {
        filename: `messages.fr${extension}`,
        content: delimitedText(
          [
            ["key", "value", "comment"],
            ["greeting", GREETING_FR, "Shown on the home screen"],
            ["sign_out", "Se déconnecter", ""],
          ],
          separator,
        ),
      },
      translations: { greeting: GREETING_FR, sign_out: "Se déconnecter" },
    },
    {
      name: `${extension} with a column for each language`,
      source: {
        filename: `messages${extension}`,
        content: delimitedText(LANGUAGE_ROWS("", ""), separator),
      },
      locale: FRENCH,
      translated: {
        filename: `messages${extension}`,
        content: delimitedText(LANGUAGE_ROWS(GREETING_FR, "Se déconnecter"), separator),
      },
      translations: { greeting: GREETING_FR, sign_out: "Se déconnecter" },
    },
  ]),
  {
    name: "Excel workbook with a column for each language",
    source: { filename: "strings.xlsx", content: workbook(LANGUAGE_ROWS("", "")) },
    locale: FRENCH,
    translated: {
      filename: "strings.xlsx",
      content: workbook(LANGUAGE_ROWS(GREETING_FR, "Se déconnecter")),
    },
    translations: { greeting: GREETING_FR, sign_out: "Se déconnecter" },
  },
];

/** French files with one string more than their source, such as one the source dropped. */
export const EXTRA_KEY_CASES: TranslationImportCase[] = [
  {
    name: "Android strings.xml",
    source: {
      filename: "strings.xml",
      content: `<resources>\n    <string name="save">Save</string>\n</resources>\n`,
    },
    locale: FRENCH,
    translated: {
      filename: "strings.xml",
      content: `<resources>\n    <string name="save">Enregistrer</string>\n    <string name="old">Ancien</string>\n</resources>\n`,
    },
    translations: { save: "Enregistrer" },
  },
  {
    name: "gettext .po",
    source: { filename: "messages.po", content: `msgid "Save"\nmsgstr ""\n` },
    locale: FRENCH,
    translated: {
      filename: "fr.po",
      content: `msgid "Save"\nmsgstr "Enregistrer"\n\nmsgid "Old"\nmsgstr "Ancien"\n`,
    },
    translations: { Save: "Enregistrer" },
  },
  {
    name: ".csv",
    source: { filename: "messages.csv", content: "key,value\nsave,Save\n" },
    locale: FRENCH,
    translated: {
      filename: "messages.fr.csv",
      content: "key,value\nsave,Enregistrer\nold,Ancien\n",
    },
    translations: { save: "Enregistrer" },
  },
];

const UNFINISHED_PO_SOURCE = `msgid "Save"
msgstr ""

msgid "Help"
msgstr ""

msgid "Cancel"
msgstr ""

msgid "%d file"
msgid_plural "%d files"
msgstr[0] ""
msgstr[1] ""
`;

/** A catalog still being translated: a fuzzy entry, an empty one and a plural with one form. */
export const UNFINISHED_PO: TranslationImportCase = {
  name: "unfinished gettext .po",
  source: { filename: "messages.po", content: UNFINISHED_PO_SOURCE },
  locale: FRENCH,
  translated: {
    filename: "fr.po",
    content: rewrite(UNFINISHED_PO_SOURCE, [
      [`"Save"\nmsgstr ""`, `"Save"\nmsgstr "Enregistrer"`],
      // gettext's guess from a similar string. The product reads it as any other translation.
      [`msgid "Help"\nmsgstr ""`, `#, fuzzy\nmsgid "Help"\nmsgstr "Aider"`],
      [`msgstr[0] ""`, `msgstr[0] "%d fichier"`],
    ]),
  },
  translations: { Save: "Enregistrer", Help: "Aider", "%d file||one": "%d fichier" },
};
