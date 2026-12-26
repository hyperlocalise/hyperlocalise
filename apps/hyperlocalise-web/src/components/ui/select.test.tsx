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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

describe("Select", () => {
  it("shows the placeholder for an empty string value", () => {
    render(
      <Select value="">
        <SelectTrigger aria-label="Language">
          <SelectValue placeholder="Choose a language" />
        </SelectTrigger>
      </Select>,
    );
    const trigger = screen.getByRole("combobox", { name: "Language" });
    expect(trigger).toHaveTextContent("Choose a language");
    expect(trigger).toHaveAttribute("data-placeholder");
  });

  it("shows the option for an empty string value when there is one", () => {
    render(
      <Select value="" items={[{ value: "", label: "All files" }]}>
        <SelectTrigger aria-label="File">
          <SelectValue placeholder="Choose a file" />
        </SelectTrigger>
      </Select>,
    );
    expect(screen.getByRole("combobox", { name: "File" })).toHaveTextContent("All files");
  });

  it("keeps trailing text out of the chosen label", async () => {
    const onValueChange = vi.fn();
    render(
      <Select defaultValue="fr" onValueChange={(value) => onValueChange(value)}>
        <SelectTrigger aria-label="Language">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="fr" trailing="FR">
            French
          </SelectItem>
          <SelectItem value="de" trailing="DE">
            German
          </SelectItem>
        </SelectContent>
      </Select>,
    );
    const trigger = screen.getByRole("combobox", { name: "Language" });
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole("option", { name: /German/ }));
    expect(onValueChange).toHaveBeenCalledWith("de");
    await waitFor(() => expect(trigger).toHaveTextContent("German"));
    expect(trigger).not.toHaveTextContent("DE");
  });

  it("filters the options and submits the chosen value with its form", async () => {
    render(
      <form aria-label="Preferences">
        <Select name="locale">
          <SelectTrigger aria-label="Language" width="full">
            <SelectValue placeholder="Choose a language" />
          </SelectTrigger>
          <SelectContent searchPlaceholder="Search languages" empty="No locales found">
            <SelectItem value="fr">French</SelectItem>
            <SelectItem value="de">German</SelectItem>
          </SelectContent>
        </Select>
      </form>,
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Language" }));
    const search = await screen.findByPlaceholderText("Search languages");
    await userEvent.type(search, "zz");
    expect(await screen.findByText("No locales found")).toBeInTheDocument();
    await userEvent.clear(search);
    await userEvent.type(search, "ger");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
    await userEvent.click(screen.getByRole("option"));
    const form = screen.getByRole<HTMLFormElement>("form", { name: "Preferences" });
    await waitFor(() => expect(new FormData(form).get("locale")).toBe("de"));
  });
});
