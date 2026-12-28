"use client";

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
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { contentLang } from "@/lib/i18n/content-language";
import type { LottiePayload } from "@/lib/translation/lottie/lottie-document";
import { ContentEditorLottiePlayer } from "@/packages/content-editor/previewing-strings/lottie-player";
import { decodeText } from "@/packages/content-editor/reading-reference-files/reference-file-content";
import {
  readPreviewBlockClick,
  type PreviewBlockClick,
} from "@/packages/strings/describing-strings/string-in-page";

import { DocumentRows } from "./document-rows";
import { FileViewLoading, FileViewPaneState } from "./file-view-layout";
import { readMarkupDocument, type DocumentBlock } from "./markup-document";
import { showingFilesMessages } from "./showing-files.messages";
import {
  columnWidths,
  firstRows,
  SHOWN_CHARACTERS_LIMIT,
  stringFileView,
  subtitleLines,
  tableRows,
  textLines,
  type Shown,
  type SubtitleLine,
} from "./string-file-content";
import { stringFileViewerMessages as messages } from "./string-file-viewer.messages";
import { useRowsInView } from "./use-rows-in-view";

type LoadedFile =
  | { view: "table"; shown: Shown<string[]> }
  | { view: "subtitles"; shown: Shown<SubtitleLine> }
  | { view: "document"; shown: Shown<DocumentBlock> }
  | { view: "text"; shown: Shown<string> }
  /** An object URL. */
  | { view: "picture"; url: string }
  | { view: "animation"; animation: LottiePayload }
  | { view: "missing" };

/** Reads an animation from a file, or answers null when the file holds none. */
export type ReadAnimation = (bytes: ArrayBuffer, filename: string) => Promise<LottiePayload | null>;

async function loadStringFile(
  src: string,
  filename: string,
  role: "source" | "target",
  signal: AbortSignal,
  readAnimation?: ReadAnimation,
): Promise<LoadedFile> {
  const response = await fetch(src, { credentials: "include", signal });
  if (response.status === 404) return { view: "missing" };
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  const animation = await readAnimation?.(bytes, filename);
  signal.throwIfAborted();
  if (animation) return { view: "animation", animation };

  const view = stringFileView(filename);
  if (view === "picture") {
    // Drawn as an image, where the scripts of an SVG do not run.
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/svg+xml" }));
    const image = new Image();
    image.src = url;
    try {
      // Until it is read, nobody knows how large it is, or whether it can be drawn.
      await image.decode();
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
    return { view, url };
  }
  // An archive, such as memoQ's .mqxlz, is not text.
  if (isZip(bytes)) throw new Error("Not a text file");
  const text = decodeText(new Uint8Array(bytes));
  switch (view) {
    case "table":
      return { view, shown: tableRows(filename, text) };
    case "subtitles":
      return { view, shown: subtitleLines(text) };
    case "document": {
      const blocks = text.length > SHOWN_CHARACTERS_LIMIT ? null : readMarkupDocument(text, role);
      return blocks
        ? { view, shown: firstRows(blocks, false) }
        : { view: "text", shown: textLines(text) };
    }
    case "text":
      return { view, shown: textLines(text) };
  }
}

function isZip(bytes: ArrayBuffer) {
  const [first, second, third, fourth] = new Uint8Array(bytes.slice(0, 4));
  return first === 0x50 && second === 0x4b && third === 3 && fourth === 4;
}

function release(file: LoadedFile | null) {
  if (file?.view === "picture") URL.revokeObjectURL(file.url);
}

/**
 * A file made of strings, as close to how people see it as the format allows: a table, a list of
 * timed subtitles, a drawing, an animation, a document to read, or else its text. When `src` changes, as it does after
 * each save, the file on screen stays until the new one is there. Fills its container, which needs
 * a height.
 */
export function ContentEditorStringFileViewerPane({
  role,
  src,
  filename,
  locale,
  readAnimation,
  onBlockClick,
}: {
  role: "source" | "target";
  src?: string | null;
  filename: string;
  /** The language of the text in the file. */
  locale: string;
  readAnimation?: ReadAnimation;
  /** Called with the cell, subtitle or line that was clicked. */
  onBlockClick?: (click: PreviewBlockClick) => void;
}) {
  const intl = useIntl();
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const fileRef = useRef<LoadedFile | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!src) return;
    const abortController = new AbortController();
    const { signal } = abortController;
    async function load(from: string) {
      setStatus("loading");
      try {
        const loaded = await loadStringFile(from, filename, role, signal, readAnimation);
        if (signal.aborted) {
          release(loaded);
          return;
        }
        release(fileRef.current);
        fileRef.current = loaded;
        setFile(loaded);
        setStatus("ready");
      } catch {
        if (!signal.aborted) setStatus("failed");
      }
    }
    void load(src);
    return () => abortController.abort();
  }, [attempt, filename, readAnimation, role, src]);

  useEffect(
    () => () => {
      release(fileRef.current);
      fileRef.current = null;
    },
    [],
  );

  useEffect(() => {
    const content = contentRef.current;
    if (!content || !onBlockClick) return;
    const handleClick = (event: MouseEvent) => {
      // Text that is being selected is not a click.
      if (!content.ownerDocument.getSelection()?.isCollapsed) return;
      const click = readPreviewBlockClick(event);
      if (click) onBlockClick(click);
    };
    content.addEventListener("click", handleClick);
    return () => content.removeEventListener("click", handleClick);
  }, [onBlockClick]);

  if (!src || file?.view === "missing") {
    return (
      <FileViewPaneState>
        <FormattedMessage
          {...(role === "source"
            ? showingFilesMessages.sourceEmpty
            : showingFilesMessages.targetEmpty)}
        />
      </FileViewPaneState>
    );
  }

  return (
    <Box position="relative" height="full" minHeight="frame">
      <div
        ref={contentRef}
        className={cn(
          "absolute inset-0 overflow-auto lg:overscroll-contain",
          // A phone would flash the whole pane. The part that was tapped answers instead.
          onBlockClick &&
            "[-webkit-tap-highlight-color:transparent] [&_:is(td:not(:empty),div[data-index])]:cursor-pointer [&_:is(td:not(:empty),div[data-index]):active]:bg-accent [@media(hover:hover)]:[&_:is(td:not(:empty),div[data-index]):hover]:bg-accent",
        )}
        aria-busy={status === "loading"}
        tabIndex={0}
        role="group"
        aria-label={filename}
      >
        {file ? (
          <LoadedFileView
            file={file}
            filename={filename}
            lang={contentLang(locale)}
            scrollRef={contentRef}
          />
        ) : null}
      </div>
      {status === "loading" ? <FileViewLoading isNewerVersion={file !== null} /> : null}
      {status === "failed" ? (
        <div className="absolute inset-x-3 top-3 z-10">
          <FailureNotice
            title={intl.formatMessage(messages.failed)}
            reason={intl.formatMessage(messages.failedReason)}
            action={
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setAttempt((current) => current + 1)}
              >
                <FormattedMessage {...messages.tryAgain} />
              </Button>
            }
          />
        </div>
      ) : null}
    </Box>
  );
}

