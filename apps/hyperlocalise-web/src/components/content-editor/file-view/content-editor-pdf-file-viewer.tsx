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
import { useEffect, useRef, useState } from "react";
import { FormattedMessage } from "react-intl";

import { contentEditorFileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";

const PDF_OVERFLOW_HEADER = "x-hyperlocalise-overflow-keys";

type PdfLoadResult =
  | { kind: "pdf"; bytes: Uint8Array; overflowKeyCount: number }
  | { kind: "missing" }
  | { kind: "script_unsupported"; message: string }
  | { kind: "error"; message: string };

async function loadPdfFromUrl(src: string): Promise<PdfLoadResult> {
  try {
    return await fetchPdf(src);
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : String(error) };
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
      const body = (await response.json()) as { error?: string; message?: string };
      if (body.error === "pdf_script_unsupported") {
        return {
          kind: "script_unsupported",
          message: body.message ?? "",
        };
      }
      if (body.message?.trim()) {
        return { kind: "error", message: body.message };
      }
    }
    return { kind: "error", message: `HTTP ${response.status}` };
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
  cssWidth,
  aspectRatio,
}: {
  pdf: PdfDocumentProxy;
  pageNumber: number;
  cssWidth: number;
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
    if (!isNearViewport) {
      return;
    }
    const slot = slotRef.current;
    if (!slot || slot.querySelector("canvas")) {
      return;
    }
    let cancelled = false;
    async function render() {
      const page = await pdf.getPage(pageNumber);
      if (cancelled) {
        return;
      }
      const baseViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: cssWidth / baseViewport.width });
      const dpr = Math.min(window.devicePixelRatio || 1, PDF_PREVIEW_MAX_DPR);
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      canvas.className = "mx-auto block max-w-full bg-white shadow-resting";
      const context = canvas.getContext("2d");
      if (!context) {
        return;
      }
      context.scale(dpr, dpr);
      await page.render({ canvasContext: context, viewport, canvas }).promise;
      if (!cancelled) {
        slot?.appendChild(canvas);
      }
    }
    void render();
    return () => {
      cancelled = true;
    };
  }, [cssWidth, isNearViewport, pageNumber, pdf]);

  return (
    <div ref={slotRef} className="mb-4 flex min-h-24 justify-center" style={{ aspectRatio }}>
      {!isNearViewport ? (
        <Row spacing="0" alignY="center" width="auto">
          <Spinner size="lg" tone="subtle" aria-hidden />
        </Row>
      ) : null}
    </div>
  );
}

function PdfCanvasPages({ bytes, className }: { bytes: Uint8Array; className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState<{
    pdf: PdfDocumentProxy;
    dims: { width: number; aspectRatio: string }[];
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const abortController = new AbortController();
    const { signal } = abortController;
    // Read layout synchronously while `container` is still narrowed non-null.
    const cssWidth = Math.max(container.clientWidth, 320);
    let pdf: PdfDocumentProxy | null = null;

    async function init() {
      setError(null);
      setReady(null);
      try {
        pdf = await loadPdfDocument(bytes);
        if (signal.aborted) {
          return;
        }
        // Measure every page up front (cheap) but render lazily: each page
        // draws its canvas only when scrolled near the viewport, so a
        // 100-page PDF no longer mounts 100 full-resolution canvases.
        const dims: { width: number; aspectRatio: string }[] = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (signal.aborted) {
            return;
          }
          const page = await pdf.getPage(pageNumber);
          const base = page.getViewport({ scale: 1 });
          dims.push({ width: cssWidth, aspectRatio: `${base.width} / ${base.height}` });
        }
        if (!signal.aborted && pdf) {
          setReady({ pdf, dims });
        }
      } catch (renderError) {
        if (!signal.aborted) {
          setError(renderError instanceof Error ? renderError.message : String(renderError));
        }
      }
    }

    void init();
    return () => {
      abortController.abort();
      if (pdf) {
        void pdf.loadingTask.destroy();
      }
    };
  }, [bytes]);

  if (error) {
    return (
      <div
        className={cn(
          "flex min-h-56 items-center justify-center p-4 text-sm text-destructive",
          className,
        )}
      >
        {error}
      </div>
    );
  }

  return (
    <div className={cn("min-h-56 w-full", className)}>
      {ready === null ? (
        <Box display="flex" minHeight="frame" alignX="center" alignY="center">
          <Spinner size="lg" tone="subtle" />
        </Box>
      ) : null}
      <Box ref={containerRef} width="full" paddingY="1u">
        {ready?.dims.map((page, index) => (
          <PdfLazyPage
            key={index}
            pdf={ready.pdf}
            pageNumber={index + 1}
            cssWidth={page.width}
            aspectRatio={page.aspectRatio}
          />
        ))}
      </Box>
    </div>
  );
}

