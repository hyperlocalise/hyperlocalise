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

import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { MemoryListRow } from "./memory-list";
import { MemoryRowActions } from "./memory-row-actions";
import { createMemoryListRow, memoryCapabilities } from "./translation-memories.fixture";

vi.mock("@/components/app-shell/org-nav-link", () => ({
  OrgNavLink: (props: ComponentProps<"a">) => <a {...props}>{props.children}</a>,
}));

async function openMenu(overrides: Partial<MemoryListRow>) {
  const user = userEvent.setup();
  const onRename = vi.fn();
  const onDelete = vi.fn();
  const memory = createMemoryListRow(overrides);
  render(
    <IntlProvider locale="en" messages={{}}>
      <MemoryRowActions
        organizationSlug="acme"
        memory={memory}
        onRename={onRename}
        onDelete={onDelete}
      />
    </IntlProvider>,
  );
  await user.click(screen.getByRole("button", { name: `Actions for ${memory.name}` }));
  const items = await screen.findAllByRole("menuitem");
  return { user, memory, onRename, onDelete, labels: items.map((item) => item.textContent) };
}

describe("MemoryRowActions", () => {
  it("points every action at the row's memory", async () => {
    const { user, memory, onRename, labels } = await openMenu({
      capabilities: memoryCapabilities(),
    });
    expect(labels).toEqual(["Open", "Rename", "Export", "Import history", "Delete memory"]);
    const href = (name: string) => screen.getByRole("menuitem", { name }).getAttribute("href");
    expect(href("Open")).toBe(`/org/acme/translation-memories/${memory.id}`);
    expect(href("Export")).toBe(`/org/acme/translation-memories/${memory.id}?open=export`);
    expect(href("Import history")).toBe(
      `/org/acme/translation-memories/${memory.id}?open=import-history`,
    );
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));
    expect(onRename).toHaveBeenCalledWith(memory);
  });

  it("offers no change to people who may only read, and for memories of a TMS", async () => {
    const { labels } = await openMenu({ capabilities: memoryCapabilities({ write: false }) });
    expect(labels).toEqual(["Open", "Export", "Import history"]);
  });

  it("only opens a memory that is read live from a TMS, here or in the TMS", async () => {
    const { labels } = await openMenu({
      id: "phrase:tm:42",
      source: "external_tms",
      externalUrl: "https://phrase.example/tm/42",
      capabilities: memoryCapabilities({ write: false }),
    });
    expect(labels).toEqual(["Open", "Open in provider"]);
    expect(screen.getByRole("menuitem", { name: "Open in provider" })).toHaveAttribute(
      "href",
      "https://phrase.example/tm/42",
    );
  });
});
