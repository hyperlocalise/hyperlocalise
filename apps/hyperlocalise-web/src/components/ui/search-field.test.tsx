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
import userEvent from "@testing-library/user-event";
import { useState, type ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { Field, FieldLabel } from "./field";
import { ExpandingSearchField, SearchField } from "./search-field";

type Props = Partial<ComponentProps<typeof SearchField>> & { initial?: string };

function Harness({ initial = "", ...props }: Props) {
  const [value, setValue] = useState(initial);
  return (
    <IntlProvider locale="en" messages={{}}>
      <SearchField label="Search files" {...props} value={value} onValueChange={setValue} />
    </IntlProvider>
  );
}

function ExpandingHarness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <IntlProvider locale="en" messages={{}}>
      <ExpandingSearchField label="Search terms" value={value} onValueChange={setValue} />
      <button type="button">Elsewhere</button>
    </IntlProvider>
  );
}

describe("SearchField", () => {
  it("offers to clear only when there is text, and returns to the field", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const field = screen.getByRole("searchbox", { name: "Search files" });
    expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();

    await user.type(field, "home");
    expect(field).toHaveValue("home");
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
  });

  it("clears on Escape, and leaves the next Escape to the dialog around it", async () => {
    const user = userEvent.setup();
    const onPageKey = vi.fn((event: KeyboardEvent) => event.defaultPrevented);
    document.addEventListener("keydown", onPageKey);
    render(<Harness initial="home" />);
    const field = screen.getByRole("searchbox");
    await user.click(field);
    await user.keyboard("{Escape}");
    expect(field).toHaveValue("");
    await user.keyboard("{Escape}");
    document.removeEventListener("keydown", onPageKey);
    expect(onPageKey.mock.results.map((result) => result.value)).toEqual([true, false]);
  });

  it("takes focus on / as the page's search, and shows that key only while empty", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness pageSearch />);
    expect(screen.getByText("/")).toBeInTheDocument();
    await user.keyboard("/");
    expect(screen.getByRole("searchbox")).toHaveFocus();
    expect(screen.getByRole("searchbox")).toHaveValue("");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "a" } });
    expect(screen.queryByText("/")).not.toBeInTheDocument();
    rerender(<Harness pending />);
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
  });

  it("takes its name from a field label", () => {
    render(
      <Field>
        <FieldLabel>Projects</FieldLabel>
        <Harness label={undefined} />
      </Field>,
    );
    expect(screen.getByRole("searchbox", { name: "Projects" })).toBeInTheDocument();
  });
});

describe("ExpandingSearchField", () => {
  it("opens into the field and goes back to the button on Escape", async () => {
    const user = userEvent.setup();
    render(<ExpandingHarness />);
    await user.click(screen.getByRole("button", { name: "Search terms" }));
    const field = screen.getByRole("searchbox", { name: "Search terms" });
    expect(field).toHaveFocus();
    await user.type(field, "abc{Escape}");
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search terms" })).toHaveFocus();
  });

  it("stays open with text, also after clearing it, and closes when left empty", async () => {
    const user = userEvent.setup();
    render(<ExpandingHarness initial="abc" />);
    const field = screen.getByRole("searchbox");
    expect(field).not.toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("searchbox")).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Elsewhere" }));
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
  });
});