export function ContentEditorPdfFileViewerPane({
  role,
  src,
  seedSrc,
  isLoading,
}: {
  role: "source" | "target";
  src?: string | null;
  seedSrc?: string | null;
  isLoading?: boolean;
}) {
  const [loadState, setLoadState] = useState<
    | { status: "idle" }
    | { status: "loading" }
    | {
        status: "ready";
        bytes: Uint8Array;
        overflowKeyCount: number;
        showingSourceFallback: boolean;
      }
    | { status: "script_unsupported"; message: string }
    | { status: "error"; message: string }
  >({ status: "idle" });

  useEffect(() => {
    const abortController = new AbortController();
    const { signal } = abortController;

    async function run() {
      if (isLoading) {
        setLoadState({ status: "idle" });
        return;
      }
      const primary = src?.trim() || null;
      if (!primary) {
        setLoadState({ status: "idle" });
        return;
      }

      setLoadState({ status: "loading" });
      const primaryResult = await loadPdfFromUrl(primary);
      if (signal.aborted) {
        return;
      }

      if (primaryResult.kind === "pdf") {
        setLoadState({
          status: "ready",
          bytes: primaryResult.bytes,
          overflowKeyCount: primaryResult.overflowKeyCount,
          showingSourceFallback: false,
        });
        return;
      }

      if (primaryResult.kind === "script_unsupported") {
        setLoadState({
          status: "script_unsupported",
          message: primaryResult.message,
        });
        return;
      }

      if (primaryResult.kind === "missing" && role === "target" && seedSrc?.trim()) {
        const fallback = await loadPdfFromUrl(seedSrc);
        if (signal.aborted) {
          return;
        }
        if (fallback.kind === "pdf") {
          setLoadState({
            status: "ready",
            bytes: fallback.bytes,
            overflowKeyCount: 0,
            showingSourceFallback: true,
          });
          return;
        }
      }

      if (primaryResult.kind === "error") {
        setLoadState({ status: "error", message: primaryResult.message });
        return;
      }
      setLoadState({ status: "idle" });
    }

    void run();
    return () => abortController.abort();
  }, [isLoading, role, seedSrc, src]);

  if (isLoading || loadState.status === "loading") {
    return (
      <Box
        display="flex"
        minHeight="frame"
        alignX="center"
        alignY="center"
        border="standard"
        borderStyle="dashed"
      >
        <Spinner size="lg" tone="subtle" />
      </Box>
    );
  }

  if (loadState.status === "script_unsupported") {
    return (
      <Box
        display="flex"
        minHeight="frame"
        alignX="center"
        alignY="center"
        border="standard"
        borderStyle="dashed"
        padding="2u"
      >
        <Text alignment="center" size="small" tone="subtle">
          {loadState.message.trim() ? (
            loadState.message
          ) : (
            <FormattedMessage {...contentEditorFileViewMessages.pdfScriptUnsupported} />
          )}
        </Text>
      </Box>
    );
  }

  if (loadState.status === "error") {
    return (
      <Box
        display="flex"
        minHeight="frame"
        alignX="center"
        alignY="center"
        border="standard"
        borderStyle="dashed"
        padding="2u"
      >
        <Text alignment="center" size="small" tone="critical">
          {loadState.message}
        </Text>
      </Box>
    );
  }

  if (loadState.status !== "ready") {
    return (
      <Box
        display="flex"
        minHeight="frame"
        alignX="center"
        alignY="center"
        border="standard"
        borderStyle="dashed"
        padding="2u"
      >
        <Text alignment="center" size="small" tone="subtle">
          <FormattedMessage
            {...(role === "source"
              ? contentEditorFileViewMessages.sourceEmpty
              : contentEditorFileViewMessages.targetEmpty)}
          />
        </Text>
      </Box>
    );
  }

  return (
    <Box display="flex" minHeight="0" flexDirection="column" spacing="1u">
      {loadState.showingSourceFallback ? (
        <Text alignment="center" size="xsmall" tone="subtle">
          <FormattedMessage {...contentEditorFileViewMessages.pdfTargetNotReady} />
        </Text>
      ) : null}
      {loadState.overflowKeyCount > 0 ? (
        <Text alignment="center" size="xsmall" tone="warn">
          <FormattedMessage
            {...contentEditorFileViewMessages.pdfOverflowWarning}
            values={{ count: loadState.overflowKeyCount }}
          />
        </Text>
      ) : null}
      <PdfCanvasPages bytes={loadState.bytes} />
    </Box>
  );
}
