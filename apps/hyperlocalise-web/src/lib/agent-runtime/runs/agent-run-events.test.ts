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
import type { Thread } from "chat";

const { createStoredFileMock, deleteStoredObjectMock, loggerWarnMock, selectMock } = vi.hoisted(
  () => ({
    createStoredFileMock: vi.fn(),
    deleteStoredObjectMock: vi.fn(),
    loggerWarnMock: vi.fn(),
    selectMock: vi.fn(),
  }),
);

vi.mock("@/lib/conversations/interactions", () => ({
  addInteractionMessage: vi.fn(),
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    delete: vi.fn(() => ({
      where: vi.fn(async () => {}),
    })),
    select: vi.fn(() => {
      const query = {
        from: (table: unknown) => {
          query.table = table;
          return query;
        },
        innerJoin: () => query,
        where: () => query,
        orderBy: () => query,
        limit: async () => selectMock(query.table),
        table: undefined as unknown,
      };
      return query;
    }),
  },
  schema: {
    interactions: {
      id: "interaction_id",
      organizationId: "organization_id",
      projectId: "project_id",
    },
    interactionMessages: { name: "interaction_messages" },
    organizationMemberships: { name: "organization_memberships" },
    storedFiles: {
      id: "stored_file_id",
    },
    users: { name: "users" },
  },
}));

vi.mock("@/lib/file-storage/get-file-storage-adapter", () => ({
  getFileStorageAdapter: vi.fn(() => ({
    delete: deleteStoredObjectMock,
  })),
}));

vi.mock("@/lib/file-storage/records", () => ({
  createStoredFile: createStoredFileMock,
}));

vi.mock("@/lib/file-storage/stored-file-app-url", () => ({
  storedFileAppUrlFor: vi.fn(
    async (file: { id: string }) => `/api/orgs/acme/files/${encodeURIComponent(file.id)}`,
  ),
}));

vi.mock("@/lib/log", () => ({
  createLogger: vi.fn(() => ({
    child: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: loggerWarnMock,
  })),
  serializeErrorForLog: vi.fn((error: unknown) => ({
    message: error instanceof Error ? error.message : String(error),
  })),
}));

import { postThreadMessageWithoutTracking, wrapThreadPostForInteraction } from "./agent-run-events";

function createThread() {
  const posts: unknown[] = [];
  const thread = {
    post: vi.fn(async (message: unknown) => {
      posts.push(message);
      return { id: "sent_123" };
    }),
  } as unknown as Thread<Record<string, unknown>>;

  return { posts, thread };
}

function mockConversation(input: { ownerUserId: string | null }) {
  selectMock.mockImplementation((table: { name?: string }) => {
    if (table.name === "interaction_messages") {
      return [{ senderEmail: "owner@example.com" }];
    }
    if (table.name === "users") {
      return input.ownerUserId ? [{ id: input.ownerUserId }] : [];
    }
    return [{ organizationId: "org_123", projectId: "project_123" }];
  });
}

