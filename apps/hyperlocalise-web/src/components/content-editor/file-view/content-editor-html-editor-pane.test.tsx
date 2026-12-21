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
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorHtmlEditorPane } from "./content-editor-html-editor-pane";

function fetchInputUrl(input: unknown): string {
  if (typeof input === "string") {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  if (input instanceof Request) {
    return input.url;
  }
  return "";
}

describe("ContentEditorHtmlEditorPane", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("previews source and target HTML in file view", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("source")) {
          return new Response("<table><tr><td>Source cell</td></tr></table>");
        }
        return new Response("<table><tr><td>Target cell</td></tr></table>");
      }),
    );

    render(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-1:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/target.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
          splitView
        />
      </ContentEditorTestProviders>,
    );

    const source = await screen.findByTitle("Source (en)");
    const target = screen.getByTitle("Translated (fr)");
    expect(source).toHaveAttribute("srcdoc", "<table><tr><td>Source cell</td></tr></table>");
    expect(target).toHaveAttribute("srcdoc", "<table><tr><td>Target cell</td></tr></table>");
    // Scripts never run; same origin only lets the page read the document.
    expect(source).toHaveAttribute("sandbox", "allow-same-origin");
    expect(target).toHaveAttribute("sandbox", "allow-same-origin");
  });

  it("renders HubSpot email copy in a preview canvas without changing stored bytes", async () => {
    const emailCopy = `<!DOCTYPE html>
<html><body>
<section data-hl-field="subject" data-hl-kind="text"><p>Welcome</p><!--/hl-field--></section>
</body></html>
`;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(emailCopy)),
    );

    render(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-hubspot:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/target.html"
          filename="welcome.html"
          sourceLocale="en"
          targetLocale="fr"
          splitView
        />
      </ContentEditorTestProviders>,
    );

    const source = await screen.findByTitle("Source (en)");
    const srcdoc = source.getAttribute("srcdoc") ?? "";
    expect(srcdoc).toContain("data-hl-preview-canvas");
    expect(srcdoc).toContain('data-hl-field="subject"');
  });

  it("keeps the target preview read-only when canEdit is false even with onSave", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<p>Hello</p>")),
    );

    render(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-readonly:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/target.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
          canEdit={false}
          onSave={vi.fn()}
        />
      </ContentEditorTestProviders>,
    );

    await screen.findByTitle("Translated (fr)");
    expect(screen.queryByRole("button", { name: "View code" })).toBeNull();
  });

  it("keeps the target preview read-only without onSave", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<p>Hello</p>")),
    );

    render(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-readonly:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/target.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
          canEdit={false}
        />
      </ContentEditorTestProviders>,
    );

    const target = await screen.findByTitle("Translated (fr)");
    expect(target).toHaveAttribute("sandbox", "allow-same-origin");
  });

  it("reports the block the reader clicks in a read-only preview, and keeps links in place", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<p>First.</p><p>Second <b>bold</b> line.</p>")),
    );
    const onBlockClick = vi.fn();

    render(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-click:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/target.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
          canEdit={false}
          onBlockClick={onBlockClick}
        />
      </ContentEditorTestProviders>,
    );

    const target = await screen.findByTitle("Translated (fr)");
    const innerDoc = document.implementation.createHTMLDocument("Preview");
    innerDoc.body.innerHTML = '<p>First.</p><p>Second <b>bold</b> <a href="/x">line</a>.</p>';
    Object.defineProperty(target, "contentDocument", { configurable: true, value: innerDoc });
    fireEvent.load(target);

    const link = innerDoc.querySelector("a")!;
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(onBlockClick).toHaveBeenCalledWith({
      text: "Second bold line.",
      caretOffset: null,
      occurrence: 0,
    });
  });

  it("marks review blocked after a designMode input on the target preview", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<p>Hello</p>")),
    );
    const onReviewBlockedChange = vi.fn();
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-design:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/target.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
          onSave={onSave}
          onReviewBlockedChange={onReviewBlockedChange}
        />
      </ContentEditorTestProviders>,
    );

    const target = await screen.findByTitle("Translated (fr)");
    expect(target).toHaveAttribute("sandbox", "allow-same-origin");

    const innerDoc = document.implementation.createHTMLDocument("Preview");
    innerDoc.body.innerHTML = "<p>Hello</p>";
    Object.defineProperty(target, "contentDocument", {
      configurable: true,
      value: innerDoc,
    });
    fireEvent.load(target);
    innerDoc.body.innerHTML = "<p>Bonjour</p>";
    innerDoc.dispatchEvent(new Event("input", { bubbles: true }));

    await waitFor(() => {
      expect(onReviewBlockedChange).toHaveBeenCalledWith(true);
    });
    expect(target).toHaveAttribute("srcdoc", "<p>Hello</p>");
  });

  it("reclassifies full documents after structural code-mode edits", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<p>Hello</p>")),
    );

    render(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-full-doc:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/target.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
          onSave={vi.fn()}
        />
      </ContentEditorTestProviders>,
    );

    await screen.findByTitle("Translated (fr)");
    await user.click(screen.getByRole("button", { name: "View code" }));
    const editor = screen.getByLabelText("Translated (fr)");
    await user.clear(editor);
    await user.paste(
      "<!DOCTYPE html><html><head><title>T</title></head><body><p>Hello</p></body></html>",
    );
    await user.click(screen.getByRole("button", { name: "View document" }));

    const target = screen.getByTitle("Translated (fr)");
    const innerDoc = document.implementation.createHTMLDocument("T");
    innerDoc.body.innerHTML = "<p>Hello</p>";
    Object.defineProperty(target, "contentDocument", {
      configurable: true,
      value: innerDoc,
    });
    fireEvent.load(target);
    innerDoc.body.innerHTML = "<p>Bonjour</p>";
    innerDoc.dispatchEvent(new Event("input", { bubbles: true }));

    await user.click(screen.getByRole("button", { name: "View code" }));
    const value = (screen.getByLabelText("Translated (fr)") as HTMLTextAreaElement).value;
    expect(value.includes("<html")).toBe(true);
    expect(value).toContain("<p>Bonjour</p>");
    expect(value).not.toBe("<p>Bonjour</p>");
  });

  it("switches to code editing and blocks review while dirty", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<p>Hello</p>")),
    );
    const onReviewBlockedChange = vi.fn();

    render(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-2:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/target.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
          onSave={vi.fn()}
          onReviewBlockedChange={onReviewBlockedChange}
        />
      </ContentEditorTestProviders>,
    );

    await screen.findByTitle("Translated (fr)");
    await user.click(screen.getByRole("button", { name: "View code" }));
    const editor = screen.getByLabelText("Translated (fr)");
    expect(editor).toHaveValue("<p>Hello</p>");
    await user.clear(editor);
    await user.paste("<p>Bonjour</p>");
    expect(editor).toHaveValue("<p>Bonjour</p>");
    expect(onReviewBlockedChange).toHaveBeenCalledWith(true);
  });

  it("reloads the target when an external targetSrc change arrives", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("source")) {
        return new Response("<p>Hello</p>");
      }
      if (url.includes("generated")) {
        return new Response("<p>Bonjour</p>");
      }
      return new Response("<p>Hello</p>");
    });
    vi.stubGlobal("fetch", fetchMock);

    const { rerender } = render(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-3:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/target.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
        />
      </ContentEditorTestProviders>,
    );

    await screen.findByTitle("Translated (fr)");
    expect(screen.getByTitle("Translated (fr)")).toHaveAttribute("srcdoc", "<p>Hello</p>");

    rerender(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-3:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/generated.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
        />
      </ContentEditorTestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTitle("Translated (fr)")).toHaveAttribute("srcdoc", "<p>Bonjour</p>");
    });
  });

  it("keeps newer edits when an in-flight save refreshes targetSrc", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("saved")) {
        return new Response("<p>Saved</p>");
      }
      return new Response("<p>Hello</p>");
    });
    vi.stubGlobal("fetch", fetchMock);
    const onSave = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-4:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/target.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
          onSave={onSave}
        />
      </ContentEditorTestProviders>,
    );

    await screen.findByTitle("Translated (fr)");
    await user.click(screen.getByRole("button", { name: "View code" }));
    const editor = screen.getByLabelText("Translated (fr)");
    await user.clear(editor);
    await user.paste("<p>Saved</p>");
    editor.dispatchEvent(
      new KeyboardEvent("keydown", { key: "s", metaKey: true, ctrlKey: true, bubbles: true }),
    );
    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
    await user.clear(editor);
    await user.paste("<p>Saved and more</p>");

    rerender(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-4:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/saved.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
          onSave={onSave}
        />
      </ContentEditorTestProviders>,
    );

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([input]) => fetchInputUrl(input).includes("saved"))).toBe(
        true,
      );
    });
    expect(screen.getByLabelText("Translated (fr)")).toHaveValue("<p>Saved and more</p>");
  });

  it("keeps unsaved edits when save fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<p>Hello</p>")),
    );
    const onSave = vi.fn().mockRejectedValue(new Error("upload failed"));

    render(
      <ContentEditorTestProviders>
        <ContentEditorHtmlEditorPane
          documentKey="html-save-fail:fr"
          sourceSrc="https://example.com/source.html"
          targetSrc="https://example.com/target.html"
          filename="page.html"
          sourceLocale="en"
          targetLocale="fr"
          onSave={onSave}
        />
      </ContentEditorTestProviders>,
    );

    await screen.findByTitle("Translated (fr)");
    await user.click(screen.getByRole("button", { name: "View code" }));
    const editor = screen.getByLabelText("Translated (fr)");
    await user.clear(editor);
    await user.paste("<p>Draft</p>");
    editor.dispatchEvent(
      new KeyboardEvent("keydown", { key: "s", metaKey: true, ctrlKey: true, bubbles: true }),
    );

    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
    expect(screen.getByLabelText("Translated (fr)")).toHaveValue("<p>Draft</p>");
  });
});
