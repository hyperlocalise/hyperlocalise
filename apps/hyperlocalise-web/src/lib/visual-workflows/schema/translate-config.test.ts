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

import { createDefaultConfig } from "../catalog/node-catalog";
import { NODE_CONTRACTS } from "../catalog/node-contracts";
import { VISUAL_NODE_DESCRIPTIONS } from "../catalog/node-descriptions";
import { resolveWorkflowNodeInputs } from "../runtime/bindings";
import { compileWorkflowIssues } from "../validation/compile-workflow";
import { visualNodeConfigSchema, visualWorkflowV3DefinitionSchema } from "./definition-schema";
import { fromVisualWorkflowV3Definition, toVisualWorkflowV3Definition } from "./serializers";

const configured = {
  kind: "action.translate" as const,
  sourceKind: "string" as const,
  projectId: "project_123",
  sourceText: "Hello",
  sourceFileId: "",
  sourceLocale: "en-AU",
  targetLocales: "fr-FR,de-DE",
  instructions: "Keep product names unchanged.",
  contextOverrides: '{"domain":"commerce"}',
  outputFormat: "structured" as const,
  onError: "branch" as const,
};

describe("Translate configuration", () => {
  it("provides bounded defaults and a catalog description", () => {
    expect(createDefaultConfig("action.translate")).toEqual({
      kind: "action.translate",
      sourceKind: "string",
      projectId: "",
      sourceText: "",
      sourceFileId: "",
      sourceLocale: "",
      targetLocales: "",
      instructions: "",
      contextOverrides: "",
      outputFormat: "structured",
      onError: "stop",
    });
    expect(VISUAL_NODE_DESCRIPTIONS["action.translate"].title).toBe("Translate");
  });

  it("declares stable typed input and output ports", () => {
    const contract = NODE_CONTRACTS["action.translate"];
    expect(contract.inputs).toEqual([
      { name: "projectId", type: "string", required: true },
      { name: "sourceText", type: "string", required: false },
      { name: "sourceFileId", type: "string", required: false },
      { name: "sourceLocale", type: "string", required: true },
      { name: "targetLocales", type: "array", required: true },
      { name: "instructions", type: "string", required: false },
      { name: "contextOverrides", type: "object", required: false },
      { name: "outputFormat", type: "string", required: true },
    ]);
    expect(contract.outputs).toEqual([
      { path: "jobId", type: "string", optional: false },
      { path: "status", type: "string", optional: false },
      { path: "targetLocales", type: "array", optional: false },
      { path: "outputFormat", type: "string", optional: false },
      { path: "segments", type: "array", optional: true },
      { path: "file", type: "object", optional: true },
      { path: "provenance", type: "object", optional: true },
      { path: "modelMetadata", type: "object", optional: true },
      { path: "warnings", type: "array", optional: false },
      { path: "createdAt", type: "string", optional: false },
    ]);
  });

  it("accepts string and file sources with each supported output format", () => {
    const base = createDefaultConfig("action.translate");
    for (const outputFormat of ["text", "structured", "file"] as const) {
      expect(
        visualNodeConfigSchema.safeParse({
          ...base,
          projectId: "project_123",
          sourceText: "Hello",
          sourceLocale: "en-AU",
          targetLocales: "fr-FR",
          outputFormat,
        }).success,
      ).toBe(true);
    }
    expect(
      visualNodeConfigSchema.safeParse({
        ...base,
        sourceKind: "file",
        projectId: "project_123",
        sourceFileId: "file_123",
        sourceLocale: "en-AU",
        targetLocales: "fr-FR",
        outputFormat: "file",
      }).success,
    ).toBe(true);
  });

  it("round-trips the stable node contract", () => {
    const original = {
      schemaVersion: 3 as const,
      name: "Translate content",
      nodes: [{ id: "translate", type: "action.translate" as const, config: configured }],
      edges: [],
      editor: { positions: { translate: { x: 0, y: 0 } } },
    };

    const parsed = visualWorkflowV3DefinitionSchema.parse(original);
    expect(toVisualWorkflowV3Definition(fromVisualWorkflowV3Definition(parsed))).toEqual(original);
  });

  it("requires the source selected by sourceKind when compiling", () => {
    const definition = {
      schemaVersion: 2 as const,
      name: "Translate a file",
      nodes: [
        {
          id: "translate",
          type: "action.translate" as const,
          config: { ...configured, sourceKind: "file" as const, sourceText: "", sourceFileId: "" },
        },
      ],
      edges: [],
      editor: { positions: { translate: { x: 0, y: 0 } } },
    };

    expect(compileWorkflowIssues(definition)).toContainEqual({
      code: "invalid_node_config",
      nodeId: "translate",
      edgeId: undefined,
      field: "sourceFileId",
      reason: "required",
    });
  });

  it("rejects malformed inline context overrides during compilation", () => {
    const definition = {
      schemaVersion: 2 as const,
      name: "Invalid Translate context",
      nodes: [
        {
          id: "translate",
          type: "action.translate" as const,
          config: { ...configured, contextOverrides: "[]" },
        },
      ],
      edges: [],
      editor: { positions: { translate: { x: 0, y: 0 } } },
    };

    expect(compileWorkflowIssues(definition)).toContainEqual({
      code: "invalid_node_config",
      nodeId: "translate",
      edgeId: undefined,
      field: "contextOverrides",
      reason: "invalid",
    });
  });

  it("resolves locale arrays and structured context bindings", () => {
    const resolved = resolveWorkflowNodeInputs(
      {
        id: "translate",
        type: "action.translate",
        config: {
          ...configured,
          targetLocales: "{{ trigger.targetLocales }}",
          contextOverrides: "{{ trigger.context }}",
        },
      },
      {
        trigger: { targetLocales: ["fr-FR", "de-DE"], context: { campaign: "launch" } },
        nodes: {},
      },
    );

    expect(resolved.config).toMatchObject({
      targetLocales: ["fr-FR", "de-DE"],
      contextOverrides: { campaign: "launch" },
    });
  });
});
