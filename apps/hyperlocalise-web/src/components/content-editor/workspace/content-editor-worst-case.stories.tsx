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
import { useState } from "react";
import { fn } from "storybook/test";

import {
  contentEditorSegmentsFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import {
  contentEditorManySegments,
  contentEditorOneSegment,
  contentEditorWorstCaseSegments,
} from "@/components/content-editor/shared/content-editor-worst-case.fixture";

import { ContentEditorWorkspaceContainer } from "./content-editor-workspace-container";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";

const DATASETS = {
  demo: { label: "Demo data", segments: contentEditorSegmentsFixture },
  worst: { label: "Worst case", segments: contentEditorWorstCaseSegments },
  one: { label: "One", segments: contentEditorOneSegment },
  many: { label: "1,284 rows", segments: contentEditorManySegments },
} as const;
type Dataset = keyof typeof DATASETS;

function readDataset(): Dataset {
  const value = new URLSearchParams(window.location.search).get("data");
  return value && value in DATASETS ? (value as Dataset) : "demo";
}

function WorstCaseWorkspace() {
  const [dataset, setDataset] = useState<Dataset>(readDataset);
  const { segments } = DATASETS[dataset];

  return (
    <div className="flex h-svh flex-col bg-background text-foreground">
      <ContentEditorWorkspaceContainer
        key={dataset}
        layoutPreset="sidebars"
        initialState={createContentEditorWorkspaceState({
          segments,
          selectedSegmentId: segments[0]?.id,
          fileContext: { sourcePath: "*" },
        })}
        services={{ validateFormat: mockValidateFormat }}
        review={{
          onApprove: fn(),
          onBulkHide: fn(),
          onBulkUnhide: fn(),
          onSetLocked: fn(),
          onEditKeyTags: fn(),
          onEditKeyLimits: fn(),
          onDeleteComments: fn(),
          onCreateKeyTask: fn(),
        }}
      />
      <div
        role="radiogroup"
        aria-label="Story data"
        className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 gap-0.5 rounded-full bg-neutral-200 p-0.5 font-sans text-xs text-neutral-900 shadow"
      >
        {(Object.keys(DATASETS) as Dataset[]).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={dataset === value}
            className={
              dataset === value
                ? "rounded-full bg-white px-3 py-1 text-black shadow-sm"
                : "rounded-full px-3 py-1 text-neutral-600"
            }
            onClick={() => {
              const url = new URL(window.location.href);
              url.searchParams.set("data", value);
              window.history.replaceState(null, "", url);
              setDataset(value);
            }}
          >
            {DATASETS[value].label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Dev-only: flips the grid between demo strings and the data that breaks it (`?data=`). */
const meta = {
  title: "CAT/Workspace/Worst case",
  component: WorstCaseWorkspace,
  parameters: { layout: "fullscreen" },
  beforeEach: () => markContentEditorFirstRunSeen(),
} satisfies Meta<typeof WorstCaseWorkspace>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DataToggle: Story = {};
