"use client";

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

import { Rows } from "@/components/ui/layout/rows";
import { SAMPLE_IMAGE_TARGET } from "@/packages/content-editor/showing-files/media-samples.fixture";

import { ImageCanvas } from "./image-canvas";
import { ContentEditorImageEditActions } from "./image-edit-actions";
import { ContentEditorImageEditOverlay } from "./image-edit-overlay";
import { ContentEditorImageEditStore, type ImageEditTool } from "./image-edit-store";
import { sampleImageText } from "./image-samples.fixture";

function DrawnImage({ tool }: { tool?: ImageEditTool }) {
  const [store] = useState(() => {
    const created = new ContentEditorImageEditStore();
    if (tool) created.begin({ segmentId: "hero", locale: "de" }, tool);
    return created;
  });
  const [selected, setSelected] = useState<string | null>("headline");
  return (
    <Rows spacing="2u">
      <ImageCanvas
        src={SAMPLE_IMAGE_TARGET}
        label="Landing page in German"
        regions={sampleImageText.regions}
        selectedId={selected}
        onSelect={setSelected}
        zoom={100}
        reveal={50}
        showRegions={!tool}
        onRevealChange={fn()}
        overlay={tool ? <ContentEditorImageEditOverlay store={store} tool={tool} /> : null}
      />
      <ContentEditorImageEditActions
        store={store}
        segmentId="hero"
        locale="de"
        language="German"
        hasImage
        busy={false}
        canEdit
        onGenerate={fn()}
        onEditCopy={fn()}
        onRemoveBackground={fn()}
        onApply={fn()}
        layout="toolbar"
      />
    </Rows>
  );
}

const meta = {
  title: "Packages/Content editor/Editing images/Image Editing",
  component: DrawnImage,
} satisfies Meta<typeof DrawnImage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The text found in the image, with a frame around each part. */
export const TextFrames: Story = {};

export const Markup: Story = { args: { tool: "markup" } };

export const Comment: Story = { args: { tool: "comment" } };

export const Erase: Story = { args: { tool: "erase" } };
