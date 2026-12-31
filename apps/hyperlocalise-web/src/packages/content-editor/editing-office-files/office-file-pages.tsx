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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";

import {
  FileViewLoading,
  FileViewPaneState,
} from "@/packages/content-editor/showing-files/file-view-layout";

import { stringFileViewerMessages } from "@/packages/content-editor/showing-files/string-file-viewer.messages";
import { mountOfficePages, type OfficePagesHandle } from "./converting/office-pages-host";
import { officeFilesMessages } from "./office-files.messages";
import type { ContentEditorOfficeKind } from "./office-mime";

type Layer = { element: HTMLElement; handle: OfficePagesHandle };

/** The element inside a layer that scrolls. */
function scroller(element: HTMLElement): HTMLElement | null {
  for (const child of element.querySelectorAll<HTMLElement>("*")) {
    if (child.scrollHeight > child.clientHeight && child.clientHeight > 0) {
      const overflow = getComputedStyle(child).overflowY;
      if (overflow === "auto" || overflow === "scroll") {
        return child;
      }
    }
  }
  return null;
}

function removeLayer(layer: Layer) {
  layer.handle.dispose();
  layer.element.remove();
}

/**
 * An Office file drawn as its pages, slides or sheets, to look at while translating. When `src`
 * changes, as it does after each save, the old pages stay until the new ones are drawn, and the
 * reader keeps their place. Fills its container, which needs a height.
 */
export function OfficeFilePages({
  kind,
  src,
  emptyLabel,
}: {
  kind: ContentEditorOfficeKind;
  src: string;
  /** Said when there is no file at `src` yet. */
  emptyLabel: string;
}) {
  const intl = useIntl();
  const containerRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<Layer | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "empty" | "failed">(
    "loading",
  );
  const [hasPages, setHasPages] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const abortController = new AbortController();
    const { signal } = abortController;

    async function draw(host: HTMLElement) {
      setState("loading");
      const element = document.createElement("div");
      element.className = "absolute inset-0";
      try {
        const response = await fetch(src, { credentials: "include", signal });
        if (response.status === 404 && !layerRef.current) {
          setState("missing");
          return;
        }
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const content = new Uint8Array(await response.arrayBuffer());
        signal.throwIfAborted();
        // Drawn under the pages on screen: it needs its real size to lay itself out.
        host.prepend(element);
        const handle = await mountOfficePages(element, kind, content, signal);
        const previous = layerRef.current;
        if (previous) {
          const from = scroller(previous.element);
          const to = scroller(element);
          if (from && to) {
            to.scrollTop = from.scrollTop;
            to.scrollLeft = from.scrollLeft;
          }
          removeLayer(previous);
        }
        layerRef.current = { element, handle };
        setHasPages(true);
        setState(handle.isEmpty ? "empty" : "ready");
      } catch {
        element.remove();
        if (!signal.aborted) {
          setState("failed");
        }
      }
    }

    void draw(container);
    return () => abortController.abort();
  }, [attempt, kind, src]);

  useEffect(
    () => () => {
      if (layerRef.current) {
        removeLayer(layerRef.current);
        layerRef.current = null;
      }
    },
    [],
  );

  return (
    <>
      <div
        ref={containerRef}
        className="absolute inset-0 bg-muted"
        aria-busy={state === "loading"}
      />
      {state === "loading" ? <FileViewLoading isNewerVersion={hasPages} /> : null}
      {state === "missing" || state === "empty" ? (
        <div className="absolute inset-0 bg-card">
          <FileViewPaneState>
            {state === "missing" ? (
              emptyLabel
            ) : (
              <FormattedMessage {...stringFileViewerMessages.empty} />
            )}
          </FileViewPaneState>
        </div>
      ) : null}
      {state === "failed" ? (
        <div className="absolute inset-x-3 top-3 z-10">
          <FailureNotice
            title={intl.formatMessage(officeFilesMessages.pagesFailed)}
            reason={intl.formatMessage(officeFilesMessages.pagesFailedReason)}
            action={
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setAttempt((current) => current + 1)}
              >
                <FormattedMessage {...officeFilesMessages.pagesTryAgain} />
              </Button>
            }
          />
        </div>
      ) : null}
    </>
  );
}
