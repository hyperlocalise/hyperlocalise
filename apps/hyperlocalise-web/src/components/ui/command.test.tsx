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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./command";

const LANGUAGES = ["Armenian", "Bengali", "English", "French"];

function Languages({
  onChoose,
  disabled = [],
}: {
  onChoose?: (language: string) => void;
  disabled?: string[];
}) {
  return (
    <IntlProvider locale="en">
      <Command>
        <CommandInput placeholder="Search languages" />
        <CommandList>
          <CommandGroup heading="Languages">
            {LANGUAGES.map((language) => (
              <CommandItem
                key={language}
                value={`id-${language}`}
                disabled={disabled.includes(language)}
                checked={language === "French"}
                onSelect={() => onChoose?.(language)}
              >
                {language}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
        <CommandEmpty>No languages found</CommandEmpty>
      </Command>
    </IntlProvider>
  );
}

const shown = () => screen.queryAllByRole("option").map((option) => option.textContent);

describe("Command", () => {
  it("names the field by its placeholder", () => {
    render(<Languages />);
    expect(screen.getByRole("combobox", { name: "Search languages" })).toBeInTheDocument();
  });

  it("runs the best match on Enter, not the first one", async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    render(<Languages onChoose={onChoose} />);

    await user.type(screen.getByRole("combobox"), "en");
    expect(shown()).toEqual(["Armenian", "Bengali", "English", "French"]);
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("English");

    await user.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("English");
  });

  it("never highlights a disabled best match", async () => {
    const user = userEvent.setup();
    render(<Languages disabled={["English"]} />);

    await user.type(screen.getByRole("combobox"), "en");
    expect(screen.getByRole("option", { selected: true })).not.toHaveTextContent("English");
  });

  it("does not search the value", async () => {
    const user = userEvent.setup();
    render(<Languages />);

    await user.type(screen.getByRole("combobox"), "id-");
    expect(shown()).toEqual([]);
    expect(screen.getByRole("status")).toHaveTextContent("No languages found");
  });

  it("tells which rows are checked", () => {
    render(<Languages />);
    expect(screen.getByRole("option", { name: "French" })).toBeChecked();
    expect(screen.getByRole("option", { name: "English" })).not.toBeChecked();
  });

  it("leaves the rows to the caller with filter={false}", async () => {
    const user = userEvent.setup();
    function ServerSearch() {
      const [query, setQuery] = useState("");
      return (
        <IntlProvider locale="en">
          <Command filter={false} query={query} onQueryChange={setQuery}>
            <CommandInput placeholder="Search" />
            <CommandList>
              <CommandItem value="1">Result for {query}</CommandItem>
            </CommandList>
          </Command>
        </IntlProvider>
      );
    }
    render(<ServerSearch />);

    await user.type(screen.getByRole("combobox"), "xyz");
    expect(shown()).toEqual(["Result for xyz"]);
  });
});
