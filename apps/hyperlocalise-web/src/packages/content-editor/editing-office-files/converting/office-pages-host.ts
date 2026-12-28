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
import type { ContentEditorOfficeKind } from "../office-mime";
import { extractPptxSlideTexts } from "./pptx-text";
import { mountPptxSlideViewer } from "./pptx-slide-viewer";
import { mountPptxTextForm } from "./pptx-text-form";
import { readableWorkbook } from "./readable-workbook";
import { isErr } from "@/lib/primitives/result/results";

export type OfficePagesHandle = {
  /** A deck without slides has nothing to draw. */
  isEmpty?: boolean;
  dispose: () => void;
};

/** Draws a Word file as a scrolling column of its pages, each fitted to the container's width. */
async function mountDocxPages(
  container: HTMLElement,
  content: Uint8Array,
  signal?: AbortSignal,
): Promise<OfficePagesHandle> {
  const { DocxScrollViewer } = await import("@silurus/ooxml/docx");
  signal?.throwIfAborted();
  const viewer = new DocxScrollViewer(container, {
    enableTextSelection: true,
    background: "transparent",
  });
  try {
    // The viewer parses in a worker, so it is given its own copy of the file.
    await viewer.load(content.slice().buffer);
    signal?.throwIfAborted();
  } catch (error) {
    viewer.destroy();
    throw error;
  }
  return { dispose: () => viewer.destroy() };
}

/** Draws an Excel workbook with its sheet tabs, pictures and the results of its formulas. */
async function mountXlsxSheets(
  container: HTMLElement,
  content: Uint8Array,
  signal?: AbortSignal,
): Promise<OfficePagesHandle> {
  const { XlsxViewer } = await import("@silurus/ooxml/xlsx");
  const workbook = await readableWorkbook(content);
  signal?.throwIfAborted();
  const viewer = new XlsxViewer(container, { showZoomSlider: true });
  try {
    await viewer.load(workbook.slice().buffer);
    signal?.throwIfAborted();
  } catch (error) {
    viewer.destroy();
    throw error;
  }
  return { dispose: () => viewer.destroy() };
}

/** Draws a deck as its slides. A deck that cannot be drawn lists its text. */
async function mountPptxSlides(
  container: HTMLElement,
  content: Uint8Array,
  signal?: AbortSignal,
): Promise<OfficePagesHandle> {
  try {
    return await mountPptxSlideViewer(container, content, { signal });
  } catch (error) {
    signal?.throwIfAborted();
    const slides = await extractPptxSlideTexts(content);
    if (isErr(slides)) {
      throw error;
    }
    container.replaceChildren();
    return mountPptxTextForm(container, slides.value, { readOnly: true });
  }
}

/**
 * Draws an Office file to look at, not to edit. Unlike the editor, it keeps everything in the
 * file: pictures, headers and footers, table designs and right-to-left text. The container needs
 * a bounded height.
 */
export function mountOfficePages(
  container: HTMLElement,
  kind: ContentEditorOfficeKind,
  content: Uint8Array,
  signal?: AbortSignal,
): Promise<OfficePagesHandle> {
  switch (kind) {
    case "docx":
      return mountDocxPages(container, content, signal);
    case "xlsx":
      return mountXlsxSheets(container, content, signal);
    case "pptx":
      return mountPptxSlides(container, content, signal);
  }
}
