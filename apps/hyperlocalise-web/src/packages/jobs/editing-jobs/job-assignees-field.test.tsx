// @vitest-environment happy-dom
"use client";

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
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { JobAssigneesField } from "./job-assignees-field";

const members = ["mai", "luis", "sam"].map((username, index) => ({
  externalUserId: String(index + 1),
  username,
}));
const nobody: string[] = [];

function renderField(onSave: (ids: string[]) => Promise<unknown>) {
  render(
    <IntlProvider locale="en" onError={() => undefined}>
      <JobAssigneesField
        members={members}
        selectedIds={nobody}
        selectedNames={nobody}
        onSave={onSave}
      />
    </IntlProvider>,
  );
}

const pick = async (name: string) =>
  userEvent.click(await screen.findByRole("option", { name: new RegExp(name) }));

describe("JobAssigneesField", () => {
  afterEach(cleanup);

  it("saves only the last of the picks made while another one saves", async () => {
    const saves: { ids: string[]; finish: () => void }[] = [];
    const onSave = vi.fn(
      (ids: string[]) => new Promise<void>((finish) => saves.push({ ids, finish })),
    );
    renderField(onSave);

    await userEvent.click(screen.getByRole("button", { name: /assignees/i }));
    await pick("mai");
    await pick("luis");
    await pick("sam");
    expect(saves.map((save) => save.ids)).toEqual([["1"]]);

    saves[0].finish();
    await waitFor(() => expect(saves.map((save) => save.ids)).toEqual([["1"], ["1", "2", "3"]]));
  });

  it("goes back to who was assigned when the save fails", async () => {
    renderField(() => Promise.reject(new Error("Crowdin did not answer.")));

    await userEvent.click(screen.getByRole("button", { name: /assignees/i }));
    await pick("mai");
    expect(await screen.findByText("Couldn't update assignees")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/^Assignees: mai/)).toBeNull());
  });
});
