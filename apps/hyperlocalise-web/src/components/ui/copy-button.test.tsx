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
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { CopyButton, CopyField } from "./copy-button";
import { useCopy } from "./use-copy";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const writeText = vi.fn<(text: string) => Promise<void>>();

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <IntlProvider locale="en" onError={() => {}}>
      {ui}
    </IntlProvider>,
  );
}

function CopyMenuItem() {
  const { copy } = useCopy({ successToast: "Link copied" });
  return <button onClick={() => void copy("link")}>Copy link</button>;
}

function setClipboard(value: { writeText: typeof writeText } | undefined) {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value });
}

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  setClipboard({ writeText });
});

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "clipboard");
  vi.clearAllMocks();
});

describe("CopyButton", () => {
  it("copies, announces it for a moment, and keeps its name", async () => {
    vi.useFakeTimers();
    const onCopied = vi.fn();
    renderWithIntl(<CopyButton value={() => "secret"} label="Copy token" onCopied={onCopied} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy token" }));
    });

    expect(writeText).toHaveBeenCalledExactlyOnceWith("secret");
    expect(onCopied).toHaveBeenCalledOnce();
    expect(screen.getByRole("status")).toHaveTextContent("Copied");
    expect(screen.getByRole("button", { name: "Copy token" })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("says so when the browser refuses, and never claims that it copied", async () => {
    writeText.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    const onCopied = vi.fn();
    renderWithIntl(
      <CopyButton value="secret" onCopied={onCopied}>
        Copy token
      </CopyButton>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy token" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
    expect(onCopied).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("says so when the page has no clipboard at all", async () => {
    setClipboard(undefined);
    renderWithIntl(<CopyButton value="secret" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
  });

  it("takes no className or style", () => {
    // @ts-expect-error styling goes through typed props
    <CopyButton value="" className="p-1" />;
    // @ts-expect-error styling goes through typed props
    <CopyButton value="" style={{ padding: 1 }} />;
  });
});

describe("CopyField", () => {
  it("shows the value and names the button after its label", async () => {
    renderWithIntl(<CopyField label="Manifest URL" value="https://example.com" />);
    expect(screen.getByText("https://example.com")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy Manifest URL" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://example.com"));
  });
});

describe("useCopy", () => {
  it("confirms with a toast when asked, for menus that close", async () => {
    renderWithIntl(<CopyMenuItem />);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Link copied"));
  });
});