describe("wrapThreadPostForInteraction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConversation({ ownerUserId: "user_owner" });
    createStoredFileMock.mockResolvedValue({
      id: "file_123",
      filename: "banner-fr.webp",
      contentType: "image/webp",
      storageKey: "stored/banner-fr.webp",
      storageUrl: "https://files.example/banner-fr.webp",
      downloadUrl: "https://files.example/banner-fr.webp?download=1",
    });
    deleteStoredObjectMock.mockResolvedValue(undefined);
  });

  it("persists string agent posts", async () => {
    const addMessage = vi.fn(async () => ({ id: "msg_123" }));
    const { thread } = createThread();

    wrapThreadPostForInteraction(thread, "interaction_123", addMessage);
    await thread.post("Agent reply");

    expect(addMessage).toHaveBeenCalledWith({
      interactionId: "interaction_123",
      senderType: "agent",
      text: "Agent reply",
    });
  });

  it("persists markdown object agent posts", async () => {
    const addMessage = vi.fn(async () => ({ id: "msg_123" }));
    const { thread } = createThread();

    wrapThreadPostForInteraction(thread, "interaction_123", addMessage);
    await thread.post({ markdown: "complex" });

    expect(addMessage).toHaveBeenCalledWith({
      interactionId: "interaction_123",
      senderType: "agent",
      text: "complex",
    });
  });

  it("does not persist posts without text content", async () => {
    const addMessage = vi.fn(async () => ({ id: "msg_123" }));
    const { thread } = createThread();

    wrapThreadPostForInteraction(thread, "interaction_123", addMessage);
    await thread.post({ card: { type: "card", children: [] } });

    expect(addMessage).not.toHaveBeenCalled();
  });

  it("persists raw object agent posts", async () => {
    const addMessage = vi.fn(async () => ({ id: "msg_123" }));
    const { thread } = createThread();

    wrapThreadPostForInteraction(thread, "interaction_123", addMessage);
    await thread.post({ raw: "Agent reply", files: [] });

    expect(addMessage).toHaveBeenCalledWith({
      interactionId: "interaction_123",
      senderType: "agent",
      text: "Agent reply",
    });
  });

  it("persists posted files as agent message attachments", async () => {
    const addMessage = vi.fn(async () => ({ id: "msg_123" }));
    const { thread } = createThread();
    const imageData = Buffer.from("image");

    wrapThreadPostForInteraction(thread, "interaction_123", addMessage);
    await thread.post({
      raw: "Here is the localized image",
      files: [{ data: imageData, filename: "banner-fr.webp", mimeType: "image/webp" }],
    });

    expect(createStoredFileMock).toHaveBeenCalledWith({
      organizationId: "org_123",
      projectId: "project_123",
      createdByUserId: "user_owner",
      role: "output",
      sourceKind: "chat_upload",
      sourceInteractionId: "interaction_123",
      filename: "banner-fr.webp",
      contentType: "image/webp",
      content: imageData,
      metadata: {
        uploadSurface: "agent_post",
        chatPostFile: true,
      },
    });
    expect(addMessage).toHaveBeenCalledWith({
      attachments: [
        {
          id: "file_123",
          filename: "banner-fr.webp",
          contentType: "image/webp",
          url: "/api/orgs/acme/files/file_123",
        },
      ],
      interactionId: "interaction_123",
      senderType: "agent",
      text: "Here is the localized image",
    });
  });

  it("records no creator when the conversation's owner is not in the workspace", async () => {
    mockConversation({ ownerUserId: null });
    const { thread } = createThread();

    wrapThreadPostForInteraction(
      thread,
      "interaction_123",
      vi.fn(async () => ({ id: "msg_123" })),
    );
    await thread.post({
      raw: "Here is the localized image",
      files: [{ data: Buffer.from("image"), filename: "banner-fr.webp", mimeType: "image/webp" }],
    });

    expect(createStoredFileMock).toHaveBeenCalledWith(
      expect.objectContaining({ createdByUserId: null }),
    );
  });

  it("cleans up persisted files when a later agent post file upload fails", async () => {
    const addMessage = vi.fn(async () => ({ id: "msg_123" }));
    const { thread } = createThread();
    const uploadError = new Error("storage unavailable");
    createStoredFileMock
      .mockResolvedValueOnce({
        id: "file_uploaded",
        filename: "banner-fr.webp",
        contentType: "image/webp",
        storageKey: "stored/banner-fr.webp",
        storageUrl: "https://files.example/banner-fr.webp",
        downloadUrl: "https://files.example/banner-fr.webp?download=1",
      })
      .mockRejectedValueOnce(uploadError);

    wrapThreadPostForInteraction(thread, "interaction_123", addMessage);
    await thread.post({
      raw: "Here are the localized images",
      files: [
        { data: Buffer.from("image"), filename: "banner-fr.webp", mimeType: "image/webp" },
        { data: Buffer.from("image"), filename: "banner-es.webp", mimeType: "image/webp" },
      ],
    });

    expect(deleteStoredObjectMock).toHaveBeenCalledWith({
      keyOrUrl: "stored/banner-fr.webp",
    });
    expect(addMessage).toHaveBeenCalledWith({
      interactionId: "interaction_123",
      senderType: "agent",
      text: "Here are the localized images",
    });
  });

  it("logs when a files-only agent post cannot persist uploaded files", async () => {
    const addMessage = vi.fn(async () => ({ id: "msg_123" }));
    const { thread } = createThread();
    const uploadError = new Error("storage unavailable");
    createStoredFileMock.mockRejectedValueOnce(uploadError);

    wrapThreadPostForInteraction(thread, "interaction_123", addMessage);
    await thread.post({
      files: [{ data: Buffer.from("image"), filename: "banner-fr.webp", mimeType: "image/webp" }],
      raw: "",
    });

    expect(addMessage).not.toHaveBeenCalled();
    expect(loggerWarnMock).toHaveBeenCalledWith(
      {
        err: { message: "storage unavailable" },
        fileCount: 1,
        interactionId: "interaction_123",
      },
      "agent post file persistence failed",
    );
  });

  it("posts without persisting when tracking is enabled", async () => {
    const addMessage = vi.fn(async () => ({ id: "msg_123" }));
    const { thread } = createThread();

    wrapThreadPostForInteraction(thread, "interaction_123", addMessage);
    await postThreadMessageWithoutTracking(thread, { markdown: "Processing ack" });

    expect(addMessage).not.toHaveBeenCalled();
  });

  it("updates the tracked interaction without double wrapping", async () => {
    const addMessage = vi.fn(async () => ({ id: "msg_123" }));
    const { thread } = createThread();

    wrapThreadPostForInteraction(thread, "interaction_123", addMessage);
    wrapThreadPostForInteraction(thread, "interaction_456", addMessage);
    await thread.post("Agent reply");

    expect(addMessage).toHaveBeenCalledTimes(1);
    expect(addMessage).toHaveBeenCalledWith({
      interactionId: "interaction_456",
      senderType: "agent",
      text: "Agent reply",
    });
  });
});
