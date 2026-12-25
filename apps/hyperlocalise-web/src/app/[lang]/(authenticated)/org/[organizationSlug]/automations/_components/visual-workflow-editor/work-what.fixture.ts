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
import { vi } from "vite-plus/test";

import {
  createDefaultConfig,
  getVisualNodeDimensions,
} from "@/lib/visual-workflows/catalog/node-catalog";
import type {
  VisualCatalogType,
  VisualNodeConfig,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
} from "@/lib/visual-workflows/schema/types";

import type { WorkWhatSources } from "./work-what-sources";
import type { LanguageGroup, WorkPreview } from "@/packages/workflows/choosing-work/work-options";

/** A step on the canvas with the catalog's settings and the given changes. */
export function workStepNode(
  id: string,
  type: VisualCatalogType,
  patch: Record<string, unknown> = {},
): VisualWorkflowRfNode {
  const config = { ...createDefaultConfig(type), ...patch } as VisualNodeConfig;
  return {
    id,
    type,
    position: { x: 0, y: 0 },
    ...getVisualNodeDimensions(type, config),
    data: { catalogType: type, config, runStatus: "idle" },
  };
}

export function workStepEdge(source: string, target: string): VisualWorkflowRfEdge {
  return { id: `${source}-${target}`, source, target };
}

export const WORK_PREVIEW: WorkPreview = {
  counts: { files: 12, languages: 4, strings: 1240, words: 9800 },
  languages: ["fr", "de", "ja", "es"],
  files: [],
};

/** In-memory sources for the What line: a fixed count, a few files, and groups kept in a list. */
export function fakeWorkWhatSources(
  initialGroups: LanguageGroup[] = [],
): WorkWhatSources & { groups: LanguageGroup[] } {
  const state = { groups: [...initialGroups] };
  let nextId = 1;
  return {
    get groups() {
      return state.groups;
    },
    preview: vi.fn(async () => WORK_PREVIEW),
    listGroups: vi.fn(async () => [...state.groups]),
    createGroup: vi.fn(async (_slug, body) => {
      const group = { id: `group-new-${nextId++}`, ...body };
      state.groups = [...state.groups, group];
      return group;
    }),
    updateGroup: vi.fn(async (_slug, groupId, body) => {
      const current = state.groups.find((group) => group.id === groupId)!;
      const group = { ...current, ...body };
      state.groups = state.groups.map((entry) => (entry.id === groupId ? group : entry));
      return group;
    }),
    deleteGroup: vi.fn(async (_slug, groupId) => {
      state.groups = state.groups.filter((group) => group.id !== groupId);
    }),
    listFiles: vi.fn(async () => ({
      files: [
        { sourceFileId: "file_home", path: "locales/en/home.json" },
        { sourceFileId: "file_checkout", path: "locales/en/checkout.json" },
      ],
      complete: true,
    })),
  };
}
