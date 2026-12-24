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
/**
 * Text files as other tools save them: UTF-16 from Xcode, a byte order mark or Windows line endings
 * from Excel and Windows editors, and ISO-8859-1 from Java.
 *
 * Each file has the same two strings and some text that nobody translates, such as a comment. `write`
 * makes both the source file and the file a download must equal, byte for byte.
 */

/** The two strings of every file. */
export type FileTexts = {
  /** The string a person translates. */
  save: string;
  /** The string AI translates. */
  party: string;
};

export type EncodedFile = {
  name: string;
  filename: string;
  /** The translated file's name in French. */
  frenchFilename: string;
  /** The source file has no translations. A string left out of them has none. */
  write: (texts: FileTexts, translations?: Partial<FileTexts>) => Buffer<ArrayBuffer>;
};

export const SOURCE_TEXTS: FileTexts = {
  save: "Save the café",
  // An emoji, an accent written as a letter of its own, and a character outside the basic plane.
  party: "Party 🎉 cafe\u0301 𠮷",
};

const BYTE_ORDER_MARK = "\uFEFF";

export const withByteOrderMark = (text: string) => Buffer.from(BYTE_ORDER_MARK + text, "utf8");

export const windowsLines = (text: string) => text.replaceAll("\n", "\r\n");

/** UTF-16 with a byte order mark, as Xcode and `genstrings` save it. */
export function utf16(text: string, endian: "little" | "big") {
  const content = Buffer.from(BYTE_ORDER_MARK + text, "utf16le");
  return endian === "little" ? content : content.swap16();
}

/** The non-ASCII characters of a Java properties value, as `native2ascii` writes them. */
function javaEscapes(text: string) {
  return text.replace(
    /[^\0-\x7f]/g,
    (unit) => `\\u${unit.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`,
  );
}

/** The texts a file of one language shows: its translations, or the source text without one. */
const shown = (texts: FileTexts, translations: Partial<FileTexts> = {}): FileTexts => ({
  ...texts,
  ...translations,
});

export const stringsText = ({ save, party }: FileTexts) =>
  `/* Écran d’accueil */\n"save" = "${save}";\n\n// Fête 🎊\n"party" = "${party}";\n`;

export const jsonText = ({ save, party }: FileTexts) =>
  `{\n  "save": "${save}",\n  "party": "${party}"\n}\n`;

const csvText = ({ save, party }: FileTexts) =>
  `key,value,comment\nsave,${save},"Écran, d’accueil"\nparty,${party},\n`;

const yamlText = ({ save, party }: FileTexts) =>
  `# Écran d’accueil\nsave: ${save}\n# Fête 🎊\nparty: "${party}"\n`;

const markdownText = ({ save, party }: FileTexts) =>
  `${save}\n\n\`\`\`sh\necho "déjà vu"\n\`\`\`\n\n${party}\n`;

const PO_HEADER = `msgid ""\nmsgstr ""\n"Content-Type: text/plain; charset=UTF-8\\n"\n`;
/** The lines a French catalog's header gets. */
const PO_FRENCH_HEADER = `"Language: fr_FR\\n"\n"Plural-Forms: nplurals=2; plural=(n > 1);\\n"\n`;

/** A catalog's messages. One without a translation stays empty, so gettext shows its msgid. */
const poMessages = (texts: FileTexts, translations: Partial<FileTexts> = {}) =>
  `#. Écran d’accueil\nmsgid "${texts.save}"\nmsgstr "${translations.save ?? ""}"\n\n` +
  `msgid "${texts.party}"\nmsgstr "${translations.party ?? ""}"\n`;

export const ENCODED_FILES: EncodedFile[] = [
  {
    name: ".strings in UTF-16 LE",
    filename: "Localizable.strings",
    frenchFilename: "Localizable-fr-FR.strings",
    write: (...texts) => utf16(stringsText(shown(...texts)), "little"),
  },
  {
    name: ".strings in UTF-16 BE",
    filename: "Localizable.strings",
    frenchFilename: "Localizable-fr-FR.strings",
    write: (...texts) => utf16(stringsText(shown(...texts)), "big"),
  },
  {
    name: "JSON with a byte order mark",
    filename: "messages.json",
    frenchFilename: "messages-fr-FR.json",
    write: (...texts) => withByteOrderMark(jsonText(shown(...texts))),
  },
  {
    // What Excel saves as "CSV UTF-8": it has both.
    name: "CSV with a byte order mark and Windows line endings",
    filename: "messages.csv",
    frenchFilename: "messages-fr-FR.csv",
    write: (...texts) => withByteOrderMark(windowsLines(csvText(shown(...texts)))),
  },
  {
    name: "PO with a byte order mark",
    filename: "messages.po",
    frenchFilename: "messages-fr-FR.po",
    write: (texts, translations) =>
      withByteOrderMark(
        `${PO_HEADER}${translations ? PO_FRENCH_HEADER : ""}\n${poMessages(texts, translations)}`,
      ),
  },
  {
    // The mark is on the line of the first message, which must not get lost with it.
    name: "PO with a byte order mark and no header",
    filename: "messages.po",
    frenchFilename: "messages-fr-FR.po",
    write: (...texts) => withByteOrderMark(poMessages(...texts)),
  },
  {
    name: ".properties in ISO-8859-1",
    filename: "messages.properties",
    frenchFilename: "messages-fr-FR.properties",
    write: (texts, translations = {}) => {
      // An accent already in the file is one byte. ISO-8859-1 has no emoji, so those are escaped.
      const save = translations.save === undefined ? texts.save : javaEscapes(translations.save);
      const party = javaEscapes(translations.party ?? texts.party);
      return Buffer.from(`# Écran d'accueil\nsave=${save}\n\nparty = ${party}\n`, "latin1");
    },
  },
  {
    name: "JSON with Windows line endings",
    filename: "messages.json",
    frenchFilename: "messages-fr-FR.json",
    write: (...texts) => Buffer.from(windowsLines(jsonText(shown(...texts)))),
  },
  {
    name: "YAML with Windows line endings",
    filename: "messages.yaml",
    frenchFilename: "messages-fr-FR.yaml",
    write: (...texts) => Buffer.from(windowsLines(yamlText(shown(...texts)))),
  },
  {
    name: "Markdown with Windows line endings",
    filename: "guide.md",
    frenchFilename: "guide-fr-FR.md",
    write: (...texts) => Buffer.from(windowsLines(markdownText(shown(...texts)))),
  },
];

/** A CSV with accents, as Excel for Windows saves its plain "CSV" type: Windows-1252. */
export function windows1252Csv(rows: readonly (readonly string[])[]) {
  // The two encodings agree on accented letters.
  return Buffer.from(windowsLines(`${rows.map((row) => row.join(",")).join("\n")}\n`), "latin1");
}
