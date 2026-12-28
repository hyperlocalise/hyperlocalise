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
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { showingFilesMessages } from "./showing-files.messages";
import { pdfFileViewerMessages } from "./pdf-file-viewer.messages";
import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { FileViewLoading, FileViewPaneState } from "./file-view-layout";
import { stringFileViewerMessages as messages } from "./string-file-viewer.messages";

const PDF_OVERFLOW_HEADER = "x-hyperlocalise-overflow-keys";

type PdfLoadResult =
  | { kind: "pdf"; bytes: Uint8Array; overflowKeyCount: number }
  | { kind: "missing" }
  | { kind: "script_unsupported" }
  | { kind: "error" };

async function loadPdfFromUrl(src: string): Promise<PdfLoadResult> {
  try {
    return await fetchPdf(src);
  } catch {
    return { kind: "error" };
  }
}

async function fetchPdf(src: string): Promise<PdfLoadResult> {
  const response = await fetch(src, { credentials: "include" });
  if (response.status === 404) {
    return { kind: "missing" };
  }
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (!response.ok) {
    if (contentType.includes("json")) {
      const body = (await response.json()) as { error?: string };
      if (body.error === "pdf_script_unsupported") {
        return { kind: "script_unsupported" };
      }
    }
    return { kind: "error" };
  }
  if (!contentType.includes("pdf")) {
    return { kind: "missing" };
  }
  const overflowHeader = response.headers.get(PDF_OVERFLOW_HEADER);
  const overflowKeyCount = overflowHeader
    ? overflowHeader.split(",").filter((key) => key.trim()).length
    : 0;
  return {
    kind: "pdf",
    bytes: new Uint8Array(await response.arrayBuffer()),
    overflowKeyCount,
  };
}

// Backing-store pixels per CSS pixel for preview canvases. Capped so a 3x
// phone display doesn't quadruple canvas memory per page.
const PDF_PREVIEW_MAX_DPR = 2;
const PDF_PREVIEW_MIN_WIDTH = 320;

type PdfDocumentProxy = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<{
    getViewport: (options: { scale: number }) => { width: number; height: number };
    render: (options: {
      canvasContext: CanvasRenderingContext2D;
      viewport: { width: number; height: number };
      canvas: HTMLCanvasElement;
    }) => { promise: Promise<void> };
  }>;
  loadingTask: { destroy: () => Promise<void> };
};

async function loadPdfDocument(bytes: Uint8Array): Promise<PdfDocumentProxy> {
  const unpdf = (await import("unpdf")) as unknown as {
    getDocumentProxy: (data: Uint8Array) => Promise<PdfDocumentProxy>;
  };
  return unpdf.getDocumentProxy(bytes.slice());
}

function PdfLazyPage({
  pdf,
  pageNumber,
  aspectRatio,
}: {
  pdf: PdfDocumentProxy;
  pageNumber: number;
  aspectRatio: string;
}) {
  const slotRef = useRef<HTMLDivElement>(null);
  const [isNearViewport, setIsNearViewport] = useState(false);

  useEffect(() => {
    const slot = slotRef.current;
    if (!slot) {
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      setIsNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: "600px" },
    );
    observer.observe(slot);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const slot = slotRef.current;
    if (!isNearViewport || !slot) {
      return;
    }
    let cancelled = false;
    async function render(target: HTMLElement) {
      const page = await pdf.getPage(pageNumber);
      if (cancelled) {
        return;
      }
      const cssWidth = Math.max(target.clientWidth, PDF_PREVIEW_MIN_WIDTH);
      const dpr = Math.min(window.devicePixelRatio || 1, PDF_PREVIEW_MAX_DPR);
      const viewport = page.getViewport({
        scale: (cssWidth * dpr) / page.getViewport({ scale: 1 }).width,
      });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      // As wide as its slot, so that a page never stretches when the pane changes width.
      canvas.className = "block size-full";
      const context = canvas.getContext("2d");
      if (!context) {
        return;
      }
      await page.render({ canvasContext: context, viewport, canvas }).promise;
      if (!cancelled) {
        // Until now the slot kept the page of the file before this one.
        target.replaceChildren(canvas);
      }
    }
    // A page that can't be drawn stays blank among the others.
    render(slot).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isNearViewport, pageNumber, pdf]);

  return <div ref={slotRef} className="bg-white shadow-resting" style={{ aspectRatio }} />;
}

