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

import type { ComponentProps, ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  ContentEditorPresenceStore,
  presenceFileKey,
} from "@/packages/content-editor/working-together/presence-store";
import type { ContentEditorLiveSync } from "@/components/content-editor/project-file/live-sync/content-editor-live-sync";
import { ContentEditorLiveSyncProvider } from "@/components/content-editor/project-file/live-sync/content-editor-live-sync-context";
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import {
  ContentEditorStaleFileError,
  type ContentEditorSaveFile,
} from "@/packages/content-editor/working-together/file-save";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorFileViewPanel } from "./content-editor-file-view-panel";
import { writeCatFileViewSourcePaneVisible } from "@/packages/content-editor/showing-files/file-view-source-pane";

// Presence animation is checked in the browser; these tests verify panel state.
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: true }),
}));

vi.mock("motion/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("motion/react")>()),
  AnimatePresence: ({ children }: { children: ReactNode }) => children,
}));

// The real Office viewer loads Univer; these tests only cover the panel chrome around it.
vi.mock("@/packages/content-editor/editing-office-files/office-file-viewer", () => ({
  ContentEditorOfficeFileViewerPane: () => null,
}));

function imageSegment(overrides: Partial<ContentEditorSegment> = {}): ContentEditorSegment {
  return {
    id: "img-1",
    index: 1,
    key: "assets/hero.png",
    sourceText: "assets/hero.png",
    targetText: "",
    sourcePath: "assets/hero.png",
    sourceLocale: "en",
    targetLocale: "de",
    status: "needs_review",
    contentKind: "image_file",
    sourceAssetUrl: "https://example.com/source.png",
    targetAssetUrl: "https://example.com/target.png",
    ...overrides,
  };
}

