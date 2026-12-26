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
import { describe, expect, it } from "vite-plus/test";

import { createDefaultConfig, resolveNodeSubtitle } from "../catalog/node-catalog";
import { NODE_CONTRACTS } from "../catalog/node-contracts";
import { VISUAL_NODE_DESCRIPTIONS } from "../catalog/node-descriptions";
import { resolveWorkflowNodeInputs } from "../runtime/bindings";
import { compileWorkflowIssues } from "../validation/compile-workflow";
import { visualNodeConfigSchema, visualWorkflowV3DefinitionSchema } from "./definition-schema";
import { fromVisualWorkflowV3Definition, toVisualWorkflowV3Definition } from "./serializers";

const configured = {
  kind: "action.create_pull_request" as const,
  provider: "github" as const,
  connectionId: "installation_123",
  repositoryId: "repository_123",
  repositoryFullName: "acme/web",
  headRef: "hyperlocalise/checkout-copy",
  baseRef: "main",
  changeReference: "0123456789abcdef",
  title: "Update checkout translations",
  description: "Prepared translation changes.",
  draft: true,
  reviewers: "octocat,hubot",
  labels: "localisation,automation",
  onError: "branch" as const,
};

describe("Create pull request configuration", () => {
  it("provides safe defaults and a catalog description", () => {
    expect(createDefaultConfig("action.create_pull_request")).toEqual({
      kind: "action.create_pull_request",
      provider: "github",
      connectionId: "",
      repositoryId: "",
      repositoryFullName: "",
      headRef: "",
      baseRef: "main",
      changeReference: "",
      title: "",
      description: "",
      draft: false,
      reviewers: "",
      labels: "",
      onError: "stop",
    });
    expect(VISUAL_NODE_DESCRIPTIONS["action.create_pull_request"].title).toBe(
      "Create pull request",
    );
    expect(resolveNodeSubtitle(configured)).toBe("acme/web");
  });

  it("declares stable provider-neutral typed ports", () => {
    expect(NODE_CONTRACTS["action.create_pull_request"].inputs.map((field) => field.name)).toEqual([
      "connectionId",
      "repositoryId",
      "repositoryFullName",
      "headRef",
      "baseRef",
      "changeReference",
      "title",
      "description",
      "draft",
      "reviewers",
      "labels",
    ]);
    expect(NODE_CONTRACTS["action.create_pull_request"].outputs).toEqual([
      { path: "provider", type: "string", optional: false },
      { path: "pullRequestId", type: "string", optional: false },
      { path: "number", type: "number", optional: false },
      { path: "url", type: "string", optional: false },
      { path: "state", type: "string", optional: false },
      { path: "draft", type: "boolean", optional: false },
      { path: "headRef", type: "string", optional: false },
      { path: "headRevision", type: "string", optional: false },
      { path: "baseRef", type: "string", optional: false },
      { path: "baseRevision", type: "string", optional: false },
      { path: "repositoryId", type: "string", optional: false },
      { path: "createdAt", type: "string", optional: false },
      { path: "updatedAt", type: "string", optional: false },
      { path: "existing", type: "boolean", optional: false },
    ]);
  });

  it("accepts supported providers and bounds customer-authored content", () => {
    for (const provider of ["github", "gitlab", "bitbucket"] as const) {
      expect(visualNodeConfigSchema.safeParse({ ...configured, provider }).success).toBe(true);
    }
    expect(visualNodeConfigSchema.safeParse({ ...configured, provider: "other" }).success).toBe(
      false,
    );
    expect(
      visualNodeConfigSchema.safeParse({ ...configured, description: "x".repeat(65_537) }).success,
    ).toBe(false);
  });

  it("round-trips without changing repository or revision references", () => {
    const original = {
      schemaVersion: 3 as const,
      name: "Create a pull request",
      nodes: [
        {
          id: "create-pr",
          type: "action.create_pull_request" as const,
          config: configured,
        },
      ],
      edges: [],
      editor: { positions: { "create-pr": { x: 0, y: 0 } } },
    };

    const parsed = visualWorkflowV3DefinitionSchema.parse(original);
    expect(toVisualWorkflowV3Definition(fromVisualWorkflowV3Definition(parsed))).toEqual(original);
  });

  it("normalizes configured reviewer and label lists for typed provider inputs", () => {
    const resolved = resolveWorkflowNodeInputs(
      {
        id: "create-pr",
        type: "action.create_pull_request",
        config: {
          ...configured,
          reviewers: " octocat, hubot, octocat ",
          labels: '["localisation", "automation", "localisation"]',
        },
      },
      { trigger: {}, nodes: {} },
    );

    expect(resolved.config).toMatchObject({
      reviewers: ["octocat", "hubot"],
      labels: ["localisation", "automation"],
    });
  });

  it("rejects invalid static refs and a head ref equal to the base ref", () => {
    const definition = {
      schemaVersion: 2 as const,
      name: "Invalid pull request refs",
      nodes: [
        {
          id: "create-pr",
          type: "action.create_pull_request" as const,
          config: { ...configured, headRef: "main", baseRef: "main/../release" },
        },
      ],
      edges: [],
      editor: { positions: { "create-pr": { x: 0, y: 0 } } },
    };

    expect(compileWorkflowIssues(definition)).toContainEqual({
      code: "invalid_node_config",
      nodeId: "create-pr",
      edgeId: undefined,
      field: "baseRef",
      reason: "invalid",
    });

    definition.nodes[0]!.config.baseRef = "main";
    expect(compileWorkflowIssues(definition)).toContainEqual({
      code: "invalid_node_config",
      nodeId: "create-pr",
      edgeId: undefined,
      field: "headRef",
      reason: "invalid",
    });
  });
});
