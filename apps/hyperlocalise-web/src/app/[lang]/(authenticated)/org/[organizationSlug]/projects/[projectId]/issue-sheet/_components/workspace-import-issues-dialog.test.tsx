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
// @vitest-environment happy-dom

import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { WorkspaceImportIssuesDialog } from "./workspace-import-issues-dialog";

const importCsv = vi.hoisted(() => vi.fn());
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { issueSheet: { importCsv } }, loading: false }),
}));

async function preview() {
  render(
    <IntlProvider locale="en" messages={{}}>
      <WorkspaceImportIssuesDialog
        open
        onOpenChange={() => undefined}
        organizationSlug="acme"
        projectId="project_1"
        columns={[]}
        onImported={async () => undefined}
      />
    </IntlProvider>,
  );
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  fireEvent.change(input, {
    target: { files: [new File(["Title\nLabel is cut off"], "queries.csv")] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Preview import" }));
}

it("sends the file and its columns to the project", async () => {
  importCsv.mockResolvedValueOnce({
    import: {
      created: 1,
      skippedDuplicates: 0,
      skippedInvalid: 0,
      columnsCreated: [],
      warnings: [],
      errors: [],
    },
  });
  await preview();

  expect(await screen.findByText("1 query to import")).toBeTruthy();
  expect(importCsv).toHaveBeenLastCalledWith("acme", "project_1", {
    content: "Title\nLabel is cut off",
    mapping: [{ csvHeader: "Title", target: { kind: "system", field: "title" } }],
    dryRun: true,
    options: { skipInvalidRows: true },
  });
});

it("says why the server refused it, but not the text of a lost connection", async () => {
  importCsv.mockRejectedValueOnce(
    new GoSvcClientError({ status: 403, code: "forbidden", message: "Only managers can." }),
  );
  await preview();
  expect(await screen.findByText("Only managers can.")).toBeTruthy();

  importCsv.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(screen.getByRole("button", { name: "Preview import" }));
  await vi.waitFor(() => expect(screen.queryByText("Only managers can.")).toBeNull());
  expect(await screen.findByText("Couldn't import the queries")).toBeTruthy();
  expect(screen.queryByText("offline")).toBeNull();
});