describe("ContentEditorFileViewPanel", () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    writeCatFileViewSourcePaneVisible(true);
  });

  it("shows who is on the selected string of a document", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("# Guide\n")),
    );
    const presence = new ContentEditorPresenceStore();
    presence.setPeers("f1", "de", [
      { userId: "grace", userName: "Grace Hopper", keyId: "heading", editing: false },
      { userId: "ada", userName: "Ada Lovelace", keyId: "paragraph", editing: false },
    ]);
    render(
      <ContentEditorTestProviders>
        <ContentEditorLiveSyncProvider value={{ presence } as unknown as ContentEditorLiveSync}>
          <ContentEditorFileViewPanel
            segment={imageSegment({ id: "guide.md", contentKind: "document" })}
            selectedSegmentId="heading"
            viewerId="markdown"
          />
        </ContentEditorLiveSyncProvider>
      </ContentEditorTestProviders>,
    );
    expect(screen.getByText("Grace Hopper is on this string")).toBeInTheDocument();
    expect(screen.queryByText("Ada Lovelace is on this string")).not.toBeInTheDocument();
  });

  it.each(["image", "video", "docx"] as const)(
    "asks for a reviewer once at an approved %s, without the buttons that replace it",
    (viewerId) => {
      render(
        <ContentEditorTestProviders>
          <ContentEditorFileViewPanel
            segment={imageSegment({ status: "reviewed" })}
            viewerId={viewerId}
            canEdit={false}
            canApprove={false}
            needsReviewer
            onUpload={vi.fn()}
            onRegenerate={vi.fn()}
            onEditImage={vi.fn()}
          />
        </ContentEditorTestProviders>,
      );
      expect(screen.getAllByText(/Ask a reviewer to change it/)).toHaveLength(1);
      expect(screen.queryByRole("button", { name: /upload|regenerate|localise/i })).toBeNull();
    },
  );

  it("shows everyone in a document edited as a whole", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("# Guide\n")),
    );
    const presence = new ContentEditorPresenceStore();
    presence.setPeers(presenceFileKey("file-1", "de"), "de", [
      { userId: "grace", userName: "Grace Hopper", keyId: "heading", editing: false },
      { userId: "ada", userName: "Ada Lovelace", keyId: "paragraph", editing: false },
    ]);
    render(
      <ContentEditorTestProviders>
        <ContentEditorLiveSyncProvider value={{ presence } as unknown as ContentEditorLiveSync}>
          <ContentEditorFileViewPanel
            segment={imageSegment({ id: "file-1", contentKind: "document" })}
            selectedSegmentId="heading"
            viewerId="markdown"
            isWholeDocument
          />
        </ContentEditorLiveSyncProvider>
      </ContentEditorTestProviders>,
    );
    expect(
      screen.getByText("Ada Lovelace and Grace Hopper are in this document"),
    ).toBeInTheDocument();
  });

  it("compares the original and blocks approval until document edits are saved", async () => {
    const user = userEvent.setup();
    window.localStorage.removeItem("content-editor-file-view:source-pane:v1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("# Guide\n\nParagraph.\n")),
    );
    const onUpload = vi.fn(async () => undefined);
    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment({ contentKind: "document", sourcePath: "guide.md" })}
          viewerId="markdown"
          onUpload={onUpload}
          onApprove={vi.fn()}
        />
      </ContentEditorTestProviders>,
    );
    const editor = await screen.findByLabelText("Translated document");
    const approve = screen.getByRole("button", { name: "Approve" });
    await waitFor(() => expect(approve).toBeEnabled());
    expect(screen.queryByRole("region", { name: "Source (en)" })).not.toBeInTheDocument();
    await user.click(editor);
    await user.keyboard("!");
    await waitFor(() => expect(approve).toBeDisabled());
    await user.click(screen.getByRole("button", { name: "Compare original" }));
    expect(screen.getByRole("region", { name: "Source (en)" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close comparison" }));
    expect(screen.queryByRole("region", { name: "Source (en)" })).not.toBeInTheDocument();
    expect(approve).toBeDisabled();
    await user.click(screen.getByLabelText("Translated document"));
    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(approve).toBeEnabled());
    expect(onUpload).toHaveBeenCalledTimes(1);
  });

  it("toggles comparison for plain-text files in code mode", async () => {
    const user = userEvent.setup();
    window.localStorage.removeItem("content-editor-file-view:source-pane:v1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Hello\n\n---\n\n```\ncode\n```\n\nWorld\n")),
    );
    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment({ contentKind: "document", sourcePath: "notes.txt" })}
          viewerId="markdown"
          onUpload={vi.fn(async () => undefined)}
          onApprove={vi.fn()}
        />
      </ContentEditorTestProviders>,
    );

    const targetArea = (await screen.findByLabelText("Document source")) as HTMLTextAreaElement;
    expect(targetArea.value).toContain("---");
    expect(targetArea.value).toContain("```");
    expect(screen.queryByRole("region", { name: "Source (en)" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Compare original" }));
    expect(screen.getByRole("region", { name: "Source (en)" })).toBeInTheDocument();
    const sourceArea = screen.getByRole("textbox", { name: "Source (en)" }) as HTMLTextAreaElement;
    expect(sourceArea.value).toContain("---");
    expect(sourceArea.value).toContain("```");

    await user.click(screen.getByRole("button", { name: "Close comparison" }));
    expect(screen.queryByRole("region", { name: "Source (en)" })).not.toBeInTheDocument();
  });

  it("banners an untranslated txt file and blocks approval until saved", async () => {
    const user = userEvent.setup();
    window.localStorage.removeItem("content-editor-file-view:source-pane:v1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Original notes\n")),
    );
    const onUpload = vi.fn(async () => undefined);
    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment({
            id: "txt-untranslated-1",
            contentKind: "document",
            sourcePath: "notes.txt",
            targetAssetUrl: null,
            targetText: "unsaved draft",
          })}
          viewerId="markdown"
          onUpload={onUpload}
          onApprove={vi.fn()}
        />
      </ContentEditorTestProviders>,
    );

    const targetArea = (await screen.findByLabelText("Document source")) as HTMLTextAreaElement;
    expect(targetArea.value).toContain("Original notes");
    expect(screen.getByText(/shows the source text as a starting point/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve" })).toBeDisabled();

    await user.click(targetArea);
    await user.keyboard("!");
    await user.click(screen.getByLabelText("Document source"));
    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(
        screen.queryByText(/shows the source text as a starting point/),
      ).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled());
  });

  describe("when someone else saved the file first", () => {
    const theirsSrc = "https://example.com/theirs.txt";

    async function editRefusedFile(id: string) {
      const user = userEvent.setup();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (src: string) => new Response(src === theirsSrc ? "Theirs\n" : "Notes\n")),
      );
      const onUpload = vi
        .fn<ContentEditorSaveFile>()
        .mockRejectedValueOnce(new ContentEditorStaleFileError("changed", { theirsSrc }))
        .mockResolvedValue({ targetAssetUrl: "https://example.com/mine.txt" });
      render(
        <ContentEditorTestProviders>
          <ContentEditorFileViewPanel
            segment={imageSegment({ id, contentKind: "document", sourcePath: "notes.txt" })}
            viewerId="markdown"
            onUpload={onUpload}
          />
        </ContentEditorTestProviders>,
      );
      const text = () => screen.getByLabelText<HTMLTextAreaElement>("Document source");
      await user.click(await screen.findByLabelText("Document source"));
      await user.keyboard("Mine");
      const mine = text().value;
      await user.keyboard("{Control>}s{/Control}");
      await screen.findByText(/This file changed after you opened it/);
      return { user, onUpload, text, mine };
    }

    it("keeps the edits on screen, and saves them over the newer file on request", async () => {
      const { user, onUpload, text, mine } = await editRefusedFile("stale-keep");
      expect(text().value).toBe(mine);
      expect(onUpload.mock.calls[0]?.[1]).toMatchObject({
        shownSrc: "https://example.com/target.png",
      });
      expect(screen.getByRole("link", { name: "Download theirs" })).toHaveAttribute(
        "href",
        theirsSrc,
      );

      await user.click(screen.getByRole("button", { name: "Keep mine" }));
      await waitFor(() =>
        expect(screen.queryByText(/This file changed after you opened it/)).not.toBeInTheDocument(),
      );
      expect(onUpload).toHaveBeenCalledTimes(2);
      expect(onUpload.mock.calls[1]?.[1]).toMatchObject({ shownSrc: theirsSrc, keepMine: true });
      expect(await onUpload.mock.calls[1]![0].text()).toBe(mine);

      await user.click(text());
      await user.keyboard("!{Control>}s{/Control}");
      await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(3));
      expect(onUpload.mock.calls[2]?.[1]).toMatchObject({
        shownSrc: "https://example.com/mine.txt",
      });
    });

    it("shows the newer file when the person takes it", async () => {
      const { user, onUpload, text } = await editRefusedFile("stale-take");
      await user.click(screen.getByRole("button", { name: "Take theirs" }));
      await waitFor(() => expect(text().value).toBe("Theirs\n"));
      expect(screen.queryByText(/This file changed after you opened it/)).not.toBeInTheDocument();
      expect(onUpload).toHaveBeenCalledTimes(1);

      await user.click(text());
      await user.keyboard("!{Control>}s{/Control}");
      await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
      expect(onUpload.mock.calls[1]?.[1]).toMatchObject({ shownSrc: theirsSrc });
    });
  });

  it("keeps a refused paragraph when saving the others loads the document again", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("# Guide\n\nParagraph.\n")),
    );
    let refuse: () => void = () => {};
    const onUpload = vi.fn<ContentEditorSaveFile>(
      () =>
        new Promise((_resolve, reject) => {
          refuse = () =>
            reject(
              new ContentEditorStaleFileError("changed", { theirsSrc: null, paragraphCount: 1 }),
            );
        }),
    );
    const panel = (savedTranslationsRevision: string) => (
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment({
            id: "stale-paragraph",
            contentKind: "document",
            sourcePath: "guide.md",
          })}
          viewerId="markdown"
          savedTranslationsRevision={savedTranslationsRevision}
          onUpload={onUpload}
        />
      </ContentEditorTestProviders>
    );
    const { rerender } = render(panel(""));
    await user.click(await screen.findByLabelText("Translated document"));
    await user.keyboard("Mine{Control>}s{/Control}");
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));

    rerender(panel("1"));
    refuse();

    expect(await screen.findByText(/1 paragraph you edited was changed/)).toBeInTheDocument();
    expect(screen.getByLabelText("Translated document")).toHaveTextContent("Mine");
    expect(onUpload).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Keep mine" }));
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
    expect(onUpload.mock.calls[1]?.[1]).toMatchObject({ keepMine: true });
    expect(onUpload.mock.calls[1]?.[1]?.baseContent).not.toContain("Mine");
  });

  it("renders source pane before translated pane", () => {
    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel segment={imageSegment()} viewerId="image" filename="hero.png" />
      </ContentEditorTestProviders>,
    );

    expect(screen.getByRole("heading", { name: /Localised · German/i })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /(?:Source \(en\)|Original · English)/i }),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Localised image")).toHaveAttribute(
      "src",
      "https://example.com/target.png",
    );
    expect(screen.getByAltText("Original image")).toHaveAttribute(
      "src",
      "https://example.com/source.png",
    );

    const sourceHeading = screen.getByRole("heading", {
      name: /(?:Source \(en\)|Original · English)/i,
    });
    const translatedHeading = screen.getByRole("heading", { name: /Localised · German/i });
    expect(
      sourceHeading.compareDocumentPosition(translatedHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("uploads a translated image file", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onUpload = vi.fn();

    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment({ targetAssetUrl: null })}
          viewerId="image"
          onUpload={onUpload}
        />
      </ContentEditorTestProviders>,
    );

    const file = new File(["png"], "de-hero.png", { type: "image/png" });
    const input = document.querySelector('input[type="file"]');
    expect(input).toBeTruthy();
    await user.upload(input as HTMLInputElement, file);

    expect(onUpload).toHaveBeenCalledWith(file, {
      shownSrc: null,
      onSent: expect.any(Function),
    });
  });

  it("offers Office file upload from the header menu", async () => {
    const user = userEvent.setup();
    const onUpload = vi.fn();

    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment({ contentKind: "document", sourcePath: "brief.docx" })}
          viewerId="docx"
          onUpload={onUpload}
        />
      </ContentEditorTestProviders>,
    );

    const menu = screen.getByRole("button", { name: "File actions" });
    expect(menu.closest("header")).not.toBeNull();
    await user.click(menu);
    await user.click(await screen.findByRole("menuitem", { name: "Upload translated file" }));

    const file = new File(["docx"], "de-brief.docx");
    await user.upload(screen.getByLabelText("Upload translated file"), file);

    expect(onUpload).toHaveBeenCalledWith(file, {
      shownSrc: "https://example.com/target.png",
      onSent: expect.any(Function),
    });
  });

  it("shows unsupported preview when no viewer is registered", () => {
    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel segment={imageSegment()} viewerId={null} />
      </ContentEditorTestProviders>,
    );

    expect(
      screen.getAllByText("Preview is not available for this file type yet.").length,
    ).toBeGreaterThan(0);
  });

  it("prefers the segment source path over an aggregate filename", () => {
    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment({ sourcePath: "marketing/hero.png" })}
          viewerId="image"
          filename="All Files"
        />
      </ContentEditorTestProviders>,
    );

    expect(screen.getByText("marketing/hero.png")).toBeInTheDocument();
    expect(screen.queryByText("All Files")).not.toBeInTheDocument();
  });

  it("navigates previous and next files", async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    const onNext = vi.fn();

    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment()}
          viewerId="image"
          hasPreviousSegment
          hasNextSegment
          onPrevious={onPrevious}
          onNext={onNext}
        />
      </ContentEditorTestProviders>,
    );

    await user.click(screen.getByRole("button", { name: /Previous file/i }));
    await user.click(screen.getByRole("button", { name: /Next file/i }));

    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("renders the HTML file preview in file view", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<table><tr><td>Cell</td></tr></table>")),
    );
    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment({
            contentKind: "document",
            sourcePath: "pages/home.html",
            key: "pages/home.html",
          })}
          viewerId="html"
          filename="home.html"
        />
      </ContentEditorTestProviders>,
    );

    expect(await screen.findByTitle("Translated (de)")).toHaveAttribute(
      "srcdoc",
      "<table><tr><td>Cell</td></tr></table>",
    );
    expect(screen.getByTitle("Source (en)")).toHaveAttribute(
      "srcdoc",
      "<table><tr><td>Cell</td></tr></table>",
    );
    expect(screen.getByRole("button", { name: /Close comparison/i })).toBeInTheDocument();
  });

  it("closes comparison when entering a markdown viewer without a saved preference", () => {
    window.localStorage.removeItem("content-editor-file-view:source-pane:v1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("# Guide\n\nParagraph.\n")),
    );
    const { rerender } = render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel segment={imageSegment()} viewerId="image" filename="hero.png" />
      </ContentEditorTestProviders>,
    );

    expect(
      screen.getByRole("heading", { name: /(?:Source \(en\)|Original · English)/i }),
    ).toBeInTheDocument();

    rerender(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment({ contentKind: "document", sourcePath: "guide.md" })}
          viewerId="markdown"
        />
      </ContentEditorTestProviders>,
    );

    expect(
      screen.queryByRole("heading", { name: /(?:Source \(en\)|Original · English)/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Compare original/i })).toBeInTheDocument();
  });

  it("toggles the source pane visibility", async () => {
    const user = userEvent.setup();

    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel segment={imageSegment()} viewerId="image" filename="hero.png" />
      </ContentEditorTestProviders>,
    );

    expect(
      screen.getByRole("heading", { name: /(?:Source \(en\)|Original · English)/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Close comparison/i }));
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: /(?:Source \(en\)|Original · English)/i }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: /Compare original/i })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await user.click(screen.getByRole("button", { name: /Compare original/i }));
    expect(
      screen.getByRole("heading", { name: /(?:Source \(en\)|Original · English)/i }),
    ).toBeInTheDocument();
  });

  describe("a file made of strings", () => {
    const csv = (fr: string) => `key,text\nday_pass,${fr}\n`;
    const files = (saved = "Billet") =>
      vi.fn(async (url: string) =>
        url.startsWith("/target") ? new Response(csv(saved)) : new Response(csv("Day pass")),
      );
    const panel = (props: Partial<ComponentProps<typeof ContentEditorFileViewPanel>> = {}) => (
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment({
            id: "day_pass",
            key: "day_pass",
            sourcePath: "tickets.csv",
            contentKind: undefined,
            sourceAssetUrl: undefined,
            targetAssetUrl: undefined,
          })}
          viewerId={null}
          filename="tickets.csv"
          stringFile={{ sourceAssetUrl: "/source.csv", targetAssetUrl: "/target?locale=de" }}
          {...props}
        />
      </ContentEditorTestProviders>
    );

    it("shows the file beside its translated copy", async () => {
      vi.stubGlobal("fetch", files());
      render(panel());
      expect(await screen.findByRole("cell", { name: "Day pass" })).toBeInTheDocument();
      expect(await screen.findByRole("cell", { name: "Billet" })).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Hide source" }));
      expect(screen.queryByRole("cell", { name: "Day pass" })).not.toBeInTheDocument();
    });

    it("loads the translated copy again after a save, and keeps the old one until then", async () => {
      const fetchMock = files();
      vi.stubGlobal("fetch", fetchMock);
      const { rerender } = render(panel());
      await screen.findByRole("cell", { name: "Billet" });

      vi.stubGlobal("fetch", files("Billet journée"));
      rerender(panel({ savedTranslationsRevision: "2" }));
      expect(screen.getByRole("cell", { name: "Billet" })).toBeInTheDocument();
      expect(await screen.findByRole("cell", { name: "Billet journée" })).toBeInTheDocument();
      expect(fetch).toHaveBeenCalledWith("/target?locale=de&revision=2", expect.anything());
    });

    it("selects the string of the cell that is clicked", async () => {
      vi.stubGlobal("fetch", files());
      const onDocumentBlockClick = vi.fn();
      render(panel({ onDocumentBlockClick }));
      await userEvent.click(await screen.findByRole("cell", { name: "Billet" }));
      expect(onDocumentBlockClick).toHaveBeenCalledWith(
        expect.objectContaining({ text: "Billet" }),
      );
    });

    it("says so when there is no translated copy, and offers to try again when it fails", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
          url.startsWith("/target")
            ? new Response(null, { status: 404 })
            : new Response(null, { status: 500 }),
        ),
      );
      render(panel());
      expect(await screen.findByText("No translated file yet")).toBeInTheDocument();
      expect(await screen.findByText("Couldn't show this file")).toBeInTheDocument();

      vi.stubGlobal("fetch", files());
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(await screen.findByRole("cell", { name: "Day pass" })).toBeInTheDocument();
    });

    it("shows no status, which would be that of one string", () => {
      vi.stubGlobal("fetch", files());
      render(panel());
      expect(screen.queryByText("Needs review")).not.toBeInTheDocument();
    });
  });

  it("opens an Office file with fields on the translated copy, and switches to the source", async () => {
    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          segment={imageSegment({ sourcePath: "guide.docx", contentKind: "document" })}
          viewerId="docx"
          officeSegments={{
            segments: [],
            dirtySegmentIds: new Set(),
            canEdit: true,
            hasMore: false,
            onChange: vi.fn(),
            onSaveDrafts: vi.fn(),
          }}
        />
      </ContentEditorTestProviders>,
    );
    expect(screen.getByRole("heading", { name: /^Translated/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show source" }));
    expect(screen.getByRole("heading", { name: /^Source/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show translation" })).toBeInTheDocument();
  });
});
