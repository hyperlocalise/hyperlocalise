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
import { cutFileName, shortFolderPath } from "@/components/ui/file-path";
import type { FileTreeRowDecoration } from "@pierre/trees";
import type { IntlShape } from "react-intl";

import type { BrowsedFile, FileProgress } from "../browsed-file";

import { fileKindOf } from "@/components/ui/file-kind";
import { fileKindMessages } from "@/components/ui/file-kind.messages";
import { formatPercentDone, percentDone, percentOf } from "@/lib/primitives/percent-done";

import { projectFileMarkIcon, type ProjectFileMark } from "./project-files-tree-icons";
import { projectFilesTreeMessages as messages } from "../project-files-tree.messages";
import type { ProjectFilesTreeLayout } from "./project-files-tree-styles";
import type { ProjectFileRow } from "./project-files-tree-rows";

export type ProjectFileProgressLookup = {
  bySourcePath: Map<string, FileProgress>;
  byExternalResourceId: Map<string, FileProgress>;
};

export function buildProjectFileProgressLookup(
  progress: readonly FileProgress[],
): ProjectFileProgressLookup {
  const lookup: ProjectFileProgressLookup = {
    bySourcePath: new Map(),
    byExternalResourceId: new Map(),
  };
  for (const row of progress) {
    if (row.sourcePath) lookup.bySourcePath.set(row.sourcePath, row);
    if (row.externalResourceId) lookup.byExternalResourceId.set(row.externalResourceId, row);
  }
  return lookup;
}

export function findProjectFileProgress(lookup: ProjectFileProgressLookup, file: BrowsedFile) {
  const externalResourceId = file.provider?.externalResourceId;
  return (
    (externalResourceId ? lookup.byExternalResourceId.get(externalResourceId) : undefined) ??
    lookup.bySourcePath.get(file.sourcePath) ??
    null
  );
}

/** What a row says about its file, in the second line. */
export type ProjectFileStatus = {
  /** The circle in front of the text. Leave it out when the text is not about the state of work. */
  mark?: ProjectFileMark;
  text: string;
  /** Further lines for the tooltip. */
  detail?: string;
};

/** The translated part in percent. It is counted in words, so it can round to 100 with strings left. */
export function projectFileTranslatedShare({ phrases, translationProgress }: FileProgress) {
  return phrases.translated < phrases.total ? Math.min(99, translationProgress) : 100;
}

/**
 * How much of a file is left to do in this language, in strings. A share would look the same for a
 * file with one string and one with nine thousand. Returns null when there is nothing to count.
 */
export function projectFileWorkLeft(
  file: Pick<BrowsedFile, "isHidden">,
  progress: FileProgress | null,
  intl: IntlShape,
): ProjectFileStatus | null {
  if (file.isHidden) {
    return {
      mark: "hidden",
      text: intl.formatMessage(messages.hidden),
      detail: intl.formatMessage(messages.hiddenTitle),
    };
  }

  if (!progress || progress.phrases.total === 0) {
    return null;
  }

  const { total, translated, approved } = progress.phrases;
  const detail = intl.formatMessage(
    progress.source ? messages.allLanguagesProgressTitle : messages.progressTitle,
    {
      translated: percentDone(projectFileTranslatedShare(progress)),
      approved: percentDone(
        approved < total ? Math.min(99, progress.approvalProgress) : progress.approvalProgress,
      ),
      total,
    },
  );
  if (translated < total) {
    return {
      mark: translated > 0 ? "running" : "queued",
      text: intl.formatMessage(messages.stringsLeft, { count: total - translated }),
      detail,
    };
  }
  if (approved < total) {
    return {
      mark: "waiting",
      text: intl.formatMessage(messages.stringsToReview, { count: total - approved }),
      detail,
    };
  }
  return { mark: "done", text: intl.formatMessage(messages.approved), detail };
}

/** How much of a file or folder is translated and approved, in whole percent. */
export type TreeBar = { translated: number; approved: number };

