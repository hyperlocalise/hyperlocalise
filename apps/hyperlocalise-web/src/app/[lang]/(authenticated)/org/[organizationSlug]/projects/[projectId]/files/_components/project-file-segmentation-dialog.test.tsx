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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { ProjectFileSegmentationDialog } from "./project-file-segmentation-dialog";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("loads and saves the rules of a file on its branch", async () => {
  const segmentation = {
    enabled: true,
    template: "markdown",
    customSrxXml: null,
    supportsSegmentation: true,
  };
  const request = vi.fn(async (_url: string, _init?: RequestInit) => {
    return new Response(JSON.stringify({ segmentation }));
  });
  vi.stubGlobal("fetch", request);
  const onSaved = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <ProjectFileSegmentationDialog
          open
          onOpenChange={vi.fn()}
          organizationSlug="acme"
          projectId="project_1"
          sourcePath="help/en.md"
          branch="summer"
          onSaved={onSaved}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );

  const save = screen.getByRole("button", { name: "Save" });
  await waitFor(() => expect(save).toBeEnabled());
  const url = "/api/orgs/acme/projects/project_1/files/segmentation";
  expect(request).toHaveBeenCalledWith(`${url}?sourcePath=help%2Fen.md&branch=summer`);

  await userEvent.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  const [savedUrl, init] = request.mock.calls.find(([, options]) => options?.method === "PATCH")!;
  expect(savedUrl).toBe(url);
  expect(init?.body).toBe(
    JSON.stringify({
      sourcePath: "help/en.md",
      segmentation: { enabled: true, template: "markdown", customSrxXml: null },
      branch: "summer",
    }),
  );
});
