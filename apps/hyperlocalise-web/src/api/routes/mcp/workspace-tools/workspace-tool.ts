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
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import {
  MCP_CREATE_TOOL,
  MCP_DESTRUCTIVE_TOOL,
  MCP_READ_ONLY_TOOL,
  mcpToolError,
  mcpToolJson,
} from "@/api/routes/mcp/mcp-tool-result";
import { GoSvcClientError, type GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { createLogger, serializeErrorForLog } from "@/lib/log";

const log = createLogger("mcp-workspace-tools");

/** Every hint is set: the ChatGPT and Claude directories read them from each tool. */
export const READ_TOOL = {
  ...MCP_READ_ONLY_TOOL,
  destructiveHint: false,
} as const satisfies ToolAnnotations;

/** Adds something new; nothing that exists changes. */
export const CREATE_TOOL = MCP_CREATE_TOOL;

/** Overwrites or removes something that exists. */
export const CHANGE_TOOL = MCP_DESTRUCTIVE_TOOL;

/** Changes something in a way that a repeated call would change again. */
export const CHANGE_ONCE_TOOL = {
  ...MCP_DESTRUCTIVE_TOOL,
  idempotentHint: false,
} as const satisfies ToolAnnotations;

/** The IDs of what AI is switched off for, read when a tool asks. */
export type HiddenFromAi = Record<
  "projects" | "glossaries" | "memories" | "dictionaries" | "guidelines",
  () => Promise<ReadonlySet<string>>
>;

export type WorkspaceToolContext = {
  /** The workspace's slug, which every go-svc path starts with. */
  org: string;
  /** Acts as the signed-in person: go-svc applies their role, team, project and language access. */
  client: GoSvcClient;
  hiddenFromAi: HiddenFromAi;
  signal: AbortSignal;
};

/** Looks a string up in the project's repositories, for what go-svc has no stored summary of. */
export type FindFreshStringContext = (input: {
  projectId: string;
  sourcePath: string;
  key: string;
  text: string;
  context?: string | null;
}) => Promise<{ summary: string; cached: boolean }>;

/** What an identical call made before, or the result of making it now. */
type MadeOnce<T> = { repeatedId: string; created?: undefined } | { created: T };

/** A create, sync or merge of a branch, with the body go-svc gets. */
export type BranchChange = { projectId: string } & (
  | {
      type: "branch.create";
      body: { name: string; baseBranchName?: string; title?: string | null };
    }
  | { type: "branch.sync" | "branch.merge"; name: string; body: { strategy: string } }
);

/** Keeps a call that an agent sends twice from making two of the same thing. */
export type RepeatedCalls = {
  createProject: <T>(
    input: {
      name: string;
      sourceLocale?: string;
      targetLocales?: string[];
      description?: string;
      translationContext?: string;
      teamId?: string;
      templateId?: string;
    },
    create: () => Promise<T>,
  ) => Promise<MadeOnce<T>>;
  translateFile: <T>(
    input: { projectId: string; sourcePath: string; locales: string[]; forceEmpty?: boolean },
    create: () => Promise<T>,
  ) => Promise<MadeOnce<T>>;
  /**
   * The idempotency key of a branch change, with which go-svc returns the work an identical call
   * started. `startedAt` is when that was, or now for new work.
   */
  branchChange: (change: BranchChange) => Promise<{ idempotencyKey: string; startedAt: Date }>;
};

export type WorkspaceToolRegistry = {
  server: McpServer;
  /** Null for a workspace without a slug, which go-svc cannot address. */
  organizationSlug: string | null;
  /** Called only when a tool runs, so listing tools never needs go-svc to be configured. */
  createClient: (organizationSlug: string) => GoSvcClient;
  hiddenFromAi: HiddenFromAi;
  findFreshStringContext: FindFreshStringContext;
  repeatedCalls: RepeatedCalls;
};

/** A refusal this server makes itself, before or after asking go-svc. */
export class WorkspaceToolError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "WorkspaceToolError";
  }
}

export function invalidInput(message: string) {
  return new WorkspaceToolError("invalid_input", message);
}

export function nothingToChange() {
  return invalidInput("Nothing to change: pass at least one field to update.");
}

export function isGoSvcStatus(error: unknown, ...statuses: number[]) {
  return (
    error instanceof GoSvcClientError && error.status !== null && statuses.includes(error.status)
  );
}

export function registerWorkspaceTool<Shape extends z.ZodRawShape>(
  registry: WorkspaceToolRegistry,
  name: string,
  config: {
    title: string;
    description: string;
    annotations: ToolAnnotations;
    input: z.ZodObject<Shape>;
  },
  handler: (args: z.output<z.ZodObject<Shape>>, context: WorkspaceToolContext) => Promise<unknown>,
) {
  registry.server.registerTool(
    name,
    {
      title: config.title,
      description: config.description,
      annotations: config.annotations,
      inputSchema: config.input as z.ZodObject,
    },
    async (args, extra) => {
      const org = registry.organizationSlug;
      if (!org) {
        return mcpToolError("workspace_unavailable", "This workspace has no address yet");
      }
      try {
        const client = registry.createClient(org);
        const output = await handler(args as z.output<z.ZodObject<Shape>>, {
          org,
          client,
          hiddenFromAi: registry.hiddenFromAi,
          signal: extra.signal,
        });
        return mcpToolJson(output);
      } catch (error) {
        return toolFailure(name, error);
      }
    },
  );
}

/** What a caller is told about a failure. go-svc's own codes and messages are safe to repeat. */
export function describeToolFailure(error: unknown): { code: string; message: string } | null {
  if (error instanceof WorkspaceToolError || error instanceof GoSvcClientError) {
    return { code: error.code, message: error.message };
  }
  return null;
}

function toolFailure(tool: string, error: unknown) {
  const failure = describeToolFailure(error);
  if (failure) {
    return mcpToolError(failure.code, failure.message);
  }
  log.error({ tool, error: serializeErrorForLog(error) }, "mcp workspace tool failed");
  return mcpToolError("internal_error", "Something went wrong. Try again.");
}

/** How many items of one bulk call go to go-svc at a time. */
export const BULK_CONCURRENCY = 3;