/** A little that is done still shows. */
const barPercent = (percent: number) => {
  const whole = percentDone(percent);
  return typeof whole === "number" ? whole : 1;
};

/** The bar of a file, or null when there is nothing to count. */
export function projectFileBar(
  file: Pick<BrowsedFile, "isHidden">,
  progress: FileProgress | null,
): TreeBar | null {
  if (file.isHidden || !progress || progress.phrases.total === 0) return null;
  const translated = projectFileTranslatedShare(progress);
  const approved =
    progress.phrases.approved < progress.phrases.total
      ? Math.min(99, progress.approvalProgress)
      : 100;
  return {
    translated: barPercent(translated),
    approved: barPercent(Math.min(approved, translated)),
  };
}

/** The files under a folder and their work, added up. */
export type ProjectFolderSummary = {
  files: number;
  counted: number;
  left: number;
  toReview: number;
  /** The size of the files themselves, however many languages are counted. */
  strings: number;
  words: number;
  /** What the shares are counted in: words, or strings where nobody counted the words. */
  size: { total: number; translated: number; approved: number };
};

/** The bar of a folder, or null when there is nothing to count. */
export function projectFolderBar({ counted, left, toReview, size }: ProjectFolderSummary) {
  if (counted === 0) return null;
  const translated = percentOf(size.translated, size.total);
  const approved = Math.min(translated, percentOf(size.approved, size.total));
  return {
    translated: left > 0 ? Math.min(99, barPercent(translated)) : 100,
    approved: left + toReview > 0 ? Math.min(99, barPercent(approved)) : 100,
  } satisfies TreeBar;
}

/** The summary of every folder of the tree, by its path in the tree, which ends in a slash. */
export function summarizeProjectFolders(
  rows: Iterable<ProjectFileRow>,
  lookup: ProjectFileProgressLookup,
) {
  const summaries = new Map<string, ProjectFolderSummary>();
  for (const { file, treePath } of rows) {
    const progress = file.isHidden ? null : findProjectFileProgress(lookup, file);
    const phrases = progress?.phrases;
    for (let end = treePath.indexOf("/"); end !== -1; end = treePath.indexOf("/", end + 1)) {
      const folder = treePath.slice(0, end + 1);
      const summary = summaries.get(folder) ?? {
        files: 0,
        counted: 0,
        left: 0,
        toReview: 0,
        strings: 0,
        words: 0,
        size: { total: 0, translated: 0, approved: 0 },
      };
      summary.files += 1;
      if (phrases) {
        summary.counted += phrases.total;
        summary.left += phrases.total - phrases.translated;
        summary.toReview += Math.max(0, phrases.translated - phrases.approved);
        summary.strings += progress?.source?.phrases ?? phrases.total;
        summary.words += progress?.source?.words ?? progress?.words?.total ?? 0;
        const size = progress?.words ?? phrases;
        summary.size.total += size.total;
        summary.size.translated += size.translated;
        summary.size.approved += size.approved;
      }
      summaries.set(folder, summary);
    }
  }
  return summaries;
}

export function describeProjectFolder(
  { files, counted, left, toReview }: ProjectFolderSummary,
  intl: IntlShape,
) {
  return {
    files: intl.formatMessage(messages.filesInFolder, { count: files }),
    work:
      counted === 0
        ? ""
        : left > 0
          ? intl.formatMessage(messages.stringsLeft, { count: left })
          : toReview > 0
            ? intl.formatMessage(messages.stringsToReview, { count: toReview })
            : intl.formatMessage(messages.approved),
  };
}

const MUTED_COLOR = "var(--muted-foreground)";

const joined = (texts: readonly (string | null | undefined)[]) =>
  texts.filter(Boolean).join(" \u00b7 ");

/** What the columns of a file's row say, next to its status. */
export type ProjectFileColumns = {
  /** Something to know about the file beside its status, such as the project it came from. */
  note?: ProjectFileStatus | null;
  progress: FileProgress | null;
  updated: string;
};

