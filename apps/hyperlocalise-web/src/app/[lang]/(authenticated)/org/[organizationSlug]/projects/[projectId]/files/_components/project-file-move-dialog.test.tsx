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
import { expect, it, vi } from "vite-plus/test";

import { ProjectFileMoveDialog } from "./project-file-move-dialog";
import { createProjectFileRecord } from "./project-files.fixture";

const move = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: { ":projectId": { files: { move: { $post: move } } } },
        },
      },
    },
  },
}));

it("keeps the dialog and the path when a file can't be moved, and moves it the next time", async () => {
  const onOpenChange = vi.fn();
  const onMoved = vi.fn();
  const file = createProjectFileRecord({ sourcePath: "locales/en.json", filename: "en.json" });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <ProjectFileMoveDialog
          open
          onOpenChange={onOpenChange}
          organizationSlug="acme"
          projectId="project_1"
          file={file}
          otherPaths={["emails/welcome.html"]}
          branch={null}
          onMoved={onMoved}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );

  move.mockResolvedValueOnce(
    new Response(
      JSON.stringify({ error: "path_taken", message: "Another file is already at that path." }),
      { status: 409 },
    ),
  );
  const path = screen.getByRole("textbox", { name: "New path" });
  await userEvent.clear(path);
  await userEvent.type(path, "emails/en.json{Enter}");
  expect(await screen.findByText("Another file is already at that path.")).toBeInTheDocument();
  expect(path).toHaveValue("emails/en.json");
  expect(onOpenChange).not.toHaveBeenCalled();

  move.mockResolvedValueOnce(
    new Response(JSON.stringify({ file: { sourcePath: "emails/en.json" } })),
  );
  await userEvent.click(screen.getByRole("button", { name: "Save path" }));
  await waitFor(() => expect(onMoved).toHaveBeenCalledWith(file, "emails/en.json"));
  expect(onOpenChange).toHaveBeenCalledWith(false);
  expect(move).toHaveBeenLastCalledWith({
    param: { organizationSlug: "acme", projectId: "project_1" },
    json: { sourcePath: "locales/en.json", newSourcePath: "emails/en.json", branch: "main" },
  });
});
