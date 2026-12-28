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
// @vitest-environment happy-dom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vite-plus/test";

import { IntlProvider } from "react-intl";

const { getDocumentProxyMock } = vi.hoisted(() => ({
  getDocumentProxyMock: vi.fn(),
}));

vi.mock("unpdf", () => ({
  getDocumentProxy: getDocumentProxyMock,
}));

import { ContentEditorPdfFileViewerPane } from "./pdf-file-viewer";

const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);

const destroyLoadingTaskMock = vi.fn(async () => {});

function mockPdfDocument() {
  return {
    loadingTask: { destroy: destroyLoadingTaskMock },
    numPages: 1,
    getPage: vi.fn(async () => ({
      getViewport: ({ scale }: { scale: number }) => ({
        width: 100 * scale,
        height: 120 * scale,
      }),
      render: vi.fn(() => ({ promise: Promise.resolve() })),
    })),
  };
}

describe("ContentEditorPdfFileViewerPane", () => {
  const fetchMock = vi.fn();
  const observed: {
    callback: IntersectionObserverCallback;
    elements: Element[];
  }[] = [];

  class FakeIntersectionObserver {
    private record: { callback: IntersectionObserverCallback; elements: Element[] };

    constructor(callback: IntersectionObserverCallback) {
      this.record = { callback, elements: [] };
      observed.push(this.record);
    }

    observe(element: Element) {
      this.record.elements.push(element);
    }

    unobserve() {}

    disconnect() {}
  }

  beforeEach(() => {
    vi.clearAllMocks();
    observed.length = 0;
    vi.stubGlobal("fetch", fetchMock);
    getDocumentProxyMock.mockResolvedValue(mockPdfDocument());
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ scale: vi.fn() })) as never;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function intersectAll() {
    for (const { callback, elements } of observed) {
      callback(
        elements.map((target) => ({ isIntersecting: true, target }) as IntersectionObserverEntry),
        {} as IntersectionObserver,
      );
    }
  }

  it("renders the target PDF and shows overflow count", async () => {
    fetchMock.mockResolvedValue(
      new Response(pdfBytes, {
        status: 200,
        headers: {
          "content-type": "application/pdf",
          "x-hyperlocalise-overflow-keys": "page-1#1,page-1#2",
        },
      }),
    );

    const { container, unmount } = render(
      <IntlProvider locale="en" messages={{}}>
        <ContentEditorPdfFileViewerPane role="target" filename="terms.pdf" src="/target.pdf" />
      </IntlProvider>,
    );

    await waitFor(() => {
      expect(observed.length).toBe(1);
    });
    intersectAll();
    await waitFor(() => {
      expect(container.querySelector("canvas")).toBeTruthy();
    });
    expect(screen.getByText(/2 blocks were shrunk/i)).toBeTruthy();
    expect(screen.queryByText(/destroy is not a function/i)).toBeNull();
    expect(destroyLoadingTaskMock).not.toHaveBeenCalled();
    unmount();
    await waitFor(() => {
      expect(destroyLoadingTaskMock).toHaveBeenCalled();
    });
  });

  it("renders pages lazily instead of mounting every canvas", async () => {
    const doc = mockPdfDocument();
    doc.numPages = 3;
    getDocumentProxyMock.mockResolvedValue(doc);
    fetchMock.mockResolvedValue(
      new Response(pdfBytes, {
        status: 200,
        headers: { "content-type": "application/pdf" },
      }),
    );

    const { container } = render(
      <IntlProvider locale="en" messages={{}}>
        <ContentEditorPdfFileViewerPane role="target" filename="terms.pdf" src="/target.pdf" />
      </IntlProvider>,
    );

    await waitFor(() => {
      expect(observed.length).toBe(3);
    });
    // Placeholders mount for every page, but no page renders yet.
    expect(container.querySelector("canvas")).toBeNull();

    intersectAll();
    await waitFor(() => {
      expect(container.querySelectorAll("canvas").length).toBe(3);
    });
  });

  it("falls back to the source PDF when the target is missing", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === "/target.pdf") {
        return new Response(null, { status: 404 });
      }
      return new Response(pdfBytes, {
        status: 200,
        headers: { "content-type": "application/pdf" },
      });
    });

    render(
      <IntlProvider locale="en" messages={{}}>
        <ContentEditorPdfFileViewerPane
          role="target"
          filename="terms.pdf"
          src="/target.pdf"
          seedSrc="/source.pdf"
        />
      </IntlProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/No translated PDF yet/i)).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith("/source.pdf", { credentials: "include" });
  });

  it("shows the export error instead of the source fallback", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === "/target.pdf") {
        return Response.json(
          { error: "pdf_export_failed", message: "missing server call token" },
          { status: 500 },
        );
      }
      return new Response(pdfBytes, {
        status: 200,
        headers: { "content-type": "application/pdf" },
      });
    });

    render(
      <IntlProvider locale="en" messages={{}}>
        <ContentEditorPdfFileViewerPane
          role="target"
          filename="terms.pdf"
          src="/target.pdf"
          seedSrc="/source.pdf"
        />
      </IntlProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Couldn't show this file")).toBeTruthy();
    });
    // What the server said is for its log, not for translators.
    expect(screen.queryByText("missing server call token")).toBeNull();
    expect(screen.queryByText(/No translated PDF yet/i)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalledWith("/source.pdf", { credentials: "include" });
  });

  it("offers to try again when the PDF request fails", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    fetchMock.mockResolvedValue(
      new Response(pdfBytes, { status: 200, headers: { "content-type": "application/pdf" } }),
    );

    render(
      <IntlProvider locale="en" messages={{}}>
        <ContentEditorPdfFileViewerPane role="target" filename="terms.pdf" src="/target.pdf" />
      </IntlProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("group", { name: "terms.pdf" })).toBeTruthy();
    expect(screen.queryByText("Couldn't show this file")).toBeNull();
  });

  it("keeps the pages on screen when the next version does not load", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(pdfBytes, { status: 200, headers: { "content-type": "application/pdf" } }),
    );
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));

    const pane = (src: string) => (
      <IntlProvider locale="en" messages={{}}>
        <ContentEditorPdfFileViewerPane role="target" filename="terms.pdf" src={src} />
      </IntlProvider>
    );
    const { rerender } = render(pane("/target.pdf"));
    await waitFor(() => expect(observed.length).toBe(1));

    rerender(pane("/target.pdf?revision=2"));
    expect(await screen.findByText("Couldn't show this file")).toBeTruthy();
    expect(screen.getByRole("group", { name: "terms.pdf" })).toBeTruthy();
  });

  it("shows script unsupported errors from the download route", async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        { error: "pdf_script_unsupported", message: "Arabic script is not supported." },
        { status: 422, headers: { "content-type": "application/json" } },
      ),
    );

    render(
      <IntlProvider locale="en" messages={{}}>
        <ContentEditorPdfFileViewerPane role="target" filename="terms.pdf" src="/target.pdf" />
      </IntlProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/cannot render the target script/)).toBeTruthy();
    });
  });
});