/**
 * A row of two lines, or of one line with `columns`. The tree draws a row's text from its parts, so the styles in
 * `project-files-tree-styles.ts` know them by their order: the start of the name, its end, and the
 * line below. With columns: the start of the name, its end, the folder, the note, and a part for each
 * column.
 */
export function projectFileRowDecoration(
  { file, name, place, treePath }: ProjectFileRow,
  status: ProjectFileStatus | null,
  intl: IntlShape,
  columns?: ProjectFileColumns,
): FileTreeRowDecoration {
  const kind = intl.formatMessage(fileKindMessages[projectFileKind(file)]);
  const [start, end] = cutFileName(name);
  const color = file.isHidden ? MUTED_COLOR : undefined;
  const isShortened = treePath !== file.sourcePath || end !== "";
  return {
    text: name,
    title: [
      isShortened ? file.sourcePath : null,
      joined([kind, status?.text, columns?.note?.text]),
      status?.detail,
      columns?.note?.detail,
    ]
      .filter(Boolean)
      .join("\n"),
    leadingIcon: status?.mark ? projectFileMarkIcon(status.mark) : undefined,
    parts: [
      { text: start, color },
      { text: end, color },
      ...(columns
        ? [
            { text: shortFolderPath(place), color: MUTED_COLOR },
            {
              text: columns.note?.text ?? "",
              color: columns.note?.mark === "problem" ? "var(--warning)" : MUTED_COLOR,
            },
            { text: status?.text ?? "" },
            ...progressParts(file.isHidden ? null : columns.progress, intl),
            { text: columns.updated, color: MUTED_COLOR },
          ]
        : [{ text: joined([status?.text ?? kind, shortFolderPath(place)]), color: MUTED_COLOR }]),
    ],
  };
}

function progressParts(progress: FileProgress | null, intl: IntlShape) {
  const hasStrings = progress !== null && progress.phrases.total > 0;
  const words = progress?.source?.words ?? progress?.words?.total;
  return [
    {
      text: hasStrings ? formatPercentDone(intl, projectFileTranslatedShare(progress)) : "",
      color: MUTED_COLOR,
    },
    {
      text: hasStrings ? intl.formatNumber(progress.source?.phrases ?? progress.phrases.total) : "",
      color: MUTED_COLOR,
    },
    { text: hasStrings && words !== undefined ? intl.formatNumber(words) : "", color: MUTED_COLOR },
  ];
}

export function projectFolderRowDecoration(
  names: readonly string[],
  summary: ProjectFolderSummary | undefined,
  intl: IntlShape,
  layout: ProjectFilesTreeLayout = "lines",
): FileTreeRowDecoration {
  const name = shortFolderPath(names);
  const { files, work } = summary ? describeProjectFolder(summary, intl) : { files: "", work: "" };
  const text = joined([files, work]);
  const bar = summary ? projectFolderBar(summary) : null;
  const columns = [
    files,
    "",
    work,
    bar ? formatPercentDone(intl, bar.translated) : "",
    bar && summary ? intl.formatNumber(summary.strings) : "",
    bar && summary?.words ? intl.formatNumber(summary.words) : "",
    "",
  ];
  return {
    text: name,
    title: names.length > 2 ? `${names.join("/")}\n${text}` : text,
    leadingIcon: layout === "columns" && summary ? folderMarkIcon(summary) : undefined,
    parts: [
      { text: name },
      { text: "" },
      ...(layout === "columns" ? columns : [text]).map((part) => ({
        text: part,
        color: MUTED_COLOR,
      })),
    ],
  };
}

/** The circle of a folder says what its count does: strings are left, wait for review, or are done. */
function folderMarkIcon({ counted, left, toReview }: ProjectFolderSummary) {
  if (counted === 0) return undefined;
  return projectFileMarkIcon(
    left === counted ? "queued" : left > 0 ? "running" : toReview > 0 ? "waiting" : "done",
  );
}

export function projectFileKind(file: BrowsedFile) {
  return fileKindOf(file.sourcePath, file.provider?.format);
}
