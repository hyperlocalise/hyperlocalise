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

/** Formats that carry translations next to their source text. */
export type BilingualFileFormat = "xliff" | "xcstrings";

/** One target locale a file carries, as the file writes it. */
export type BilingualFileTarget = {
  /** Null when an XLIFF file has translations but names no target locale. */
  locale: string | null;
  /** Units with translated text in this locale. */
  translatedUnits: number;
};

/** What a bilingual or multilingual file says about itself, read before it is uploaded. */
export type BilingualFileSummary = {
  format: BilingualFileFormat;
  sourceLocale: string | null;
  /** Translation units (XLIFF) or strings (xcstrings). */
  totalUnits: number;
  /** XLIFF carries one target; a String Catalog can carry many. */
  targets: BilingualFileTarget[];
};

const XLIFF_EXTENSIONS = new Set(["xlf", "xliff", "xlif"]);
/**
 * Files of desktop CAT tools: Trados Studio's .sdlxliff and memoQ's .mqxliff, which .mqxlz holds in
 * a zip. They are XLIFF 1.2 with a status and a lock on each segment, and go-svc reads them.
 */
const BILINGUAL_DOCUMENT_EXTENSIONS = new Set(["sdlxliff", "mqxliff", "mqxlz"]);
/** Larger files are not read in the browser; they upload without the bilingual option. */
const MAX_INSPECTED_FILE_BYTES = 20 * 1024 * 1024;
/** Enough of an XLIFF file to hold its `<xliff>` and first `<file>` tags. */
const XLIFF_HEADER_BYTES = 64 * 1024;

function extensionOf(filename: string) {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1).toLowerCase();
}

export function isXliffFilename(filename: string) {
  return XLIFF_EXTENSIONS.has(extensionOf(filename));
}

export function isBilingualDocumentFilename(filename: string) {
  return BILINGUAL_DOCUMENT_EXTENSIONS.has(extensionOf(filename));
}

/** The XLIFF text of a Trados or memoQ file, or null for a zip without a memoQ document. */
async function readBilingualDocumentText(file: File): Promise<string | null> {
  if (extensionOf(file.name) !== "mqxlz") return file.text();
  const { default: JSZip } = await import("jszip");
  const archive = await JSZip.loadAsync(await file.arrayBuffer());
  const [document] = archive.file(/\.mqxliff$/i);
  return document ? document.async("string") : null;
}

/** An optional namespace prefix, as in `<xlf:source>`. */
const XML_PREFIX = String.raw`(?:[\w.-]+:)?`;
/** A start tag's attributes; quoted values may hold `>`, which XML allows. */
const XML_ATTRIBUTES = String.raw`(?:[^>"']|"[^"]*"|'[^']*')*`;

function xmlStartTag(name: string) {
  return new RegExp(`<${XML_PREFIX}${name}\\b${XML_ATTRIBUTES}>`, "i");
}

