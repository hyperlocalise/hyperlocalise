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

import { err, ok } from "@/lib/primitives/result/results";

import type { WorkspaceOrchestratorSession } from "../context";
import { createUseMcpServerTool } from "./use_mcp_server";

const mocks = vi.hoisted(() => ({
  loadConnection: vi.fn(),
  openSession: vi.fn(),
  toolSet: vi.fn(),
  close: vi.fn(async () => undefined),
  agentSettings: vi.fn(),
  generate: vi.fn(),
}));

vi.mock("@/lib/mcp-server-connections/connections", () => ({
  loadMcpServerConnectionWithSecret: mocks.loadConnection,
}));
vi.mock("@/lib/mcp-server-connections/server-client", () => ({
  openMcpServerSession: mocks.openSession,
}));
vi.mock("@/lib/billing/agent-runtime-usage", () => ({
  extractGenerateResultTokenUsage: vi.fn(),
  withAgentRuntimeUsageMetering: ({ run }: { run: () => unknown }) => run(),
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  ToolLoopAgent: class {
    generate = mocks.generate;
    constructor(settings: unknown) {
      mocks.agentSettings(settings);
    }
  },
}));

const CONNECTION_ID = "33333333-3333-4333-8333-333333333333";

function session(): WorkspaceOrchestratorSession {
  return {
    organizationId: "org-1",
    automation: {
      instructions: "Check the new terms",
      model: "openai/gpt-6-luna",
      toolConfig: { mcp: { enabled: true, connectionId: CONNECTION_ID } },
    },
    run: { id: "run-1" },
    stepResults: {},
    terminalStatus: null,
    terminalError: null,
  } as unknown as WorkspaceOrchestratorSession;
}

function connection(changes: { enabled?: boolean; allowedTools?: string[] } = {}) {
  return ok({
    connection: {
      id: CONNECTION_ID,
      displayName: "Term bank",
      enabled: true,
      allowedTools: ["search_terms"],
      ...changes,
    },
    secret: {},
  });
}

const run = (current: WorkspaceOrchestratorSession) =>
  createUseMcpServerTool(current).execute!(
    { objective: "Find new terms" },
    { toolCallId: "call-1", messages: [], context: {} },
  );

describe("createUseMcpServerTool", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.toolSet.mockReturnValue({ search_terms: {} });
    mocks.openSession.mockResolvedValue(
      ok({ tools: [], toolSet: mocks.toolSet, close: mocks.close }),
    );
    mocks.generate.mockResolvedValue({ text: " Two new terms. " });
  });

  it("gives the agent only the tools an admin allowed", async () => {
    mocks.loadConnection.mockResolvedValue(connection());
    const current = session();

    await expect(run(current)).resolves.toEqual({
      summary: "Two new terms.",
      connectionId: CONNECTION_ID,
      toolCount: 1,
    });
    expect(mocks.toolSet).toHaveBeenCalledWith(["search_terms"]);
    expect(mocks.agentSettings).toHaveBeenCalledWith(
      expect.objectContaining({ tools: { search_terms: {} } }),
    );
    expect(current.stepResults.use_mcp_server).toMatchObject({ summary: "Two new terms." });
    expect(current.terminalStatus).toBeNull();
    expect(mocks.close).toHaveBeenCalledOnce();
  });

  it.each([
    [
      "the connection is gone",
      err({
        code: "mcp_server_connection_not_found",
        message: "MCP server connection was not found.",
      }),
      "was not found",
    ],
    ["the server is turned off", connection({ enabled: false }), "is turned off"],
    ["no tool is allowed", connection({ allowedTools: [] }), "No tools are allowed"],
  ])("fails the run without contacting the server when %s", async (_name, loaded, reason) => {
    mocks.loadConnection.mockResolvedValue(loaded);
    const current = session();

    await expect(run(current)).rejects.toThrow(reason);
    expect(current).toMatchObject({
      terminalStatus: "failed",
      terminalError: expect.stringContaining(reason),
    });
    expect(mocks.openSession).not.toHaveBeenCalled();
  });

  it("fails the run with the server's reason, and when the allowed tools are gone", async () => {
    mocks.loadConnection.mockResolvedValue(connection());
    mocks.openSession.mockResolvedValueOnce(
      err({ code: "mcp_server_timeout", message: "The MCP server took too long to answer." }),
    );
    await expect(run(session())).rejects.toThrow("took too long");

    mocks.toolSet.mockReturnValue({});
    const current = session();
    await expect(run(current)).rejects.toThrow("no longer offers");
    expect(current.terminalStatus).toBe("failed");
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.close).toHaveBeenCalledOnce();
  });
});
