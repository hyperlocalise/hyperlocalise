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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { ApiResponseError } from "@/lib/api-error";

import { LanguageGroupsDialog, parseLocaleCodes } from "./language-groups-dialog";
import { fakeWorkWhatSources } from "./work-what.fixture";
import type { WorkWhatSources } from "./work-what-sources";

function renderDialog(sources: WorkWhatSources) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <LanguageGroupsDialog
          open
          onOpenChange={vi.fn()}
          organizationSlug="acme"
          sources={sources}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const TIER_1 = { id: "group-1", name: "Tier 1", locales: ["fr", "de"] };

describe("parseLocaleCodes", () => {
  it("reads codes split by commas or spaces, in their standard spelling, once each", () => {
    expect(parseLocaleCodes("fr, de-de  FR\nja")).toEqual({
      locales: ["fr", "de-DE", "ja"],
      rejected: [],
    });
    expect(parseLocaleCodes("fr, k!")).toEqual({
      locales: ["fr"],
      rejected: ["k!"],
    });
  });
});

describe("LanguageGroupsDialog", () => {
  it("creates a group from a name and language codes", async () => {
    const sources = fakeWorkWhatSources();
    const user = renderDialog(sources);

    expect(await screen.findByText("No language groups yet.")).toBeTruthy();
    const form = screen.getByRole("heading", { name: "New group" }).parentElement!;
    await user.type(within(form).getByRole("textbox", { name: "Group name" }), "CJK");
    await user.type(
      within(form).getByRole("textbox", { name: "Language codes, separated by commas" }),
      "ja, ko, zh-cn",
    );
    await user.click(within(form).getByRole("button", { name: "Create group" }));

    expect(sources.createGroup).toHaveBeenCalledWith("acme", {
      name: "CJK",
      locales: ["ja", "ko", "zh-CN"],
    });
    expect(await screen.findByText("ja, ko, zh-CN")).toBeTruthy();
    // The form is ready for the next group.
    expect(
      (within(form).getByRole("textbox", { name: "Group name" }) as HTMLInputElement).value,
    ).toBe("");
  });

  it("refuses a group without languages or with something that is not a code", async () => {
    const sources = fakeWorkWhatSources();
    const user = renderDialog(sources);
    const form = (await screen.findByRole("heading", { name: "New group" })).parentElement!;

    await user.type(within(form).getByRole("textbox", { name: "Group name" }), "CJK");
    await user.click(within(form).getByRole("button", { name: "Create group" }));
    expect(within(form).getByRole("alert").textContent).toBe(
      "Add a name and at least one language code.",
    );

    await user.type(
      within(form).getByRole("textbox", { name: "Language codes, separated by commas" }),
      "ja, k!",
    );
    await user.click(within(form).getByRole("button", { name: "Create group" }));
    expect(within(form).getByRole("alert").textContent).toBe("k! is not a language code.");
    expect(sources.createGroup).not.toHaveBeenCalled();
  });

  it("renames a group and changes its languages", async () => {
    const sources = fakeWorkWhatSources([TIER_1]);
    const user = renderDialog(sources);

    await user.click(await screen.findByRole("button", { name: "Edit Tier 1" }));
    const name = screen.getAllByRole("textbox", { name: "Group name" })[0]!;
    await user.clear(name);
    await user.type(name, "Launch markets");
    const locales = screen.getAllByRole("textbox", {
      name: "Language codes, separated by commas",
    })[0]!;
    await user.type(locales, ", ja");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(sources.updateGroup).toHaveBeenCalledWith("acme", "group-1", {
      name: "Launch markets",
      locales: ["fr", "de", "ja"],
    });
    expect(await screen.findByText("Launch markets")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("deletes a group after a warning", async () => {
    const sources = fakeWorkWhatSources([TIER_1]);
    const user = renderDialog(sources);

    await user.click(await screen.findByRole("button", { name: "Delete Tier 1" }));
    expect(
      screen.getByText("Steps that use Tier 1 will stop until they are given other languages."),
    ).toBeTruthy();
    expect(sources.deleteGroup).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete group" }));

    await waitFor(() => expect(screen.queryByText("Tier 1")).toBeNull());
    expect(sources.deleteGroup).toHaveBeenCalledWith("acme", "group-1");
  });

  it("says a name is taken, and that only admins change groups", async () => {
    const sources = fakeWorkWhatSources([TIER_1]);
    sources.createGroup = vi.fn(async () => {
      throw new ApiResponseError("taken", { code: "language_group_name_taken", status: 409 });
    });
    sources.deleteGroup = vi.fn(async () => {
      throw new ApiResponseError("forbidden", { code: "forbidden", status: 403 });
    });
    const user = renderDialog(sources);
    const form = (await screen.findByRole("heading", { name: "New group" })).parentElement!;

    await user.type(within(form).getByRole("textbox", { name: "Group name" }), "Tier 1");
    await user.type(
      within(form).getByRole("textbox", { name: "Language codes, separated by commas" }),
      "fr",
    );
    await user.click(within(form).getByRole("button", { name: "Create group" }));
    expect(await within(form).findByText("A group with this name already exists.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Delete Tier 1" }));
    await user.click(screen.getByRole("button", { name: "Delete group" }));
    expect(
      await screen.findByText("Only workspace admins can change language groups."),
    ).toBeTruthy();
  });
});