function readAttribute(tag: string | undefined, name: string) {
  if (!tag) return null;
  const match = new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`).exec(tag);
  const value = match?.[2]?.trim();
  return value ? value : null;
}

const XLIFF_UNIT_PARTS = new RegExp(
  [
    // The self-closing form is a whole alternative of its own, tried before the paired form.
    // Inside one alternative (`ATTRS(?:\/>|>...)`) the attribute pattern swallows the `/`, so
    // the `>` branch matches first and runs on to the next element's closing tag.
    String.raw`(?<suggestion><${XML_PREFIX}(?:alt-trans|matches)\b${XML_ATTRIBUTES}\/>|<${XML_PREFIX}(?:alt-trans|matches)\b${XML_ATTRIBUTES}>[\s\S]*?<\/${XML_PREFIX}(?:alt-trans|matches)>)`,
    String.raw`(?<source><${XML_PREFIX}source\b${XML_ATTRIBUTES}>)`,
    // An empty <target/> counts as untranslated.
    String.raw`<${XML_PREFIX}target\b${XML_ATTRIBUTES}\/>`,
    String.raw`<${XML_PREFIX}target\b${XML_ATTRIBUTES}>(?<target>[\s\S]*?)<\/${XML_PREFIX}target>`,
  ].join("|"),
  "gi",
);

function readXliffSourceLocale(text: string) {
  return (
    readAttribute(xmlStartTag("xliff").exec(text)?.[0], "srcLang") ??
    readAttribute(xmlStartTag("file").exec(text)?.[0], "source-language")
  );
}

/**
 * Reads the locales and how many units are translated from XLIFF 1.2 or 2.x text. Returns null
 * when the text is not XLIFF. Reads tags only, so it stays cheap on large files.
 */
export function inspectBilingualXliff(text: string): BilingualFileSummary | null {
  const root = xmlStartTag("xliff").exec(text)?.[0];
  if (!root) return null;

  // XLIFF 1.2 names locales on each <file>; 2.x names them on the root.
  const fileTag = xmlStartTag("file").exec(text)?.[0];
  const sourceLocale = readXliffSourceLocale(text);
  const targetLocale = readAttribute(root, "trgLang") ?? readAttribute(fileTag, "target-language");

  let totalUnits = 0;
  let translatedUnits = 0;
  for (const match of text.matchAll(XLIFF_UNIT_PARTS)) {
    // Suggested matches (1.2 <alt-trans>, 2.x <mtc:matches>) carry their own source and target.
    if (match.groups?.suggestion !== undefined) continue;
    if (match.groups?.source !== undefined) {
      totalUnits += 1;
      continue;
    }
    // Any text or inline code counts as a translation: a placeholder with no words still does.
    if (match.groups?.target?.trim()) translatedUnits += 1;
  }

  const targets =
    targetLocale || translatedUnits > 0 ? [{ locale: targetLocale, translatedUnits }] : [];
  return { format: "xliff", sourceLocale, totalUnits, targets };
}

/** The parts of a Trados unit that hold segments, and a memoQ segment's earlier versions. */
const SEGMENTED_PARTS = new RegExp(
  String.raw`<${XML_PREFIX}(?<part>seg-source|target)\b${XML_ATTRIBUTES}(?<!\/)>(?<content>[\s\S]*?)<\/${XML_PREFIX}\k<part>>`,
  "gi",
);
const SEGMENT_MARKERS = new RegExp(
  String.raw`<${XML_PREFIX}mrk\b(?=${XML_ATTRIBUTES}\smtype="seg")${XML_ATTRIBUTES}>(?<empty>\s*<\/${XML_PREFIX}mrk>)?`,
  "gi",
);
const MEMOQ_HISTORY = new RegExp(
  String.raw`<(${XML_PREFIX}historical-unit)\b${XML_ATTRIBUTES}>[\s\S]*?<\/\1\s*>`,
  "gi",
);

/**
 * Reads a Trados or memoQ file's locales and segments. Unlike {@link inspectBilingualXliff}, a
 * Trados unit counts once for each segment in it, and memoQ's earlier versions do not count.
 */
export function inspectBilingualDocument(text: string): BilingualFileSummary | null {
  const summary = inspectBilingualXliff(text.replace(MEMOQ_HISTORY, ""));
  if (!summary || !/<(?:[\w.-]+:)?seg-source\b/i.test(text)) return summary;

  let totalUnits = 0;
  let translatedUnits = 0;
  for (const { groups } of text.matchAll(SEGMENTED_PARTS)) {
    for (const marker of groups!.content!.matchAll(SEGMENT_MARKERS)) {
      if (groups!.part!.toLowerCase() === "seg-source") totalUnits += 1;
      else if (!marker[0].endsWith("/>") && !marker.groups!.empty) translatedUnits += 1;
    }
  }
  const locale = summary.targets[0]?.locale ?? null;
  return {
    ...summary,
    totalUnits,
    targets: locale || translatedUnits > 0 ? [{ locale, translatedUnits }] : [],
  };
}

/** Comments and CDATA are matched first, so a `<target>` written inside one is left alone. */
const XLIFF_TARGETS = new RegExp(
  [
    String.raw`(?<text><!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>)`,
    String.raw`<${XML_PREFIX}target\b${XML_ATTRIBUTES}\/>`,
    // CDATA inside a target may hold a closing tag of its own.
    String.raw`<${XML_PREFIX}target\b${XML_ATTRIBUTES}>(?:<!\[CDATA\[[\s\S]*?\]\]>|(?!<!\[CDATA\[)[\s\S])*?<\/${XML_PREFIX}target\s*>`,
  ].join("|"),
  "gi",
);

/**
 * An XLIFF file without its translations. `hl entries` reads a unit's `<target>` before its
 * `<source>`, which is right for a translation file; a source file must give its source text.
 */
export function removeXliffTargets(content: Uint8Array): Buffer {
  // latin1 keeps every byte as it is, whatever the file's encoding. A workflow step can get a
  // plain Uint8Array, whose toString is not a Buffer's.
  const text = Buffer.from(content).toString("latin1");
  const withoutTargets = text.replace(XLIFF_TARGETS, (match, kept: string | undefined) =>
    kept === undefined ? "" : match,
  );
  return Buffer.from(withoutTargets, "latin1");
}

const XML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

const MAX_CODE_POINT = 0x10ffff;

function decodeXmlAttribute(value: string) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (entity, body: string) => {
    if (!body.startsWith("#")) return XML_ENTITIES[body] ?? entity;
    const hex = body[1] === "x" || body[1] === "X";
    const codePoint = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
    // A malformed file can name a code point that does not exist; keep it as written.
    return codePoint <= MAX_CODE_POINT ? String.fromCodePoint(codePoint) : entity;
  });
}

function readDecodedAttribute(tag: string, name: string) {
  const value = readAttribute(tag, name);
  return value ? decodeXmlAttribute(value).trim() || null : null;
}

/**
 * Maps each XLIFF unit's `id` to its `name` (XLIFF 2.x) or `resname` (1.2) when both are set
 * and differ. Units are read by `id`, but tools such as Crowdin write their own ids there and
 * keep the source key in `name`, so an import tries the name when the id is not a source key.
 */
export function xliffUnitKeyAliases(text: string): Record<string, string> {
  const aliases: Record<string, string> = {};
  const unitTag = new RegExp(`<${XML_PREFIX}(?:unit|trans-unit)\\b${XML_ATTRIBUTES}>`, "gi");
  for (const match of text.matchAll(unitTag)) {
    const tag = match[0];
    const id = readDecodedAttribute(tag, "id");
    const alias = readDecodedAttribute(tag, "name") ?? readDecodedAttribute(tag, "resname");
    if (id && alias && alias !== id && !(id in aliases)) aliases[id] = alias;
  }
  return aliases;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A String Catalog localization has text in its string unit or in any of its variations. */
function hasXcstringsValue(localization: unknown): boolean {
  if (!isRecord(localization)) return false;
  const unit = localization.stringUnit;
  if (isRecord(unit) && typeof unit.value === "string" && unit.value.trim()) return true;
  const variations = localization.variations;
  if (!isRecord(variations)) return false;
  return Object.values(variations).some(
    (options) => isRecord(options) && Object.values(options).some(hasXcstringsValue),
  );
}

/**
 * Reads an Apple String Catalog: its source language, how many strings it holds and how many
 * each other locale translates. Returns null when the text is not a String Catalog.
 */
export function inspectXcstrings(text: string): BilingualFileSummary | null {
  let catalog: unknown;
  try {
    catalog = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(catalog) || !isRecord(catalog.strings)) return null;

  const sourceLocale =
    typeof catalog.sourceLanguage === "string" && catalog.sourceLanguage.trim()
      ? catalog.sourceLanguage.trim()
      : null;
  const translated = new Map<string, number>();
  let totalUnits = 0;
  for (const entry of Object.values(catalog.strings)) {
    if (!isRecord(entry) || entry.shouldTranslate === false) continue;
    totalUnits += 1;
    if (!isRecord(entry.localizations)) continue;
    for (const [locale, localization] of Object.entries(entry.localizations)) {
      if (locale === sourceLocale) continue;
      translated.set(
        locale,
        (translated.get(locale) ?? 0) + (hasXcstringsValue(localization) ? 1 : 0),
      );
    }
  }

  const targets = [...translated.entries()]
    .toSorted(([left], [right]) => left.localeCompare(right))
    .map(([locale, translatedUnits]) => ({ locale, translatedUnits }));
  return { format: "xcstrings", sourceLocale, totalUnits, targets };
}

export function isXcstringsFilename(filename: string) {
  return extensionOf(filename) === "xcstrings";
}

/**
 * Reads a picked XLIFF, Trados, memoQ or String Catalog file's locales and unit counts. Null for other files
 * and for files too large to read here.
 */
export async function inspectTranslationFile(file: File): Promise<BilingualFileSummary | null> {
  if (file.size > MAX_INSPECTED_FILE_BYTES) return null;
  if (isXliffFilename(file.name)) return inspectBilingualXliff(await file.text());
  if (isBilingualDocumentFilename(file.name)) {
    const text = await readBilingualDocumentText(file);
    return text === null ? null : inspectBilingualDocument(text);
  }
  if (isXcstringsFilename(file.name)) return inspectXcstrings(await file.text());
  return null;
}

/**
 * Reads the source locale an XLIFF file or String Catalog names, translated or not. Unlike the
 * inspections above it has no size limit, because it decides whether the file may be uploaded.
 * Null for other formats and for files that name none.
 */
export async function readFileSourceLocale(file: File): Promise<string | null> {
  if (extensionOf(file.name) === "mqxlz") {
    const text = await readBilingualDocumentText(file);
    return text === null ? null : readXliffSourceLocale(text);
  }
  if (isXliffFilename(file.name) || isBilingualDocumentFilename(file.name)) {
    return (
      readXliffSourceLocale(await file.slice(0, XLIFF_HEADER_BYTES).text()) ??
      (file.size > XLIFF_HEADER_BYTES ? readXliffSourceLocale(await file.text()) : null)
    );
  }
  if (isXcstringsFilename(file.name)) {
    return inspectXcstrings(await file.text())?.sourceLocale ?? null;
  }
  return null;
}

/**
 * Reads a picked file and reports it when it already carries translations: an XLIFF file with
 * filled targets, or a String Catalog with another locale. Anything else gives null.
 */
export async function inspectBilingualFile(file: File): Promise<BilingualFileSummary | null> {
  const summary = await inspectTranslationFile(file);
  if (!summary?.targets.some((target) => target.translatedUnits > 0)) return null;
  return summary;
}

/**
 * Says whether a translated file can import into a source file: the same format, or XLIFF,
 * whose unit ids name the source keys whatever the source format is.
 */
export function isTranslationFileCompatible(filename: string, sourcePath: string) {
  return isXliffFilename(filename) || extensionFamily(filename) === extensionFamily(sourcePath);
}

function normalizeLocale(locale: string) {
  return locale.trim().replace(/_/g, "-").toLowerCase();
}

/**
 * Finds the project target locale a file's locale names: an exact match ignoring case and
 * `_`/`-`, or, for a bare language such as `fr`, the only target locale in that language.
 */
export function matchProjectLocale(
  locale: string | null | undefined,
  targetLocales: readonly string[],
): string | null {
  if (!locale?.trim()) return null;
  const wanted = normalizeLocale(locale);
  const exact = targetLocales.find((target) => normalizeLocale(target) === wanted);
  if (exact) return exact;
  if (wanted.includes("-")) {
    // `fr-FR` fits a project that translates into plain `fr`, never into another region.
    const language = wanted.split("-")[0];
    return targetLocales.find((target) => normalizeLocale(target) === language) ?? null;
  }
  const sameLanguage = targetLocales.filter(
    (target) => normalizeLocale(target).split("-")[0] === wanted,
  );
  return sameLanguage.length === 1 ? (sameLanguage[0] ?? null) : null;
}

/**
 * Says whether two locales name different languages. Regions of one language are the same
 * language, and an unknown locale differs from nothing.
 */
export function isDifferentLanguage(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  if (!left?.trim() || !right?.trim()) return false;
  return normalizeLocale(left).split("-")[0] !== normalizeLocale(right).split("-")[0];
}

/**
 * Finds the project target locale a file name carries, as in `fr-FR.json`, `app.fr-FR.json`,
 * `app_fr_FR.json` or `fr.app.json`. A bare language counts only as a whole part between dots,
 * because `sign-it.json` is not Italian.
 */
export function matchProjectLocaleInFilename(
  filename: string,
  targetLocales: readonly string[],
): string | null {
  const stem = normalizeLocale(stemOf(basenameOf(filename)));
  const regional = targetLocales
    .filter((target) => {
      const locale = normalizeLocale(target);
      if (!locale.includes("-")) return false;
      return (
        stem === locale ||
        [".", "-"].some(
          (separator) =>
            stem.endsWith(`${separator}${locale}`) || stem.startsWith(`${locale}${separator}`),
        )
      );
    })
    .toSorted((left, right) => right.length - left.length);
  if (regional[0]) return regional[0];

  const parts = stem.split(".");
  return (
    matchProjectLocale(parts.at(-1), targetLocales) ?? matchProjectLocale(parts[0], targetLocales)
  );
}

/** Android still names these languages by codes that were since replaced. */
const ANDROID_LEGACY_LANGUAGES: Record<string, string> = { in: "id", iw: "he", ji: "yi" };

/**
 * The locale a folder is named after, as the folder writes it: `fr-FR`, Apple's `fr.lproj`, or
 * Android's `values-fr-rCA` and `values-b+sr+Latn`.
 */
function localeOfFolder(folder: string): string {
  const bcp47 = /^values-b\+([a-z\d+]+)/i.exec(folder)?.[1];
  if (bcp47) return bcp47.replaceAll("+", "-");
  const android = /^values-([a-z]{2,3})(?:-r([a-z]{2}|\d{3}))?(?:-|$)/i.exec(folder);
  if (android) {
    const language = android[1]!.toLowerCase();
    return [ANDROID_LEGACY_LANGUAGES[language] ?? language, android[2]].filter(Boolean).join("-");
  }
  return folder.replace(/\.lproj$/i, "");
}

/**
 * Finds the project target locale a file's path carries: in its name, then in the nearest folder
 * named after one, as in `values-fr/strings.xml` or `locales/fr/common.json`.
 */
export function matchProjectLocaleInPath(
  path: string,
  targetLocales: readonly string[],
): string | null {
  const inFilename = matchProjectLocaleInFilename(path, targetLocales);
  if (inFilename) return inFilename;
  for (const folder of path.replace(/\\/g, "/").split("/").slice(0, -1).toReversed()) {
    const locale = matchProjectLocale(localeOfFolder(folder), targetLocales);
    if (locale) return locale;
  }
  return null;
}

function basenameOf(path: string) {
  const normalized = path.replace(/\\/g, "/");
  return normalized.slice(normalized.lastIndexOf("/") + 1);
}

function stemOf(filename: string) {
  const dot = filename.lastIndexOf(".");
  return (dot === -1 ? filename : filename.slice(0, dot)).toLowerCase();
}

/** Translated workbooks may come back as .xlsx for an .xls source. */
function extensionFamily(filename: string) {
  const extension = extensionOf(filename);
  if (extension === "xls") return "xlsx";
  if (extension === "yml") return "yaml";
  if (extension === "htm") return "html";
  if (extension === "mqxlz") return "mqxliff";
  if (XLIFF_EXTENSIONS.has(extension)) return "xliff";
  return extension;
}

function localeTokens(locale: string | null | undefined) {
  if (!locale?.trim()) return [];
  const normalized = normalizeLocale(locale);
  const language = normalized.split("-")[0] ?? normalized;
  return [...new Set([normalized, normalized.replace(/-/g, "_"), language])];
}

/** Removes a locale written before or after the name, as in `fr.app`, `app.fr-FR` or `app_fr`. */
function stripLocale(stem: string, tokens: readonly string[]) {
  for (const token of tokens.toSorted((left, right) => right.length - left.length)) {
    for (const separator of [".", "_", "-"]) {
      if (stem.endsWith(`${separator}${token}`)) return stem.slice(0, -token.length - 1);
      if (stem.startsWith(`${token}${separator}`)) return stem.slice(token.length + 1);
    }
  }
  return stem;
}

/** Finds the one candidate with the file's name, then the one with its stem. Null otherwise. */
function matchByName(
  name: string,
  stem: string,
  candidates: readonly string[],
  sourceTokens: readonly string[],
): string | null {
  const sameName = candidates.filter((path) => basenameOf(path).toLowerCase() === name);
  if (sameName.length === 1) return sameName[0] ?? null;
  // A source name may carry the source locale too, as in `messages.en.json`.
  const sameStem = candidates.filter((path) => {
    const sourceStem = stemOf(basenameOf(path));
    return sourceStem === stem || stripLocale(sourceStem, sourceTokens) === stem;
  });
  return sameStem.length === 1 ? (sameStem[0] ?? null) : null;
}

/**
 * Picks the source file a translated file belongs to: the same file name, then the same name
 * with its locale removed, then the only source file it could be. Null when unsure.
 */
export function matchSourcePathForTranslationFile(
  filename: string,
  sourcePaths: readonly string[],
  options: { locale?: string | null; sourceLocale?: string | null } = {},
): string | null {
  const family = extensionFamily(filename);
  const sameFormat = sourcePaths.filter((path) => extensionFamily(basenameOf(path)) === family);
  // An XLIFF file can carry translations for a source of any format: same-format sources are
  // tried first, then every source.
  const pools = family === "xliff" ? [sameFormat, sourcePaths] : [sameFormat];

  const name = basenameOf(filename).toLowerCase();
  const stem = stripLocale(stemOf(name), localeTokens(options.locale));
  const sourceTokens = localeTokens(options.sourceLocale);
  for (const pool of pools) {
    const match = matchByName(name, stem, pool, sourceTokens);
    if (match) return match;
  }

  // With no name to go by, only a lone possible source is a safe guess.
  const candidates = family === "xliff" ? sourcePaths : sameFormat;
  return candidates.length === 1 ? (candidates[0] ?? null) : null;
}
