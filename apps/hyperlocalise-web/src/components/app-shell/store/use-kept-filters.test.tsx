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
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { TrailStore } from "./trail-store";
import { useKeptFilters } from "./use-kept-filters";

const shell = vi.hoisted(() => ({ trail: null as TrailStore | null }));
vi.mock("./app-shell-store-context", () => ({ useOptionalAppShellStore: () => shell }));
afterEach(cleanup);

function Glossaries() {
  const [search, setSearch] = useState("");
  useKeptFilters("glossaries", search, setSearch);
  return <input aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} />;
}

function searchField() {
  return screen.getByRole<HTMLInputElement>("textbox", { name: "Search" });
}

it("brings back the search on the way back only", async () => {
  const trail = new TrailStore();
  shell.trail = trail;
  trail.arrive("/org/acme/glossaries", "", false);
  const list = render(<Glossaries />);
  await userEvent.type(searchField(), "legal");
  list.unmount();

  trail.arrive("/org/acme/glossaries/1", "", false);
  trail.goBackTo("/org/acme/glossaries");
  trail.arrive("/org/acme/glossaries", "", false);
  render(<Glossaries />).unmount();
  render(<Glossaries />);
  expect(searchField().value).toBe("legal");
  cleanup();

  trail.arrive("/org/acme/glossaries/1", "", false);
  trail.arrive("/org/acme/glossaries", "", false);
  render(<Glossaries />);
  expect(searchField().value).toBe("");
});
