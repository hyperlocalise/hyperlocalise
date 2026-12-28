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
import type { FileTreeIconConfig } from "@pierre/trees";

import { FILE_KIND_STYLES, type FileKind } from "@/components/ui/file-kind";
import type { StatusKind } from "@/components/ui/status-badge";

/** A status of a row: those of `StatusBadge`, and a file that translators don't see. */
export type ProjectFileMark = StatusKind | "hidden";

/*
 * The tree draws its icons from a sprite inside its shadow root, so the circles of `StatusBadge`
 * are here once more, as SVG text. Keep the two alike.
 */
const RING = '<circle cx="128" cy="128" r="92" fill="none" stroke-width="24"/>';
const MARKS: Record<ProjectFileMark, { color: string; path: string; ring?: boolean }> = {
  queued: {
    color: "var(--neutral)",
    path: "M92.38,38.05A12,12,0,0,1,101,23.42a108,108,0,0,1,54,0,12,12,0,1,1-6,23.23,84.11,84.11,0,0,0-42,0A12,12,0,0,1,92.38,38.05ZM50.94,52.34a108.1,108.1,0,0,0-27,46.76,12,12,0,0,0,8.37,14.77,12.2,12.2,0,0,0,3.2.43,12,12,0,0,0,11.56-8.8,84,84,0,0,1,21-36.35A12,12,0,1,0,50.94,52.34Zm-3.88,98.14a12,12,0,0,0-23.12,6.42,108,108,0,0,0,27,46.78A12,12,0,0,0,68,186.85,84,84,0,0,1,47.06,150.48ZM149,209.35a84,84,0,0,1-42,0,12,12,0,1,0-6,23.23,108,108,0,0,0,54,0,12,12,0,1,0-6-23.23Zm74.72-67.22A12,12,0,0,0,209,150.5a84,84,0,0,1-21,36.35,12,12,0,0,0,17.12,16.82,108.19,108.19,0,0,0,27-46.77A12,12,0,0,0,223.71,142.13Zm-14.77-36.61a12,12,0,0,0,23.12-6.42,108,108,0,0,0-27-46.78A12,12,0,1,0,188,69.15,84,84,0,0,1,208.94,105.52Z",
  },
  running: { color: "var(--info)", ring: true, path: "M128 68a60 60 0 0 1 0 120Z" },
  waiting: { color: "var(--warning)", ring: true, path: "M128 128V68a60 60 0 1 1-60 60Z" },
  problem: {
    color: "var(--warning)",
    path: "M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm-8,56a8,8,0,0,1,16,0v56a8,8,0,0,1-16,0Zm8,104a12,12,0,1,1,12-12A12,12,0,0,1,128,184Z",
  },
  failed: {
    color: "var(--destructive)",
    path: "M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm37.66,130.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32L139.31,128Z",
  },
  done: {
    color: "var(--success)",
    path: "M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm45.66,85.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z",
  },
  stopped: {
    color: "var(--neutral)",
    path: "M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm40,112H88a8,8,0,0,1,0-16h80a8,8,0,0,1,0,16Z",
  },
  hidden: {
    color: "var(--muted-foreground)",
    path: "M56.88,31.93A12,12,0,1,0,39.12,48.07l16,17.65C20.67,88.66,5.72,121.58,5,123.13a12.08,12.08,0,0,0,0,9.75c.37.82,9.13,20.26,28.49,39.61C59.37,198.34,92,212,128,212a131.34,131.34,0,0,0,51-10l20.09,22.1a12,12,0,0,0,17.76-16.14ZM128,188c-29.59,0-55.47-10.73-76.91-31.88A130.69,130.69,0,0,1,29.52,128c5.27-9.31,18.79-29.9,42-44.29l90.09,99.11A109.33,109.33,0,0,1,128,188Zm123-55.12c-.36.81-9,20-28,39.16a12,12,0,1,1-17-16.9A130.48,130.48,0,0,0,226.48,128a130.36,130.36,0,0,0-21.57-28.12C183.46,78.73,157.59,68,128,68c-3.35,0-6.7.14-10,.42a12,12,0,1,1-2-23.91c3.93-.34,8-.51,12-.51,36,0,68.63,13.67,94.49,39.52,19.35,19.35,28.11,38.8,28.48,39.61A12.08,12.08,0,0,1,251,132.88Z",
  },
};

