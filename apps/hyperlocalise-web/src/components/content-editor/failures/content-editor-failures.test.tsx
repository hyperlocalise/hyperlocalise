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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";
import {
  ContentEditorPageFailure,
  ContentEditorStringFailure,
} from "@/components/content-editor/failures/content-editor-failure-notices";
import {
  ContentEditorFailures,
  ContentEditorFailuresContext,
} from "@/packages/content-editor/showing-failures/failures";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const lockFailed = { title: "Couldn't lock the string", reason: "The server is down." };
const saveFailed: ContentEditorFormatCheck = {
  id: "save-failed-a",
  label: "Save failed",
  status: "fail",
  message: "The text is too long.",
};

function show(failures: ContentEditorFailures, checks?: ContentEditorFormatCheck[]) {
  renderWithContentEditorProviders(
    <ContentEditorFailuresContext.Provider value={failures}>
      <ContentEditorPageFailure />
      <ul>
        <li>
          <ContentEditorStringFailure segmentId="a" targetLocale="fr" formatChecks={checks} />
        </li>
      </ul>
    </ContentEditorFailuresContext.Provider>,
  );
}

describe("ContentEditorFailures", () => {
  let failures: ContentEditorFailures;
  beforeEach(() => {
    failures = new ContentEditorFailures();
    vi.mocked(toast.error).mockClear();
  });

  it("shows under the string until it is closed", () => {
    show(failures);
    act(() => failures.showOnString("a", lockFailed));
    expect(screen.getByRole("listitem")).toHaveTextContent(
      "Couldn't lock the stringThe server is down.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows above the list when the string is not on screen", () => {
    show(failures);
    act(() => failures.showOnString("b", lockFailed));
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't lock the string");
    expect(screen.getByRole("listitem")).toBeEmptyDOMElement();
  });

  it("falls back to a toast without the editor", () => {
    failures.showOnString("a", lockFailed);
    expect(toast.error).toHaveBeenCalledWith("Couldn't lock the string", {
      description: "The server is down.",
      action: undefined,
    });
  });

  it("keeps a failed save until the text is saved", () => {
    show(failures, [saveFailed]);
    expect(screen.getByRole("listitem")).toHaveTextContent(
      "Couldn't save the translationThe text is too long.",
    );
    expect(screen.queryByRole("button", { name: "Dismiss" })).not.toBeInTheDocument();
  });

  it("says why an action failed, and clears that when it is tried again", async () => {
    show(failures);
    await act(() =>
      failures.attempt("a", "Couldn't upload the image", () =>
        Promise.reject(new Error("Too big")),
      ),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't upload the imageToo big");
    await act(() => failures.attempt("a", "Couldn't upload the image", () => undefined));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
