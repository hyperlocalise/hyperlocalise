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
import { act, fireEvent, render, screen, renderHook } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { FailureNotice, useFailureNotice } from "./failure-notice";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));

function renderNotice(title: string, reason?: string) {
  render(
    <IntlProvider locale="en">
      <FailureNotice title={title} reason={reason} />
    </IntlProvider>,
  );
  return screen.getByRole("alert").textContent;
}

describe("FailureNotice", () => {
  it("shows the title without its full stop, and the reason as written", () => {
    expect(renderNotice("Couldn't disconnect Customer.io.", "The server is busy.")).toBe(
      "Couldn't disconnect Customer.ioThe server is busy.",
    );
  });

  it("keeps the full stop of a title with two sentences", () => {
    expect(renderNotice("Couldn't save. Try again.")).toBe("Couldn't save. Try again.");
  });

  it.each(["Couldn't save the glossary.", "save_failed", " "])(
    "leaves out a reason that says nothing new: %s",
    (reason) => {
      expect(renderNotice("Couldn't save the glossary", reason)).toBe("Couldn't save the glossary");
    },
  );
});

describe("useFailureNotice", () => {
  function setUp() {
    return renderHook(() => useFailureNotice(), {
      wrapper: ({ children }) => <IntlProvider locale="en">{children}</IntlProvider>,
    });
  }

  it("keeps the notice in its place while people are on the screen", () => {
    const { result } = setUp();
    act(() => result.current.show("Couldn't save the glossary", "The server is busy."));
    expect(result.current.notice).not.toBeNull();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("closes when people use its button", () => {
    const onClick = vi.fn();
    const { result } = setUp();
    act(() =>
      result.current.show("Couldn't save the glossary", undefined, { label: "Undo", onClick }),
    );
    render(<IntlProvider locale="en">{result.current.notice}</IntlProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(result.current.notice).toBeNull();
  });

  it("falls back to a toast once they have left it", () => {
    const { result, unmount } = setUp();
    unmount();
    result.current.show("Couldn't save the glossary.", "The server is busy.");
    expect(toastError).toHaveBeenCalledWith("Couldn't save the glossary", {
      description: "The server is busy.",
    });
  });
});
