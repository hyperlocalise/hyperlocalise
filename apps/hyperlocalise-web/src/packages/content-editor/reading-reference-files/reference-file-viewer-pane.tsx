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
import { lazy, Suspense, useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { ImageLightbox } from "@/components/ui/image-lightbox/image-lightbox";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { ContentEditorVideoPreview } from "@/packages/content-editor/showing-files/video-preview";
import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";

import type { ReferenceFileContent } from "./reference-file-content";
import { referenceFilesPanelMessages as messages } from "./reference-files-panel.messages";

const PdfPages = lazy(async () => ({
  default: (await import("@/packages/content-editor/showing-files/pdf-file-viewer"))
    .ContentEditorPdfFileViewerPane,
}));

const OfficeFile = lazy(async () => ({
  default: (await import("@/packages/content-editor/editing-office-files/office-file-viewer"))
    .ContentEditorOfficeFileViewerPane,
}));

/**
 * The browser's own PDF viewer can zoom, search, copy and print. Phones and tablets say they have
 * one too, but show only the first page inside another page.
 */
function hasBrowserPdfViewer() {
  return navigator.pdfViewerEnabled && !window.matchMedia("(pointer: coarse)").matches;
}

/** One reference file, to read and not to change. */
export function ReferenceFileViewerPane({
  filename,
  content,
}: {
  filename: string;
  content: ReferenceFileContent;
}) {
  const [showsBrowserPdf] = useState(hasBrowserPdfViewer);

  if ("text" in content) {
    return (
      <Scrolling>
        {content.isCut ? (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...messages.cut} />
          </Text>
        ) : null}
        {content.viewer.type === "markdown" ? (
          <MarkdownPreview value={content.text} variant="minimal" />
        ) : (
          <Text
            tagName="div"
            size="small"
            lineHeight="relaxed"
            preserveWhitespace
            breakBehavior="word"
            dir="auto"
            lang=""
          >
            {content.text}
          </Text>
        )}
      </Scrolling>
    );
  }

  const { viewer, url } = content;
  switch (viewer.type) {
    case "pdf":
      return showsBrowserPdf ? (
        <Box flexSize="grow" minHeight="0">
          {/* A frame takes the pointer, which stops people who drag the panel's edge over it. */}
          <iframe
            key={url}
            title={filename}
            src={`${url}#view=FitH`}
            className="block size-full border-0 in-data-resizing:pointer-events-none"
          />
        </Box>
      ) : (
        // The pages bring their own scroll area.
        <Box flexSize="fill">
          <Suspense fallback={<Loading />}>
            <PdfPages role="source" src={url} filename={filename} />
          </Suspense>
        </Box>
      );
    case "image":
      return (
        <Scrolling>
          <ImageLightbox
            alt={filename}
            imageUrl={url}
            trigger={<img src={url} alt={filename} className="mx-auto block max-w-full" />}
          />
        </Scrolling>
      );
    case "video":
      return (
        <Scrolling>
          <ContentEditorVideoPreview src={url} />
        </Scrolling>
      );
    case "office":
      return (
        <Box flexSize="grow" minHeight="0">
          <Suspense fallback={<Loading />}>
            <OfficeFile
              key={url}
              kind={viewer.office}
              role="source"
              src={url}
              filename={filename}
              canEdit={false}
            />
          </Suspense>
        </Box>
      );
  }
}

function Scrolling({ children }: { children: ReactNode }) {
  return (
    <ScrollArea height="fill">
      <Box padding="1.5u" display="flex" flexDirection="column" spacing="1u">
        {children}
      </Box>
    </ScrollArea>
  );
}

function Loading() {
  return (
    <Box display="flex" alignX="center" alignY="center" paddingY="6u">
      <Spinner size="lg" tone="subtle" />
    </Box>
  );
}
