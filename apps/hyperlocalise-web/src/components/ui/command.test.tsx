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
  CommandItems,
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
            <CommandItems items={LANGUAGES} search={(language) => ({ label: language })}>
              {(language) => (
                <CommandItem
                  key={language}
                  value={`id-${language}`}
                  disabled={disabled.includes(language)}
                  checked={language === "French"}
                  onSelect={() => onChoose?.(language)}
                >
                  {language}
                </CommandItem>
              )}
            </CommandItems>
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

  it("puts the best match first and runs it on Enter", async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    render(<Languages onChoose={onChoose} />);

    await user.type(screen.getByRole("combobox"), "en");
    expect(shown()).toEqual(["English", "French", "Bengali", "Armenian"]);
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("English");

    await user.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("English");
  });

  it("moves through the rows in the order they show, and restores it when the text is cleared", async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    render(<Languages onChoose={onChoose} />);

    await user.type(screen.getByRole("combobox"), "en");
    const second = shown()[1];
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(second);

    await user.keyboard("{Escape}");
    expect(shown()).toEqual(LANGUAGES);
  });

  it("highlights the first of equal matches after the order changed", async () => {
    const user = userEvent.setup();
    const names = ["Main ab", "Other a", "A main ab"];
    render(
      <IntlProvider locale="en">
        <Command>
          <CommandInput placeholder="Search" />
          <CommandList>
            <CommandItems items={names} search={(name) => ({ label: name })}>
              {(name) => (
                <CommandItem key={name} value={name}>
                  {name}
                </CommandItem>
              )}
            </CommandItems>
          </CommandList>
        </Command>
      </IntlProvider>,
    );
    for (const letter of "a main") {
      await user.type(screen.getByRole("combobox"), letter);
      expect(screen.getByRole("option", { selected: true })).toHaveTextContent(shown()[0] ?? "");
    }
  });

  it("puts the group with the best match first, and searches only what it is given", async () => {
    const user = userEvent.setup();
    const groups = [
      { name: "GitHub", repositories: ["acme/website"] },
      { name: "GitLab", repositories: ["acme/other", "web"] },
    ];
    render(
      <IntlProvider locale="en">
        <Command>
          <CommandInput placeholder="Search" />
          <CommandList>
            <CommandItems
              items={groups}
              search={(group) => group.repositories.map((label) => ({ label }))}
            >
              {(group) => (
                <CommandGroup key={group.name} heading={group.name}>
                  <CommandItems items={group.repositories} search={(label) => ({ label })}>
                    {(repository) => (
                      <CommandItem key={repository} value={repository}>
                        {repository} <span>3 locales</span>
                      </CommandItem>
                    )}
                  </CommandItems>
                </CommandGroup>
              )}
            </CommandItems>
          </CommandList>
        </Command>
      </IntlProvider>,
    );
    const field = screen.getByRole("combobox");
    await user.type(field, "web");
    expect(shown()).toEqual(["web 3 locales", "acme/website 3 locales"]);

    await user.clear(field);
    await user.type(field, "locales");
    expect(shown()).toEqual([]);
  });

  it("highlights the best match when a fixed row sits above it", async () => {
    const user = userEvent.setup();
    render(
      <IntlProvider locale="en">
        <Command>
          <CommandInput placeholder="Search" />
          <CommandList>
            <CommandItem value="none">Unassigned</CommandItem>
            <CommandItems items={["Sig", "Ana"]} search={(label) => ({ label })}>
              {(name) => (
                <CommandItem key={name} value={name}>
                  {name}
                </CommandItem>
              )}
            </CommandItems>
          </CommandList>
        </Command>
      </IntlProvider>,
    );
    await user.type(screen.getByRole("combobox"), "sig");
    expect(shown()).toEqual(["Unassigned", "Sig"]);
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("Sig");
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