function LoadedFileView({
  file,
  filename,
  lang,
  scrollRef,
}: {
  file: Exclude<LoadedFile, { view: "missing" }>;
  filename: string;
  lang: string | undefined;
  scrollRef: RefObject<HTMLElement | null>;
}) {
  if (file.view === "picture") {
    return (
      // Light in both themes, as most pages that show a drawing are, with squares behind the parts
      // that can be seen through: a white drawing would vanish on white.
      <div className="absolute inset-0 flex items-center justify-center bg-[repeating-conic-gradient(#ececec_0_25%,#fff_0_50%)] bg-size-[1rem_1rem] p-4">
        <img
          src={file.url}
          alt={filename}
          className="max-h-full min-h-24 min-w-24 max-w-full object-contain"
        />
      </div>
    );
  }
  if (file.view === "animation") {
    return (
      // Square, so it is as wide as the pane is high when that is less.
      <div className="absolute inset-4 @container-[size]">
        <div className="absolute inset-0 m-auto h-fit w-[min(100cqw,100cqh,24rem)]">
          <ContentEditorLottiePlayer animationData={file.animation} />
        </div>
      </div>
    );
  }
  if (file.shown.rows.length === 0) {
    return (
      <FileViewPaneState>
        <FormattedMessage {...messages.empty} />
      </FileViewPaneState>
    );
  }
  return (
    <Box display="flex" flexDirection="column" height="full">
      {file.shown.isCut ? (
        <Box paddingX="1.5u" paddingY="1u" flexSize="fixed">
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...messages.cut} />
          </Text>
        </Box>
      ) : null}
      {file.view === "table" ? (
        <TableRows rows={file.shown.rows} label={filename} lang={lang} />
      ) : file.view === "subtitles" ? (
        <SubtitleRows rows={file.shown.rows} label={filename} lang={lang} />
      ) : file.view === "document" ? (
        <DocumentRows blocks={file.shown.rows} lang={lang} scrollRef={scrollRef} />
      ) : (
        <TextRows rows={file.shown.rows} lang={lang} scrollRef={scrollRef} />
      )}
    </Box>
  );
}

