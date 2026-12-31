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
import { fireEvent, render, screen } from "@testing-library/react";
import { createIntl, IntlProvider } from "react-intl";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { FileDropArea, FilePickerButton, FileRow } from "./file-drop-area";
import { formatFileSize } from "./format-file-size";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const onFiles = vi.fn<(files: File[]) => void>();

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <IntlProvider locale="en" onError={() => {}}>
      {ui}
    </IntlProvider>,
  );
}

function choose(...files: File[]) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { configurable: true, value: files });
  fireEvent.change(input);
}

function drop(...files: File[]) {
  const dataTransfer = {
    files,
    types: ["Files"],
    items: files.map((file) => ({ kind: "file", type: file.type, getAsFile: () => file })),
  };
  fireEvent.drop(screen.getByText("Drop a file here"), { dataTransfer });
}

beforeEach(() => {
  onFiles.mockReset();
  vi.mocked(toast.error).mockReset();
});

describe("FileDropArea", () => {
  it("hands over chosen and dropped files, and takes the same one again", async () => {
    renderWithIntl(<FileDropArea accept=".csv" onFiles={onFiles} />);
    const file = new File(["a"], "terms.csv");

    choose(file);
    choose(file);
    drop(file);

    await vi.waitFor(() => expect(onFiles.mock.calls).toEqual([[[file]], [[file]], [[file]]]));
  });

  it("hands refused files over once, after the good ones, when the page explains them", () => {
    renderWithIntl(<FileDropArea accept=".csv" multiple includeRefused onFiles={onFiles} />);
    const good = new File(["a"], "terms.csv");
    const bad = new File(["a"], "photo.png");

    choose(bad, good);
    choose(bad);
    choose(good);

    expect(onFiles.mock.calls).toEqual([[[good, bad]], [[bad]], [[good]]]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says why a file was refused until a good one comes", () => {
    renderWithIntl(<FileDropArea accept=".csv" maxSize={1024} onFiles={onFiles} />);

    choose(new File(["a"], "photo.png"));
    expect(screen.getByRole("alert").textContent).toBe("photo.png isn’t a supported file type.");
    choose(new File(["a".repeat(2000)], "big.csv"));
    expect(screen.getByRole("alert").textContent).toBe("big.csv is larger than 1 KB.");
    choose(new File([], "none.csv"));
    expect(screen.getByRole("alert").textContent).toBe("none.csv is empty.");
    expect(onFiles).not.toHaveBeenCalled();

    choose(new File(["a"], "terms.csv"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onFiles).toHaveBeenCalledTimes(1);
  });

  it("keeps the files that fit when there are too many", () => {
    renderWithIntl(<FileDropArea multiple maxFiles={2} onFiles={onFiles} />);
    const files = ["a", "b", "c"].map((name) => new File([name], `${name}.csv`));

    choose(...files);

    expect(onFiles).toHaveBeenCalledWith(files.slice(0, 2));
    expect(screen.getByRole("alert").textContent).toBe("Add up to 2 files at a time.");
  });

  it("opens the picker once, from the button and from the area around it", () => {
    renderWithIntl(<FileDropArea hint="CSV only" onFiles={onFiles} />);
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    const showPicker = vi.fn();
    Object.defineProperty(HTMLInputElement.prototype, "showPicker", {
      configurable: true,
      value: showPicker,
    });
    const opened = () => click.mock.calls.length + showPicker.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Choose file" }));
    expect(opened()).toBe(1);
    fireEvent.click(screen.getByText("CSV only"));
    expect(opened()).toBe(2);

    click.mockRestore();
    Reflect.deleteProperty(HTMLInputElement.prototype, "showPicker");
  });

  it("counts the files held over it, and shakes when it refuses one", () => {
    renderWithIntl(<FileDropArea accept=".csv" multiple maxFiles={2} onFiles={onFiles} />);
    const title = screen.getByText("Drop files here");
    const zone = title.closest(".drop-refused")!;
    const csv = { kind: "file", type: "text/csv" };
    const items = [csv, { kind: "string", type: "text/plain" }, csv];
    fireEvent.dragEnter(zone, { dataTransfer: { types: ["Files"], items } });
    expect(screen.getByText("Drop 2 files to add")).toBeInTheDocument();
    fireEvent.dragEnter(zone, { dataTransfer: { types: ["Files"], items: [csv, csv, csv] } });
    expect(screen.getByText("Add up to 2 files at a time.")).toBeInTheDocument();

    choose(new File(["a"], "photo.png"));
    expect(zone).toHaveAttribute("data-refused");
    fireEvent.animationEnd(zone);
    expect(zone).not.toHaveAttribute("data-refused");
    expect(screen.getByRole("alert")).toHaveTextContent("photo.png");
  });

  it("takes nothing while busy", () => {
    renderWithIntl(<FileDropArea busy onFiles={onFiles} />);
    choose(new File(["a"], "terms.csv"));
    drop(new File(["a"], "terms.csv"));
    expect(onFiles).not.toHaveBeenCalled();
    expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(true);
  });
});

describe("FilePickerButton", () => {
  it("says in a toast why a file was refused", () => {
    renderWithIntl(
      <FilePickerButton accept=".csv" onFiles={onFiles}>
        Replace
      </FilePickerButton>,
    );
    choose(new File(["a"], "photo.png"));
    expect(toast.error).toHaveBeenCalledWith("photo.png isn’t a supported file type.");
    choose(new File(["a"], "terms.csv"));
    expect(onFiles).toHaveBeenCalledTimes(1);
  });
});

describe("FileRow", () => {
  it("shows the size and names the file on its remove button", () => {
    const onRemove = vi.fn();
    renderWithIntl(<FileRow file={{ name: "terms.csv", size: 1536 }} onRemove={onRemove} />);
    expect(screen.getByText(/1\.5 KB$/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove terms.csv" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});

it("formats file sizes", () => {
  const intl = createIntl({ locale: "en", onError: () => {} });
  // Part of a small file can be less than one byte.
  expect(
    [0, 0.75, 512, 1024, 25 * 1024 ** 2, 3 * 1024 ** 4].map((n) => formatFileSize(intl, n)),
  ).toEqual(["0 B", "0 B", "512 B", "1 KB", "25 MB", "3072 GB"]);
});
