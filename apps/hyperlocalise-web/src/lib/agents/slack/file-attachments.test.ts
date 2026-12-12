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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Message } from "chat";

import { createStoredFile } from "@/lib/file-storage/records";
import { storedFileAppUrlFor } from "@/lib/file-storage/stored-file-app-url";

import { storeSlackFileAttachments } from "./file-attachments";

vi.mock("@/lib/file-storage/records", () => ({
  createStoredFile: vi.fn(),
}));

vi.mock("@/lib/file-storage/stored-file-app-url", () => ({
  storedFileAppUrlFor: vi.fn(),
}));

const jsonAttachments = (): NonNullable<Message["attachments"]> => [
  {
    type: "file",
    name: "en-US.json",
    mimeType: "application/json",
    fetchData: vi.fn(async () => Buffer.from('{"hello":"Hello"}')),
  },
];

const storedJsonFile = {
  id: "file_123",
  organizationId: "org-123",
  filename: "en-US.json",
  contentType: "application/json",
  downloadUrl: null,
  storageUrl: null,
};

describe("storeSlackFileAttachments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("links each stored file through the app route", async () => {
    vi.mocked(createStoredFile).mockResolvedValueOnce(storedJsonFile as never);
    vi.mocked(storedFileAppUrlFor).mockResolvedValueOnce("/api/orgs/acme/files/file_123");

    const stored = await storeSlackFileAttachments({
      attachments: jsonAttachments(),
      organizationId: "org-123",
      projectId: "project-123",
      createdByUserId: "user-123",
      interactionId: "interaction-123",
    });

    expect(storedFileAppUrlFor).toHaveBeenCalledWith(storedJsonFile);
    expect(stored).toEqual([
      expect.objectContaining({ id: "file_123", url: "/api/orgs/acme/files/file_123" }),
    ]);
  });

  it("throws when the stored Slack file has no retrievable URL", async () => {
    vi.mocked(createStoredFile).mockResolvedValueOnce(storedJsonFile as never);
    vi.mocked(storedFileAppUrlFor).mockResolvedValueOnce("");

    await expect(
      storeSlackFileAttachments({
        attachments: jsonAttachments(),
        organizationId: "org-123",
        projectId: "project-123",
        createdByUserId: "user-123",
        interactionId: "interaction-123",
      }),
    ).rejects.toThrow("Stored Slack file file_123 has no retrievable URL");
  });
});
