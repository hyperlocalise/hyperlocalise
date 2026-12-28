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

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { RowMenu, RowMenuButton } from "@/components/ui/row-menu";
import { renderWithIntl } from "@/packages/render-with-intl";

import type { MemoryListRow } from "../memory-list";
import { MemoryRowMenuItems } from "./memory-row-actions";
import {
  createMemoryListRow,
  memoryCapabilities,
  memoryLinksFixture,
} from "../translation-memories.fixture";

async function openMenu(overrides: Partial<MemoryListRow>) {
  const user = userEvent.setup();
  const onRename = vi.fn();
  const onDelete = vi.fn();
  const memory = createMemoryListRow(overrides);
  renderWithIntl(
    <RowMenu
      label={`Actions for ${memory.name}`}
      items={
        <MemoryRowMenuItems
          links={memoryLinksFixture}
          memory={memory}
          onRename={onRename}
          onDelete={onDelete}
        />
      }
    >
      <div>
        <RowMenuButton />
      </div>
    </RowMenu>,
  );
  await user.click(screen.getByRole("button", { name: `Actions for ${memory.name}` }));
  const items = await screen.findAllByRole("menuitem");
  return { user, memory, onRename, onDelete, labels: items.map((item) => item.textContent) };
}

describe("MemoryRowMenuItems", () => {
  it("points every action at the row's memory", async () => {
    const { user, memory, onRename, labels } = await openMenu({
      capabilities: memoryCapabilities(),
    });
    expect(labels).toEqual([
      "Open",
      "Open in new tab",
      "Copy link",
      "Rename",
      "Export",
      "Import history",
      "Delete translation memory",
    ]);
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
    expect(labels).toEqual(["Open", "Open in new tab", "Copy link", "Export", "Import history"]);
  });

  it("opens a memory that is read live from a TMS here and in the TMS, and changes nothing", async () => {
    const { labels } = await openMenu({
      id: "phrase:tm:42",
      isLive: true,
      source: "external_tms",
      externalProviderKind: "phrase",
      externalUrl: "https://phrase.example/tm/42",
      capabilities: memoryCapabilities({ write: false }),
    });
    expect(labels).toEqual(["Open", "Open in new tab", "Copy link", "Open in Phrase"]);
    expect(screen.getByRole("menuitem", { name: "Open in Phrase" })).toHaveAttribute(
      "href",
      "https://phrase.example/tm/42",
    );
  });
});
