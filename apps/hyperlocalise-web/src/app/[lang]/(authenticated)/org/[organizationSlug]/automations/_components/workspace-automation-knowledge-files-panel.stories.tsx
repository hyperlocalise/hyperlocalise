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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { expect, waitFor, userEvent } from "storybook/test";

import { WorkspaceAutomationKnowledgeFilesPanel } from "./workspace-automation-knowledge-files-panel";

const file = (id: string, filename: string) => ({
  id,
  filename,
  contentType: "text/markdown",
  byteSize: 18_400,
  extractedCharacterCount: 4_120,
  createdAt: "2026-12-20T09:00:00.000Z",
});

function knowledgeHandlers() {
  let files = [file("style", "brand-voice-de.md"), file("terms", "product-terms.md")];
  return [
    http.get("/api/orgs/:organizationSlug/automations/:automationId/knowledge-files", () =>
      HttpResponse.json({ knowledgeFiles: files }),
    ),
    http.post("/api/orgs/:organizationSlug/automations/:automationId/knowledge-files", () => {
      const knowledgeFile = file("guide", "translation-guide.md");
      files = [...files, knowledgeFile];
      return HttpResponse.json({ knowledgeFile }, { status: 201 });
    }),
    http.delete(
      "/api/orgs/:organizationSlug/automations/:automationId/knowledge-files/:fileId",
      ({ params }) => {
        files = files.filter(({ id }) => id !== params.fileId);
        return new HttpResponse(null, { status: 204 });
      },
    ),
  ];
}

const meta = {
  title: "App/Automations/Knowledge files",
  component: WorkspaceAutomationKnowledgeFilesPanel,
  parameters: { msw: { handlers: knowledgeHandlers() } },
  args: { organizationSlug: "acme", automationId: "automation-1" },
} satisfies Meta<typeof WorkspaceAutomationKnowledgeFilesPanel>;

// The file input itself is hidden, so it takes no pointer.
const uploader = userEvent.setup({ pointerEventsCheck: 0 });

export default meta;
type Story = StoryObj<typeof meta>;

/** A new file says "Added" on its own row, and a removed one stays for a moment as "Removed". */
export const AddAndRemove: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await canvas.findByText("brand-voice-de.md");
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    await uploader.upload(input, new File(["Guide"], "translation-guide.md"));
    await waitFor(() => expect(canvas.getByText("Added")).toBeVisible());

    await userEvent.click(canvas.getByRole("button", { name: /product-terms\.md/ }));
    await waitFor(() => expect(canvas.getByText("Removed")).toBeVisible());
    await expect(canvas.queryByRole("button", { name: /product-terms\.md/ })).toBeNull();
  },
};