/** Room for the rows of a long table that are not drawn. */
function SpacerRow({ height, columns }: { height: number; columns: number }) {
  if (height <= 0) return null;
  return (
    <tr aria-hidden>
      <td colSpan={columns} style={{ height, padding: 0 }} />
    </tr>
  );
}

const TABLE_ROW_HEIGHT = 36;
const SUBTITLE_ROW_HEIGHT = 52;
const TEXT_LINE_HEIGHT = 16;

function TableRows({ rows, label, lang }: { rows: string[][]; label: string; lang?: string }) {
  "use no memo";
  const scrollRef = useRef<HTMLDivElement>(null);
  const [header = [], ...body] = rows;
  const widths = useMemo(() => columnWidths(rows), [rows]);
  const { indexes, before, after, measureRow } = useRowsInView(
    body.length,
    TABLE_ROW_HEIGHT,
    scrollRef,
  );
  return (
    <Table
      scrollRef={scrollRef}
      density="compact"
      layout="fixed"
      minWidth={{ rem: widths.reduce((total, width) => total + width, 0) }}
      maxHeight="container"
      stickyHeader
      stickyFirstColumn
      stickyOn="all"
      aria-label={label}
      aria-rowcount={rows.length}
    >
      <colgroup>
        {widths.map((width, column) => (
          <col key={column} style={{ width: `${width}rem` }} />
        ))}
      </colgroup>
      <TableHeader>
        <TableRow>
          {header.map((name, column) => (
            <TableHead key={column} dir="auto" lang={lang}>
              {name}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        <SpacerRow height={before} columns={header.length} />
        {indexes.map((index) => (
          <TableRow
            key={index}
            ref={measureRow}
            data-index={index}
            aria-rowindex={index + 2}
            alignY="top"
          >
            {body[index]!.map((cell, column) => (
              <TableCell key={column} overflow="preserve" dir="auto" lang={lang}>
                {cell}
              </TableCell>
            ))}
          </TableRow>
        ))}
        <SpacerRow height={after} columns={header.length} />
      </TableBody>
    </Table>
  );
}

function SubtitleRows({
  rows,
  label,
  lang,
}: {
  rows: SubtitleLine[];
  label: string;
  lang?: string;
}) {
  "use no memo";
  const scrollRef = useRef<HTMLDivElement>(null);
  const { indexes, before, after, measureRow } = useRowsInView(
    rows.length,
    SUBTITLE_ROW_HEIGHT,
    scrollRef,
  );
  return (
    <Table
      scrollRef={scrollRef}
      density="compact"
      layout="fixed"
      maxHeight="container"
      stickyHeader
      stickyFirstColumn
      aria-label={label}
      aria-rowcount={rows.length + 1}
    >
      <colgroup>
        <col style={{ width: "8.5rem" }} />
        <col />
      </colgroup>
      <TableHeader>
        <TableRow>
          <TableHead>
            <FormattedMessage {...messages.time} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.subtitle} />
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <SpacerRow height={before} columns={2} />
        {indexes.map((index) => {
          const row = rows[index]!;
          return (
            <TableRow
              key={index}
              ref={measureRow}
              data-index={index}
              aria-rowindex={index + 2}
              alignY="top"
            >
              <TableCell tone="subtle" overflow="nowrap" mono dir="ltr">
                {row.start}
                <br />
                {row.end}
              </TableCell>
              <TableCell overflow="preserve" dir="auto" lang={lang}>
                {row.text}
              </TableCell>
            </TableRow>
          );
        })}
        <SpacerRow height={after} columns={2} />
      </TableBody>
    </Table>
  );
}

function TextRows({
  rows,
  lang,
  scrollRef,
}: {
  rows: string[];
  lang?: string;
  scrollRef: RefObject<HTMLElement | null>;
}) {
  "use no memo";
  const { indexes, before, after, measureRow } = useRowsInView(
    rows.length,
    TEXT_LINE_HEIGHT,
    scrollRef,
  );
  return (
    <Box paddingX="1.5u" paddingY="1u">
      {/* Room for the lines that are not drawn, which no layout component can leave. */}
      {/* oxlint-disable-next-line hyperlocalise/no-raw-html */}
      <div style={{ paddingBlock: `${before}px ${after}px` }}>
        {indexes.map((index) => (
          <Box key={index} ref={measureRow} data-index={index}>
            <Text
              tagName="div"
              font="mono"
              size="xsmall"
              preserveWhitespace
              breakBehavior="anywhere"
              dir="auto"
              lang={lang}
            >
              {/* An empty line keeps its height. */}
              {rows[index] || " "}
            </Text>
          </Box>
        ))}
      </div>
    </Box>
  );
}