/** The pages of a PDF. When `bytes` change, the old pages stay until the new ones are drawn. */
function PdfCanvasPages({ bytes, onFailed }: { bytes: Uint8Array; onFailed: () => void }) {
  const [shown, setShown] = useState<{ pdf: PdfDocumentProxy; aspectRatios: string[] } | null>(
    null,
  );
  const handleFailed = useEffectEvent(onFailed);

  useEffect(() => {
    let cancelled = false;
    async function open() {
      const pdf = await loadPdfDocument(bytes);
      try {
        // Every page is measured first, which is quick, and drawn once it is near the screen: a
        // file of 100 pages would need 100 full-size canvases.
        const aspectRatios: string[] = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages && !cancelled; pageNumber += 1) {
          const { width, height } = (await pdf.getPage(pageNumber)).getViewport({ scale: 1 });
          aspectRatios.push(`${width} / ${height}`);
        }
        if (cancelled) {
          void pdf.loadingTask.destroy();
          return;
        }
        setShown({ pdf, aspectRatios });
      } catch (error) {
        void pdf.loadingTask.destroy();
        throw error;
      }
    }
    open().catch(() => {
      if (!cancelled) handleFailed();
    });
    return () => {
      cancelled = true;
    };
  }, [bytes]);

  // A file is closed once another one is on screen in its place.
  useEffect(() => {
    if (!shown) return;
    return () => void shown.pdf.loadingTask.destroy();
  }, [shown]);

  if (!shown) {
    return <PaneSpinner />;
  }
  return (
    <div className="flex flex-col gap-4 p-3">
      {shown.aspectRatios.map((aspectRatio, index) => (
        <PdfLazyPage key={index} pdf={shown.pdf} pageNumber={index + 1} aspectRatio={aspectRatio} />
      ))}
    </div>
  );
}

function PaneSpinner() {
  return (
    <Box position="relative" minHeight="frame" height="full">
      <FileViewLoading />
    </Box>
  );
}

type PdfPaneState =
  | { status: "empty" | "loading" | "script_unsupported" | "failed" }
  | {
      status: "ready";
      bytes: Uint8Array;
      overflowKeyCount: number;
      isSourceFallback: boolean;
      /** What happened to the version after this one: these pages stay until it is there. */
      next?: "loading" | "failed";
    };

export function ContentEditorPdfFileViewerPane({
  role,
  filename,
  src,
  seedSrc,
  isLoading = false,
}: {
  role: "source" | "target";
  filename: string;
  src?: string | null;
  /** The source file, shown while there is no translated one. */
  seedSrc?: string | null;
  isLoading?: boolean;
}) {
  const intl = useIntl();
  const [state, setState] = useState<PdfPaneState>({ status: src ? "loading" : "empty" });
  const [attempt, setAttempt] = useState(0);
  const primary = src?.trim() || null;
  const fallback = role === "target" ? seedSrc?.trim() || null : null;

  useEffect(() => {
    if (isLoading) return;
    if (!primary) {
      setState({ status: "empty" });
      return;
    }
    const abortController = new AbortController();
    const { signal } = abortController;

    async function load(from: string) {
      // The pages on screen stay while the next version of the file loads.
      setState((current) =>
        current.status === "ready" ? { ...current, next: "loading" } : { status: "loading" },
      );
      let result = await loadPdfFromUrl(from);
      const isSourceFallback = result.kind === "missing" && fallback !== null;
      if (isSourceFallback && !signal.aborted) {
        result = await loadPdfFromUrl(fallback);
      }
      if (signal.aborted) return;
      switch (result.kind) {
        case "pdf":
          setState({
            status: "ready",
            bytes: result.bytes,
            overflowKeyCount: result.overflowKeyCount,
            isSourceFallback,
          });
          return;
        case "missing":
          setState({ status: "empty" });
          return;
        case "script_unsupported":
          setState({ status: "script_unsupported" });
          return;
        case "error":
          setState((current) =>
            current.status === "ready" ? { ...current, next: "failed" } : { status: "failed" },
          );
      }
    }

    void load(primary);
    return () => abortController.abort();
  }, [attempt, fallback, isLoading, primary]);

  if (isLoading || state.status === "loading") {
    return <PaneSpinner />;
  }

  const failureNotice = (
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
  );

  if (state.status === "failed") {
    return <Box padding="1.5u">{failureNotice}</Box>;
  }

  if (state.status !== "ready") {
    return (
      <FileViewPaneState>
        <FormattedMessage
          {...(state.status === "script_unsupported"
            ? pdfFileViewerMessages.pdfScriptUnsupported
            : role === "source"
              ? showingFilesMessages.sourceEmpty
              : showingFilesMessages.targetEmpty)}
        />
      </FileViewPaneState>
    );
  }

  return (
    <Box position="relative" height="full" minHeight="frame">
      <div className="absolute inset-0 flex flex-col">
        <Box
          flexSize="fill"
          overflow="scrollY"
          background="muted"
          tabIndex={0}
          role="group"
          aria-label={filename}
        >
          <PdfCanvasPages bytes={state.bytes} onFailed={() => setState({ status: "failed" })} />
        </Box>
        {/* Below the pages: a note that comes with a save would push them down. */}
        {state.isSourceFallback || state.overflowKeyCount > 0 ? (
          <Box paddingX="1.5u" paddingY="1u" flexSize="fixed" border="top" borderTone="faint">
            {state.isSourceFallback ? (
              <Text size="xsmall" tone="subtle">
                <FormattedMessage {...pdfFileViewerMessages.pdfTargetNotReady} />
              </Text>
            ) : null}
            {state.overflowKeyCount > 0 ? (
              <Text size="xsmall" tone="warn">
                <FormattedMessage
                  {...pdfFileViewerMessages.pdfOverflowWarning}
                  values={{ count: state.overflowKeyCount }}
                />
              </Text>
            ) : null}
          </Box>
        ) : null}
      </div>
      {state.next === "loading" ? <FileViewLoading isNewerVersion /> : null}
      {state.next === "failed" ? (
        <div className="absolute inset-x-3 top-3 z-10">{failureNotice}</div>
      ) : null}
    </Box>
  );
}