const FOLDER_CLOSED =
  "M216,72H131.31L104,44.69A15.88,15.88,0,0,0,92.69,40H40A16,16,0,0,0,24,56V200.62A15.41,15.41,0,0,0,39.39,216h177.5A15.13,15.13,0,0,0,232,200.89V88A16,16,0,0,0,216,72ZM40,56H92.69l16,16H40Z";
const FOLDER_OPEN =
  "M245,110.64A16,16,0,0,0,232,104H216V88a16,16,0,0,0-16-16H130.67L102.94,51.2a16.14,16.14,0,0,0-9.6-3.2H40A16,16,0,0,0,24,64V208h0a8,8,0,0,0,8,8H211.1a8,8,0,0,0,7.59-5.47l28.49-85.47A16.05,16.05,0,0,0,245,110.64ZM93.34,64,123.2,86.4A8,8,0,0,0,128,88h72v16H69.77a16,16,0,0,0-15.18,10.94L40,158.7V64Z";

const TILE = { width: 20, height: 20, viewBox: "0 0 20 20" };
const FOLDER_ICONS = {
  open: { name: "project-files-folder-open", ...TILE },
  closed: { name: "project-files-folder-closed", ...TILE },
};

/** The tile of `FileKindIcon`. */
function kindIcon(kind: FileKind) {
  return { name: `project-files-kind-${kind}`, ...TILE };
}

export function projectFileMarkIcon(mark: ProjectFileMark) {
  return { name: `project-files-mark-${mark}`, viewBox: "0 0 256 256" };
}

const folderSymbol = (name: string, path: string) =>
  `<symbol id="${name}" viewBox="0 0 20 20"><path transform="translate(1.2 1.2) scale(.069)" fill="var(--ds-gray-600)" d="${path}"/></symbol>`;

const SPRITE_SHEET = [
  '<svg data-icon-sprite aria-hidden="true" width="0" height="0">',
  ...(Object.keys(FILE_KIND_STYLES) as FileKind[]).map((kind) => {
    const { color, background, glyph } = FILE_KIND_STYLES[kind];
    return `<symbol id="${kindIcon(kind).name}" viewBox="0 0 20 20"><rect width="20" height="20" rx="5" fill="${background}"/><path transform="translate(2.8 2.8) scale(.0563)" fill="${color}" d="${glyph}"/></symbol>`;
  }),
  ...(Object.keys(MARKS) as ProjectFileMark[]).map((mark) => {
    const { color, path, ring } = MARKS[mark];
    return `<symbol id="${projectFileMarkIcon(mark).name}" viewBox="0 0 256 256"><g stroke="${ring ? color : "none"}">${ring ? RING : ""}</g><path fill="${color}" d="${path}"/></symbol>`;
  }),
  folderSymbol(FOLDER_ICONS.closed.name, FOLDER_CLOSED),
  folderSymbol(FOLDER_ICONS.open.name, FOLDER_OPEN),
  "</svg>",
].join("");

/** The tree's icons, with the kind of each file by the path of its row. */
export function projectFilesTreeIcons(kinds: Iterable<readonly [string, FileKind]>) {
  return {
    set: "none",
    spriteSheet: SPRITE_SHEET,
    folder: FOLDER_ICONS,
    byPath: Object.fromEntries([...kinds].map(([path, kind]) => [path, kindIcon(kind)])),
  } satisfies FileTreeIconConfig;
}
