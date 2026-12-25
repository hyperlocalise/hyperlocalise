// @vitest-environment happy-dom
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
import { act, fireEvent, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  ContentEditorFailures,
  ContentEditorFailuresContext,
} from "@/packages/content-editor/showing-failures/failures";
import { renderWithIntl } from "@/packages/render-with-intl";

import { ContentEditorPageResult, ContentEditorStringResult } from "./result-notices";
import { useCopyStringLink } from "./use-copy-string-link";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function CopyLink({ segmentId }: { segmentId: string }) {
  const copyLink = useCopyStringLink();
  return <button onClick={() => void copyLink(segmentId, "link")}>Copy</button>;
}

function show(failures: ContentEditorFailures) {
  renderWithIntl(
    <ContentEditorFailuresContext.Provider value={failures}>
      <section aria-label="Page">
        <ContentEditorPageResult />
      </section>
      <ul>
        <li>
          <ContentEditorStringResult segmentId="a" />
        </li>
      </ul>
      <CopyLink segmentId="a" />
    </ContentEditorFailuresContext.Provider>,
  );
}

const pass = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
const page = () => screen.getByRole("region", { name: "Page" });
const string = () => screen.getByRole("listitem");

describe("ContentEditorResults", () => {
  let failures: ContentEditorFailures;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(toast.success).mockClear();
    failures = new ContentEditorFailures();
  });
  afterEach(() => vi.useRealTimers());

  it("shows on the string and goes away by itself", () => {
    show(failures);
    act(() => failures.results.showOnString("a", { title: "Segment split" }));
    expect(string()).toHaveTextContent("Segment split");
    pass(4000);
    expect(string()).toBeEmptyDOMElement();
  });

  it("shows under the toolbar when the string is not on screen, or not known", () => {
    show(failures);
    act(() => failures.results.showOnString("b", { title: "Segment split" }));
    expect(page()).toHaveTextContent("Segment split");
    act(() => failures.results.showOnString(undefined, { title: "Link copied" }));
    expect(page()).toHaveTextContent("Link copied");
    expect(string()).toBeEmptyDOMElement();
  });

  it("keeps a second line for longer", () => {
    show(failures);
    act(() => failures.results.showOnPage({ title: "Imported 2.", detail: "Skipped 1." }));
    pass(4000);
    expect(page()).toHaveTextContent("Imported 2.Skipped 1.");
    pass(4000);
    expect(page()).toBeEmptyDOMElement();
  });

  it("stays while it offers Undo, until it is closed", () => {
    show(failures);
    const onClick = vi.fn();
    act(() =>
      failures.results.showOnPage({ title: "Replaced", action: { label: "Undo", onClick } }),
    );
    pass(60_000);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onClick).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(page()).toBeEmptyDOMElement();
  });

  it("goes away with its Undo on a string, because it covers the next one", () => {
    show(failures);
    const action = { label: "Undo", onClick: vi.fn() };
    act(() => failures.results.showOnStrings(["a"], { title: "Source approved", action }));
    pass(4000);
    expect(string()).toHaveTextContent("Source approved");
    pass(4000);
    expect(string()).toBeEmptyDOMElement();
  });

  it("shows under the toolbar for several strings", () => {
    show(failures);
    act(() => failures.results.showOnStrings(["a", "b"], { title: "Tags changed" }));
    expect(page()).toHaveTextContent("Tags changed");
    expect(string()).toBeEmptyDOMElement();
  });

  it("tells something to know, then goes away", () => {
    show(failures);
    act(() => failures.results.tellOnPage("Filters were cleared"));
    expect(page()).toHaveTextContent("Filters were cleared");
    pass(8000);
    expect(page()).toBeEmptyDOMElement();
  });

  it("falls back to a toast without the editor", () => {
    failures.results.showOnString("a", { title: "Sent back" });
    expect(toast.success).toHaveBeenCalledWith("Sent back", {
      description: undefined,
      action: undefined,
    });
  });

  it("says on the string that its link was copied", async () => {
    vi.useRealTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    show(failures);
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await vi.waitFor(() => expect(string()).toHaveTextContent("Link copied"));
    expect(writeText).toHaveBeenCalledWith("link");
    vi.unstubAllGlobals();
  });
});
