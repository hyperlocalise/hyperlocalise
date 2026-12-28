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
 * What a file is, in the words of the people who translate it. A translator needs to know that it
 * is app text or a slide deck, not that it is `.arb` or `.pptx`: the name already ends in that.
 */
export type FileKind =
  | "text"
  | "document"
  | "pdf"
  | "slides"
  | "spreadsheet"
  | "web"
  | "subtitles"
  | "image"
  | "video"
  | "other";

type FileKindStyle = {
  /** CSS colors and not classes, because the file tree draws its rows in a shadow root. */
  color: string;
  background: string;
  /** A Phosphor icon on its 256 by 256 grid. */
  glyph: string;
  extensions: readonly string[];
};

export const FILE_KIND_STYLES: Record<FileKind, FileKindStyle> = {
  text: {
    color: "var(--ds-purple-900)",
    background: "var(--ds-purple-100)",
    glyph:
      "M90.86,50.89a12,12,0,0,0-21.72,0l-64,136a12,12,0,0,0,21.71,10.22L42.44,164h75.12l15.58,33.11a12,12,0,0,0,21.72-10.22ZM53.74,140,80,84.18,106.27,140ZM200,84c-13.85,0-24.77,3.86-32.45,11.48a12,12,0,1,0,16.9,17c3-3,8.26-4.52,15.55-4.52,11,0,20,7.18,20,16v4.39A47.28,47.28,0,0,0,200,124c-24.26,0-44,17.94-44,40s19.74,40,44,40a47.18,47.18,0,0,0,22-5.38A12,12,0,0,0,244,192V124C244,101.94,224.26,84,200,84Zm0,96c-11,0-20-7.18-20-16s9-16,20-16,20,7.18,20,16S211,180,200,180Z",
    extensions: [
      "json",
      "jsonc",
      "yaml",
      "yml",
      "arb",
      "xlf",
      "xlif",
      "xliff",
      "sdlxliff",
      "mqxliff",
      "mqxlz",
      "po",
      "pot",
      "ts",
      "strings",
      "stringsdict",
      "xcstrings",
      "toml",
      "ini",
      "xml",
      "resx",
      "resw",
      "properties",
      "php",
      "ftl",
      "js",
      "jsx",
      "mjs",
      "cjs",
      "tsx",
      "mts",
      "cts",
    ],
  },
  document: {
    color: "var(--info)",
    background: "var(--ds-blue-100)",
    glyph:
      "M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM176,168H80a8,8,0,0,1,0-16h96a8,8,0,0,1,0,16Zm0-32H80a8,8,0,0,1,0-16h96a8,8,0,0,1,0,16Zm0-32H80a8,8,0,0,1,0-16h96a8,8,0,0,1,0,16Z",
    extensions: [
      "doc",
      "docx",
      "md",
      "markdown",
      "mdown",
      "mkdn",
      "mdwn",
      "mkd",
      "mdx",
      "adoc",
      "asciidoc",
      "asc",
      "txt",
    ],
  },
  pdf: {
    color: "var(--ds-red-900)",
    background: "var(--ds-red-100)",
    glyph:
      "M44,120H212a4,4,0,0,0,4-4V88a8,8,0,0,0-2.34-5.66l-56-56A8,8,0,0,0,152,24H56A16,16,0,0,0,40,40v76A4,4,0,0,0,44,120ZM152,44l44,44H152Zm72,108.53a8.18,8.18,0,0,1-8.25,7.47H192v16h15.73a8.17,8.17,0,0,1,8.25,7.47,8,8,0,0,1-8,8.53H192v15.73a8.17,8.17,0,0,1-7.47,8.25,8,8,0,0,1-8.53-8V152a8,8,0,0,1,8-8h32A8,8,0,0,1,224,152.53ZM64,144H48a8,8,0,0,0-8,8v55.73A8.17,8.17,0,0,0,47.47,216,8,8,0,0,0,56,208v-8h7.4c15.24,0,28.14-11.92,28.59-27.15A28,28,0,0,0,64,144Zm-.35,40H56V160h8a12,12,0,0,1,12,13.16A12.25,12.25,0,0,1,63.65,184ZM128,144H112a8,8,0,0,0-8,8v56a8,8,0,0,0,8,8h15.32c19.66,0,36.21-15.48,36.67-35.13A36,36,0,0,0,128,144Zm-.49,56H120V160h8a20,20,0,0,1,20,20.77C147.58,191.59,138.34,200,127.51,200Z",
    extensions: ["pdf"],
  },
  slides: {
    color: "var(--ds-amber-900)",
    background: "var(--ds-amber-100)",
    glyph:
      "M216,40H136V24a8,8,0,0,0-16,0V40H40A16,16,0,0,0,24,56V176a16,16,0,0,0,16,16H79.36L57.75,219a8,8,0,0,0,12.5,10l29.59-37h56.32l29.59,37a8,8,0,1,0,12.5-10l-21.61-27H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM104,144a8,8,0,0,1-16,0V120a8,8,0,0,1,16,0Zm32,0a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm32,0a8,8,0,0,1-16,0V88a8,8,0,0,1,16,0Z",
    extensions: ["ppt", "pptx"],
  },
  spreadsheet: {
    color: "var(--ds-green-900)",
    background: "var(--ds-green-100)",
    glyph:
      "M224,48H32a8,8,0,0,0-8,8V192a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A8,8,0,0,0,224,48ZM40,112H80v32H40Zm56,0H216v32H96ZM40,160H80v32H40Zm176,32H96V160H216v32Z",
    extensions: ["xlsx", "xls", "csv", "tsv"],
  },
  web: {
    color: "var(--ds-teal-900)",
    background: "var(--ds-teal-100)",
    glyph:
      "M128,24h0A104,104,0,1,0,232,128,104.12,104.12,0,0,0,128,24Zm78.36,64H170.71a135.28,135.28,0,0,0-22.3-45.6A88.29,88.29,0,0,1,206.37,88ZM216,128a87.61,87.61,0,0,1-3.33,24H174.16a157.44,157.44,0,0,0,0-48h38.51A87.61,87.61,0,0,1,216,128ZM128,43a115.27,115.27,0,0,1,26,45H102A115.11,115.11,0,0,1,128,43ZM102,168H154a115.11,115.11,0,0,1-26,45A115.27,115.27,0,0,1,102,168Zm-3.9-16a140.84,140.84,0,0,1,0-48h59.88a140.84,140.84,0,0,1,0,48Zm50.35,61.6a135.28,135.28,0,0,0,22.3-45.6h35.66A88.29,88.29,0,0,1,148.41,213.6Z",
    extensions: ["html", "htm", "liquid"],
  },
  subtitles: {
    color: "var(--ds-pink-900)",
    background: "var(--ds-pink-100)",
    glyph:
      "M224,48H32A16,16,0,0,0,16,64V192a16,16,0,0,0,16,16H224a16,16,0,0,0,16-16V64A16,16,0,0,0,224,48ZM56,128H72a8,8,0,0,1,0,16H56a8,8,0,0,1,0-16Zm96,48H56a8,8,0,0,1,0-16h96a8,8,0,0,1,0,16Zm48,0H184a8,8,0,0,1,0-16h16a8,8,0,0,1,0,16Zm0-32H104a8,8,0,0,1,0-16h96a8,8,0,0,1,0,16Z",
    extensions: ["srt", "vtt", "sbv"],
  },
  image: {
    color: "var(--ds-pink-900)",
    background: "var(--ds-pink-100)",
    glyph:
      "M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM156,88a12,12,0,1,1-12,12A12,12,0,0,1,156,88Zm60,112H40V160.69l46.34-46.35a8,8,0,0,1,11.32,0h0L165,181.66a8,8,0,0,0,11.32-11.32l-17.66-17.65L173,138.34a8,8,0,0,1,11.31,0L216,170.07V200Z",
    extensions: ["png", "jpg", "jpeg", "webp", "svg", "gif"],
  },
  video: {
    color: "var(--ds-pink-900)",
    background: "var(--ds-pink-100)",
    glyph:
      "M216,104H102.09L210,75.51a8,8,0,0,0,5.68-9.84l-8.16-30a15.93,15.93,0,0,0-19.42-11.13L35.81,64.74a15.75,15.75,0,0,0-9.7,7.4,15.51,15.51,0,0,0-1.55,12L32,111.56c0,.14,0,.29,0,.44v88a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V112A8,8,0,0,0,216,104ZM192.16,40l6,22.07L164.57,71,136.44,54.72ZM77.55,70.27l28.12,16.24-59.6,15.73-6-22.08Z",
    extensions: ["mp4", "lottie"],
  },
  other: {
    color: "var(--muted-foreground)",
    background: "var(--muted-opaque)",
    glyph:
      "M213.66,82.34l-56-56A8,8,0,0,0,152,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V88A8,8,0,0,0,213.66,82.34ZM152,88V44l44,44Z",
    extensions: [],
  },
};

const KIND_BY_EXTENSION = new Map(
  (Object.keys(FILE_KIND_STYLES) as FileKind[]).flatMap((kind) =>
    FILE_KIND_STYLES[kind].extensions.map((extension) => [extension, kind] as const),
  ),
);

/**
 * The kind of a file, from the end of its name. `format` is what a translation platform calls it,
 * for a file whose name says nothing.
 */
export function fileKindOf(path: string, format?: string | null): FileKind {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return (
    KIND_BY_EXTENSION.get(extension) ??
    KIND_BY_EXTENSION.get(format?.toLowerCase() ?? "") ??
    "other"
  );
}
